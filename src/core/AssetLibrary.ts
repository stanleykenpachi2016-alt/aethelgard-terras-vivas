import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getProceduralTextures } from './Textures';

export interface LoadedAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  size: THREE.Vector3;
}

export type AssetKey =
  // High-detail smooth-shaded Mixamo AAA Fantasy Heroes & NPCs (~14,000 tris + PBR textures)
  | 'char_paladin'
  | 'char_ranger'
  | 'char_mage'
  // Rigged anatomical animals (smoothed normals + fur micro-bump)
  | 'animal_stag'
  | 'animal_deer'
  | 'animal_wolf'
  | 'animal_fox'
  | 'animal_horse'
  | 'animal_cow'
  // Detailed wooden fantasy house & village landmarks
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
  // Detailed 3D interior furniture
  | 'int_bed_single'
  | 'int_bed_king'
  | 'int_table'
  | 'int_chair'
  | 'int_fireplace'
  | 'int_shelf'
  // Painterly Stylized Nature Megakit (3 distinct tree species + lush understory)
  | 'nat_tree_1'
  | 'nat_tree_3'
  | 'nat_tree_5'
  | 'nat_birch_1'
  | 'nat_birch_3'
  | 'nat_pine_1'
  | 'nat_pine_3'
  | 'nat_bush_common'
  | 'nat_bush_flowers'
  | 'nat_bush_large_flowers'
  | 'nat_fern_1'
  | 'nat_flower_1'
  | 'nat_flower_3'
  | 'nat_flower_4'
  | 'nat_grass_tall'
  | 'nat_mushroom_common'
  | 'nat_mushroom_red'
  | 'nat_rock_1'
  | 'nat_rock_2'
  | 'nat_rock_3'
  | 'nat_pebble_1'
  // 3D Crops
  | 'crop_wheat_1'
  | 'crop_wheat_3'
  | 'crop_carrot_3'
  | 'crop_corn_3';

interface AssetSpec {
  url: string;
  targetHeight?: number;
  isFoliage?: boolean;
  isRigged?: boolean;
  isMixamoHero?: boolean;
  smoothNormals?: boolean;
  isFurAnimal?: boolean;
}

const ASSET_MANIFEST: Record<AssetKey, AssetSpec> = {
  char_paladin: { url: './assets/characters/Paladin_Hero.glb', targetHeight: 1.84, isRigged: true, isMixamoHero: true },
  char_ranger: { url: './assets/characters/Ranger_Hero.glb', targetHeight: 1.82, isRigged: true, isMixamoHero: true },
  char_mage: { url: './assets/characters/Mage_Hero.glb', targetHeight: 1.8, isRigged: true, isMixamoHero: true },

  animal_stag: { url: './assets/animals/Stag.glb', targetHeight: 2.1, isRigged: true, smoothNormals: true, isFurAnimal: true },
  animal_deer: { url: './assets/animals/Deer.glb', targetHeight: 1.55, isRigged: true, smoothNormals: true, isFurAnimal: true },
  animal_wolf: { url: './assets/animals/Wolf.glb', targetHeight: 1.08, isRigged: true, smoothNormals: true, isFurAnimal: true },
  animal_fox: { url: './assets/animals/Fox.glb', targetHeight: 0.7, isRigged: true, smoothNormals: true, isFurAnimal: true },
  animal_horse: { url: './assets/animals/Horse.glb', targetHeight: 1.95, isRigged: true, smoothNormals: true, isFurAnimal: true },
  animal_cow: { url: './assets/animals/Cow.glb', targetHeight: 1.58, isRigged: true, smoothNormals: true, isFurAnimal: true },

  bld_house_1: { url: './assets/buildings/House_1.glb', targetHeight: 7.6 },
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

  nat_tree_1: { url: './assets/nature/CommonTree_1.gltf', targetHeight: 9.8, isFoliage: true },
  nat_tree_3: { url: './assets/nature/CommonTree_3.gltf', targetHeight: 10.6, isFoliage: true },
  nat_tree_5: { url: './assets/nature/CommonTree_5.gltf', targetHeight: 9.0, isFoliage: true },
  nat_birch_1: { url: './assets/nature/Birch_1.gltf', targetHeight: 9.6, isFoliage: true },
  nat_birch_3: { url: './assets/nature/Birch_3.gltf', targetHeight: 9.2, isFoliage: true },
  nat_pine_1: { url: './assets/nature/Pine_1.gltf', targetHeight: 11.8, isFoliage: true },
  nat_pine_3: { url: './assets/nature/Pine_3.gltf', targetHeight: 10.8, isFoliage: true },
  nat_bush_common: { url: './assets/nature/Bush_Common.gltf', targetHeight: 1.4, isFoliage: true },
  nat_bush_flowers: { url: './assets/nature/Bush_Common_Flowers.gltf', targetHeight: 1.45, isFoliage: true },
  nat_bush_large_flowers: { url: './assets/nature/Bush_Large_Flowers.gltf', targetHeight: 1.85, isFoliage: true },
  nat_fern_1: { url: './assets/nature/Fern_1.gltf', targetHeight: 0.82, isFoliage: true },
  nat_flower_1: { url: './assets/nature/Flower_1_Group.gltf', targetHeight: 0.58, isFoliage: true },
  nat_flower_3: { url: './assets/nature/Flower_3_Group.gltf', targetHeight: 0.62, isFoliage: true },
  nat_flower_4: { url: './assets/nature/Flower_4_Group.gltf', targetHeight: 0.55, isFoliage: true },
  nat_grass_tall: { url: './assets/nature/Grass_Common_Tall.gltf', targetHeight: 0.74, isFoliage: true },
  nat_mushroom_common: { url: './assets/nature/Mushroom_Common.gltf', targetHeight: 0.48 },
  nat_mushroom_red: { url: './assets/nature/Mushroom_RedCap.gltf', targetHeight: 0.52 },
  nat_rock_1: { url: './assets/nature/Rock_Medium_1.gltf', targetHeight: 1.75 },
  nat_rock_2: { url: './assets/nature/Rock_Medium_2.gltf', targetHeight: 2.1 },
  nat_rock_3: { url: './assets/nature/Rock_Medium_3.gltf', targetHeight: 1.5 },
  nat_pebble_1: { url: './assets/nature/Pebble_Round_1.gltf', targetHeight: 0.34 },

  crop_wheat_1: { url: './assets/nature/Wheat_1.glb', targetHeight: 0.42 },
  crop_wheat_3: { url: './assets/nature/Wheat_3.glb', targetHeight: 1.05 },
  crop_carrot_3: { url: './assets/nature/Carrot_3.glb', targetHeight: 0.52 },
  crop_corn_3: { url: './assets/nature/Corn_3.glb', targetHeight: 1.45 },
};

