import * as THREE from 'three';
import { AssetKey, AssetLibrary } from '../core/AssetLibrary';
import { seededRandom } from '../core/Noise';
import { WATER_LEVEL, WORLD_HALF, WorldTerrain } from './WorldTerrain';

/**
 * Stylized Fantasy Forest & Village Landmark Builder (GPU-Instanced for Mobile 60fps):
 * - Uses REAL painterly glTF 2.0 assets (Quaternius Ultimate Stylized Nature Megakit
 *   + Medieval Village Cottage, Bridge, Well, Bonfire, Market Stand, Cart, Fence).
 * - Batches all forest trees, bushes, ferns, wildflowers, grass, and rocks via
 *   THREE.InstancedMesh (~35 draw calls total instead of 2,000+!).
 */
export class VegetationAndProps {
  public readonly group = new THREE.Group();
  private readonly fireLights: THREE.PointLight[] = [];

  constructor(
    private readonly terrain: WorldTerrain,
    private readonly assets: AssetLibrary,
  ) {
    this.group.name = 'StylizedForestAndVillage';
    this.buildHeroVillageCottageAndBridge();
    this.populateStylizedForest();
    this.populateUnderstoryFloraAndRocks();
  }

  private placeHeroAsset(
    key: AssetKey,
    x: number,
    z: number,
    opts?: {
      scale?: number;
      rotY?: number;
      yOverride?: number;
      sink?: number;
      colliderRadius?: number;
    },
  ): THREE.Group {
    const inst = this.assets.instantiate(key);
    const y = opts?.yOverride !== undefined ? opts.yOverride : this.terrain.getHeight(x, z) - (opts?.sink ?? 0.08);
    inst.root.position.set(x, y, z);
    if (opts?.rotY !== undefined) inst.root.rotation.y = opts.rotY;
    if (opts?.scale !== undefined) inst.root.scale.setScalar(opts.scale);
    this.group.add(inst.root);

    if (opts?.colliderRadius && opts.colliderRadius > 0) {
      this.terrain.addCollider(x, z, opts.colliderRadius);
    }
    return inst.root;
  }

