import * as THREE from 'three';
import { DEFAULT_APPEARANCE, ResourceId, RESOURCE_CATALOG } from '@shared/protocol';
import { AssetKey, AssetLibrary } from '../core/AssetLibrary';
import { seededRandom } from '../core/Noise';
import { CharacterMesh } from '../player/CharacterMesh';
import { WATER_LEVEL, WORLD_HALF, WorldTerrain } from '../world/WorldTerrain';

export interface ResourceNode {
  id: string;
  resource: ResourceId;
  label: string;
  yieldAmount: number;
  position: THREE.Vector3;
  mesh: THREE.Group;
  depleted: boolean;
  regrowTimer: number;
  shakeTimer: number;
  baseScale: number;
}

export interface SettlementNPC {
  id: string;
  name: string;
  role: 'merchant' | 'carpenter' | 'ranger';
  title: string;
  character: CharacterMesh;
  position: THREE.Vector3;
  yaw: number;
  waypoints: Array<{ x: number; z: number; pause: number }>;
  wpIdx: number;
  pauseTimer: number;
  greeted: boolean;
  dialogues: string[];
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

/**
 * Manages real glTF 2.0 harvestable forest resources (trees, granite rocks, berry bushes,
 * ferns/herbs, red-cap mushrooms) AND Autonomous Living Settlement NPCs with daily schedules,
 * rigged skeletal animations (Idle, Walk, Wave), and dialogue/merchant interactions.
 */
export class ResourceManager {
  public readonly group = new THREE.Group();
  public readonly nodes: ResourceNode[] = [];
  public readonly npcs: SettlementNPC[] = [];

  private readonly particles: BurstParticle[] = [];

  constructor(
    private readonly terrain: WorldTerrain,
    private readonly assets: AssetLibrary,
  ) {
    this.group.name = 'ResourcesAndSettlementNPCs';
    this.spawnResourceNodes();
    this.spawnLivingSettlementNPCs();
  }

  public getMerchantPosition(): THREE.Vector3 {
    const m = this.npcs.find((n) => n.role === 'merchant');
    return m ? m.position : new THREE.Vector3(12, 2.3, 6);
  }

