import * as THREE from 'three';
import { WeatherType } from '@shared/protocol';
import { AssetKey, AssetLibrary } from '../core/AssetLibrary';
import { clamp, seededRandom } from '../core/Noise';
import { MountRideAdapter } from '../player/PlayerController';
import { WATER_LEVEL, WORLD_HALF, WorldTerrain } from '../world/WorldTerrain';

export type AnimalSpecies = 'stag' | 'deer' | 'wolf' | 'fox' | 'horse' | 'cow';

export type AnimalState =
  | 'IDLE'
  | 'GRAZING'
  | 'DRINKING'
  | 'WANDERING'
  | 'RESTING'
  | 'FLEEING'
  | 'STALKING'
  | 'HUNTING'
  | 'SHELTERING'
  | 'RIDDEN';

export interface AnimalEntity {
  id: string;
  species: AnimalSpecies;
  displayName: string;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  activeAction: THREE.AnimationAction | null;
  activeClip: string;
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
  lodAccum: number;
  // Mount & Livestock metadata
  tamed?: boolean;
  tameProgress?: number;
  stamina?: number;
  maxStamina?: number;
  milkReady?: boolean;
  milkTimer?: number;
}

const SPECIES_ASSET: Record<AnimalSpecies, AssetKey> = {
  stag: 'animal_stag',
  deer: 'animal_deer',
  wolf: 'animal_wolf',
  fox: 'animal_fox',
  horse: 'animal_horse',
  cow: 'animal_cow',
};

/**
 * Autonomous Rigged Wildlife, Tameable Horse Mount & Farm Livestock Manager:
 * - Every animal is a real anatomically modeled, skeletally rigged glTF 2.0 SkinnedMesh
 *   with THREE.AnimationMixer smooth crossFadeTo blending across species-specific clips.
 * - Zero primitive geometric shapes.
 * - Drives predator-prey loops (wolves hunt deer), drinking at the river, storm sheltering,
 *   tameable/rideable horseback riding with mount stamina, and milkable farm cattle.
 */
export class EcosystemManager {
  public readonly group = new THREE.Group();
  public readonly animals: AnimalEntity[] = [];

  constructor(
    private readonly terrain: WorldTerrain,
    private readonly assets: AssetLibrary,
  ) {
    this.group.name = 'RiggedLivingEcosystem';
    this.spawnInitialWildlife();
  }

  private resolveClip(actions: Map<string, THREE.AnimationAction>, names: string[]): THREE.AnimationAction | null {
    for (const cand of names) {
      const lower = cand.toLowerCase();
      for (const [k, act] of actions.entries()) {
        if (k === lower || k.endsWith('|' + lower)) return act;
      }
      for (const [k, act] of actions.entries()) {
        if (k.includes(lower)) return act;
      }
    }
    return actions.values().next().value ?? null;
  }

  private playAnim(a: AnimalEntity, semantic: string, timeScale = 1, fade = 0.25): void {
    if (a.activeClip === semantic) {
      if (a.activeAction) a.activeAction.timeScale = timeScale;
      return;
    }
    const map: Record<string, string[]> = {
      idle: ['Idle', 'Idle_2'],
      rest: ['Idle_Headlow', 'Idle_2_HeadLow', 'Idle_2', 'Idle'],
      eat: ['Eating', 'Idle_Headlow', 'Idle_2_HeadLow'],
      walk: ['Walk'],
      gallop: ['Gallop', 'Walk'],
      jump: ['Gallop_Jump', 'Jump_toIdle', 'Gallop'],
      attack: ['Attack', 'Attack_Headbutt', 'Gallop'],
    };
    const next = this.resolveClip(a.actions, map[semantic] ?? ['Idle']);
    if (!next) return;
    next.reset();
    next.timeScale = timeScale;
    next.play();
    if (a.activeAction && a.activeAction !== next) {
      a.activeAction.crossFadeTo(next, fade, true);
    }
    a.activeAction = next;
    a.activeClip = semantic;
  }