  private buildHeroVillageCottageAndBridge(): void {
    // 1. Hero Detailed Wooden Cottage overlooking the sunlit river clearing
    const hx = this.terrain.cottageCenter.x;
    const hz = this.terrain.cottageCenter.y;
    this.placeHeroAsset('bld_house_1', hx, hz, { scale: 1.08, rotY: 0.58, sink: 0.25, colliderRadius: 4.4 });

    // Second cozy wooden cabin on dry northern terrace well away from river edge
    this.placeHeroAsset('bld_house_2', this.terrain.secondCottageCenter.x, this.terrain.secondCottageCenter.y, {
      scale: 1.0,
      rotY: 0.48,
      sink: 0.25,
      colliderRadius: 4.5,
    });

    // 2. Arched Stone & Timber Footbridge spanning the crystal river
    const bx = this.terrain.bridgeCenter.x;
    const bz = this.terrain.bridgeCenter.y;
    const bridge = this.placeHeroAsset('bld_bridge', bx, bz, { yOverride: 0.45 });
    bridge.scale.set(1.85, 1.35, 2.55);

    // 3. Stone Village Well & Bonfire in the cottage courtyard
    this.placeHeroAsset('bld_well', -1.8, 12.2, { scale: 1.0, rotY: 0.4, sink: 0.12, colliderRadius: 1.35 });

    const fireX = -3.8;
    const fireZ = 6.2;
    this.placeHeroAsset('bld_bonfire', fireX, fireZ, { scale: 1.1, rotY: 0.2, sink: 0.08, colliderRadius: 0.85 });
    const fireLight = new THREE.PointLight('#ff9436', 2.8, 20, 1.5);
    fireLight.position.set(fireX, this.terrain.getHeight(fireX, fireZ) + 1.35, fireZ);
    this.group.add(fireLight);
    this.fireLights.push(fireLight);

    // 4. Rustic Market Stand, Wooden Cart, Barrels & Crates
    this.placeHeroAsset('bld_market', 12.5, 4.5, { scale: 1.05, rotY: -0.65, sink: 0.12, colliderRadius: 1.75 });
    this.placeHeroAsset('bld_cart', -15.5, 11.2, { scale: 1.05, rotY: 0.8, sink: 0.1, colliderRadius: 1.3 });
    this.placeHeroAsset('bld_barrel', -5.2, 8.6, { scale: 1.05, rotY: 0.3, sink: 0.05, colliderRadius: 0.55 });
    this.placeHeroAsset('bld_barrel', -6.1, 9.2, { scale: 0.95, rotY: 1.1, sink: 0.05, colliderRadius: 0.5 });
    this.placeHeroAsset('bld_crate', -6.5, 7.6, { scale: 1.0, rotY: 0.45, sink: 0.05, colliderRadius: 0.55 });

    // 5. Rustic Wooden Fence bordering the cottage garden (instanced)
    const dummy = new THREE.Object3D();
    const fenceMatrices: THREE.Matrix4[] = [];
    const fencePosts: Array<[number, number, number]> = [
      [-17.2, 7.5, 1.4],
      [-16.8, 4.1, 1.5],
      [-15.2, 0.8, 1.1],
      [-8.2, 11.8, 0.2],
      [-11.5, 12.4, 0.15],
    ];
    for (const [fx, fz, rot] of fencePosts) {
      dummy.position.set(fx, this.terrain.getHeight(fx, fz) - 0.1, fz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.setScalar(1.05);
      dummy.updateMatrix();
      fenceMatrices.push(dummy.matrix.clone());
      this.terrain.addCollider(fx, fz, 0.8);
    }
    this.group.add(this.assets.buildInstancedGroup('bld_fence', fenceMatrices, true));

    // 6. Hero 3-Species Stylized Trees framing the dry riverbanks & cottage clearing
    this.placeHeroAsset('nat_tree_3', 13.5, -2.5, { scale: 1.18, rotY: 0.9, sink: 0.2, colliderRadius: 0.85 });
    this.placeHeroAsset('nat_birch_3', -12.5, -19.5, { scale: 1.12, rotY: 2.3, sink: 0.2, colliderRadius: 0.8 });
    this.placeHeroAsset('nat_pine_1', -17.5, -4.5, { scale: 1.15, rotY: 1.4, sink: 0.2, colliderRadius: 0.85 });
  }

  private populateStylizedForest(): void {
    const rand = seededRandom(8421);
    // 3 distinct rich tree species: Broadleaf Oak, Silver-Golden Birch, Towering Alpine Pine
    const treeKeys: AssetKey[] = [
      'nat_tree_5',
      'nat_tree_3',
      'nat_pine_1',
      'nat_birch_3',
    ];

    const buckets = new Map<AssetKey, THREE.Matrix4[]>();
    for (const k of treeKeys) buckets.set(k, []);

    const dummy = new THREE.Object3D();
    const placedTrees: Array<[number, number]> = [];
    let count = 0;

    for (let attempt = 0; attempt < 900 && count < 78; attempt++) {
      const x = (rand() - 0.5) * 168;
      const z = (rand() - 0.5) * 168;
      const y = this.terrain.getHeight(x, z);

      if (y < WATER_LEVEL + 1.15 || y > 24) continue;
      if (this.terrain.getSlope(x, z) > 0.36) continue;
      if (this.terrain.getPathFactor(x, z) > 0.1) continue;
      if (this.terrain.getRiverFactor(x, z) > 0.2) continue;

      if (Math.hypot(x - this.terrain.spawnPoint.x, z - this.terrain.spawnPoint.y) < 9.5) continue;
      if (Math.hypot(x - this.terrain.cottageCenter.x, z - this.terrain.cottageCenter.y) < 10.5) continue;
      if (Math.hypot(x - this.terrain.secondCottageCenter.x, z - this.terrain.secondCottageCenter.y) < 9.5) continue;
      if (Math.hypot(x - this.terrain.bridgeCenter.x, z - this.terrain.bridgeCenter.y) < 9.5) continue;
      if (Math.hypot(x - this.terrain.buildMeadowCenter.x, z - this.terrain.buildMeadowCenter.y) < 11.5) continue;

      let tooClose = false;
      for (const [tx, tz] of placedTrees) {
        if (Math.hypot(x - tx, z - tz) < 7.4) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      let key: AssetKey;
      if (y > 8.2) {
        key = rand() < 0.72 ? 'nat_pine_1' : 'nat_tree_3';
      } else {
        key = treeKeys[Math.floor(rand() * treeKeys.length)];
      }

      const scale = 0.95 + rand() * 0.48;
      dummy.position.set(x, y - 0.25, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      buckets.get(key)!.push(dummy.matrix.clone());

      this.terrain.addCollider(x, z, 0.72 * scale);
      placedTrees.push([x, z]);
      count++;
    }

    for (const [key, mats] of buckets.entries()) {
      this.group.add(this.assets.buildInstancedGroup(key, mats, true));
    }
  }

  private populateUnderstoryFloraAndRocks(): void {
    const rand = seededRandom(5519);
    const dummy = new THREE.Object3D();

    const floraKeys: AssetKey[] = [
      'nat_bush_flowers',
      'nat_bush_large_flowers',
      'nat_fern_1',
      'nat_flower_1',
      'nat_flower_3',
      'nat_flower_4',
      'nat_mushroom_red',
    ];
    const floraBuckets = new Map<AssetKey, THREE.Matrix4[]>();
    for (const k of floraKeys) floraBuckets.set(k, []);

    let placedFlora = 0;
    for (let attempt = 0; attempt < 720 && placedFlora < 130; attempt++) {
      const x = (rand() - 0.5) * 116;
      const z = (rand() - 0.5) * 116;
      const y = this.terrain.getHeight(x, z);

      if (y < WATER_LEVEL + 0.55 || y > 16) continue;
      if (this.terrain.getSlope(x, z) > 0.34) continue;
      if (this.terrain.getPathFactor(x, z) > 0.22) continue;
      if (Math.hypot(x - this.terrain.cottageCenter.x, z - this.terrain.cottageCenter.y) < 5.6) continue;
      if (Math.hypot(x - this.terrain.secondCottageCenter.x, z - this.terrain.secondCottageCenter.y) < 5.6) continue;
      if (Math.hypot(x - this.terrain.bridgeCenter.x, z - this.terrain.bridgeCenter.y) < 5.2) continue;

      const key = floraKeys[Math.floor(rand() * floraKeys.length)];
      dummy.position.set(x, y - 0.06, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.88 + rand() * 0.52);
      dummy.updateMatrix();
      floraBuckets.get(key)!.push(dummy.matrix.clone());
      placedFlora++;
    }

    for (const [key, mats] of floraBuckets.entries()) {
      this.group.add(this.assets.buildInstancedGroup(key, mats, false));
    }

    const rockKeys: AssetKey[] = ['nat_rock_1', 'nat_rock_2', 'nat_pebble_1'];
    const rockBuckets = new Map<AssetKey, THREE.Matrix4[]>();
    for (const k of rockKeys) rockBuckets.set(k, []);

    let placedRocks = 0;
    for (let attempt = 0; attempt < 260 && placedRocks < 42; attempt++) {
      const x = (rand() - 0.5) * 145;
      const z = (rand() - 0.5) * 145;
      const y = this.terrain.getHeight(x, z);
      if (y < WATER_LEVEL - 0.2 || y > 22) continue;
      if (this.terrain.getPathFactor(x, z) > 0.16) continue;
      if (Math.hypot(x - this.terrain.spawnPoint.x, z - this.terrain.spawnPoint.y) < 7) continue;
      if (Math.hypot(x - this.terrain.cottageCenter.x, z - this.terrain.cottageCenter.y) < 7) continue;
      if (Math.hypot(x - this.terrain.secondCottageCenter.x, z - this.terrain.secondCottageCenter.y) < 7) continue;
      if (Math.hypot(x - this.terrain.bridgeCenter.x, z - this.terrain.bridgeCenter.y) < 6.5) continue;

      const isRiverside = this.terrain.getRiverFactor(x, z) > 0.15;
      const key = isRiverside && rand() < 0.45 ? 'nat_pebble_1' : rockKeys[Math.floor(rand() * 2)];
      const scale = key === 'nat_pebble_1' ? 1.1 + rand() * 0.9 : 0.78 + rand() * 1.15;
      dummy.position.set(x, y - 0.22, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      rockBuckets.get(key)!.push(dummy.matrix.clone());
      if (key !== 'nat_pebble_1') this.terrain.addCollider(x, z, 0.95 * scale);
      placedRocks++;
    }

    for (const [key, mats] of rockBuckets.entries()) {
      this.group.add(this.assets.buildInstancedGroup(key, mats, key !== 'nat_pebble_1'));
    }
  }

  public update(elapsed: number, nightFactor: number): void {
    for (const light of this.fireLights) {
      light.intensity = 2.4 + nightFactor * 2.4 + Math.sin(elapsed * 13.5) * 0.35;
    }
  }
}
