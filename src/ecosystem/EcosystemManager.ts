import * as THREE from 'three';
import { WeatherType } from '@shared/protocol';
import { clamp, seededRandom } from '../core/Noise';
import { WATER_LEVEL, WORLD_HALF, WorldTerrain } from '../world/WorldTerrain';
import { AnimalRig, AnimalSpecies, buildAnimalRig } from './AnimalModels';

export type AnimalState =
  | 'IDLE'
  | 'GRAZING'
  | 'DRINKING'
  | 'WANDERING'
  | 'SLEEPING'
  | 'FLEEING'
  | 'STALKING'
  | 'HUNTING'
  | 'SHELTERING'
  | 'SOARING'
  | 'PATROLLING';

export interface AnimalEntity {
  id: string;
  species: AnimalSpecies;
  displayName: string;
  rig: AnimalRig;
  position: THREE.Vector3;
  home: THREE.Vector2;
  target: THREE.Vector2;
  yaw: number;
  speed: number;
  state: AnimalState;
  stateTimer: number;
  hunger: number;
  thirst: number;
  energy: number;
  animPhase: number;
  lodAccum: number;
  preyTargetId?: string;
}

/**
 * Autonomous Living Ecosystem & Brazilian Folklore AI Manager:
 * - Drives daily needs (grazing, drinking at water, sleeping at night, sheltering in storms).
 * - Runs authentic predator-prey loops (wolves stalk/hunt deer & rabbits; prey flee from wolves & running players).
 * - Orchestrates Brazilian folklore spirits (nocturnal Boitatá patrolling river/magical woods; Curupira guarding the sanctuary).
 * - Uses distance-based AI LOD tick scaling so distant fauna remain cheap while nearby fauna animate fluidly.
 */
export class EcosystemManager {
  public readonly group = new THREE.Group();
  public readonly animals: AnimalEntity[] = [];

  constructor(private readonly terrain: WorldTerrain) {
    this.group.name = 'LivingEcosystem';
    this.spawnInitialEcosystem();
  }

  private pickValidPoint(
    rand: () => number,
    cx: number,
    cz: number,
    radius: number,
    minY = WATER_LEVEL + 0.6,
    maxY = 22,
  ): THREE.Vector3 {
    for (let attempt = 0; attempt < 30; attempt++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      const x = clamp(cx + Math.cos(a) * r, -WORLD_HALF + 25, WORLD_HALF - 25);
      const z = clamp(cz + Math.sin(a) * r, -WORLD_HALF + 25, WORLD_HALF - 25);
      const y = this.terrain.getHeight(x, z);
      if (y >= minY && y <= maxY && this.terrain.getSlope(x, z) < 0.35) {
        return new THREE.Vector3(x, y, z);
      }
    }
    const y = Math.max(this.terrain.getHeight(cx, cz), WATER_LEVEL + 0.8);
    return new THREE.Vector3(cx, y, cz);
  }

  private spawnAnimal(
    id: string,
    species: AnimalSpecies,
    displayName: string,
    pos: THREE.Vector3,
    variantSeed: number,
  ): void {
    const rig = buildAnimalRig(species, variantSeed);
    rig.root.position.copy(pos);
    this.group.add(rig.root);

    const initialState: AnimalState =
      species === 'eagle' ? 'SOARING' : species === 'boitata' || species === 'curupira' ? 'PATROLLING' : 'WANDERING';

    this.animals.push({
      id,
      species,
      displayName,
      rig,
      position: pos.clone(),
      home: new THREE.Vector2(pos.x, pos.z),
      target: new THREE.Vector2(pos.x, pos.z),
      yaw: (variantSeed * 1.7) % (Math.PI * 2),
      speed: 0,
      state: initialState,
      stateTimer: 2 + (variantSeed % 5),
      hunger: 20 + (variantSeed % 35),
      thirst: 15 + (variantSeed % 35),
      energy: 65 + (variantSeed % 30),
      animPhase: variantSeed * 0.9,
      lodAccum: 0,
    });
  }