  private pickValidPoint(rand: () => number, cx: number, cz: number, radius: number): THREE.Vector3 {
    for (let i = 0; i < 28; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      const x = clamp(cx + Math.cos(a) * r, -WORLD_HALF + 20, WORLD_HALF - 20);
      const z = clamp(cz + Math.sin(a) * r, -WORLD_HALF + 20, WORLD_HALF - 20);
      const y = this.terrain.getHeight(x, z);
      if (y > WATER_LEVEL + 0.8 && y < 18 && this.terrain.getSlope(x, z) < 0.3) {
        return new THREE.Vector3(x, y, z);
      }
    }
    return new THREE.Vector3(cx, Math.max(this.terrain.getHeight(cx, cz), WATER_LEVEL + 1), cz);
  }

  private spawnAnimal(
    id: string,
    species: AnimalSpecies,
    displayName: string,
    pos: THREE.Vector3,
    extra?: Partial<AnimalEntity>,
  ): AnimalEntity {
    const inst = this.assets.instantiate(SPECIES_ASSET[species]);
    inst.root.position.copy(pos);
    const shadowRad = species === 'horse' || species === 'cow' ? 1.15 : species === 'stag' || species === 'deer' ? 0.92 : 0.68;
    inst.root.add(this.assets.createContactShadow(shadowRad));
    this.group.add(inst.root);

    const mixer = new THREE.AnimationMixer(inst.root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of inst.animations) {
      actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
    }

    const entity: AnimalEntity = {
      id,
      species,
      displayName,
      root: inst.root,
      mixer,
      actions,
      activeAction: null,
      activeClip: '',
      position: pos.clone(),
      home: new THREE.Vector2(pos.x, pos.z),
      target: new THREE.Vector2(pos.x, pos.z),
      yaw: Math.random() * Math.PI * 2,
      speed: 0,
      state: 'WANDERING',
      stateTimer: 2 + Math.random() * 4,
      hunger: 25 + Math.random() * 35,
      thirst: 20 + Math.random() * 35,
      energy: 75 + Math.random() * 20,
      lodAccum: 0,
      ...extra,
    };

    this.playAnim(entity, 'idle', 1, 0);
    this.animals.push(entity);
    return entity;
  }

  private spawnInitialWildlife(): void {
    const rand = seededRandom(9012);

    // 1. Hero Stag & Deer herd grazing on dry grassy glade across the crystal river
    this.spawnAnimal('stag_0', 'stag', 'Cervo Galheiro', new THREE.Vector3(6.5, this.terrain.getHeight(6.5, -24), -24));
    this.spawnAnimal('deer_0', 'deer', 'Corça da Mata', new THREE.Vector3(10.5, this.terrain.getHeight(10.5, -25.5), -25.5));
    for (let i = 1; i < 4; i++) {
      const p = this.pickValidPoint(rand, -30, 8, 22);
      this.spawnAnimal(`deer_${i}`, i === 1 ? 'stag' : 'deer', i === 1 ? 'Cervo Galheiro' : 'Corça', p);
    }

    // 2. Pack of Rigged Wolves prowling the western pine glade & Deep Forest
    this.spawnAnimal('wolf_0', 'wolf', 'Lobo Cinzento', new THREE.Vector3(-28, this.terrain.getHeight(-28, -14), -14));
    for (let i = 1; i < 3; i++) {
      const p = this.pickValidPoint(rand, -40, -10, 20);
      this.spawnAnimal(`wolf_${i}`, 'wolf', 'Lobo da Floresta', p);
    }

    // 3. Agile Foxes near forest edge
    for (let i = 0; i < 2; i++) {
      const p = this.pickValidPoint(rand, 22, -26, 18);
      this.spawnAnimal(`fox_${i}`, 'fox', 'Raposa Silvestre', p);
    }

    // 4. Wild & Tameable Horse Mount right near the scenic clearing meadow!
    const hx = 17.5;
    const hz = 14.5;
    this.spawnAnimal('horse_0', 'horse', 'Cavalo Selvagem (Montaria)', new THREE.Vector3(hx, this.terrain.getHeight(hx, hz), hz), {
      tamed: false,
      tameProgress: 0,
      stamina: 100,
      maxStamina: 100,
    });

    // 5. Village Pasture Dairy Cows beside the cottage fence
    const cx1 = -19.5;
    const cz1 = 5.5;
    this.spawnAnimal('cow_0', 'cow', 'Vaca Leiteira', new THREE.Vector3(cx1, this.terrain.getHeight(cx1, cz1), cz1), {
      tamed: true,
      milkReady: true,
      milkTimer: 0,
    });
    const cx2 = -22.2;
    const cz2 = 9.0;
    this.spawnAnimal('cow_1', 'cow', 'Vaca Leiteira', new THREE.Vector3(cx2, this.terrain.getHeight(cx2, cz2), cz2), {
      tamed: true,
      milkReady: true,
      milkTimer: 0,
    });
  }

