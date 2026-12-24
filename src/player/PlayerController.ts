import * as THREE from 'three';
import { PlayerAnimState, PlayerAppearance } from '@shared/protocol';
import { clamp } from '../core/Noise';
import { WATER_LEVEL, WORLD_HALF, WorldTerrain } from '../world/WorldTerrain';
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

/**
 * Smooth third-person player controller with orbit camera, terrain collision,
 * swimming buoyancy, sprint/jump, sitting/sleeping states, and life-sim vitals.
 */
export class PlayerController {
  public readonly character: CharacterMesh;
  public readonly position = new THREE.Vector3();
  public yaw = Math.PI; // Facing crystal lake & mountains on spawn
  public cameraYaw = 0.28;
  public cameraPitch = 0.32;
  public cameraDistance = 7.4;

  public animState: PlayerAnimState = 'idle';
  public vitals: PlayerVitals = {
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    hunger: 92,
    maxHunger: 100,
    energy: 95,
    maxEnergy: 100,
  };

  public isSprinting = false;
  public isSitting = false;
  public inputBlocked = false;

  private velocityY = 0;
  private isGrounded = true;
  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveZ = 0;
  private virtualSprint = false;
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeCameraTouchId: number | null = null;
  private pinchStartDist = 0;
  private pinchStartCamDist = 7.4;
  private stepAccum = 0;
  private readonly camTarget = new THREE.Vector3();
  private readonly camDesired = new THREE.Vector3();

  constructor(
    private readonly terrain: WorldTerrain,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly domElement: HTMLElement,
    appearance: PlayerAppearance,
    private readonly onFootstep?: (inWater: boolean) => void,
  ) {
    this.character = new CharacterMesh(appearance);
    const sx = this.terrain.spawnPoint.x;
    const sz = this.terrain.spawnPoint.y;
    const sy = this.terrain.getHeight(sx, sz);
    this.position.set(sx, sy, sz);
    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.yaw;

    // Position camera behind player overlooking lake & waterfall immediately on frame 1
    this.camTarget.set(sx, sy + 1.55, sz);
    this.updateCamera(1);
    this.bindInputs();
  }

  /** Called by mobile virtual analog joystick (-1..1 on each axis, magnitude > 0.82 triggers sprint) */
  public setVirtualJoystick(x: number, y: number): void {
    this.virtualMoveX = clamp(x, -1, 1);
    this.virtualMoveZ = clamp(y, -1, 1);
    this.virtualSprint = Math.hypot(this.virtualMoveX, this.virtualMoveZ) > 0.84;
  }

  /** Called by mobile Jump button or Spacebar */
  public triggerJump(): void {
    if (!this.isGrounded || this.inputBlocked) return;
    if (this.isSitting) {
      this.isSitting = false;
    } else if (this.vitals.stamina >= 10) {
      this.velocityY = 7.6;
      this.isGrounded = false;
      this.vitals.stamina = Math.max(0, this.vitals.stamina - 8);
    }
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      if (this.isTypingInInput(e.target)) return;
      this.keys.add(e.code);
      if (e.code === 'Space') {
        this.triggerJump();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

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
      this.cameraPitch = clamp(this.cameraPitch + dy * 0.0044, 0.06, 1.15);
    });