  private spawnInitialEcosystem(): void {
    const rand = seededRandom(7731);

    // 1. Deer herd across Temperate Forest & Lakeside Meadow
    for (let i = 0; i < 8; i++) {
      const center = i < 4 ? { x: -34, z: 18 } : { x: 4, z: 42 };
      const pos = this.pickValidPoint(rand, center.x, center.z, 26);
      this.spawnAnimal(`deer_${i}`, 'deer', i % 2 === 0 ? 'Cervo Galheiro' : 'Corça', pos, i);
    }

    // 2. Wolves in deep Temperate Forest & Snowy Mountain foothills
    for (let i = 0; i < 4; i++) {
      const center = i < 2 ? { x: -58, z: 8 } : { x: -24, z: -58 };
      const pos = this.pickValidPoint(rand, center.x, center.z, 22, WATER_LEVEL + 1, 26);
      this.spawnAnimal(`wolf_${i}`, 'wolf', i < 2 ? 'Lobo da Floresta' : 'Lobo Alpino', pos, i);
    }

    // 3. Agile Foxes near meadow-forest border
    for (let i = 0; i < 4; i++) {
      const pos = this.pickValidPoint(rand, -14, 34, 28);
      this.spawnAnimal(`fox_${i}`, 'fox', 'Raposa Silvestre', pos, i);
    }

    // 4. Meadow Rabbits
    for (let i = 0; i < 6; i++) {
      const pos = this.pickValidPoint(rand, 22, 30, 24);
      this.spawnAnimal(`rabbit_${i}`, 'rabbit', 'Coelho do Campo', pos, i);
    }

    // 5. Soaring Mountain & Lake Eagles
    for (let i = 0; i < 3; i++) {
      const pos = new THREE.Vector3(-12 + i * 26, 25 + i * 4, -22 + i * 12);
      this.spawnAnimal(`eagle_${i}`, 'eagle', 'Águia Real', pos, i);
    }

    // 6. Brazilian Folklore — Boitatá (Nocturnal Fire Serpent of the Magical Woods & River)
    const boitataPos = new THREE.Vector3(44, this.terrain.getHeight(44, 6) + 1.2, 6);
    this.spawnAnimal('boitata_0', 'boitata', 'Boitatá (Espírito de Fogo)', boitataPos, 1);

    // 7. Brazilian Folklore — Curupira (Guardian of the Ancient Sanctuary in Magical Forest)
    const cx = this.terrain.stoneCircleCenter.x + 3.5;
    const cz = this.terrain.stoneCircleCenter.y + 3.5;
    const curupiraPos = new THREE.Vector3(cx, this.terrain.getHeight(cx, cz), cz);
    this.spawnAnimal('curupira_0', 'curupira', 'Curupira (Guardião da Mata)', curupiraPos, 2);
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerSprinting: boolean,
    nightFactor: number,
    weather: WeatherType,
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    const isStormy = weather === 'rain' || weather === 'storm';

    for (const a of this.animals) {
      const distToPlayer = a.position.distanceTo(playerPos);

      // Distance-based LOD optimization: distant animals run AI decision ticks less often
      const lodInterval = distToPlayer > 85 ? 0.32 : distToPlayer > 48 ? 0.12 : 0;
      a.lodAccum += clampedDt;
      const runAI = a.lodAccum >= lodInterval;
      const stepDt = runAI ? a.lodAccum : 0;
      if (runAI) a.lodAccum = 0;

      if (a.species === 'eagle') {
        this.updateEagle(a, clampedDt, elapsed);
        continue;
      }

      if (a.species === 'boitata') {
        this.updateBoitata(a, clampedDt, elapsed, nightFactor);
        continue;
      }

      if (a.species === 'curupira') {
        this.updateCurupira(a, clampedDt, elapsed, playerPos);
        continue;
      }

      if (runAI) {
        this.decideLandAnimalAI(a, stepDt, playerPos, playerSprinting, nightFactor, isStormy);
      }

      this.moveAndAnimateLandAnimal(a, clampedDt, elapsed);
    }
  }

