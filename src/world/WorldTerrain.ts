import * as THREE from 'three';
import { BiomeType } from '@shared/protocol';
import { OrganicNoise, clamp, lerp, smoothstep } from '../core/Noise';
import { getProceduralTextures } from '../core/Textures';

export interface BiomeWeights {
  meadow: number;
  forest: number;
  mountain: number;
  magical: number;
}

export const WORLD_SIZE = 340;
export const WORLD_HALF = WORLD_SIZE / 2;
export const WATER_LEVEL = 0.0;

/**
 * Continuous, smooth organic terrain with 4 seamlessly blended biomes,
 * a central crystal lake, a meandering river, and an alpine waterfall cliff.
 * Uses smooth continuous heightfield meshes (zero block/voxel geometry).
 */
export class WorldTerrain {
  public readonly noise: OrganicNoise;
  public readonly mesh: THREE.Mesh;
  public readonly waterfallOrigin = new THREE.Vector3(-12, 16.5, -46);
  public readonly lakeCenter = new THREE.Vector2(-10, -8);
  public readonly stoneCircleCenter = new THREE.Vector2(76, 16);
  public readonly spawnPoint = new THREE.Vector2(14, 24);

  constructor(seed = 4207) {
    this.noise = new OrganicNoise(seed);
    this.mesh = this.buildTerrainMesh();
  }

  /** Evaluates smooth biome influence weights at (x, z) */
  public getBiomeWeights(x: number, z: number): BiomeWeights {
    const warpX = x + this.noise.fbm(x * 0.012, z * 0.012, 3) * 26;
    const warpZ = z + this.noise.fbm(x * 0.012 + 41, z * 0.012 - 19, 3) * 26;

    // North -> Snowy Mountains
    const mountain = smoothstep(-28, -72, warpZ);
    // East -> Magical / Enchanted Forest
    const magical = smoothstep(26, 70, warpX) * (1 - mountain * 0.72);
    // West & Southwest -> Temperate Forest
    const forest = smoothstep(-6, -54, warpX) * (1 - mountain * 0.65);
    // Central-South -> Meadow & Lakeside Plains
    const meadowBase = Math.max(0.05, 1 - Math.min(1, mountain + magical + forest));

    const sum = mountain + magical + forest + meadowBase;
    return {
      meadow: meadowBase / sum,
      forest: forest / sum,
      mountain: mountain / sum,
      magical: magical / sum,
    };
  }

  public getPrimaryBiome(x: number, z: number): BiomeType {
    const w = this.getBiomeWeights(x, z);
    const h = this.getHeight(x, z);
    if (w.mountain > 0.38 || h > 16.5) return 'mountain';
    if (w.magical > 0.42) return 'magical';
    if (w.forest > 0.42) return 'forest';
    return 'meadow';
  }

  public getBiomeDisplayName(biome: BiomeType): string {
    switch (biome) {
      case 'meadow':
        return 'Planícies do Lago Cristal';
      case 'forest':
        return 'Floresta Temperada';
      case 'mountain':
        return 'Montanhas Nevadas';
      case 'magical':
        return 'Mata Encantada';
    }
  }

  /** River centerline X coordinate as a function of Z (flows from waterfall into lake and south-east) */
  public getRiverCenterX(z: number): number {
    return -12 + Math.sin(z * 0.045) * 9.5 + Math.cos(z * 0.022) * 4;
  }

  /** 0..1 mask indicating proximity to the meandering stream feeding the lake */
  public getRiverFactor(x: number, z: number): number {
    // Upper river from waterfall cliff (-46) into lake (-22)
    if (z < -47 || z > 110) return 0;
    const cx = this.getRiverCenterX(z);
    const dist = Math.abs(x - cx);
    const width = z < -20 ? 5.8 : 7.2;
    const riverMask = 1 - smoothstep(width * 0.35, width * 1.45, dist);
    // Taper out south of z = 95
    const endFade = 1 - smoothstep(82, 108, z);
    return riverMask * endFade;
  }

  /** 0..1 mask indicating smooth organic dirt trail connecting meadow, forest, and magical grove */
  public getPathFactor(x: number, z: number): number {
    // Curved path running roughly along z = 28 + sin(x * 0.05) * 8 from x = -48 to x = 72
    if (x < -55 || x > 78) return 0;
    const pathZ = 28 + Math.sin(x * 0.052) * 8.5;
    const d = Math.abs(z - pathZ);
    const fadeEnds = smoothstep(-55, -35, x) * (1 - smoothstep(62, 78, x));
    return (1 - smoothstep(1.3, 3.6, d)) * fadeEnds;
  }