    // Multi-touch camera orbit & two-finger pinch-to-zoom on canvas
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
          this.cameraDistance = clamp(this.pinchStartCamDist * ratio, 3.8, 16.5);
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
              this.cameraPitch = clamp(this.cameraPitch + dy * 0.0056, 0.06, 1.15);
              break;
            }
          }
        }
      },
      { passive: true },
    );

    const endTouch = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.activeCameraTouchId) {
          this.activeCameraTouchId = null;
        }
      }
      if (e.touches.length < 2) {
        this.pinchStartDist = 0;
      }
    };
    this.domElement.addEventListener('touchend', endTouch, { passive: true });
    this.domElement.addEventListener('touchcancel', endTouch, { passive: true });

    this.domElement.addEventListener(
      'wheel',
      (e) => {
        if (this.inputBlocked) return;
        this.cameraDistance = clamp(this.cameraDistance + e.deltaY * 0.005, 3.6, 16.5);
      },
      { passive: true },
    );

    this.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private isTypingInInput(target: EventTarget | null): boolean {
    if (!target || !(target instanceof HTMLElement)) return false;
    return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
  }

  public getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
  }

  public teleportTo(x: number, z: number): void {
    const y = Math.max(this.terrain.getHeight(x, z), WATER_LEVEL);
    this.position.set(x, y, z);
    this.velocityY = 0;
    this.isSitting = false;
  }

  public sitAt(pos: THREE.Vector3, rotY: number): void {
    this.position.copy(pos);
    this.yaw = rotY;
    this.isSitting = true;
  }

  public update(dt: number, nightFactor: number): void {
    const clampedDt = Math.min(dt, 0.05);

    // Optional keyboard orbit Q / E if user prefers keyboard camera control
    if (!this.inputBlocked) {
      if (this.keys.has('KeyQ')) this.cameraYaw += 1.7 * clampedDt;
      if (this.keys.has('KeyZ')) this.cameraYaw -= 1.7 * clampedDt;
    }

    // Movement input relative to camera yaw (keyboard + mobile analog stick)
    let moveX = 0;
    let moveZ = 0;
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
    if (hasMove && this.isSitting) {
      this.isSitting = false;
    }

    const terrainY = this.terrain.getHeight(this.position.x, this.position.z);
    const inDeepWater = terrainY < WATER_LEVEL - 0.65;

    const wantsSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualSprint) && hasMove && !inDeepWater;
    this.isSprinting = wantsSprint && this.vitals.stamina > 3 && this.vitals.hunger > 5;

    const baseSpeed = (inDeepWater ? 4.2 : this.isSprinting ? 10.6 : 6.1) * Math.max(0.45, inputMag);

    if (hasMove) {
      // Camera forward on XZ plane
      const camForwardX = -Math.sin(this.cameraYaw);
      const camForwardZ = -Math.cos(this.cameraYaw);
      const camRightX = Math.cos(this.cameraYaw);
      const camRightZ = -Math.sin(this.cameraYaw);

      let dirX = camForwardX * moveZ + camRightX * moveX;
      let dirZ = camForwardZ * moveZ + camRightZ * moveX;
      const len = Math.hypot(dirX, dirZ) || 1;
      dirX /= len;
      dirZ /= len;

      // Smoothly rotate character toward travel vector
      const targetYaw = Math.atan2(dirX, dirZ);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, clampedDt * 12);

      // Next position clamped to world boundary
      const nextX = clamp(this.position.x + dirX * baseSpeed * clampedDt, -WORLD_HALF + 16, WORLD_HALF - 16);
      const nextZ = clamp(this.position.z + dirZ * baseSpeed * clampedDt, -WORLD_HALF + 16, WORLD_HALF - 16);

      // Slope steepness limit so players walk naturally around vertical cliffs
      const nextY = this.terrain.getHeight(nextX, nextZ);
      const slopeCheck = (nextY - terrainY) / Math.max(0.01, baseSpeed * clampedDt);
      if (slopeCheck < 1.35 || inDeepWater) {
        this.position.x = nextX;
        this.position.z = nextZ;
      }

      // Footstep rhythm
      this.stepAccum += clampedDt * (this.isSprinting ? 2.6 : 1.75);
      if (this.stepAccum >= 0.72 && this.isGrounded) {
        this.stepAccum = 0;
        this.onFootstep?.(terrainY < WATER_LEVEL + 0.1);
      }
    }

    // Vertical physics + swimming buoyancy
    const groundY = this.terrain.getHeight(this.position.x, this.position.z);
    const swimSurfaceY = WATER_LEVEL - 0.72;
    const floorY = Math.max(groundY, swimSurfaceY);

    if (!this.isSitting) {
      this.velocityY -= 20.5 * clampedDt;
      this.position.y += this.velocityY * clampedDt;
      if (this.position.y <= floorY) {
        this.position.y = floorY;
        this.velocityY = 0;
        this.isGrounded = true;
      }
    }

    // Life simulation vitals update
    if (this.isSprinting) {
      this.vitals.stamina = Math.max(0, this.vitals.stamina - 18 * clampedDt);
      this.vitals.hunger = Math.max(0, this.vitals.hunger - 0.55 * clampedDt);
    } else {
      const regen = this.isSitting ? 28 : 15;
      this.vitals.stamina = Math.min(this.vitals.maxStamina, this.vitals.stamina + regen * clampedDt);
    }
    this.vitals.hunger = Math.max(0, this.vitals.hunger - 0.14 * clampedDt);
    this.vitals.energy = Math.max(0, this.vitals.energy - (this.isSitting ? -4.5 : 0.12) * clampedDt);
    this.vitals.energy = clamp(this.vitals.energy, 0, this.vitals.maxEnergy);

    if (this.vitals.hunger > 35 && this.vitals.health < this.vitals.maxHealth) {
      this.vitals.health = Math.min(this.vitals.maxHealth, this.vitals.health + 1.2 * clampedDt);
    }

    // Animation state selection
    if (this.isSitting) {
      this.animState = 'sit';
    } else if (groundY < WATER_LEVEL - 0.65 && this.position.y <= swimSurfaceY + 0.15) {
      this.animState = 'swim';
    } else if (!this.isGrounded) {
      this.animState = 'jump';
    } else if (hasMove) {
      this.animState = this.isSprinting ? 'run' : 'walk';
    } else {
      this.animState = 'idle';
    }

    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.yaw;
    this.character.updateAnimation(clampedDt, this.animState, nightFactor);

    this.updateCamera(clampedDt);
  }

  private updateCamera(dt: number): void {
    const targetX = this.position.x;
    const targetY = this.position.y + 1.55;
    const targetZ = this.position.z;
    const smooth = Math.min(1, dt * 10);
    this.camTarget.lerp(new THREE.Vector3(targetX, targetY, targetZ), smooth);

    const horizDist = Math.cos(this.cameraPitch) * this.cameraDistance;
    const vertDist = Math.sin(this.cameraPitch) * this.cameraDistance;

    let cx = this.camTarget.x + Math.sin(this.cameraYaw) * horizDist;
    let cy = this.camTarget.y + vertDist;
    let cz = this.camTarget.z + Math.cos(this.cameraYaw) * horizDist;

    // Prevent camera from clipping below terrain or underwater
    const camGround = Math.max(this.terrain.getHeight(cx, cz), WATER_LEVEL);
    if (cy < camGround + 0.65) {
      cy = camGround + 0.65;
    }

    this.camDesired.set(cx, cy, cz);
    this.camera.position.lerp(this.camDesired, smooth);
    this.camera.lookAt(this.camTarget);
  }
}