  private decideLandAnimalAI(
    a: AnimalEntity,
    dt: number,
    playerPos: THREE.Vector3,
    playerSprinting: boolean,
    nightFactor: number,
    isStormy: boolean,
  ): void {
    a.stateTimer -= dt;
    a.hunger = clamp(a.hunger + dt * 0.7, 0, 100);
    a.thirst = clamp(a.thirst + dt * 0.65, 0, 100);
    a.energy = clamp(a.energy + (a.state === 'SLEEPING' ? dt * 4.5 : -dt * 0.35), 0, 100);

    const distPlayer = a.position.distanceTo(playerPos);
    const isPrey = a.species === 'deer' || a.species === 'rabbit' || a.species === 'fox';
    const isPredator = a.species === 'wolf';

    // 1. Immediate threat response for prey (wolves or fast-approaching players)
    if (isPrey) {
      let threatPos: THREE.Vector3 | null = null;
      const fleeRadius = a.species === 'rabbit' ? 11 : playerSprinting ? 18 : 9.5;
      if (distPlayer < fleeRadius) {
        threatPos = playerPos;
      } else {
        for (const other of this.animals) {
          if (other.species === 'wolf' && other.position.distanceTo(a.position) < 20) {
            threatPos = other.position;
            break;
          }
        }
      }

      if (threatPos) {
        a.state = 'FLEEING';
        a.stateTimer = 3.2;
        const away = new THREE.Vector2(a.position.x - threatPos.x, a.position.z - threatPos.z);
        if (away.lengthSq() < 0.01) away.set(1, 0);
        away.normalize().multiplyScalar(22);
        a.target.set(
          clamp(a.position.x + away.x, -WORLD_HALF + 22, WORLD_HALF - 22),
          clamp(a.position.z + away.y, -WORLD_HALF + 22, WORLD_HALF - 22),
        );
        return;
      }
    }

    // 2. Predator hunting AI for wolves
    if (isPredator && (a.hunger > 30 || nightFactor > 0.4)) {
      let closestPrey: AnimalEntity | null = null;
      let bestDist = 34;
      for (const other of this.animals) {
        if (other.species === 'deer' || other.species === 'rabbit') {
          const d = other.position.distanceTo(a.position);
          if (d < bestDist) {
            bestDist = d;
            closestPrey = other;
          }
        }
      }

      if (closestPrey) {
        a.preyTargetId = closestPrey.id;
        a.target.set(closestPrey.position.x, closestPrey.position.z);
        a.state = bestDist < 16 ? 'HUNTING' : 'STALKING';
        a.stateTimer = 2.5;
        if (bestDist < 2.2) {
          // Successful hunt refreshes hunger and sends prey fleeing away
          a.hunger = 5;
          a.state = 'IDLE';
          a.stateTimer = 5;
        }
        return;
      }
    }

    // 3. Routine transitions when timer expires
    if (a.stateTimer <= 0) {
      if (isStormy && isPrey && Math.random() < 0.6) {
        a.state = 'SHELTERING';
        a.stateTimer = 6;
        a.target.copy(a.home);
      } else if (nightFactor > 0.65 && isPrey && a.energy < 70) {
        a.state = 'SLEEPING';
        a.stateTimer = 9;
      } else if (a.thirst > 62) {
        // Walk toward shoreline of Crystal Lake to drink
        a.state = 'DRINKING';
        a.stateTimer = 7.5;
        const dirToLake = new THREE.Vector2(
          this.terrain.lakeCenter.x - a.position.x,
          this.terrain.lakeCenter.y - a.position.z,
        ).normalize();
        // Aim for shore rim (~27 units from lake center)
        a.target.set(
          this.terrain.lakeCenter.x - dirToLake.x * 28.5,
          this.terrain.lakeCenter.y - dirToLake.y * 23.5,
        );
      } else if (a.hunger > 45 && isPrey) {
        a.state = 'GRAZING';
        a.stateTimer = 4.5 + Math.random() * 4;
      } else if (Math.random() < 0.68) {
        a.state = 'WANDERING';
        a.stateTimer = 5 + Math.random() * 5;
        const ang = Math.random() * Math.PI * 2;
        const rad = 8 + Math.random() * 20;
        const tx = clamp(a.home.x + Math.cos(ang) * rad, -WORLD_HALF + 25, WORLD_HALF - 25);
        const tz = clamp(a.home.y + Math.sin(ang) * rad, -WORLD_HALF + 25, WORLD_HALF - 25);
        if (this.terrain.getHeight(tx, tz) > WATER_LEVEL + 0.5) {
          a.target.set(tx, tz);
        }
      } else {
        a.state = 'IDLE';
        a.stateTimer = 2.5 + Math.random() * 3.5;
      }
    }

    // Quench thirst upon reaching water edge
    if (a.state === 'DRINKING') {
      const distTarget = Math.hypot(a.target.x - a.position.x, a.target.y - a.position.z);
      if (distTarget < 2.2) {
        a.thirst = Math.max(0, a.thirst - dt * 28);
      }
    }
    if (a.state === 'GRAZING') {
      a.hunger = Math.max(0, a.hunger - dt * 14);
    }
  }

