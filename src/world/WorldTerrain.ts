import * as THREE from 'three';
import { BiomeType } from '@shared/protocol';
import { OrganicNoise, clamp, lerp, smoothstep } from '../core/Noise';
import { getProceduralTextures } from '../core/Textures';

export const WORLD_SIZE = 280;
export const WORLD_HALF = WORLD_SIZE / 2;
export const WATER_LEVEL = 0.0;

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
}

/**
 * Stylized Fantasy Forest Valley Terrain (Vertical Slice):
 * - Smooth high-resolution continuous heightfield (220x220 segments, zero blocky voxels).
 * - Rich Breath-of-the-Wild painterly color palette: sunlit emerald meadow, deep mossy
 *   woodland floor, golden dirt trail, riverside sand/pebbles, and warm alpine granite cliffs.
 * - Includes walkable arched bridge elevation support and solid obstacle colliders.
 */
export class WorldTerrain {
  public readonly noise: OrganicNoise;
  public readonly mesh: THREE.Mesh;
  public readonly waterfallOrigin = new THREE.Vector3(-26, 15.5, -52);
  public readonly bridgeCenter = new THREE.Vector2(4, -9.5);
  public readonly cottageCenter = new THREE.Vector2(-11, 5);
  public readonly buildMeadowCenter = new THREE.Vector2(23, 12);
  public readonly spawnPoint = new THREE.Vector2(6.5, 16.5);
  public readonly colliders: CircleCollider[] = [];

  constructor(seed = 5129) {
    this.noise = new OrganicNoise(seed);
    this.mesh = this.buildTerrainMesh();
  }

  public addCollider(x: number, z: number, radius: number): void {
    this.colliders.push({ x, z, radius });
  }

  /** River centerline Z coordinate flowing gently west-to-east across the forest valley */
  public getRiverCenterZ(x: number): number {
    return -10.5 + Math.sin(x * 0.042) * 11.5 - smoothstep(-10, -52, x) * 32;
  }

  /** 0..1 proximity mask to the flowing crystal river */
  public getRiverFactor(x: number, z: number): number {
    const rz = this.getRiverCenterZ(x);
    const dist = Math.abs(z - rz);
    const width = 6.2 + Math.sin(x * 0.07) * 1.1;
    return 1 - smoothstep(width * 0.42, width * 1.45, dist);
  }

  /** 0..1 proximity mask to the sunlit dirt road running past cottage, across bridge, into deep woods */
  public getPathFactor(x: number, z: number): number {
    // North-south trail crossing the bridge at x ≈ 4 + slight organic curve
    const roadX = 4.0 + Math.sin((z + 9.5) * 0.045) * 5.2;
    const distMain = Math.abs(x - roadX);
    const mainFade = smoothstep(-58, -44, z) * (1 - smoothstep(46, 62, z));
    const mainPath = (1 - smoothstep(1.6, 3.6, distMain)) * mainFade;

    // Short branch path leading to the Hero Cottage porch
    const branchDist = Math.hypot((x + 4) * 0.7, (z - 10.5) * 1.15);
    const branchPath = 1 - smoothstep(2.2, 5.2, branchDist);

    return Math.min(1, Math.max(mainPath, branchPath * 0.85));
  }

  public getPrimaryBiome(x: number, z: number): BiomeType {
    const h = this.getHeight(x, z);
    if (this.getRiverFactor(x, z) > 0.35 || h < 1.35) return 'riverbank';
    if (h > 11.5) return 'highland_woods';
    if (Math.hypot(x - 4, z - 8) < 34) return 'forest_clearing';
    return 'deep_forest';
  }

  public getBiomeDisplayName(biome: BiomeType): string {
    switch (biome) {
      case 'forest_clearing':
        return 'Clareira da Vila da Floresta';
      case 'riverbank':
        return 'Margens do Rio Esmeralda';
      case 'highland_woods':
        return 'Encostas Altas da Mata';
      case 'deep_forest':
        return 'Bosque Antigo';
    }
  }

