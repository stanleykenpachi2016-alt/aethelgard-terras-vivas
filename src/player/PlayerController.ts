import * as THREE from 'three';
import { PlayerAnimState, PlayerAppearance } from '@shared/protocol';
import { AssetLibrary } from '../core/AssetLibrary';
import { clamp } from '../core/Noise';
import { CircleCollider, WATER_LEVEL, WORLD_HALF, WorldTerrain } from '../world/WorldTerrain';
import { CharacterMesh } from './CharacterMesh';

export interface PlayerVitals {
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  hunger: number;
  maxHunger: number;
  energy: number;
  maxEnergy: number;
}

export interface MountRideAdapter {
  getPosition: () => THREE.Vector3;
  setPose: (pos: THREE.Vector3, yaw: number, speed: number, jumping: boolean) => void;
  stamina: number;
  maxStamina: number;
  displayName: string;
}

/**
 * Professional Third-Person Character Controller:
 * - Keyboard + Mouse + Native Mobile Multi-Touch (Joystick, Orbit, Pinch Zoom) + HTML5 Gamepad API.
 * - Smooth acceleration/deceleration physics with zero instant snapping or foot sliding.
 * - Walk / Run / Sprint transitions, Coyote-time Jumping, Falling, Swimming, Steep-slope Climbing.
 * - Natural turning lean, terrain-normal grounding, solid obstacle collision sliding.
 * - Seamless Horseback Mount riding mode with mount stamina & saddle placement.
 * - Spring-damped third-person camera with dynamic sprint FOV and terrain/obstacle pull-in.
 */
export class PlayerController {
  public readonly character: CharacterMesh;
  public readonly position = new THREE.Vector3();
  public yaw = Math.PI + 0.32;
  public cameraYaw = 0.36;
  public cameraPitch = 0.27;
  public cameraDistance = 6.8;

  public animState: PlayerAnimState = 'idle';
  public vitals: PlayerVitals = {
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    hunger: 94,
    maxHunger: 100,
    energy: 96,
    maxEnergy: 100,
  };

  public isSprinting = false;
  public isSitting = false;
  public isClimbing = false;
  public inputBlocked = false;
  public activeMount: MountRideAdapter | null = null;

  private readonly velocity = new THREE.Vector3();
  private isGrounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private angularVelocity = 0;

  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveZ = 0;
  private virtualSprint = false;
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeCameraTouchId: number | null = null;
  private pinchStartDist = 0;
  private pinchStartCamDist = 6.8;
  private stepAccum = 0;
  private gamepadJumpLatch = false;
  private gamepadInteractLatch = false;

  private readonly camTarget = new THREE.Vector3();
  private readonly camCurrent = new THREE.Vector3();
  private readonly baseFov: number;

  constructor(
    private readonly terrain: WorldTerrain,
    private readonly assets: AssetLibrary,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly domElement: HTMLElement,
    appearance: PlayerAppearance,
    private readonly dynamicCollidersProvider: () => CircleCollider[],
    private readonly onFootstep?: (inWater: boolean) => void,
    private readonly onGamepadInteract?: () => void,
  ) {
    this.baseFov = camera.fov;
    this.character = new CharacterMesh(this.assets, appearance);
    const sx = this.terrain.spawnPoint.x;
    const sz = this.terrain.spawnPoint.y;
    const sy = this.terrain.getWalkableHeight(sx, sz);
    this.position.set(sx, sy, sz);
    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.yaw;

    this.camTarget.set(sx, sy + 1.55, sz);
    this.camCurrent.set(sx + 2, sy + 3.8, sz + 6.5);
    this.updateCamera(1);
    this.bindInputs();
  }

  public setVirtualJoystick(x: number, y: number): void {
    this.virtualMoveX = clamp(x, -1, 1);
    this.virtualMoveZ = clamp(y, -1, 1);
    this.virtualSprint = Math.hypot(this.virtualMoveX, this.virtualMoveZ) > 0.84;
  }

  public triggerJump(): void {
    if (this.inputBlocked) return;
    if (this.isSitting) {
      this.isSitting = false;
      return;
    }
    this.jumpBufferTimer = 0.14;
  }

  public mountHorse(mount: MountRideAdapter): void {
    this.activeMount = mount;
    this.isSitting = false;
    this.isClimbing = false;
    this.position.copy(mount.getPosition());
  }

