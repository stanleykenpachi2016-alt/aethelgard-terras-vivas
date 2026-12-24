import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  size: THREE.Vector3;
}

export type AssetKey =
  // Rigged playable humanoid characters & NPCs
  | 'char_adventurer_f'
  | 'char_adventurer_m'
  | 'char_medieval_f'
  | 'char_knight'
  | 'char_merchant'
  // Rigged anatomical animals
  | 'animal_stag'
  | 'animal_deer'
  | 'animal_wolf'
  | 'animal_fox'
  | 'animal_horse'
  | 'animal_cow'
  // Detailed wooden house & village architecture
  | 'bld_house_1'
  | 'bld_house_2'
  | 'bld_bridge'
  | 'bld_well'
  | 'bld_bonfire'
  | 'bld_market'
  | 'bld_cart'
  | 'bld_fence'
  | 'bld_barrel'
  | 'bld_crate'
  // Real 3D interior furniture
  | 'int_bed_single'
  | 'int_bed_king'
  | 'int_table'
  | 'int_chair'
  | 'int_fireplace'
  | 'int_shelf'
  // Painterly Stylized Nature Megakit (BotW / LoR style)
  | 'nat_tree_1'
  | 'nat_tree_3'
  | 'nat_tree_5'
  | 'nat_birch_1'
  | 'nat_birch_3'
  | 'nat_twisted_1'
  | 'nat_pine_1'
  | 'nat_pine_3'
  | 'nat_cherry_1'
  | 'nat_bush_common'
  | 'nat_bush_flowers'
  | 'nat_bush_large_flowers'
  | 'nat_fern_1'
  | 'nat_flower_1'
  | 'nat_flower_3'
  | 'nat_flower_4'
  | 'nat_grass_tall'
  | 'nat_grass_wispy'
  | 'nat_mushroom_common'
  | 'nat_mushroom_red'
  | 'nat_rock_1'
  | 'nat_rock_2'
  | 'nat_rock_3'
  | 'nat_pebble_1'
  // Real 3D Crops
  | 'crop_wheat_1'
  | 'crop_wheat_3'
  | 'crop_carrot_3'
  | 'crop_corn_3';

interface AssetSpec {
  url: string;
  targetHeight?: number;
  isFoliage?: boolean;
  isRigged?: boolean;
}