/**
 * Crease-preserving smooth normal calculation for flat-shaded SkinnedMeshes.
 * Eliminates faceted low-poly edges WITHOUT altering vertex indices, UVs, or skin weights!
 */
function smoothSkinnedNormals(geo: THREE.BufferGeometry, creaseDeg = 58): void {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) return;
  geo.computeVertexNormals();
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  if (!norm) return;

  const cosThreshold = Math.cos((creaseDeg * Math.PI) / 180);
  const buckets = new Map<string, number[]>();
  const q = 500;
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * q)},${Math.round(pos.getY(i) * q)},${Math.round(pos.getZ(i) * q)}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(i);
  }

  const orig = new Float32Array(norm.array as Float32Array);
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    for (const idx of list) {
      const nx0 = orig[idx * 3];
      const ny0 = orig[idx * 3 + 1];
      const nz0 = orig[idx * 3 + 2];
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const other of list) {
        const ox = orig[other * 3];
        const oy = orig[other * 3 + 1];
        const oz = orig[other * 3 + 2];
        if (nx0 * ox + ny0 * oy + nz0 * oz >= cosThreshold) {
          sx += ox;
          sy += oy;
          sz += oz;
        }
      }
      const len = Math.hypot(sx, sy, sz);
      if (len > 0.0001) {
        norm.setXYZ(idx, sx / len, sy / len, sz / len);
      }
    }
  }
  norm.needsUpdate = true;
}

/**
 * Studio Asset Pipeline:
 * - Loads 14k-tri Mixamo AAA fantasy heroes + shared Mixamo locomotion/action clips.
 * - Applies crease-preserving smooth normals + fur micro-bump on rigged Deer, Stag, Wolf, Fox, Horse, Cow.
 * - Batches stylized BotW nature trees, bushes, ferns, wildflowers & rocks via GPU InstancedMesh.
 */
export class AssetLibrary {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<AssetKey, LoadedAsset>();
  private mixamoClips: THREE.AnimationClip[] = [];