  private moveAndAnimateLandAnimal(a: AnimalEntity, dt: number, elapsed: number): void {
    const baseWalk = a.species === 'rabbit' ? 2.4 : a.species === 'fox' ? 3.2 : a.species === 'wolf' ? 3.4 : 2.8;
    const runMult = a.species === 'deer' ? 2.8 : a.species === 'wolf' ? 2.6 : 2.3;

    let desiredSpeed = 0;
    if (a.state === 'FLEEING' || a.state === 'HUNTING') desiredSpeed = baseWalk * runMult;
    else if (a.state === 'WANDERING' || a.state === 'SHELTERING') desiredSpeed = baseWalk;
    else if (a.state === 'STALKING') desiredSpeed = baseWalk * 0.72;
    else if (a.state === 'DRINKING') {
      const d = Math.hypot(a.target.x - a.position.x, a.target.y - a.position.z);
      desiredSpeed = d > 2.0 ? baseWalk : 0;
    }

    const dx = a.target.x - a.position.x;
    const dz = a.target.y - a.position.z;
    const dist = Math.hypot(dx, dz);

    if (desiredSpeed > 0 && dist > 0.75) {
      const nx = dx / dist;
      const nz = dz / dist;
      const targetYaw = Math.atan2(nx, nz);
      let diff = targetYaw - a.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      a.yaw += diff * Math.min(1, dt * 6.5);

      const nextX = a.position.x + Math.sin(a.yaw) * desiredSpeed * dt;
      const nextZ = a.position.z + Math.cos(a.yaw) * desiredSpeed * dt;
      const nextY = this.terrain.getHeight(nextX, nextZ);

      // Avoid wading into deep water
      if (nextY > WATER_LEVEL + 0.15) {
        a.position.x = nextX;
        a.position.z = nextZ;
        a.position.y = nextY;
        a.speed = desiredSpeed;
      } else {
        a.yaw += 1.4;
        a.speed = 0;
      }
    } else {
      a.speed *= 0.85;
      a.position.y = this.terrain.getHeight(a.position.x, a.position.z);
    }

    a.rig.root.position.copy(a.position);
    a.rig.root.rotation.y = a.yaw;

    // Smooth procedural gait & behavioral poses
    const isMoving = a.speed > 0.35;
    a.animPhase += dt * (isMoving ? a.speed * 2.1 : 2.0);
    const s = Math.sin(a.animPhase);
    const c = Math.cos(a.animPhase);

    if (a.state === 'SLEEPING') {
      a.rig.body.position.y = a.species === 'deer' ? 0.55 : a.species === 'rabbit' ? 0.16 : 0.38;
      for (const leg of a.rig.legs) leg.rotation.x = 1.25;
      if (a.rig.neck) a.rig.neck.rotation.x = 0.55;
      return;
    }

    const baseBodyY = a.species === 'deer' ? 1.05 : a.species === 'rabbit' ? 0.24 : a.species === 'fox' ? 0.49 : 0.69;
    const hopOffset = a.species === 'rabbit' && isMoving ? Math.abs(s) * 0.26 : isMoving ? Math.abs(c) * 0.06 : 0;
    a.rig.body.position.y = baseBodyY + hopOffset;

    if (isMoving) {
      const legAmp = a.state === 'FLEEING' || a.state === 'HUNTING' ? 0.72 : 0.42;
      if (a.rig.legs.length === 4) {
        if (a.species === 'rabbit') {
          a.rig.legs[0].rotation.x = s * legAmp;
          a.rig.legs[1].rotation.x = s * legAmp;
          a.rig.legs[2].rotation.x = -s * legAmp;
          a.rig.legs[3].rotation.x = -s * legAmp;
        } else {
          a.rig.legs[0].rotation.x = s * legAmp;
          a.rig.legs[1].rotation.x = -s * legAmp;
          a.rig.legs[2].rotation.x = -s * legAmp;
          a.rig.legs[3].rotation.x = s * legAmp;
        }
      }
      if (a.rig.neck) a.rig.neck.rotation.x = a.state === 'STALKING' ? 0.35 : 0.05 * s;
      if (a.rig.tail) a.rig.tail.rotation.y = Math.sin(elapsed * 7 + a.animPhase) * 0.25;
    } else {
      for (const leg of a.rig.legs) leg.rotation.x *= 0.85;
      if (a.rig.neck) {
        const lowerHead = a.state === 'GRAZING' || a.state === 'DRINKING';
        const targetNeck = lowerHead ? 0.95 + Math.sin(elapsed * 3.5) * 0.08 : Math.sin(elapsed * 1.1) * 0.06;
        a.rig.neck.rotation.x += (targetNeck - a.rig.neck.rotation.x) * Math.min(1, dt * 4);
      }
    }
  }