const ASSET_MANIFEST: Record<AssetKey, AssetSpec> = {
  char_adventurer_f: { url: './assets/characters/Adventurer_Female.glb', targetHeight: 1.76, isRigged: true },
  char_adventurer_m: { url: './assets/characters/Adventurer_Male.glb', targetHeight: 1.82, isRigged: true },
  char_medieval_f: { url: './assets/characters/Medieval_Female.glb', targetHeight: 1.76, isRigged: true },
  char_knight: { url: './assets/characters/Knight.glb', targetHeight: 1.86, isRigged: true },
  char_merchant: { url: './assets/characters/Merchant.glb', targetHeight: 1.8, isRigged: true },

  animal_stag: { url: './assets/animals/Stag.glb', targetHeight: 2.05, isRigged: true },
  animal_deer: { url: './assets/animals/Deer.glb', targetHeight: 1.5, isRigged: true },
  animal_wolf: { url: './assets/animals/Wolf.glb', targetHeight: 1.05, isRigged: true },
  animal_fox: { url: './assets/animals/Fox.glb', targetHeight: 0.68, isRigged: true },
  animal_horse: { url: './assets/animals/Horse.glb', targetHeight: 1.92, isRigged: true },
  animal_cow: { url: './assets/animals/Cow.glb', targetHeight: 1.55, isRigged: true },

  bld_house_1: { url: './assets/buildings/House_1.glb', targetHeight: 7.4 },
  bld_house_2: { url: './assets/buildings/House_2.glb', targetHeight: 7.8 },
  bld_bridge: { url: './assets/buildings/Bridge.glb', targetHeight: 2.8 },
  bld_well: { url: './assets/buildings/Well.glb', targetHeight: 3.1 },
  bld_bonfire: { url: './assets/buildings/Bonfire_Lit.glb', targetHeight: 1.15 },
  bld_market: { url: './assets/buildings/MarketStand_1.glb', targetHeight: 3.2 },
  bld_cart: { url: './assets/buildings/Cart.glb', targetHeight: 1.65 },
  bld_fence: { url: './assets/buildings/Fence.glb', targetHeight: 1.25 },
  bld_barrel: { url: './assets/buildings/Barrel.glb', targetHeight: 0.95 },
  bld_crate: { url: './assets/buildings/Crate.glb', targetHeight: 0.9 },

  int_bed_single: { url: './assets/interior/Bed_Single.glb', targetHeight: 0.95 },
  int_bed_king: { url: './assets/interior/Bed_King.glb', targetHeight: 1.02 },
  int_table: { url: './assets/interior/Table_RoundLarge.glb', targetHeight: 0.85 },
  int_chair: { url: './assets/interior/Chair_1.glb', targetHeight: 1.02 },
  int_fireplace: { url: './assets/interior/Fireplace.glb', targetHeight: 2.15 },
  int_shelf: { url: './assets/interior/Shelf_1.glb', targetHeight: 1.95 },

  nat_tree_1: { url: './assets/nature/CommonTree_1.gltf', targetHeight: 9.2, isFoliage: true },
  nat_tree_3: { url: './assets/nature/CommonTree_3.gltf', targetHeight: 10.4, isFoliage: true },
  nat_tree_5: { url: './assets/nature/CommonTree_5.gltf', targetHeight: 8.6, isFoliage: true },
  nat_birch_1: { url: './assets/nature/Birch_1.gltf', targetHeight: 9.5, isFoliage: true },
  nat_birch_3: { url: './assets/nature/Birch_3.gltf', targetHeight: 8.8, isFoliage: true },
  nat_twisted_1: { url: './assets/nature/TwistedTree_1.gltf', targetHeight: 10.8, isFoliage: true },
  nat_pine_1: { url: './assets/nature/Pine_1.gltf', targetHeight: 11.2, isFoliage: true },
  nat_pine_3: { url: './assets/nature/Pine_3.gltf', targetHeight: 10.2, isFoliage: true },
  nat_cherry_1: { url: './assets/nature/CherryBlossom_1.gltf', targetHeight: 8.8, isFoliage: true },
  nat_bush_common: { url: './assets/nature/Bush_Common.gltf', targetHeight: 1.35, isFoliage: true },
  nat_bush_flowers: { url: './assets/nature/Bush_Common_Flowers.gltf', targetHeight: 1.4, isFoliage: true },
  nat_bush_large_flowers: { url: './assets/nature/Bush_Large_Flowers.gltf', targetHeight: 1.8, isFoliage: true },
  nat_fern_1: { url: './assets/nature/Fern_1.gltf', targetHeight: 0.78, isFoliage: true },
  nat_flower_1: { url: './assets/nature/Flower_1_Group.gltf', targetHeight: 0.55, isFoliage: true },
  nat_flower_3: { url: './assets/nature/Flower_3_Group.gltf', targetHeight: 0.6, isFoliage: true },
  nat_flower_4: { url: './assets/nature/Flower_4_Group.gltf', targetHeight: 0.52, isFoliage: true },
  nat_grass_tall: { url: './assets/nature/Grass_Common_Tall.gltf', targetHeight: 0.72, isFoliage: true },
  nat_grass_wispy: { url: './assets/nature/Grass_Wispy_Tall.gltf', targetHeight: 0.78, isFoliage: true },
  nat_mushroom_common: { url: './assets/nature/Mushroom_Common.gltf', targetHeight: 0.48 },
  nat_mushroom_red: { url: './assets/nature/Mushroom_RedCap.gltf', targetHeight: 0.52 },
  nat_rock_1: { url: './assets/nature/Rock_Medium_1.gltf', targetHeight: 1.65 },
  nat_rock_2: { url: './assets/nature/Rock_Medium_2.gltf', targetHeight: 2.0 },
  nat_rock_3: { url: './assets/nature/Rock_Medium_3.gltf', targetHeight: 1.45 },
  nat_pebble_1: { url: './assets/nature/Pebble_Round_1.gltf', targetHeight: 0.32 },

  crop_wheat_1: { url: './assets/nature/Wheat_1.glb', targetHeight: 0.42 },
  crop_wheat_3: { url: './assets/nature/Wheat_3.glb', targetHeight: 1.05 },
  crop_carrot_3: { url: './assets/nature/Carrot_3.glb', targetHeight: 0.52 },
  crop_corn_3: { url: './assets/nature/Corn_3.glb', targetHeight: 1.45 },
};

/**
 * Studio Asset Pipeline & Cache:
 * - Loads real glTF 2.0 / GLB assets with embedded skeletal animations and painterly textures.
 * - Normalizes every asset's scale to real-world meters and grounds pivot cleanly at y = 0.
 * - Configures stylized PBR materials (crisp alpha-cutout double-sided foliage, IBL env reflections).
 * - Clones rigged SkinnedMeshes safely via SkeletonUtils.clone().
 */
export class AssetLibrary {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<AssetKey, LoadedAsset>();