  public findNearestInteractableAnimal(playerPos: THREE.Vector3, maxDist = 4.2): AnimalEntity | null {
    let best: AnimalEntity | null = null;
    let bestDist = maxDist;
    for (const a of this.animals) {
      if (a.species !== 'horse' && a.species !== 'cow') continue;
      if (a.state === 'RIDDEN') continue;
      const d = a.position.distanceTo(playerPos);
      if (d < bestDist) {
        bestDist = d;
        best = a;
      }
    }
    return best;
  }

  public createRideAdapter(horse: AnimalEntity): MountRideAdapter {
    horse.state = 'RIDDEN';
    return {
      displayName: horse.displayName,
      get stamina() {
        return horse.stamina ?? 100;
      },
      set stamina(v: number) {
        horse.stamina = v;
      },
      maxStamina: horse.maxStamina ?? 100,
      getPosition: () => horse.position.clone(),
      setPose: (pos: THREE.Vector3, yaw: number, speed: number, jumping: boolean) => {
        horse.position.copy(pos);
        horse.yaw = yaw;
        horse.speed = speed;
        horse.root.position.copy(pos);
        horse.root.rotation.y = yaw;
        if (jumping) this.playAnim(horse, 'jump', 1.0, 0.12);
        else if (speed > 6.5) this.playAnim(horse, 'gallop', Math.max(0.95, speed / 9.5), 0.18);
        else if (speed > 0.4) this.playAnim(horse, 'walk', Math.max(0.8, speed / 4.2), 0.18);
        else this.playAnim(horse, 'idle', 1.0, 0.22);
      },
    };
  }