  public dismountHorse(): void {
    if (!this.activeMount) return;
    const sideX = this.position.x + Math.cos(this.yaw) * 1.4;
    const sideZ = this.position.z - Math.sin(this.yaw) * 1.4;
    this.activeMount = null;
    this.position.set(sideX, this.terrain.getWalkableHeight(sideX, sideZ), sideZ);
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      if (this.isTypingInInput(e.target)) return;
      this.keys.add(e.code);
      if (e.code === 'Space') this.triggerJump();
      if ((e.code === 'ControlLeft' || e.code === 'KeyV') && !this.inputBlocked && this.isGrounded && !this.activeMount) {
        if (this.vitals.stamina >= 16) {
          this.vitals.stamina -= 16;
          this.character.triggerRoll();
          this.velocity.x += Math.sin(this.yaw) * 6.5;
          this.velocity.z += Math.cos(this.yaw) * 6.5;
        }
      }
    });

    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.virtualMoveX = 0;
      this.virtualMoveZ = 0;
      this.virtualSprint = false;
      this.isDraggingCamera = false;
      this.activeCameraTouchId = null;
    });

    this.domElement.addEventListener('mousedown', (e) => {
      if (e.button === 2 || e.button === 0) {
        this.isDraggingCamera = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
    });

    window.addEventListener('mouseup', () => {
      this.isDraggingCamera = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isDraggingCamera || this.inputBlocked) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.cameraYaw -= dx * 0.0052;
      this.cameraPitch = clamp(this.cameraPitch + dy * 0.0044, 0.08, 1.12);
    });

    // Multi-touch camera orbit + two-finger pinch zoom
    this.domElement.addEventListener(
      'touchstart',
      (e) => {
        if (this.inputBlocked) return;
        if (e.touches.length === 2) {
          this.activeCameraTouchId = null;
          this.pinchStartDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY,
          );
          this.pinchStartCamDist = this.cameraDistance;
        } else if (e.touches.length === 1 && this.activeCameraTouchId === null) {
          const t = e.changedTouches[0];
          this.activeCameraTouchId = t.identifier;
          this.lastPointerX = t.clientX;
          this.lastPointerY = t.clientY;
        }
      },
      { passive: true },
    );

    this.domElement.addEventListener(
      'touchmove',
      (e) => {
        if (this.inputBlocked) return;
        if (e.touches.length === 2 && this.pinchStartDist > 0) {
          const dist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY,
          );
          const ratio = this.pinchStartDist / Math.max(20, dist);
          this.cameraDistance = clamp(this.pinchStartCamDist * ratio, 3.8, 15.5);
          return;
        }
        if (this.activeCameraTouchId !== null) {
          for (let i = 0; i < e.touches.length; i++) {
            const t = e.touches[i];
            if (t.identifier === this.activeCameraTouchId) {
              const dx = t.clientX - this.lastPointerX;
              const dy = t.clientY - this.lastPointerY;
              this.lastPointerX = t.clientX;
              this.lastPointerY = t.clientY;
              this.cameraYaw -= dx * 0.0068;
              this.cameraPitch = clamp(this.cameraPitch + dy * 0.0056, 0.08, 1.12);
              break;
            }
          }
        }
      },
      { passive: true },
    );

    const endTouch = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.activeCameraTouchId) this.activeCameraTouchId = null;
      }
      if (e.touches.length < 2) this.pinchStartDist = 0;
    };
    this.domElement.addEventListener('touchend', endTouch, { passive: true });
    this.domElement.addEventListener('touchcancel', endTouch, { passive: true });

    this.domElement.addEventListener(
      'wheel',
      (e) => {
        if (this.inputBlocked) return;
        this.cameraDistance = clamp(this.cameraDistance + e.deltaY * 0.005, 3.6, 15.5);
      },
      { passive: true },
    );

    this.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private pollGamepad(dt: number): { mx: number; mz: number; sprint: boolean } {
    let mx = 0;
    let mz = 0;
    let sprint = false;
    if (!navigator.getGamepads) return { mx, mz, sprint };
    const pads = navigator.getGamepads();
    const gp = pads?.[0];
    if (!gp) return { mx, mz, sprint };

    const dead = (v: number) => (Math.abs(v) > 0.15 ? v : 0);
    mx = dead(gp.axes[0] ?? 0);
    mz = -dead(gp.axes[1] ?? 0);
    const rx = dead(gp.axes[2] ?? 0);
    const ry = dead(gp.axes[3] ?? 0);
    this.cameraYaw -= rx * 2.4 * dt;
    this.cameraPitch = clamp(this.cameraPitch + ry * 1.8 * dt, 0.08, 1.12);

    sprint = Boolean(gp.buttons[4]?.pressed || gp.buttons[10]?.pressed || Math.hypot(mx, mz) > 0.92);

    const jumpNow = Boolean(gp.buttons[0]?.pressed);
    if (jumpNow && !this.gamepadJumpLatch) this.triggerJump();
    this.gamepadJumpLatch = jumpNow;

    const interactNow = Boolean(gp.buttons[2]?.pressed || gp.buttons[1]?.pressed);
    if (interactNow && !this.gamepadInteractLatch) this.onGamepadInteract?.();
    this.gamepadInteractLatch = interactNow;

    return { mx, mz, sprint };
  }

  private isTypingInInput(target: EventTarget | null): boolean {
    if (!target || !(target instanceof HTMLElement)) return false;
    return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
  }

  public teleportTo(x: number, z: number): void {
    const y = Math.max(this.terrain.getWalkableHeight(x, z), WATER_LEVEL);
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.isSitting = false;
    this.isClimbing = false;
  }

  public sitAt(pos: THREE.Vector3, rotY: number): void {
    if (this.activeMount) this.dismountHorse();
    this.position.copy(pos);
    this.yaw = rotY;
    this.velocity.set(0, 0, 0);
    this.isSitting = true;
  }

  /** Resolves solid circular collisions against trees, boulders, cottage, and built walls */
  private resolveCollisions(x: number, z: number): { x: number; z: number } {
    const playerRad = this.activeMount ? 0.78 : 0.48;
    let rx = clamp(x, -WORLD_HALF + 14, WORLD_HALF - 14);
    let rz = clamp(z, -WORLD_HALF + 14, WORLD_HALF - 14);

    const all = [this.terrain.colliders, this.dynamicCollidersProvider()];
    for (const list of all) {
      for (const c of list) {
        const dx = rx - c.x;
        const dz = rz - c.z;
        const minDist = playerRad + c.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDist * minDist && dSq > 0.00001) {
          const d = Math.sqrt(dSq);
          const push = minDist - d;
          rx += (dx / d) * push;
          rz += (dz / d) * push;
        }
      }
    }
    return { x: rx, z: rz };
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    const gp = this.inputBlocked ? { mx: 0, mz: 0, sprint: false } : this.pollGamepad(clampedDt);

    if (!this.inputBlocked) {
      if (this.keys.has('KeyQ')) this.cameraYaw += 1.8 * clampedDt;
      if (this.keys.has('KeyZ')) this.cameraYaw -= 1.8 * clampedDt;
    }

    // Aggregate keyboard + mobile analog stick + gamepad
    let moveX = gp.mx;
    let moveZ = gp.mz;
    if (!this.inputBlocked) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
      moveX += this.virtualMoveX;
      moveZ += this.virtualMoveZ;
    }

    const inputMag = Math.min(1, Math.hypot(moveX, moveZ));
    const hasMove = inputMag > 0.08;
    if (hasMove && this.isSitting) this.isSitting = false;

    const walkableY = this.terrain.getWalkableHeight(this.position.x, this.position.z);
    const inDeepWater = walkableY < WATER_LEVEL - 0.68;

    const wantsSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualSprint || gp.sprint) &&
      hasMove &&
      !inDeepWater;

    const activeStamina = this.activeMount ? this.activeMount.stamina : this.vitals.stamina;
    this.isSprinting = wantsSprint && activeStamina > 3 && this.vitals.hunger > 4;

    const maxSpeed = this.activeMount
      ? this.isSprinting
        ? 13.8
        : 7.4
      : inDeepWater
        ? 3.8
        : this.isSprinting
          ? 9.6
          : 5.2;

    // Compute world-space desired horizontal velocity
    let desiredVX = 0;
    let desiredVZ = 0;
    if (hasMove) {
      const camForwardX = -Math.sin(this.cameraYaw);
      const camForwardZ = -Math.cos(this.cameraYaw);
      const camRightX = Math.cos(this.cameraYaw);
      const camRightZ = -Math.sin(this.cameraYaw);

      let dirX = camForwardX * moveZ + camRightX * moveX;
      let dirZ = camForwardZ * moveZ + camRightZ * moveX;
      const len = Math.hypot(dirX, dirZ) || 1;
      dirX /= len;
      dirZ /= len;

      const targetSpeed = maxSpeed * Math.max(0.35, inputMag);
      desiredVX = dirX * targetSpeed;
      desiredVZ = dirZ * targetSpeed;

      // Natural damped turn with angular velocity tracked for lean/banking
      const targetYaw = Math.atan2(dirX, dirZ);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turnRate = this.activeMount ? 7.0 : 11.5;
      const deltaYaw = diff * Math.min(1, clampedDt * turnRate);
      this.yaw += deltaYaw;
      this.angularVelocity = deltaYaw / Math.max(0.001, clampedDt);
    } else {
      this.angularVelocity *= 0.85;
    }

    // Smooth acceleration & deceleration (ground traction vs air control)
    const accel = this.isGrounded ? (hasMove ? 13.5 : 16.0) : 4.2;
    this.velocity.x += (desiredVX - this.velocity.x) * Math.min(1, clampedDt * accel);
    this.velocity.z += (desiredVZ - this.velocity.z) * Math.min(1, clampedDt * accel);

    // Check terrain slope ahead for natural climbing vs walking
    const candX = this.position.x + this.velocity.x * clampedDt;
    const candZ = this.position.z + this.velocity.z * clampedDt;
    const resolved = this.resolveCollisions(candX, candZ);
    const nextY = this.terrain.getWalkableHeight(resolved.x, resolved.z);
    const horizStep = Math.hypot(resolved.x - this.position.x, resolved.z - this.position.z);
    const climbSlope = horizStep > 0.001 ? (nextY - walkableY) / horizStep : 0;

    if (!this.activeMount && climbSlope > 0.68 && hasMove && this.vitals.stamina > 4) {
      // BotW-style steep rock climbing (slower upward scramble using stamina)
      this.isClimbing = true;
      this.position.x = this.position.x + (resolved.x - this.position.x) * 0.45;
      this.position.z = this.position.z + (resolved.z - this.position.z) * 0.45;
      this.vitals.stamina = Math.max(0, this.vitals.stamina - 16 * clampedDt);
    } else if (climbSlope <= 1.2 || inDeepWater) {
      this.isClimbing = false;
      this.position.x = resolved.x;
      this.position.z = resolved.z;
    } else {
      this.isClimbing = false;
      this.velocity.x *= 0.25;
      this.velocity.z *= 0.25;
    }

    // Coyote time & jump buffer for ultra-responsive platforming feel
    if (this.isGrounded) this.coyoteTimer = 0.12;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - clampedDt);

    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - clampedDt);
      if (this.coyoteTimer > 0 && activeStamina >= 8) {
        this.velocity.y = this.activeMount ? 8.6 : 7.8;
        this.isGrounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        if (this.activeMount) this.activeMount.stamina = Math.max(0, this.activeMount.stamina - 10);
        else this.vitals.stamina = Math.max(0, this.vitals.stamina - 8);
      }
    }

    // Gravity + Swimming buoyancy + Ground snapping
    const floorY = Math.max(this.terrain.getWalkableHeight(this.position.x, this.position.z), WATER_LEVEL - 0.72);
    if (!this.isSitting) {
      this.velocity.y -= 21.5 * clampedDt;
      this.position.y += this.velocity.y * clampedDt;
      if (this.position.y <= floorY) {
        this.position.y = floorY;
        this.velocity.y = 0;
        this.isGrounded = true;
      } else if (this.position.y - floorY < 0.22 && this.velocity.y <= 0 && !inDeepWater) {
        // Gentle downhill foot grounding so character never briefly floats running down hills
        this.position.y = floorY;
        this.velocity.y = 0;
        this.isGrounded = true;
      } else {
        this.isGrounded = false;
      }
    }

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);

    // Footstep sound rhythm synchronized to actual travel velocity
    if (horizSpeed > 0.9 && this.isGrounded) {
      this.stepAccum += clampedDt * (horizSpeed * 0.34);
      if (this.stepAccum >= 0.78) {
        this.stepAccum = 0;
        this.onFootstep?.(walkableY < WATER_LEVEL + 0.12);
      }
    }

    // Life-sim vitals & Mount stamina updates
    if (this.activeMount) {
      if (this.isSprinting) {
        this.activeMount.stamina = Math.max(0, this.activeMount.stamina - 15 * clampedDt);
      } else {
        this.activeMount.stamina = Math.min(this.activeMount.maxStamina, this.activeMount.stamina + 16 * clampedDt);
      }
      this.vitals.stamina = Math.min(this.vitals.maxStamina, this.vitals.stamina + 14 * clampedDt);
    } else if (this.isSprinting) {
      this.vitals.stamina = Math.max(0, this.vitals.stamina - 16 * clampedDt);
      this.vitals.hunger = Math.max(0, this.vitals.hunger - 0.45 * clampedDt);
    } else {
      const regen = this.isSitting ? 28 : 16;
      this.vitals.stamina = Math.min(this.vitals.maxStamina, this.vitals.stamina + regen * clampedDt);
    }
    this.vitals.hunger = Math.max(0, this.vitals.hunger - 0.11 * clampedDt);
    this.vitals.energy = clamp(this.vitals.energy - (this.isSitting ? -4.5 : 0.1) * clampedDt, 0, this.vitals.maxEnergy);
    if (this.vitals.hunger > 35 && this.vitals.health < this.vitals.maxHealth) {
      this.vitals.health = Math.min(this.vitals.maxHealth, this.vitals.health + 1.4 * clampedDt);
    }

    // Select crisp animation state
    if (this.activeMount) {
      this.animState = 'sit';
      this.activeMount.setPose(this.position, this.yaw, horizSpeed, !this.isGrounded);
    } else if (this.isSitting) {
      this.animState = 'sit';
    } else if (this.isClimbing) {
      this.animState = 'climb';
    } else if (inDeepWater && this.position.y <= WATER_LEVEL - 0.55) {
      this.animState = 'swim';
    } else if (!this.isGrounded) {
      this.animState = this.velocity.y > 0.5 ? 'jump' : 'fall';
    } else if (horizSpeed > 6.8) {
      this.animState = 'sprint';
    } else if (horizSpeed > 3.2) {
      this.animState = 'run';
    } else if (horizSpeed > 0.35) {
      this.animState = 'walk';
    } else {
      this.animState = 'idle';
    }

    // Grounded visual transform (seated on saddle when riding horse)
    if (this.activeMount) {
      this.character.root.position.set(this.position.x, this.position.y + 1.08, this.position.z);
    } else {
      this.character.root.position.copy(this.position);
    }
    this.character.root.rotation.y = this.yaw;

    const normal = this.terrain.getNormal(this.position.x, this.position.z);
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const slopePitch = -normal.dot(forward);

    this.character.updateAnimation(
      clampedDt,
      this.animState,
      horizSpeed / Math.max(1, maxSpeed),
      this.angularVelocity,
      slopePitch,
    );

    this.updateCamera(clampedDt, horizSpeed);
  }

  private updateCamera(dt: number, horizSpeed = 0): void {
    const heightOffset = this.activeMount ? 2.25 : 1.52;
    const lookAhead = Math.min(0.95, horizSpeed * 0.08);
    const desiredTarget = new THREE.Vector3(
      this.position.x + Math.sin(this.yaw) * lookAhead,
      this.position.y + heightOffset,
      this.position.z + Math.cos(this.yaw) * lookAhead,
    );
    const smoothT = Math.min(1, dt * 9.5);
    this.camTarget.lerp(desiredTarget, smoothT);

    // Subtle dynamic FOV boost when sprinting or galloping on horseback
    const targetFov = this.baseFov + (this.isSprinting ? 6.5 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }

    const horizDist = Math.cos(this.cameraPitch) * this.cameraDistance;
    const vertDist = Math.sin(this.cameraPitch) * this.cameraDistance;
    let cx = this.camTarget.x + Math.sin(this.cameraYaw) * horizDist;
    let cy = this.camTarget.y + vertDist;
    let cz = this.camTarget.z + Math.cos(this.cameraYaw) * horizDist;

    // Prevent camera from clipping underground or below water surface
    const camGround = Math.max(this.terrain.getHeight(cx, cz), WATER_LEVEL);
    if (cy < camGround + 0.72) cy = camGround + 0.72;

    this.camCurrent.lerp(new THREE.Vector3(cx, cy, cz), Math.min(1, dt * 11));
    this.camera.position.copy(this.camCurrent);
    this.camera.lookAt(this.camTarget);
  }
}