  public async preloadAll(onProgress?: (loaded: number, total: number, label: string) => void): Promise<void> {
    const keys = Object.keys(ASSET_MANIFEST) as AssetKey[];
    const total = keys.length;
    let loaded = 0;

    // Load in small concurrent batches so mobile connections stay responsive
    const batchSize = 6;
    for (let i = 0; i < keys.length; i += batchSize) {
      const batch = keys.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (key) => {
          await this.loadOne(key);
          loaded++;
          onProgress?.(loaded, total, key);
        }),
      );
    }
  }

  private async loadOne(key: AssetKey): Promise<LoadedAsset> {
    const existing = this.cache.get(key);
    if (existing) return existing;

    const spec = ASSET_MANIFEST[key];
    const gltf = await this.loader.loadAsync(spec.url);
    const rawScene = gltf.scene;

    // Enhance materials for stylized BotW / Legends of Runeterra rendering
    rawScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj instanceof THREE.SkinnedMesh) {
        obj.frustumCulled = false; // Prevents rigged characters/animals disappearing on bone motion
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.envMapIntensity = 0.65;
          if (spec.isFoliage && m.map) {
            const nameLower = (m.name + ' ' + (m.map.name || '')).toLowerCase();
            const hasAlpha =
              m.transparent ||
              m.alphaMap !== null ||
              nameLower.includes('leaf') ||
              nameLower.includes('leaves') ||
              nameLower.includes('grass') ||
              nameLower.includes('flower') ||
              nameLower.includes('fern') ||
              nameLower.includes('bush') ||
              nameLower.includes('cherry');
            if (hasAlpha) {
              m.transparent = false;
              m.alphaTest = 0.42;
              m.side = THREE.DoubleSide;
              m.roughness = 0.78;
              m.metalness = 0.0;
            }
          } else {
            m.roughness = Math.max(0.42, m.roughness);
          }
          m.needsUpdate = true;
        }
      }
    });

    // Normalize pivot cleanly to ground plane (y = 0) and exact real-world target height
    const wrapper = new THREE.Group();
    wrapper.name = `Asset_${key}`;
    wrapper.add(rawScene);
    wrapper.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(rawScene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    if (spec.targetHeight && size.y > 0.0001) {
      const s = spec.targetHeight / size.y;
      rawScene.scale.multiplyScalar(s);
      rawScene.updateMatrixWorld(true);
      box.setFromObject(rawScene);
      box.getSize(size);
      box.getCenter(center);
    }

    // Center horizontally and align base precisely on y = 0
    rawScene.position.x -= center.x;
    rawScene.position.z -= center.z;
    rawScene.position.y -= box.min.y;
    wrapper.updateMatrixWorld(true);

    const entry: LoadedAsset = {
      scene: wrapper,
      animations: gltf.animations ?? [],
      size,
    };
    this.cache.set(key, entry);
    return entry;
  }

  public get(key: AssetKey): LoadedAsset {
    const entry = this.cache.get(key);
    if (!entry) throw new Error(`Asset not preloaded: ${key}`);
    return entry;
  }

  /** Clones a static or rigged asset safely (uses SkeletonUtils.clone for SkinnedMeshes) */
  public instantiate(key: AssetKey): { root: THREE.Group; animations: THREE.AnimationClip[]; size: THREE.Vector3 } {
    const entry = this.get(key);
    const spec = ASSET_MANIFEST[key];
    const cloned = (spec.isRigged ? SkeletonUtils.clone(entry.scene) : entry.scene.clone(true)) as THREE.Group;
    return {
      root: cloned,
      animations: entry.animations,
      size: entry.size.clone(),
    };
  }

  /**
   * Batches N placements of a static glTF asset into GPU InstancedMeshes (1 draw call per sub-mesh).
   * Preserves all sub-mesh local transforms, painterly textures, normal maps, and alpha-cutout foliage.
   */
  public buildInstancedGroup(
    key: AssetKey,
    matrices: THREE.Matrix4[],
    castShadow = true,
  ): THREE.Group {
    const group = new THREE.Group();
    if (matrices.length === 0) return group;

    const entry = this.get(key);
    entry.scene.updateMatrixWorld(true);
    const rootInv = entry.scene.matrixWorld.clone().invert();
    const combined = new THREE.Matrix4();

    entry.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.SkinnedMesh) return;
      const localMat = rootInv.clone().multiply(obj.matrixWorld);
      const im = new THREE.InstancedMesh(obj.geometry, obj.material, matrices.length);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const isAlphaLeaf = mats.some((m) => m instanceof THREE.MeshStandardMaterial && m.alphaTest > 0);
      im.castShadow = castShadow && !isAlphaLeaf;
      im.receiveShadow = true;
      for (let i = 0; i < matrices.length; i++) {
        combined.multiplyMatrices(matrices[i], localMat);
        im.setMatrixAt(i, combined);
      }
      im.instanceMatrix.needsUpdate = true;
      group.add(im);
    });

    return group;
  }
}
