import * as THREE from 'three';
import { PlayerAppearance, ResourceId, RESOURCE_CATALOG } from '@shared/protocol';
import { seededRandom } from '../core/Noise';
import { getProceduralTextures } from '../core/Textures';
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

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

const MERCHANT_APPEARANCE: PlayerAppearance = {
  name: 'Bento (Mercador)',
  body: 'masculine',
  skinColor: '#c98e63',
  hairStyle: 'short',
  hairColor: '#5c4b42',
  eyeColor: '#4b3621',
  tunicColor: '#8c3b2b',
  pantsColor: '#3a3029',
  cloakEnabled: true,
  cloakColor: '#c9933b',
  heldTool: 'lantern',
};

/**
 * Manages biome-distributed harvestable resources (wood, stone, iron, arcane crystals,
 * berries, herbs, glowing mushrooms) and the autonomous Traveling Merchant NPC.
 */
export class ResourceManager {
  public readonly group = new THREE.Group();
  public readonly nodes: ResourceNode[] = [];
  public readonly merchant: CharacterMesh;
  public readonly merchantPos = new THREE.Vector3();

  private merchantT = 0.45;
  private merchantDir = 1;
  private merchantYaw = 0;
  private readonly particles: BurstParticle[] = [];

  constructor(private readonly terrain: WorldTerrain) {
    this.group.name = 'ResourcesAndMerchant';
    this.spawnResourceNodes();

    // Create Traveling Merchant NPC walking along the main meadow/forest road
    this.merchant = new CharacterMesh(MERCHANT_APPEARANCE);
    this.addMerchantBackpack();
    this.updateMerchantPosition(0, 0, new THREE.Vector3(999, 0, 999), 0);
    this.group.add(this.merchant.root);
  }

