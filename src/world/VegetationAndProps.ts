import * as THREE from 'three';
import { seededRandom } from '../core/Noise';
import { getProceduralTextures } from '../core/Textures';
import { WATER_LEVEL, WORLD_HALF, WorldTerrain } from './WorldTerrain';

export interface WorldTreePlacement {
  x: number;
  y: number;
  z: number;
  biome: 'oak' | 'pine' | 'magical';
  scale: number;
}

/**
 * Generates organic, smooth 3D vegetation & environmental storytelling landmarks:
 * - Sculpted multi-layered deciduous oaks & birches (Temperate Forest & Meadow)
 * - Snow-dusted alpine conifers (Snowy Mountains)
 * - Bioluminescent ancient twisted trees & glowing mushrooms (Magical Forest)
 * - Swaying wildflowers, shoreline reeds, mossy granite boulders
 * - Cozy lakeside wooden pier, village signpost, and ancient Curupira standing stones
 * ZERO cubic/voxel blocks anywhere.
 */
export class VegetationAndProps {
  public readonly group = new THREE.Group();
  public readonly treePlacements: WorldTreePlacement[] = [];
  private readonly swayObjects: Array<{ obj: THREE.Object3D; phase: number; amp: number }> = [];
  private readonly magicalGlowMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly lanternLights: THREE.PointLight[] = [];

  constructor(private readonly terrain: WorldTerrain) {
    this.group.name = 'VegetationAndProps';
    this.populateTrees();
    this.populateGroundFlora();
    this.populateRocks();
    this.buildLakesidePierAndVillageProps();
    this.buildAncientStoneCircle();
  }