  /** Analytical continuous height at any world (x, z) */
  public getHeight(x: number, z: number): number {
    const w = this.getBiomeWeights(x, z);

    // Base rolling organic hills
    const broad = this.noise.warpedFbm(x * 0.0085, z * 0.0085, 0.48);
    const medium = this.noise.fbm(x * 0.024 + 13.4, z * 0.024 - 7.1, 4);
    const fine = this.noise.noise2D(x * 0.08, z * 0.08) * 0.35;

    // Meadow: gentle sunlit slopes suitable for home building
    const hMeadow = 2.6 + broad * 4.5 + medium * 1.6 + fine * 0.35;

    // Temperate forest: undulating wooded hills & hollows
    const hForest = 4.5 + broad * 8.8 + medium * 3.1 + fine * 0.6;

    // Magical forest: sculpted ancient terraces & mystical knolls
    const hMagical = 3.8 + broad * 7.2 + medium * 2.4 + fine * 0.5;

    // Snowy Mountains: dramatic irregular ridged alpine peaks
    const ridge = this.noise.ridged(x * 0.014 - 4.2, z * 0.014 + 2.8, 4);
    const northRise = smoothstep(-28, -110, z);
    const hMountain = 7.5 + ridge * 38.0 * (0.45 + 0.55 * northRise) + medium * 4.2 + fine * 0.8;

    let h =
      hMeadow * w.meadow +
      hForest * w.forest +
      hMagical * w.magical +
      hMountain * w.mountain;

    // Natural perimeter alpine ring so the world feels enclosed by distant ranges
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    const borderMountain = smoothstep(WORLD_HALF - 42, WORLD_HALF, edgeDist);
    h += borderMountain * (16 + this.noise.ridged(x * 0.02, z * 0.02, 3) * 20);

    // Carve smooth Crystal Lake basin
    const dxL = (x - this.lakeCenter.x) / 27;
    const dzL = (z - this.lakeCenter.y) / 22;
    const lakeAngle = Math.atan2(dzL, dxL);
    const lakeWobble = 1 + 0.14 * Math.sin(lakeAngle * 3 + 0.6) + 0.08 * Math.cos(lakeAngle * 5 - 0.4);
    const lakeDist = Math.hypot(dxL, dzL) / lakeWobble;
    if (lakeDist < 1.35) {
      const basinT = 1 - smoothstep(0.55, 1.32, lakeDist);
      const lakeBed = -4.2 + medium * 0.9;
      h = lerp(h, lakeBed, basinT);
    }

    // Carve Waterfall Cliff terrace & plunge pool at (-12, -46)
    const wfDist = Math.hypot(x - this.waterfallOrigin.x, z - (this.waterfallOrigin.z + 6));
    if (wfDist < 16) {
      const poolT = 1 - smoothstep(3.5, 13.5, wfDist);
      if (z > this.waterfallOrigin.z) {
        h = lerp(h, -2.1, poolT * smoothstep(this.waterfallOrigin.z - 1, this.waterfallOrigin.z + 5, z));
      }
    }
    // Raise the cliff ledge immediately behind waterfall so water visibly cascades down
    const behindWf = Math.hypot((x - this.waterfallOrigin.x) * 0.7, (z - (this.waterfallOrigin.z - 8)) * 0.85);
    if (behindWf < 22) {
      const ledgeT = (1 - smoothstep(6, 22, behindWf)) * (1 - smoothstep(this.waterfallOrigin.z - 3, this.waterfallOrigin.z + 2, z));
      h = Math.max(h, lerp(h, 17.5 + medium * 1.4, ledgeT));
    }

    // Carve meandering river channel smoothly into the terrain
    const river = this.getRiverFactor(x, z);
    if (river > 0.001 && z > this.waterfallOrigin.z + 2) {
      h = lerp(h, -1.65, river * 0.92);
    }

    // Gently flatten a scenic terrace around spawn & village building meadow
    const spawnDist = Math.hypot(x - 20, z - 28);
    if (spawnDist < 22) {
      const flatT = (1 - smoothstep(8, 22, spawnDist)) * 0.65;
      h = lerp(h, 3.1, flatT);
    }

    // Gently flatten the sacred Curupira stone circle clearing in the Magical Forest
    const circleDist = Math.hypot(x - this.stoneCircleCenter.x, z - this.stoneCircleCenter.y);
    if (circleDist < 15) {
      const flatC = (1 - smoothstep(6, 15, circleDist)) * 0.78;
      h = lerp(h, 5.2, flatC);
    }

    return h;
  }