  private addMerchantBackpack(): void {
    const packMat = new THREE.MeshStandardMaterial({ color: '#6b472b', roughness: 0.85 });
    const rollMat = new THREE.MeshStandardMaterial({ color: '#c8b08a', roughness: 0.8 });
    const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.34, 6, 8), packMat);
    pack.position.set(0, 1.32, -0.32);
    pack.castShadow = true;
    this.merchant.root.add(pack);

    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.56, 8), rollMat);
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, 1.66, -0.32);
    this.merchant.root.add(roll);
  }

  private createNodeMesh(resource: ResourceId): THREE.Group {
    const g = new THREE.Group();
    const textures = getProceduralTextures();

    if (resource === 'wood') {
      // Harvestable felled/young oak timber tree with distinctive golden-green mossy trunk
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.36, 3.2, 8),
        new THREE.MeshStandardMaterial({ map: textures.bark, color: '#9c734e', roughness: 0.9 }),
      );
      trunk.position.y = 1.6;
      trunk.castShadow = true;
      g.add(trunk);

      const foliageMat = new THREE.MeshStandardMaterial({ color: '#5c9c41', roughness: 0.78 });
      const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1), foliageMat);
      c1.position.set(0, 3.3, 0);
      c1.castShadow = true;
      g.add(c1);
      const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 1), foliageMat);
      c2.position.set(0.75, 2.8, 0.4);
      g.add(c2);
    } else if (resource === 'stone' || resource === 'iron_ore') {
      const rockMat = new THREE.MeshStandardMaterial({
        color: resource === 'iron_ore' ? '#585f6b' : '#858a90',
        roughness: 0.88,
      });
      const main = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), rockMat);
      main.scale.set(1.2, 0.82, 1.05);
      main.position.y = 0.52;
      main.castShadow = true;
      g.add(main);

      const sub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), rockMat);
      sub.position.set(0.68, 0.3, 0.35);
      sub.castShadow = true;
      g.add(sub);

      if (resource === 'iron_ore') {
        const oreMat = new THREE.MeshStandardMaterial({
          color: '#c98e54',
          roughness: 0.35,
          metalness: 0.8,
        });
        for (let i = 0; i < 4; i++) {
          const nugget = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), oreMat);
          nugget.position.set(
            Math.cos(i * 1.6) * 0.65,
            0.55 + (i % 2) * 0.28,
            Math.sin(i * 1.6) * 0.55,
          );
          g.add(nugget);
        }
      }
    } else if (resource === 'crystal') {
      const crystalMat = new THREE.MeshStandardMaterial({
        color: '#63f5ff',
        emissive: '#22c7e5',
        emissiveIntensity: 1.1,
        roughness: 0.18,
        metalness: 0.2,
      });
      for (let i = 0; i < 5; i++) {
        const h = 0.7 + (i % 3) * 0.45;
        const shard = new THREE.Mesh(new THREE.ConeGeometry(0.22, h, 6), crystalMat);
        shard.position.set(Math.cos(i * 1.3) * 0.35, h * 0.45, Math.sin(i * 1.3) * 0.35);
        shard.rotation.set((i % 2 === 0 ? 1 : -1) * 0.22, i, 0.18);
        shard.castShadow = true;
        g.add(shard);
      }
    } else if (resource === 'berries') {
      const bushMat = new THREE.MeshStandardMaterial({ color: '#396f39', roughness: 0.85 });
      const berryMat = new THREE.MeshStandardMaterial({ color: '#5338b8', roughness: 0.35 });
      const b1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.65, 1), bushMat);
      b1.scale.set(1.2, 0.85, 1.15);
      b1.position.y = 0.48;
      b1.castShadow = true;
      g.add(b1);
      for (let i = 0; i < 9; i++) {
        const berry = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 6), berryMat);
        const a = (i / 9) * Math.PI * 2;
        berry.position.set(Math.cos(a) * 0.58, 0.45 + (i % 3) * 0.15, Math.sin(a) * 0.55);
        g.add(berry);
      }
    } else if (resource === 'herbs') {
      const herbMat = new THREE.MeshStandardMaterial({ color: '#46a85c', roughness: 0.72 });
      const blossomMat = new THREE.MeshStandardMaterial({ color: '#f2e67c', roughness: 0.5 });
      for (let i = 0; i < 7; i++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.62, 5), herbMat);
        const a = (i / 7) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.24, 0.28, Math.sin(a) * 0.24);
        leaf.rotation.set(Math.sin(a) * 0.35, a, -Math.cos(a) * 0.35);
        g.add(leaf);
      }
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), blossomMat);
      bud.position.y = 0.54;
      g.add(bud);
    } else {
      // Glowing mushrooms
      const stemMat = new THREE.MeshStandardMaterial({ color: '#ded8ce', roughness: 0.8 });
      const capMat = new THREE.MeshStandardMaterial({
        color: '#a366ff',
        emissive: '#6e2ee5',
        emissiveIntensity: 1.0,
        roughness: 0.35,
      });
      for (let i = 0; i < 3; i++) {
        const s = 0.7 + i * 0.25;
        const ox = (i - 1) * 0.36;
        const oz = (i % 2) * 0.24;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * s, 0.12 * s, 0.5 * s, 7), stemMat);
        stem.position.set(ox, 0.25 * s, oz);
        g.add(stem);
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(0.3 * s, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
          capMat,
        );
        cap.position.set(ox, 0.48 * s, oz);
        g.add(cap);
      }
    }

    return g;
  }

  private spawnResourceNodes(): void {
    const rand = seededRandom(8123);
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
        const x = Math.max(-WORLD_HALF + 22, Math.min(WORLD_HALF - 22, cx + Math.cos(a) * r));
        const z = Math.max(-WORLD_HALF + 22, Math.min(WORLD_HALF - 22, cz + Math.sin(a) * r));
        const y = this.terrain.getHeight(x, z);
        if (y < WATER_LEVEL + 0.6 || y > 24) continue;
        if (this.terrain.getSlope(x, z) > 0.32) continue;
        if (this.terrain.getPathFactor(x, z) > 0.18) continue;

        // Keep immediate player spawn clear
        if (Math.hypot(x - this.terrain.spawnPoint.x, z - this.terrain.spawnPoint.y) < 5.5) continue;

        const mesh = this.createNodeMesh(resource);
        const scale = 0.88 + rand() * 0.32;
        mesh.position.set(x, y - 0.05, z);
        mesh.rotation.y = rand() * Math.PI * 2;
        mesh.scale.setScalar(scale);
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
          baseScale: scale,
        });
        placed++;
      }
    };

    // Rich starting meadow & nearby woodland supplies so gathering works immediately
    trySpawn('wood', 18, 36, 36, 18, 2);
    trySpawn('wood', -32, 18, 42, 20, 2);
    trySpawn('stone', 14, 18, 34, 14, 2);
    trySpawn('stone', -16, -42, 34, 14, 2);
    trySpawn('iron_ore', -26, -50, 38, 12, 1);
    trySpawn('iron_ore', -52, -4, 30, 8, 1);
    trySpawn('berries', 18, 28, 30, 14, 2);
    trySpawn('herbs', 4, 34, 38, 14, 2);
    trySpawn('crystal', 66, 14, 34, 14, 1);
    trySpawn('mushrooms', 60, 22, 34, 14, 2);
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
    node.regrowTimer = 42; // Regrows organically after 42 seconds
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
    const colorMap: Record<ResourceId, string> = {
      wood: '#a87a4e',
      stone: '#9aa0a6',
      iron_ore: '#d1985c',
      crystal: '#5cf5ff',
      berries: '#6d4ce0',
      herbs: '#52c268',
      mushrooms: '#b678ff',
      stew: '#e59a3e',
      plank: '#b88a5a',
      stone_brick: '#888e94',
      iron_axe: '#c4cdd6',
      lantern: '#7deaff',
    };
    const mat = new THREE.MeshStandardMaterial({
      color: colorMap[resource],
      emissive: resource === 'crystal' || resource === 'mushrooms' ? colorMap[resource] : '#000000',
      emissiveIntensity: 0.6,
      roughness: 0.5,
    });
    const geo = new THREE.IcosahedronGeometry(0.11, 0);

    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos.x, pos.y + 0.7, pos.z);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 2.8;
      this.group.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * spd, 2.8 + Math.random() * 2.5, Math.sin(a) * spd),
        life: 0.75,
      });
    }
  }

  public isNearMerchant(playerPos: THREE.Vector3, maxDist = 4.6): boolean {
    return this.merchantPos.distanceTo(playerPos) <= maxDist;
  }

  private updateMerchantPosition(dt: number, elapsed: number, playerPos: THREE.Vector3, nightFactor: number): void {
    const distPlayer = this.merchantPos.distanceTo(playerPos);
    const talking = distPlayer < 5.2;

    if (!talking) {
      this.merchantT += this.merchantDir * dt * 0.018;
      if (this.merchantT > 0.92) {
        this.merchantT = 0.92;
        this.merchantDir = -1;
      } else if (this.merchantT < 0.08) {
        this.merchantT = 0.08;
        this.merchantDir = 1;
      }
    }

    // Scenic road from x = -22 to x = 52
    const mx = -22 + this.merchantT * 74;
    const mz = 28 + Math.sin(mx * 0.052) * 8.5;
    const my = this.terrain.getHeight(mx, mz);

    if (talking) {
      const faceYaw = Math.atan2(playerPos.x - mx, playerPos.z - mz);
      this.merchantYaw += (faceYaw - this.merchantYaw) * Math.min(1, dt * 6);
    } else {
      const dx = mx - this.merchantPos.x;
      const dz = mz - this.merchantPos.z;
      if (Math.hypot(dx, dz) > 0.001) {
        this.merchantYaw = Math.atan2(dx, dz);
      }
    }

    this.merchantPos.set(mx, my, mz);
    this.merchant.root.position.copy(this.merchantPos);
    this.merchant.root.rotation.y = this.merchantYaw;
    this.merchant.updateAnimation(dt || 0.016, talking ? 'idle' : 'walk', Math.max(0.25, nightFactor));
    void elapsed;
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3, nightFactor: number): void {
    const clampedDt = Math.min(dt, 0.05);

    // Update resource shake / vanish / smooth regrowth
    for (const n of this.nodes) {
      if (n.shakeTimer > 0) {
        n.shakeTimer = Math.max(0, n.shakeTimer - clampedDt);
        n.mesh.rotation.z = Math.sin(n.shakeTimer * 45) * 0.16;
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
        const nextScale = Math.min(n.baseScale, n.mesh.scale.x + clampedDt * 1.4);
        n.mesh.scale.setScalar(nextScale);
      }
    }

    // Update harvest particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= clampedDt;
      p.vel.y -= 9.8 * clampedDt;
      p.mesh.position.addScaledVector(p.vel, clampedDt);
      p.mesh.scale.setScalar(Math.max(0.01, p.life / 0.75));
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    this.updateMerchantPosition(clampedDt, elapsed, playerPos, nightFactor);
  }
}