  public async preloadAll(onProgress?: (loaded: number, total: number, label: string) => void): Promise<void> {
    const keys = Object.keys(ASSET_MANIFEST) as AssetKey[];
    const total = keys.length + 1;
    let loaded = 0;

    // 1. Load shared Mixamo skeletal animation library (Idle, Walk, Run, Jump, Action, Wave)
    await this.loadMixamoAnimations();
    loaded++;
    onProgress?.(loaded, total, 'mixamo_animations');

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

  private async loadMixamoAnimations(): Promise<void> {
    const clips: THREE.AnimationClip[] = [];
    const jsonClips: Array<[string, string]> = [
      ['Idle', './assets/characters/clip_idle.json'],
      ['Walk', './assets/characters/clip_walk.json'],
      ['Jump', './assets/characters/clip_jump.json'],
      ['Action', './assets/characters/clip_action.json'],
      ['Wave', './assets/characters/clip_wave.json'],
    ];

    await Promise.all(
      jsonClips.map(async ([name, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const json = (await res.json()) as Record<string, unknown>;
          const parsed = THREE.AnimationClip.parse(json as unknown as Parameters<typeof THREE.AnimationClip.parse>[0]);
          let spineCount = 0;
          const qFixHips = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
          const qTmp = new THREE.Quaternion();
          const retargeted = parsed.tracks
            .filter((t) => t.name.endsWith('.quaternion'))
            .map((t) => {
              const clone = t.clone();
              let bone = clone.name.slice(0, -'.quaternion'.length).replace(/^mixamorig:?/, '');
              if (bone === 'Spine') {
                if (spineCount === 1) bone = 'Spine1';
                else if (spineCount >= 2) bone = 'Spine2';
                spineCount++;
              }
              // Remove baked Blender +90° X Z-up basis on Hips so Mixamo Y-up heroes stand upright
              if (bone === 'Hips') {
                const vals = clone.values;
                for (let i = 0; i < vals.length; i += 4) {
                  qTmp.set(vals[i], vals[i + 1], vals[i + 2], vals[i + 3]);
                  qTmp.premultiply(qFixHips);
                  vals[i] = qTmp.x;
                  vals[i + 1] = qTmp.y;
                  vals[i + 2] = qTmp.z;
                  vals[i + 3] = qTmp.w;
                }
              }
              // GLTFLoader sanitizes "mixamorig:Hips" -> "mixamorigHips" (no colon)
              clone.name = `mixamorig${bone}.quaternion`;
              return clone;
            });
          clips.push(new THREE.AnimationClip(name, parsed.duration, retargeted));
          if (name === 'Walk') {
            clips.push(new THREE.AnimationClip('Run', parsed.duration, retargeted.map((t) => t.clone())));
          }
        } catch {
          // Optional clip fallback
        }
      }),
    );

    this.mixamoClips = clips;
  }

  private async loadOne(key: AssetKey): Promise<LoadedAsset> {
    const existing = this.cache.get(key);
    if (existing) return existing;

    const spec = ASSET_MANIFEST[key];
    const gltf = await this.loader.loadAsync(spec.url);
    const rawScene = gltf.scene;
    const textures = getProceduralTextures();

    rawScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj instanceof THREE.SkinnedMesh) {
        obj.frustumCulled = false;
      }
      if (spec.smoothNormals && obj.geometry) {
        smoothSkinnedNormals(obj.geometry, 58);
      }

      const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const upgradedMats = rawMats.map((m) => {
        if (spec.isMixamoHero) {
          // Convert KHR_materials_unlit MeshBasicMaterial to full sunlit PBR MeshStandardMaterial
          const baseMap = (m as THREE.MeshBasicMaterial).map ?? null;
          if (baseMap) baseMap.colorSpace = THREE.SRGBColorSpace;
          const pbr = new THREE.MeshStandardMaterial({
            name: m.name,
            map: baseMap,
            color: new THREE.Color('#ffffff'),
            roughness: 0.56,
            metalness: 0.14,
            envMapIntensity: 1.35,
            emissive: new THREE.Color('#4a4238'),
            emissiveIntensity: 0.32,
          });
          return pbr;
        }
        if (m instanceof THREE.MeshStandardMaterial) {
          if (spec.isFurAnimal) {
            m.envMapIntensity = 0.72;
            m.bumpMap = textures.furBump;
            m.bumpScale = 0.018;
            m.roughness = 0.84;
            m.metalness = 0.02;
          } else if (spec.isFoliage && m.map) {
            m.envMapIntensity = 0.65;
            const nameLower = (m.name + ' ' + (m.map.name || '')).toLowerCase();
            const hasAlpha =
              m.transparent ||
              m.alphaMap !== null ||
              nameLower.includes('leaf') ||
              nameLower.includes('leaves') ||
              nameLower.includes('grass') ||
              nameLower.includes('flower') ||
              nameLower.includes('fern') ||
              nameLower.includes('bush');
            if (hasAlpha) {
              m.transparent = false;
              m.alphaTest = 0.42;
              m.side = THREE.DoubleSide;
              m.roughness = 0.76;
              m.metalness = 0.0;
            }
          } else {
            m.envMapIntensity = 0.68;
            m.roughness = Math.max(0.42, m.roughness);
          }
          m.needsUpdate = true;
        }
        return m;
      });
      obj.material = Array.isArray(obj.material) ? upgradedMats : upgradedMats[0];
    });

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

    rawScene.position.x -= center.x;
    rawScene.position.z -= center.z;
    rawScene.position.y -= box.min.y;
    wrapper.updateMatrixWorld(true);

    const animations = spec.isMixamoHero ? this.mixamoClips : gltf.animations ?? [];
    const entry: LoadedAsset = { scene: wrapper, animations, size };
    this.cache.set(key, entry);
    return entry;
  }

  public get(key: AssetKey): LoadedAsset {
    const entry = this.cache.get(key);
    if (!entry) throw new Error(`Asset not preloaded: ${key}`);
    return entry;
  }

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

  /** Creates a soft Ambient Occlusion contact shadow plane that grounds characters & animals */
  public createContactShadow(radius = 0.75): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: getProceduralTextures().contactShadow,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = 0.04;
    m.renderOrder = 1;
    return m;
  }

  public buildInstancedGroup(key: AssetKey, matrices: THREE.Matrix4[], castShadow = true): THREE.Group {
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