  /** Surface normal via central differences */
  public getNormal(x: number, z: number): THREE.Vector3 {
    const eps = 0.75;
    const hL = this.getHeight(x - eps, z);
    const hR = this.getHeight(x + eps, z);
    const hD = this.getHeight(x, z - eps);
    const hU = this.getHeight(x, z + eps);
    return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
  }

  public getSlope(x: number, z: number): number {
    return 1 - this.getNormal(x, z).y;
  }

  public isInWater(x: number, z: number): boolean {
    return this.getHeight(x, z) < WATER_LEVEL - 0.12;
  }

  private buildTerrainMesh(): THREE.Mesh {
    const segments = 220;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const count = pos.count;
    const colors = new Float32Array(count * 3);

    // Rich stylized-realistic fantasy biome color palette
    const colMeadowGrass = new THREE.Color('#5a8f49');
    const colMeadowSun = new THREE.Color('#7aa955');
    const colForestFloor = new THREE.Color('#396437');
    const colForestMoss = new THREE.Color('#47713e');
    const colMagicalMoss = new THREE.Color('#275f5b');
    const colMagicalGlow = new THREE.Color('#367e7b');
    const colAlpineGrass = new THREE.Color('#5c7056');
    const colSnow = new THREE.Color('#e8eff5');
    const colRock = new THREE.Color('#6f7479');
    const colDarkCliff = new THREE.Color('#4d535c');
    const colSand = new THREE.Color('#cbb68e');
    const colWetBed = new THREE.Color('#5b6959');
    const colDirtPath = new THREE.Color('#9c7e58');

    const cTmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getHeight(x, z);
      pos.setY(i, y);
    }

    geo.computeVertexNormals();
    const normals = geo.attributes.normal as THREE.BufferAttribute;

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = normals.getY(i);
      const slope = 1 - ny;

      const w = this.getBiomeWeights(x, z);
      const nVar = clamp(this.noise.fbm(x * 0.055, z * 0.055, 3) * 0.5 + 0.5, 0, 1);

      // Blend biome base colors smoothly
      const meadowC = colMeadowGrass.clone().lerp(colMeadowSun, nVar);
      const forestC = colForestFloor.clone().lerp(colForestMoss, nVar);
      const magicalC = colMagicalMoss.clone().lerp(colMagicalGlow, nVar);
      const mountainBase = colAlpineGrass.clone().lerp(colRock, smoothstep(8, 16, y));

      cTmp.setRGB(
        meadowC.r * w.meadow + forestC.r * w.forest + magicalC.r * w.magical + mountainBase.r * w.mountain,
        meadowC.g * w.meadow + forestC.g * w.forest + magicalC.g * w.magical + mountainBase.g * w.mountain,
        meadowC.b * w.meadow + forestC.b * w.forest + magicalC.b * w.magical + mountainBase.b * w.mountain,
      );

      // Dirt trail blending
      const pathT = this.getPathFactor(x, z);
      if (pathT > 0.01 && y > 0.7) {
        cTmp.lerp(colDirtPath, pathT * 0.78);
      }

      // Sandy / pebble shoreline near water
      if (y < 1.55) {
        const sandT = 1 - smoothstep(0.15, 1.55, y);
        cTmp.lerp(colSand, sandT * 0.82);
        if (y < -0.2) {
          const bedT = smoothstep(-0.2, -2.5, y);
          cTmp.lerp(colWetBed, bedT * 0.75);
        }
      }

      // Exposed cliff granite on steep slopes
      const rockT = smoothstep(0.16, 0.36, slope);
      if (rockT > 0.01) {
        const rockTone = colRock.clone().lerp(colDarkCliff, clamp(slope * 1.4, 0, 1));
        cTmp.lerp(rockTone, rockT);
      }

      // Snow accumulation on snowy mountains & high peaks (less snow on sheer vertical cliffs)
      const snowLine = 12.2 + nVar * 3.8 - w.mountain * 4.5;
      const snowT = smoothstep(snowLine, snowLine + 5.2, y) * (1 - smoothstep(0.28, 0.52, slope));
      if (snowT > 0.01) {
        cTmp.lerp(colSnow, snowT);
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
      roughness: 0.88,
      metalness: 0.02,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.name = 'OrganicWorldTerrain';
    return mesh;
  }
}