  private updateEagle(a: AnimalEntity, dt: number, elapsed: number): void {
    a.animPhase += dt * 0.32;
    const radius = 34;
    const x = a.home.x + Math.cos(a.animPhase) * radius;
    const z = a.home.y + Math.sin(a.animPhase) * (radius * 0.75);
    const groundY = this.terrain.getHeight(x, z);
    const y = Math.max(groundY + 14, 24 + Math.sin(elapsed * 0.6 + a.home.x) * 4.5);

    const dx = x - a.position.x;
    const dz = z - a.position.z;
    a.position.set(x, y, z);
    a.yaw = Math.atan2(dx, dz);

    a.rig.root.position.copy(a.position);
    a.rig.root.rotation.set(0, a.yaw, 0.24); // Graceful banking turn

    if (a.rig.wings && a.rig.wings.length === 2) {
      // Alternate slow thermal glide with occasional powerful wing flaps
      const flapCycle = Math.sin(elapsed * 0.5 + a.home.x) > 0.3 ? Math.sin(elapsed * 7.5) * 0.55 : 0.08;
      a.rig.wings[0].rotation.z = flapCycle;
      a.rig.wings[1].rotation.z = -flapCycle;
    }
  }

  /** Boitatá glides gracefully through the Magical Forest & riverbanks, glowing radiantly at dusk/night */
  private updateBoitata(a: AnimalEntity, dt: number, elapsed: number, nightFactor: number): void {
    a.animPhase += dt * 0.24;
    const x = 44 + Math.cos(a.animPhase) * 24 + Math.sin(a.animPhase * 2.1) * 8;
    const z = 10 + Math.sin(a.animPhase * 1.15) * 26;
    const groundY = Math.max(this.terrain.getHeight(x, z), WATER_LEVEL);
    const y = groundY + 1.3 + Math.sin(elapsed * 2.1) * 0.45;

    const dx = x - a.position.x;
    const dz = z - a.position.z;
    a.position.set(x, y, z);
    a.yaw = Math.atan2(dx, dz);

    // Shimmer vividly at twilight/night; stay faintly ethereal during bright midday
    const presence = 0.28 + nightFactor * 0.72;
    a.rig.root.visible = true;
    a.rig.root.position.copy(a.position);
    a.rig.root.rotation.y = a.yaw;
    if (a.rig.glowLight) {
      a.rig.glowLight.intensity = 0.7 + nightFactor * 3.8;
    }

    if (a.rig.segments) {
      for (let i = 0; i < a.rig.segments.length; i++) {
        const seg = a.rig.segments[i];
        seg.position.x = Math.sin(elapsed * 4.2 - i * 0.55) * (0.28 + i * 0.03);
        seg.position.y = 0.8 + Math.cos(elapsed * 3.1 - i * 0.45) * 0.22;
        seg.scale.setScalar(0.85 + presence * 0.22);
      }
    }
  }

  /** Curupira patrols the ancient stone circle in the Magical Forest and faces visiting players */
  private updateCurupira(a: AnimalEntity, dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    const cx = this.terrain.stoneCircleCenter.x;
    const cz = this.terrain.stoneCircleCenter.y;
    const distPlayer = a.position.distanceTo(playerPos);

    if (distPlayer < 12) {
      // Turn calmly to watch the visitor
      const targetYaw = Math.atan2(playerPos.x - a.position.x, playerPos.z - a.position.z);
      a.yaw += (targetYaw - a.yaw) * Math.min(1, dt * 4);
      a.rig.body.position.y = Math.sin(elapsed * 2.5) * 0.05;
      for (const leg of a.rig.legs) leg.rotation.x *= 0.85;
    } else {
      a.animPhase += dt * 0.42;
      const x = cx + Math.cos(a.animPhase) * 4.5;
      const z = cz + Math.sin(a.animPhase) * 4.5;
      const y = this.terrain.getHeight(x, z);
      a.yaw = Math.atan2(x - a.position.x, z - a.position.z);
      a.position.set(x, y, z);
      const s = Math.sin(elapsed * 6);
      if (a.rig.legs.length >= 2) {
        a.rig.legs[0].rotation.x = s * 0.45;
        a.rig.legs[1].rotation.x = -s * 0.45;
      }
    }

    a.rig.root.position.copy(a.position);
    a.rig.root.rotation.y = a.yaw;
  }
}