  private createOrganicBlobGeo(radius: number, detail = 2, seed = 1): THREE.BufferGeometry {
    const geo = new THREE.IcosahedronGeometry(radius, detail);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const rand = seededRandom(seed);
    // Smooth sinusoidal organic crown billowing (non-cubic)
    const p1 = rand() * 6.28;
    const p2 = rand() * 6.28;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n =
        1 +
        0.16 * Math.sin(vx * 2.1 + p1) * Math.cos(vz * 1.9 + p2) +
        0.11 * Math.sin(vy * 2.7 - p1);
      pos.setXYZ(i, vx * n, vy * (n * 0.86), vz * n);
    }
    geo.computeVertexNormals();
    return geo;
  }

  private populateTrees(): void {
    const rand = seededRandom(9901);
    const textures = getProceduralTextures();

    const barkOakMat = new THREE.MeshStandardMaterial({ map: textures.bark, color: '#8b6f54', roughness: 0.92 });
    const barkPineMat = new THREE.MeshStandardMaterial({ map: textures.bark, color: '#614838', roughness: 0.95 });
    const barkMagicMat = new THREE.MeshStandardMaterial({ map: textures.bark, color: '#584e6e', roughness: 0.85 });

    const oakLeafGeo = this.createOrganicBlobGeo(2.05, 2, 11);
    const oakLeafMat = new THREE.MeshStandardMaterial({ color: '#457b3b', roughness: 0.78 });
    const oakLeafMatAlt = new THREE.MeshStandardMaterial({ color: '#5b9244', roughness: 0.78 });

    const pineConeGeo = new THREE.ConeGeometry(2.15, 4.2, 9);
    const pineLeafMat = new THREE.MeshStandardMaterial({ color: '#294c3c', roughness: 0.86 });
    const pineSnowMat = new THREE.MeshStandardMaterial({ color: '#dce8f0', roughness: 0.72 });

    const magicLeafGeo = this.createOrganicBlobGeo(2.25, 2, 33);
    const magicLeafMat = new THREE.MeshStandardMaterial({
      color: '#2aa198',
      emissive: '#146b75',
      emissiveIntensity: 0.45,
      roughness: 0.55,
    });
    const magicBlossomMat = new THREE.MeshStandardMaterial({
      color: '#a875ff',
      emissive: '#6e3cd8',
      emissiveIntensity: 0.65,
      roughness: 0.45,
    });
    this.magicalGlowMaterials.push(magicLeafMat, magicBlossomMat);

    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.48, 4.6, 8);
    trunkGeo.translate(0, 2.3, 0);

    // Collect valid organic tree locations across biomes
    const oakTrunks: THREE.Matrix4[] = [];
    const oakCrownsA: THREE.Matrix4[] = [];
    const oakCrownsB: THREE.Matrix4[] = [];
    const pineTrunks: THREE.Matrix4[] = [];
    const pineTiers: THREE.Matrix4[] = [];
    const pineSnowCaps: THREE.Matrix4[] = [];
    const magicTrunks: THREE.Matrix4[] = [];
    const magicCrowns: THREE.Matrix4[] = [];
    const magicBlossoms: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();

    for (let i = 0; i < 640; i++) {
      const x = (rand() - 0.5) * (WORLD_HALF * 1.78);
      const z = (rand() - 0.5) * (WORLD_HALF * 1.78);

      const y = this.terrain.getHeight(x, z);
      if (y < WATER_LEVEL + 0.9 || y > 26) continue;
      if (this.terrain.getSlope(x, z) > 0.34) continue;
      if (this.terrain.getPathFactor(x, z) > 0.12) continue;

      // Keep spawn meadow & stone circle clear for sightlines & building
      if (Math.hypot(x - 18, z - 26) < 16) continue;
      if (Math.hypot(x - this.terrain.stoneCircleCenter.x, z - this.terrain.stoneCircleCenter.y) < 12) continue;
      if (Math.hypot(x - this.terrain.waterfallOrigin.x, z - this.terrain.waterfallOrigin.z) < 14) continue;

      const biome = this.terrain.getPrimaryBiome(x, z);
      // Meadow has sparse scattered shade trees; forests are lush
      if (biome === 'meadow' && rand() > 0.24) continue;

      const scale = 0.78 + rand() * 0.68;
      const rotY = rand() * Math.PI * 2;
      const leanX = (rand() - 0.5) * 0.08;
      const leanZ = (rand() - 0.5) * 0.08;

      if (biome === 'mountain' || y > 13.5) {
        this.treePlacements.push({ x, y, z, biome: 'pine', scale });
        dummy.position.set(x, y - 0.25, z);
        dummy.rotation.set(leanX, rotY, leanZ);
        dummy.scale.set(scale * 0.9, scale * 1.25, scale * 0.9);
        dummy.updateMatrix();
        pineTrunks.push(dummy.matrix.clone());

        for (let t = 0; t < 3; t++) {
          const ts = scale * (1.15 - t * 0.26);
          dummy.position.set(x, y + (2.7 + t * 2.15) * scale, z);
          dummy.rotation.set(leanX * 0.5, rotY + t * 0.8, leanZ * 0.5);
          dummy.scale.set(ts, ts * 0.95, ts);
          dummy.updateMatrix();
          pineTiers.push(dummy.matrix.clone());

          if (y > 10.5 || t === 2) {
            dummy.position.set(x, y + (3.25 + t * 2.15) * scale, z);
            dummy.scale.set(ts * 0.82, ts * 0.46, ts * 0.82);
            dummy.updateMatrix();
            pineSnowCaps.push(dummy.matrix.clone());
          }
        }
      } else if (biome === 'magical') {
        this.treePlacements.push({ x, y, z, biome: 'magical', scale });
        dummy.position.set(x, y - 0.25, z);
        dummy.rotation.set(leanX * 1.8, rotY, leanZ * 1.8);
        dummy.scale.set(scale * 1.05, scale * 1.35, scale * 1.05);
        dummy.updateMatrix();
        magicTrunks.push(dummy.matrix.clone());

        // Layered billowing glowing canopy
        const offsets: Array<[number, number, number, number]> = [
          [0, 5.8, 0, 1.25],
          [1.4, 5.0, 0.7, 0.88],
          [-1.3, 4.9, -0.8, 0.84],
        ];
        offsets.forEach(([ox, oy, oz, os], idx) => {
          dummy.position.set(x + ox * scale, y + oy * scale, z + oz * scale);
          dummy.rotation.set(0, rotY + idx * 1.2, 0);
          dummy.scale.setScalar(scale * os);
          dummy.updateMatrix();
          if (idx === 2 && rand() > 0.35) {
            magicBlossoms.push(dummy.matrix.clone());
          } else {
            magicCrowns.push(dummy.matrix.clone());
          }
        });
      } else {
        this.treePlacements.push({ x, y, z, biome: 'oak', scale });
        dummy.position.set(x, y - 0.25, z);
        dummy.rotation.set(leanX, rotY, leanZ);
        dummy.scale.set(scale, scale * 1.08, scale);
        dummy.updateMatrix();
        oakTrunks.push(dummy.matrix.clone());

        const clusters: Array<[number, number, number, number]> = [
          [0, 5.1, 0, 1.25],
          [1.35, 4.35, 0.55, 0.88],
          [-1.15, 4.5, -0.7, 0.92],
          [0.2, 4.4, -1.2, 0.78],
        ];
        clusters.forEach(([ox, oy, oz, os], idx) => {
          dummy.position.set(x + ox * scale, y + oy * scale, z + oz * scale);
          dummy.rotation.set(0, rotY + idx * 1.1, 0);
          dummy.scale.set(scale * os * 1.05, scale * os * 0.88, scale * os);
          dummy.updateMatrix();
          if (idx % 2 === 0) oakCrownsA.push(dummy.matrix.clone());
          else oakCrownsB.push(dummy.matrix.clone());
        });
      }
    }

    const addInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[], castShadow = true) => {
      if (matrices.length === 0) return;
      const im = new THREE.InstancedMesh(geo, mat, matrices.length);
      im.castShadow = castShadow;
      im.receiveShadow = true;
      for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
    };

    addInstanced(trunkGeo, barkOakMat, oakTrunks);
    addInstanced(oakLeafGeo, oakLeafMat, oakCrownsA);
    addInstanced(oakLeafGeo, oakLeafMatAlt, oakCrownsB);

    addInstanced(trunkGeo, barkPineMat, pineTrunks);
    addInstanced(pineConeGeo, pineLeafMat, pineTiers);
    addInstanced(pineConeGeo, pineSnowMat, pineSnowCaps, false);

    addInstanced(trunkGeo, barkMagicMat, magicTrunks);
    addInstanced(magicLeafGeo, magicLeafMat, magicCrowns);
    addInstanced(magicLeafGeo, magicBlossomMat, magicBlossoms);
  }

  private populateGroundFlora(): void {
    const rand = seededRandom(5512);
    const dummy = new THREE.Object3D();

    // Organic curved grass tufts (crossed curved blades)
    const grassGeo = new THREE.ConeGeometry(0.11, 0.72, 4);
    grassGeo.translate(0, 0.36, 0);
    const grassMat = new THREE.MeshStandardMaterial({ color: '#5e9643', roughness: 0.85 });

    const flowerStemGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.42, 5);
    flowerStemGeo.translate(0, 0.21, 0);
    const flowerHeadGeo = new THREE.SphereGeometry(0.11, 7, 6);
    flowerHeadGeo.scale(1.2, 0.55, 1.2);
    flowerHeadGeo.translate(0, 0.43, 0);

    const grassMats: THREE.Matrix4[] = [];
    const flowerYellowMats: THREE.Matrix4[] = [];
    const flowerLavenderMats: THREE.Matrix4[] = [];
    const flowerPoppyMats: THREE.Matrix4[] = [];
    const reedMats: THREE.Matrix4[] = [];
    const glowShroomCaps: THREE.Matrix4[] = [];
    const glowShroomStems: THREE.Matrix4[] = [];

    for (let i = 0; i < 1400; i++) {
      const x = (rand() - 0.5) * (WORLD_HALF * 1.55);
      const z = (rand() - 0.5) * (WORLD_HALF * 1.55);
      const y = this.terrain.getHeight(x, z);
      if (this.terrain.getSlope(x, z) > 0.32) continue;
      if (this.terrain.getPathFactor(x, z) > 0.2) continue;

      // Shoreline reeds right near water's edge
      if (y > WATER_LEVEL - 0.25 && y < WATER_LEVEL + 0.55) {
        dummy.position.set(x, y, z);
        dummy.rotation.set((rand() - 0.5) * 0.2, rand() * 6.28, (rand() - 0.5) * 0.2);
        dummy.scale.set(0.9, 1.4 + rand() * 1.1, 0.9);
        dummy.updateMatrix();
        reedMats.push(dummy.matrix.clone());
        continue;
      }

      if (y < WATER_LEVEL + 0.6 || y > 13.5) continue;

      const biome = this.terrain.getPrimaryBiome(x, z);
      if (biome === 'magical' && rand() < 0.28) {
        const s = 0.65 + rand() * 0.9;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, rand() * 6.28, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        glowShroomStems.push(dummy.matrix.clone());
        dummy.position.set(x, y + 0.42 * s, z);
        dummy.scale.set(s * 1.4, s * 0.65, s * 1.4);
        dummy.updateMatrix();
        glowShroomCaps.push(dummy.matrix.clone());
        continue;
      }

      // Grass blades
      dummy.position.set(x, y - 0.04, z);
      dummy.rotation.set((rand() - 0.5) * 0.35, rand() * 6.28, (rand() - 0.5) * 0.35);
      const gs = 0.7 + rand() * 0.85;
      dummy.scale.set(gs * 1.3, gs, gs * 1.3);
      dummy.updateMatrix();
      grassMats.push(dummy.matrix.clone());

      // Wildflowers clustered naturally in meadows & forests
      if ((biome === 'meadow' || biome === 'forest') && rand() < 0.26) {
        dummy.position.set(x + (rand() - 0.5) * 0.5, y, z + (rand() - 0.5) * 0.5);
        dummy.rotation.set(0, rand() * 6.28, 0);
        dummy.scale.setScalar(0.85 + rand() * 0.6);
        dummy.updateMatrix();
        const r = rand();
        if (r < 0.38) flowerYellowMats.push(dummy.matrix.clone());
        else if (r < 0.74) flowerLavenderMats.push(dummy.matrix.clone());
        else flowerPoppyMats.push(dummy.matrix.clone());
      }
    }

    const pushInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i]);
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
    };

    pushInst(grassGeo, grassMat, grassMats);
    pushInst(grassGeo, new THREE.MeshStandardMaterial({ color: '#789151', roughness: 0.85 }), reedMats);

    pushInst(flowerHeadGeo, new THREE.MeshStandardMaterial({ color: '#f3c63f', roughness: 0.55 }), flowerYellowMats);
    pushInst(flowerHeadGeo, new THREE.MeshStandardMaterial({ color: '#a27be8', roughness: 0.55 }), flowerLavenderMats);
    pushInst(flowerHeadGeo, new THREE.MeshStandardMaterial({ color: '#e3554f', roughness: 0.55 }), flowerPoppyMats);

    const shroomStemGeo = new THREE.CylinderGeometry(0.08, 0.14, 0.45, 7);
    shroomStemGeo.translate(0, 0.22, 0);
    const shroomCapGeo = new THREE.SphereGeometry(0.26, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const shroomGlowMat = new THREE.MeshStandardMaterial({
      color: '#5ef2e6',
      emissive: '#1bd6cc',
      emissiveIntensity: 0.9,
      roughness: 0.35,
    });
    this.magicalGlowMaterials.push(shroomGlowMat);
    pushInst(shroomStemGeo, new THREE.MeshStandardMaterial({ color: '#d7ddd9', roughness: 0.8 }), glowShroomStems);
    pushInst(shroomCapGeo, shroomGlowMat, glowShroomCaps);
  }

  private populateRocks(): void {
    const rand = seededRandom(3344);
    const rockGeo = this.createOrganicBlobGeo(1.1, 1, 77);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#767c82', roughness: 0.92, metalness: 0.05 });
    const dummy = new THREE.Object3D();
    const matrices: THREE.Matrix4[] = [];

    for (let i = 0; i < 140; i++) {
      const x = (rand() - 0.5) * (WORLD_HALF * 1.72);
      const z = (rand() - 0.5) * (WORLD_HALF * 1.72);
      const y = this.terrain.getHeight(x, z);
      if (y < WATER_LEVEL - 0.4) continue;
      if (this.terrain.getPathFactor(x, z) > 0.15) continue;

      const sx = 0.65 + rand() * 1.9;
      const sy = 0.45 + rand() * 1.15;
      const sz = 0.65 + rand() * 1.8;
      dummy.position.set(x, y - sy * 0.25, z);
      dummy.rotation.set(rand() * 0.5, rand() * 6.28, rand() * 0.5);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }

    const im = new THREE.InstancedMesh(rockGeo, rockMat, matrices.length);
    im.castShadow = true;
    im.receiveShadow = true;
    for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
    im.instanceMatrix.needsUpdate = true;
    this.group.add(im);
  }

  /** Cozy wooden lakeside pier & directional signpost near starting meadow */
  private buildLakesidePierAndVillageProps(): void {
    const textures = getProceduralTextures();
    const woodMat = new THREE.MeshStandardMaterial({ map: textures.woodPlank, roughness: 0.85 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ map: textures.bark, color: '#5c402c', roughness: 0.9 });

    const pier = new THREE.Group();
    const px = 8.5;
    const pz = 11.5;
    pier.position.set(px, WATER_LEVEL + 0.55, pz);
    pier.rotation.y = 0.52;

    // Deck planks
    for (let i = 0; i < 14; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.11, 0.48), woodMat);
      plank.position.set(0, 0, -i * 0.54);
      plank.castShadow = true;
      plank.receiveShadow = true;
      pier.add(plank);
    }
    // Support pilings reaching into the lake bed
    for (const side of [-1.2, 1.2]) {
      for (let j = 0; j < 4; j++) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.2, 8), darkWoodMat);
        post.position.set(side, -0.95, -j * 2.2 - 0.3);
        post.castShadow = true;
        pier.add(post);
      }
    }
    // Pier lantern at end
    const lanternPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.3, 8), darkWoodMat);
    lanternPost.position.set(1.2, 1.1, -6.9);
    pier.add(lanternPost);

    const lanternGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#ffe5a3', emissive: '#ff9f38', emissiveIntensity: 1.4 }),
    );
    lanternGlass.position.set(1.2, 2.25, -6.9);
    pier.add(lanternGlass);

    const pierLight = new THREE.PointLight('#ffaa44', 0.0, 14, 1.6);
    pierLight.position.set(1.2, 2.25, -6.9);
    pier.add(pierLight);
    this.lanternLights.push(pierLight);

    // Small moored wooden rowboat gently bobbing beside pier
    const boat = new THREE.Group();
    const hullGeo = new THREE.SphereGeometry(1.15, 14, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
    hullGeo.scale(0.85, 0.55, 1.9);
    const hull = new THREE.Mesh(hullGeo, woodMat);
    hull.castShadow = true;
    boat.add(hull);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.08, 0.32), darkWoodMat);
    bench.position.y = -0.15;
    boat.add(bench);
    boat.position.set(-2.35, -0.22, -5.2);
    boat.rotation.y = 0.25;
    pier.add(boat);
    this.swayObjects.push({ obj: boat, phase: 0.5, amp: 0.06 });

    this.group.add(pier);

    // Rustic village signpost at meadow crossroads
    const sx = 16;
    const sz = 27.5;
    const sy = this.terrain.getHeight(sx, sz);
    const signGroup = new THREE.Group();
    signGroup.position.set(sx, sy, sz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.7, 8), darkWoodMat);
    pole.position.y = 1.35;
    pole.castShadow = true;
    signGroup.add(pole);

    const arm1 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.22, 0.06), woodMat);
    arm1.position.set(0.45, 2.25, 0);
    arm1.rotation.y = 0.2;
    signGroup.add(arm1);

    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.06), woodMat);
    arm2.position.set(-0.4, 1.92, 0.05);
    arm2.rotation.y = -0.4;
    signGroup.add(arm2);

    this.group.add(signGroup);
  }

  /** Ancient folklore standing stone sanctuary in the Magical Forest (Curupira's Grove) */
  private buildAncientStoneCircle(): void {
    const cx = this.terrain.stoneCircleCenter.x;
    const cz = this.terrain.stoneCircleCenter.y;
    const cy = this.terrain.getHeight(cx, cz);

    const circle = new THREE.Group();
    circle.position.set(cx, cy, cz);

    const stoneMat = new THREE.MeshStandardMaterial({ color: '#58626e', roughness: 0.88 });
    const runeMat = new THREE.MeshStandardMaterial({
      color: '#4ef2d8',
      emissive: '#22d9bd',
      emissiveIntensity: 1.1,
      roughness: 0.3,
    });
    this.magicalGlowMaterials.push(runeMat);

    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const r = 7.2;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.68, 3.6 + (i % 3) * 0.7, 7), stoneMat);
      pillar.position.set(Math.cos(a) * r, 1.6, Math.sin(a) * r);
      pillar.rotation.set((i % 2 === 0 ? 1 : -1) * 0.06, a, 0.05);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      circle.add(pillar);

      const runeBand = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.045, 6, 12), runeMat);
      runeBand.rotation.x = Math.PI / 2;
      runeBand.position.set(Math.cos(a) * r, 2.2, Math.sin(a) * r);
      circle.add(runeBand);
    }

    // Floating enchanted forest crystal at center of sanctuary
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), runeMat);
    crystal.scale.set(0.75, 1.55, 0.75);
    crystal.position.y = 2.4;
    circle.add(crystal);
    this.swayObjects.push({ obj: crystal, phase: 0, amp: 0.22 });

    const shrineLight = new THREE.PointLight('#39ebd2', 1.6, 20, 1.5);
    shrineLight.position.y = 2.6;
    circle.add(shrineLight);

    this.group.add(circle);
  }

  public update(elapsed: number, nightFactor: number): void {
    // Gentle bobbing for moored boat & levitating shrine crystal
    for (const s of this.swayObjects) {
      if (s.amp > 0.15) {
        s.obj.position.y = 2.4 + Math.sin(elapsed * 1.8 + s.phase) * s.amp;
        s.obj.rotation.y = elapsed * 0.65;
      } else {
        s.obj.rotation.z = Math.sin(elapsed * 1.5 + s.phase) * s.amp;
        s.obj.rotation.x = Math.cos(elapsed * 1.2 + s.phase) * (s.amp * 0.6);
      }
    }

    // Intensify magical bioluminescence & lanterns smoothly at dusk/night
    const glowBoost = 0.4 + nightFactor * 1.15;
    for (const mat of this.magicalGlowMaterials) {
      mat.emissiveIntensity = glowBoost;
    }
    for (const light of this.lanternLights) {
      light.intensity = nightFactor * 2.8;
    }
  }
}