  /** Analytical smooth ground elevation */
  public getHeight(x: number, z: number): number {
    const broad = this.noise.warpedFbm(x * 0.011, z * 0.011, 0.45);
    const med = this.noise.fbm(x * 0.028 + 7.2, z * 0.028 - 4.8, 4);
    const fine = this.noise.noise2D(x * 0.09, z * 0.09) * 0.25;

    // Gentle rolling forest floor
    let h = 2.9 + broad * 6.8 + med * 2.1 + fine;

    // Scenic enclosing forested ridges along valley rim (natural horizon silhouette like BotW)
    const radial = Math.hypot(x * 0.92, z * 0.92);
    const valleyRim = smoothstep(56, 128, radial);
    const ridge = this.noise.ridged(x * 0.018 + 3.1, z * 0.018 - 2.4, 4);
    h += valleyRim * (14.5 + ridge * 24.0);

    // Extra dramatic cliff behind the northern waterfall
    const wfBehind = Math.hypot((x - this.waterfallOrigin.x) * 0.72, (z - (this.waterfallOrigin.z - 8)) * 0.85);
    if (wfBehind < 24) {
      const cliffT = (1 - smoothstep(6, 24, wfBehind)) * (1 - smoothstep(this.waterfallOrigin.z - 3, this.waterfallOrigin.z + 3, z));
      h = Math.max(h, lerp(h, 16.8 + med * 1.6, cliffT));
    }

    // Smoothly level the village cottage clearing & player homestead meadow
    const villageDist = Math.hypot((x - 4) * 0.78, (z - 10) * 0.95);
    if (villageDist < 34) {
      const t = (1 - smoothstep(14, 34, villageDist)) * 0.72;
      h = lerp(h, 2.35 + med * 0.35, t);
    }

    // Carve serene pond widening just west of the bridge
    const pondDist = Math.hypot((x + 18) / 17, (z + 24) / 14);
    if (pondDist < 1.3) {
      const pt = 1 - smoothstep(0.55, 1.3, pondDist);
      h = lerp(h, -2.8, pt);
    }

    // Carve crystal river channel smoothly
    const river = this.getRiverFactor(x, z);
    if (river > 0.001) {
      h = lerp(h, -1.95, river * 0.96);
    }

    return h;
  }

  /** Walkable elevation including arched wooden footbridge deck spanning the river */
  public getWalkableHeight(x: number, z: number): number {
    const ground = this.getHeight(x, z);
    const dx = Math.abs(x - this.bridgeCenter.x);
    const dz = z - this.bridgeCenter.y;
    if (dx < 2.45 && Math.abs(dz) < 7.2) {
      const arch = Math.cos((dz / 7.2) * (Math.PI / 2)) * 1.15;
      const deckY = 1.65 + arch;
      return Math.max(ground, deckY);
    }
    return ground;
  }

  public getNormal(x: number, z: number): THREE.Vector3 {
    const eps = 0.65;
    const hL = this.getHeight(x - eps, z);
    const hR = this.getHeight(x + eps, z);
    const hD = this.getHeight(x, z - eps);
    const hU = this.getHeight(x, z + eps);
    return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
  }

  public getSlope(x: number, z: number): number {
    return 1 - this.getNormal(x, z).y;
  }

  private buildTerrainMesh(): THREE.Mesh {
    const segments = 144;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const count = pos.count;
    const colors = new Float32Array(count * 3);

    // Breath of the Wild / Legends of Runeterra sunlit painterly palette
    const colSunlitGrass = new THREE.Color('#6ca846');
    const colLushEmerald = new THREE.Color('#4b853d');
    const colDeepMoss = new THREE.Color('#396939');
    const colWarmMeadow = new THREE.Color('#86b54f');
    const colDirtPath = new THREE.Color('#b69262');
    const colRiverSand = new THREE.Color('#ccb487');
    const colRiverBed = new THREE.Color('#49635d');
    const colCliffRock = new THREE.Color('#7a7d78');
    const colCliffShadow = new THREE.Color('#53595c');

    const cTmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.getHeight(x, z));
    }

    geo.computeVertexNormals();
    const normals = geo.attributes.normal as THREE.BufferAttribute;

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const slope = 1 - normals.getY(i);

      const n1 = clamp(this.noise.fbm(x * 0.04, z * 0.04, 3) * 0.5 + 0.5, 0, 1);
      const n2 = clamp(this.noise.noise2D(x * 0.11, z * 0.11) * 0.5 + 0.5, 0, 1);
      const clearingT = 1 - smoothstep(14, 46, Math.hypot(x - 4, z - 8));

      cTmp.copy(colLushEmerald).lerp(colDeepMoss, (1 - clearingT) * (0.4 + 0.45 * n1));
      cTmp.lerp(colSunlitGrass, clearingT * 0.62);
      cTmp.lerp(colWarmMeadow, smoothstep(0.55, 0.9, n1) * 0.42 * clearingT);
      cTmp.lerp(colDeepMoss, smoothstep(0.65, 0.95, n2) * 0.2);

      // Sunlit golden dirt trail
      const pathT = this.getPathFactor(x, z);
      if (pathT > 0.01 && y > 0.8) {
        cTmp.lerp(colDirtPath, pathT * 0.85);
      }

      // Warm pebble & sandy riverbank
      if (y < 1.45) {
        const sandT = 1 - smoothstep(0.15, 1.45, y);
        cTmp.lerp(colRiverSand, sandT * 0.85);
        if (y < -0.15) {
          cTmp.lerp(colRiverBed, smoothstep(-0.15, -2.0, y) * 0.78);
        }
      }

      // Warm stylized granite cliffs on steep slopes & highlands
      const rockT = smoothstep(0.16, 0.34, slope);
      if (rockT > 0.01) {
        const cliff = colCliffRock.clone().lerp(colCliffShadow, clamp(slope * 1.3, 0, 1));
        cTmp.lerp(cliff, rockT);
      }

      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const textures = getProceduralTextures();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.terrainDetail,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.4,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.name = 'StylizedForestTerrain';
    return mesh;
  }
}