  private createNodeMesh(resource: ResourceId): THREE.Group {
    const keyMap: Record<string, AssetKey> = {
      wood: 'nat_tree_5',
      stone: 'nat_rock_1',
      iron_ore: 'nat_rock_2',
      berries: 'nat_bush_flowers',
      herbs: 'nat_fern_1',
      mushrooms: 'nat_mushroom_red',
    };
    const key = keyMap[resource] ?? 'nat_rock_1';
    const inst = this.assets.instantiate(key);
    if (resource === 'wood') inst.root.scale.setScalar(0.55);
    else if (resource === 'stone') inst.root.scale.setScalar(0.75);
    else if (resource === 'iron_ore') {
      inst.root.scale.setScalar(0.8);
      inst.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
          const mat = o.material.clone();
          mat.color.multiply(new THREE.Color('#9cb0c9'));
          mat.metalness = 0.45;
          o.material = mat;
        }
      });
    } else if (resource === 'mushrooms') {
      inst.root.scale.setScalar(1.4);
    }
    inst.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const isLeaf = mats.some((m) => m instanceof THREE.MeshStandardMaterial && m.alphaTest > 0);
        if (isLeaf || resource === 'berries' || resource === 'herbs' || resource === 'mushrooms') {
          o.castShadow = false;
        }
      }
    });
    return inst.root;
  }

  private spawnResourceNodes(): void {
    const rand = seededRandom(8129);
    let idx = 0;

    const trySpawn = (
      resource: ResourceId,
      cx: number,
      cz: number,
      radius: number,
      count: number,
      yieldAmount: number,
    ) => {
      let placed = 0;
      for (let attempt = 0; attempt < count * 14 && placed < count; attempt++) {
        const a = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * radius;
        const x = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, cx + Math.cos(a) * r));
        const z = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, cz + Math.sin(a) * r));
        const y = this.terrain.getHeight(x, z);
        if (y < WATER_LEVEL + 0.7 || y > 20) continue;
        if (this.terrain.getSlope(x, z) > 0.3) continue;
        if (this.terrain.getPathFactor(x, z) > 0.14) continue;
        if (Math.hypot(x - this.terrain.spawnPoint.x, z - this.terrain.spawnPoint.y) < 5.5) continue;
        if (Math.hypot(x - this.terrain.cottageCenter.x, z - this.terrain.cottageCenter.y) < 7.5) continue;

        const mesh = this.createNodeMesh(resource);
        const scale = 0.9 + rand() * 0.28;
        mesh.position.set(x, y - 0.06, z);
        mesh.rotation.y = rand() * Math.PI * 2;
        mesh.scale.multiplyScalar(scale);
        this.group.add(mesh);

        const catalog = RESOURCE_CATALOG[resource];
        this.nodes.push({
          id: `node_${resource}_${idx++}`,
          resource,
          label: catalog.name,
          yieldAmount,
          position: new THREE.Vector3(x, y, z),
          mesh,
          depleted: false,
          regrowTimer: 0,
          shakeTimer: 0,
          baseScale: mesh.scale.x,
        });
        placed++;
      }
    };

    trySpawn('wood', 18, 22, 32, 8, 2);
    trySpawn('wood', -24, -18, 34, 6, 2);
    trySpawn('stone', 14, 6, 28, 7, 2);
    trySpawn('iron_ore', -22, -34, 28, 6, 1);
    trySpawn('berries', 12, 20, 26, 6, 2);
    trySpawn('herbs', -2, 24, 26, 5, 2);
    trySpawn('mushrooms', -24, 6, 26, 5, 2);
  }

  /** Creates 3 autonomous rigged villagers with daily patrol routes & living interactions */
  private spawnLivingSettlementNPCs(): void {
    const defs: Array<{
      id: string;
      name: string;
      title: string;
      role: SettlementNPC['role'];
      asset: AssetKey;
      waypoints: Array<{ x: number; z: number; pause: number }>;
      dialogues: string[];
    }> = [
      {
        id: 'npc_bento',
        name: 'Bento',
        title: 'Mercador da Vila',
        role: 'merchant',
        asset: 'char_merchant',
        waypoints: [
          { x: 10.5, z: 6.2, pause: 8 },
          { x: 4.5, z: 11.5, pause: 5 },
          { x: 4.0, z: -1.5, pause: 4 },
          { x: 10.5, z: 6.2, pause: 7 },
        ],
        dialogues: [
          'Bom dia, viajante! Compro colheitas frescas, leite e minérios por ótimo ouro.',
          'A ponte de pedra sobre o Rio Esmeralda ficou maravilhosa nesta estação!',
        ],
      },
      {
        id: 'npc_clara',
        name: 'Clara',
        title: 'Carpinteira & Artesã',
        role: 'carpenter',
        asset: 'char_medieval_f',
        waypoints: [
          { x: -4.2, z: 9.2, pause: 7 },
          { x: -2.0, z: 13.5, pause: 5 },
          { x: -7.5, z: 12.0, pause: 6 },
        ],
        dialogues: [
          'Se quiser erguer sua própria casa, aperte [Casa / B] — você pode encaixar paredes, telhados, lareira e até mover peças depois!',
          'A fogueira do pátio é ótima para preparar ensopados quentes quando a noite cai.',
        ],
      },
      {
        id: 'npc_aldric',
        name: 'Aldric',
        title: 'Guarda Florestal',
        role: 'ranger',
        asset: 'char_adventurer_m',
        waypoints: [
          { x: 4.0, z: -19.0, pause: 6 },
          { x: 4.0, z: -9.5, pause: 4 },
          { x: 3.5, z: 2.5, pause: 5 },
          { x: -6.5, z: -24.0, pause: 7 },
        ],
        dialogues: [
          'Os cervos costumam descer ao Rio Esmeralda para beber água ao entardecer. Cuidado com os lobos no Bosque Antigo!',
          'Vi um cavalo selvagem pastando na clareira leste — aproxime-se com calma para domá-lo!',
        ],
      },
    ];

    for (const d of defs) {
      const char = new CharacterMesh(this.assets, { ...DEFAULT_APPEARANCE, name: d.name }, d.asset);
      const start = d.waypoints[0];
      const sy = this.terrain.getWalkableHeight(start.x, start.z);
      const pos = new THREE.Vector3(start.x, sy, start.z);
      char.root.position.copy(pos);
      this.group.add(char.root);

      this.npcs.push({
        id: d.id,
        name: d.name,
        title: d.title,
        role: d.role,
        character: char,
        position: pos,
        yaw: 0,
        waypoints: d.waypoints,
        wpIdx: 0,
        pauseTimer: start.pause,
        greeted: false,
        dialogues: d.dialogues,
      });
    }
  }

  public findNearestNPC(playerPos: THREE.Vector3, maxDist = 4.2): SettlementNPC | null {
    let best: SettlementNPC | null = null;
    let bestDist = maxDist;
    for (const n of this.npcs) {
      const d = n.position.distanceTo(playerPos);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  public findNearestHarvestable(playerPos: THREE.Vector3, maxDist = 4.2): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestDist = maxDist;
    for (const n of this.nodes) {
      if (n.depleted) continue;
      const d = n.position.distanceTo(playerPos);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  public harvestNode(node: ResourceNode, bonusMultiplier = 1): { resource: ResourceId; amount: number } | null {
    if (node.depleted) return null;
    node.depleted = true;
    node.regrowTimer = 42;
    node.shakeTimer = 0.35;
    this.spawnHarvestBurst(node.position, node.resource);
    return {
      resource: node.resource,
      amount: Math.max(1, Math.round(node.yieldAmount * bonusMultiplier)),
    };
  }

  public setNodeDepletedRemote(nodeId: string, depleted: boolean): void {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    node.depleted = depleted;
    node.regrowTimer = depleted ? 42 : 0;
    node.mesh.visible = !depleted;
    if (!depleted) node.mesh.scale.setScalar(node.baseScale);
  }

  private spawnHarvestBurst(pos: THREE.Vector3, resource: ResourceId): void {
    const colorMap: Partial<Record<ResourceId, string>> = {
      wood: '#a87a4e',
      stone: '#9aa0a6',
      iron_ore: '#c5925b',
      berries: '#714ce0',
      herbs: '#52c268',
      mushrooms: '#d94841',
    };
    const mat = new THREE.MeshStandardMaterial({ color: colorMap[resource] ?? '#d8b46c', roughness: 0.5 });
    const geo = new THREE.IcosahedronGeometry(0.1, 0);

    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos.x, pos.y + 0.7, pos.z);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 2.4;
      this.group.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * spd, 2.6 + Math.random() * 2.2, Math.sin(a) * spd),
        life: 0.7,
      });
    }
  }

  public update(dt: number, playerPos: THREE.Vector3, nightFactor: number): void {
    const clampedDt = Math.min(dt, 0.05);

    // Update harvestable nodes & regrowth
    for (const n of this.nodes) {
      if (n.shakeTimer > 0) {
        n.shakeTimer = Math.max(0, n.shakeTimer - clampedDt);
        n.mesh.rotation.z = Math.sin(n.shakeTimer * 45) * 0.14;
        if (n.shakeTimer === 0) {
          n.mesh.rotation.z = 0;
          if (n.depleted) n.mesh.visible = false;
        }
      }
      if (n.depleted) {
        n.regrowTimer -= clampedDt;
        if (n.regrowTimer <= 0) {
          n.depleted = false;
          n.mesh.visible = true;
          n.mesh.scale.setScalar(0.1);
        }
      } else if (n.mesh.scale.x < n.baseScale) {
        n.mesh.scale.setScalar(Math.min(n.baseScale, n.mesh.scale.x + clampedDt * 1.4));
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= clampedDt;
      p.vel.y -= 9.8 * clampedDt;
      p.mesh.position.addScaledVector(p.vel, clampedDt);
      p.mesh.scale.setScalar(Math.max(0.01, p.life / 0.7));
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    // Update Living Settlement NPCs (daily schedule: gather near cottage bonfire at night, patrol & work by day)
    for (const npc of this.npcs) {
      const distPlayer = npc.position.distanceTo(playerPos);
      const nearPlayer = distPlayer < 4.8;

      if (nearPlayer) {
        if (!npc.greeted) {
          npc.greeted = true;
          npc.character.triggerWave();
        }
        const faceYaw = Math.atan2(playerPos.x - npc.position.x, playerPos.z - npc.position.z);
        let diff = faceYaw - npc.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        npc.yaw += diff * Math.min(1, clampedDt * 6);
        npc.character.root.rotation.y = npc.yaw;
        npc.character.updateAnimation(clampedDt, 'idle', 0);
        continue;
      }
      npc.greeted = false;

      // At night, villagers gather warmly near the village bonfire (-3.8, 6.2)
      const wp =
        nightFactor > 0.65
          ? { x: -3.8 + (npc.role === 'merchant' ? 2.4 : npc.role === 'carpenter' ? -2.2 : 0.4), z: 8.6, pause: 5 }
          : npc.waypoints[npc.wpIdx];

      const dx = wp.x - npc.position.x;
      const dz = wp.z - npc.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.7) {
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - npc.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        npc.yaw += diff * Math.min(1, clampedDt * 5);

        const walkSpeed = 2.05;
        npc.position.x += Math.sin(npc.yaw) * walkSpeed * clampedDt;
        npc.position.z += Math.cos(npc.yaw) * walkSpeed * clampedDt;
        npc.position.y = this.terrain.getWalkableHeight(npc.position.x, npc.position.z);
        npc.character.root.position.copy(npc.position);
        npc.character.root.rotation.y = npc.yaw;
        npc.character.updateAnimation(clampedDt, 'walk', 0.85);
      } else {
        npc.pauseTimer -= clampedDt;
        if (npc.pauseTimer <= 0 && nightFactor <= 0.65) {
          npc.wpIdx = (npc.wpIdx + 1) % npc.waypoints.length;
          npc.pauseTimer = npc.waypoints[npc.wpIdx].pause;
        }
        npc.character.updateAnimation(clampedDt, 'idle', 0);
      }
    }
  }
}