  public releaseHorse(horseId = 'horse_0'): void {
    const h = this.animals.find((a) => a.id === horseId);
    if (h) {
      h.state = 'IDLE';
      h.stateTimer = 4;
      h.home.set(h.position.x, h.position.z);
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerSprinting: boolean,
    nightFactor: number,
    weather: WeatherType,
    isWinter: boolean,
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    const isStormy = weather === 'rain' || weather === 'storm';

    for (const a of this.animals) {
      // Milk production timer for pasture cows
      if (a.species === 'cow' && !a.milkReady) {
        a.milkTimer = (a.milkTimer ?? 0) - clampedDt;
        if (a.milkTimer <= 0) a.milkReady = true;
      }

      if (a.state === 'RIDDEN') {
        a.mixer.update(clampedDt);
        continue;
      }

      const distPlayer = a.position.distanceTo(playerPos);
      const lodInterval = distPlayer > 75 ? 0.35 : distPlayer > 42 ? 0.14 : 0;
      a.lodAccum += clampedDt;
      const runAI = a.lodAccum >= lodInterval;
      const stepDt = runAI ? a.lodAccum : 0;
      if (runAI) a.lodAccum = 0;

      if (runAI) {
        this.decideAI(a, stepDt, playerPos, playerSprinting, nightFactor, isStormy, isWinter);
      }
      this.stepLocomotion(a, clampedDt);
      a.mixer.update(clampedDt);
    }
  }

  private decideAI(
    a: AnimalEntity,
    dt: number,
    playerPos: THREE.Vector3,
    playerSprinting: boolean,
    nightFactor: number,
    isStormy: boolean,
    isWinter: boolean,
  ): void {
    a.stateTimer -= dt;
    a.hunger = clamp(a.hunger + dt * (isWinter ? 0.95 : 0.65), 0, 100);
    a.thirst = clamp(a.thirst + dt * 0.6, 0, 100);
    a.energy = clamp(a.energy + (a.state === 'RESTING' ? dt * 4.5 : -dt * 0.3), 0, 100);

    const distPlayer = a.position.distanceTo(playerPos);
    const isWildPrey = a.species === 'stag' || a.species === 'deer' || a.species === 'fox';
    const isPredator = a.species === 'wolf';

    // 1. Wild prey flees from approaching wolves or sprinting player
    if (isWildPrey) {
      let threat: THREE.Vector3 | null = null;
      const fleeRadius = playerSprinting ? 17 : 8.5;
      if (distPlayer < fleeRadius) {
        threat = playerPos;
      } else {
        for (const other of this.animals) {
          if (other.species === 'wolf' && other.position.distanceTo(a.position) < 20) {
            threat = other.position;
            break;
          }
        }
      }
      if (threat) {
        a.state = 'FLEEING';
        a.stateTimer = 3.4;
        const away = new THREE.Vector2(a.position.x - threat.x, a.position.z - threat.z);
        if (away.lengthSq() < 0.01) away.set(1, 0);
        away.normalize().multiplyScalar(22);
        a.target.set(
          clamp(a.position.x + away.x, -WORLD_HALF + 20, WORLD_HALF - 20),
          clamp(a.position.z + away.y, -WORLD_HALF + 20, WORLD_HALF - 20),
        );
        return;
      }
    }

    // 2. Wolves stalk & hunt nearby deer/stags (more active at dusk/night or winter)
    if (isPredator && (a.hunger > 28 || nightFactor > 0.35 || isWinter)) {
      let prey: AnimalEntity | null = null;
      let bestDist = 34;
      for (const other of this.animals) {
        if (other.species === 'deer' || other.species === 'stag') {
          const d = other.position.distanceTo(a.position);
          if (d < bestDist) {
            bestDist = d;
            prey = other;
          }
        }
      }
      if (prey) {
        a.target.set(prey.position.x, prey.position.z);
        a.state = bestDist < 15 ? 'HUNTING' : 'STALKING';
        a.stateTimer = 2.6;
        if (bestDist < 2.6) {
          a.hunger = 5;
          a.state = 'GRAZING';
          a.stateTimer = 5;
        }
        return;
      }
    }

    // 3. Routine state transitions
    if (a.stateTimer <= 0) {
      if (isStormy && isWildPrey && Math.random() < 0.55) {
        a.state = 'SHELTERING';
        a.stateTimer = 6;
        a.target.copy(a.home);
      } else if (nightFactor > 0.65 && !isPredator && a.energy < 70) {
        a.state = 'RESTING';
        a.stateTimer = 8;
      } else if (a.thirst > 60 && a.species !== 'cow') {
        a.state = 'DRINKING';
        a.stateTimer = 7.5;
        // Walk toward nearby crystal riverbank
        const rx = clamp(a.position.x, -45, 45);
        const rz = this.terrain.getRiverCenterZ(rx) + (a.position.z > this.terrain.getRiverCenterZ(rx) ? 6.5 : -6.5);
        a.target.set(rx, rz);
      } else if (a.hunger > 42 && !isPredator) {
        a.state = 'GRAZING';
        a.stateTimer = 4.5 + Math.random() * 4;
      } else if (Math.random() < 0.65) {
        a.state = 'WANDERING';
        a.stateTimer = 5 + Math.random() * 5;
        const roam = a.species === 'cow' ? 6.5 : a.species === 'horse' ? 11 : 18;
        const ang = Math.random() * Math.PI * 2;
        const rad = 4 + Math.random() * roam;
        const tx = clamp(a.home.x + Math.cos(ang) * rad, -WORLD_HALF + 22, WORLD_HALF - 22);
        const tz = clamp(a.home.y + Math.sin(ang) * rad, -WORLD_HALF + 22, WORLD_HALF - 22);
        if (this.terrain.getHeight(tx, tz) > WATER_LEVEL + 0.6) {
          a.target.set(tx, tz);
        }
      } else {
        a.state = 'IDLE';
        a.stateTimer = 3 + Math.random() * 3.5;
      }
    }

    if (a.state === 'DRINKING' && Math.hypot(a.target.x - a.position.x, a.target.y - a.position.z) < 2.6) {
      a.thirst = Math.max(0, a.thirst - dt * 28);
    }
    if (a.state === 'GRAZING') {
      a.hunger = Math.max(0, a.hunger - dt * 14);
    }
  }

  private stepLocomotion(a: AnimalEntity, dt: number): void {
    const walkSpd = a.species === 'cow' ? 1.8 : a.species === 'fox' ? 2.8 : a.species === 'wolf' ? 3.2 : 2.6;
    const gallopSpd = a.species === 'stag' || a.species === 'deer' ? 8.4 : a.species === 'wolf' ? 8.2 : 6.8;

    let desiredSpd = 0;
    if (a.state === 'FLEEING' || a.state === 'HUNTING') desiredSpd = gallopSpd;
    else if (a.state === 'WANDERING' || a.state === 'SHELTERING') desiredSpd = walkSpd;
    else if (a.state === 'STALKING') desiredSpd = walkSpd * 0.75;
    else if (a.state === 'DRINKING') {
      desiredSpd = Math.hypot(a.target.x - a.position.x, a.target.y - a.position.z) > 2.4 ? walkSpd : 0;
    }

    const dx = a.target.x - a.position.x;
    const dz = a.target.y - a.position.z;
    const dist = Math.hypot(dx, dz);

    if (desiredSpd > 0 && dist > 0.9) {
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - a.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      a.yaw += diff * Math.min(1, dt * 6.0);

      a.speed += (desiredSpd - a.speed) * Math.min(1, dt * 7);
      const nextX = a.position.x + Math.sin(a.yaw) * a.speed * dt;
      const nextZ = a.position.z + Math.cos(a.yaw) * a.speed * dt;
      const nextY = this.terrain.getHeight(nextX, nextZ);

      if (nextY > WATER_LEVEL + 0.15) {
        a.position.set(nextX, nextY, nextZ);
      } else {
        a.yaw += 1.4;
        a.speed *= 0.3;
      }
    } else {
      a.speed *= 0.84;
      a.position.y = this.terrain.getHeight(a.position.x, a.position.z);
    }

    a.root.position.copy(a.position);
    a.root.rotation.y = a.yaw;

    // Grounded slope pitch alignment so quadruped hooves rest on rolling hills
    const n = this.terrain.getNormal(a.position.x, a.position.z);
    const fwd = new THREE.Vector3(Math.sin(a.yaw), 0, Math.cos(a.yaw));
    const targetPitch = clamp(-n.dot(fwd) * 0.55, -0.3, 0.3);
    a.root.rotation.x += (targetPitch - a.root.rotation.x) * Math.min(1, dt * 8);

    // Choose smooth crossfaded skeletal clip matching locomotion velocity
    if (a.speed > walkSpd * 1.45) {
      this.playAnim(a, 'gallop', clamp(a.speed / 7.5, 0.85, 1.35));
    } else if (a.speed > 0.35) {
      this.playAnim(a, 'walk', clamp(a.speed / 2.6, 0.75, 1.25));
    } else if (a.state === 'GRAZING' || a.state === 'DRINKING') {
      this.playAnim(a, 'eat', 1.0);
    } else if (a.state === 'RESTING') {
      this.playAnim(a, 'rest', 0.85);
    } else {
      this.playAnim(a, 'idle', 1.0);
    }
  }
}
