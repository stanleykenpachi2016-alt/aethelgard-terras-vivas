import * as THREE from 'three';
import { SeasonType } from '../atmosphere/AtmosphereSystem';
import { seededRandom } from '../core/Noise';
import { WATER_LEVEL, WorldTerrain } from './WorldTerrain';

/**
 * Breath-of-the-Wild GPU-Instanced Wind-Swaying 3D Grass Meadow (1 SINGLE draw call!).
 * - Builds an organically curved 3-blade tapered grass tuft geometry.
 * - Carpets 3,800 lush tufts across sunlit clearings, hills, cottage edges, and riverbanks.
 * - Custom vertex shader drives rolling wind gusts across the valley with root-to-tip
 *   sunlit chartreuse-emerald shading and seasonal color transitions (Spring/Summer/Autumn/Winter).
 */
export class GrassField {
  public readonly mesh: THREE.InstancedMesh;
  private readonly uniforms: Record<string, THREE.IUniform>;

  constructor(private readonly terrain: WorldTerrain) {
    const geo = this.createCurvedTuftGeometry();

    this.uniforms = {
      uTime: { value: 0 },
      uWind: { value: 1.0 },
      uBaseColor: { value: new THREE.Color('#275923') },
      uTipColor: { value: new THREE.Color('#8bc443') },
      uSunColor: { value: new THREE.Color('#ffdfa0') },
      uFogColor: { value: new THREE.Color('#bde2f4') },
      uFogNear: { value: 52.0 },
      uFogFar: { value: 175.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uWind;
        varying float vHeight;
        varying float vWave;
        varying float vCamDist;

        void main() {
          vHeight = clamp(position.y / 0.68, 0.0, 1.0);
          vec4 worldOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);

          // Rolling Breath-of-the-Wild wind gusts sweeping diagonally across the valley
          float gust = sin(worldOrigin.x * 0.14 + worldOrigin.z * 0.11 + uTime * 2.1) * 0.65
                     + sin(worldOrigin.x * 0.32 - worldOrigin.z * 0.24 + uTime * 3.4) * 0.35;
          vWave = gust * 0.5 + 0.5;

          vec3 p = position;
          float bend = vHeight * vHeight * (0.18 + 0.14 * uWind) * (0.55 + gust * 0.75);
          p.x += bend;
          p.z += bend * 0.45;
          p.y -= abs(bend) * 0.16;

          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vCamDist = length(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uBaseColor;
        uniform vec3 uTipColor;
        uniform vec3 uSunColor;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;

        varying float vHeight;
        varying float vWave;
        varying float vCamDist;

        void main() {
          // Root-to-tip painterly grass gradient + sunlit wind crest sheen
          vec3 col = mix(uBaseColor, uTipColor, pow(vHeight, 0.78));
          col += uSunColor * (0.16 * vWave * vHeight);

          // Distance atmospheric aerial perspective
          float fogT = smoothstep(uFogNear, uFogFar, vCamDist);
          col = mix(col, uFogColor, fogT);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const maxCount = 4800;
    const rand = seededRandom(4099);
    const dummy = new THREE.Object3D();
    const matrices: THREE.Matrix4[] = [];

    for (let attempt = 0; attempt < 11500 && matrices.length < maxCount; attempt++) {
      const r = Math.pow(rand(), 0.72) * 86;
      const a = rand() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = this.terrain.getHeight(x, z);

      if (y < WATER_LEVEL + 0.75 || y > 16.5) continue;
      if (this.terrain.getSlope(x, z) > 0.36) continue;
      if (this.terrain.getPathFactor(x, z) > 0.28) continue;
      if (Math.hypot(x - this.terrain.cottageCenter.x, z - this.terrain.cottageCenter.y) < 5.2) continue;
      if (Math.hypot(x + 23, z + 39) < 5.0) continue;

      dummy.position.set(x, y - 0.04, z);
      dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
      const s = 0.78 + rand() * 0.65;
      dummy.scale.set(s, s * (0.75 + rand() * 0.45), s);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }

    this.mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      this.mesh.setMatrixAt(i, matrices[i]);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'StylizedWindGrassField';
  }

  /** Builds a delicate 5-blade curved BotW grass tuft (slender organic blades, zero chunky triangles) */
  private createCurvedTuftGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const indices: number[] = [];
    let vOffset = 0;

    const addBlade = (angle: number, ox: number, oz: number, height: number, width: number, curve: number) => {
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const steps = 3;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const w = width * (1 - t * 0.94);
        const y = height * t;
        const bend = curve * t * t;
        const lx = -w * 0.5;
        const rx = w * 0.5;
        positions.push(
          ox + lx * ca - bend * sa,
          y,
          oz + lx * sa + bend * ca,
          ox + rx * ca - bend * sa,
          y,
          oz + rx * sa + bend * ca,
        );
      }
      for (let i = 0; i < steps; i++) {
        const a = vOffset + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
      vOffset += (steps + 1) * 2;
    };

    addBlade(0.0, 0.0, 0.0, 0.54, 0.058, 0.14);
    addBlade(1.25, 0.12, 0.07, 0.46, 0.052, 0.13);
    addBlade(2.5, -0.11, 0.09, 0.5, 0.054, 0.15);
    addBlade(3.8, -0.09, -0.1, 0.42, 0.05, 0.12);
    addBlade(5.1, 0.1, -0.09, 0.48, 0.052, 0.14);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  public update(
    elapsed: number,
    windStrength: number,
    season: SeasonType,
    sunColor: THREE.Color,
    fogColor: THREE.Color,
    nightFactor: number,
  ): void {
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uWind.value = windStrength;
    this.uniforms.uSunColor.value.copy(sunColor);
    this.uniforms.uFogColor.value.copy(fogColor);

    const base =
      season === 'autumn'
        ? new THREE.Color('#6b4f21')
        : season === 'winter'
          ? new THREE.Color('#748787')
          : season === 'summer'
            ? new THREE.Color('#346e26')
            : new THREE.Color('#3a752a');

    const tip =
      season === 'autumn'
        ? new THREE.Color('#e0a33f')
        : season === 'winter'
          ? new THREE.Color('#d8e6ed')
          : season === 'summer'
            ? new THREE.Color('#8ecf44')
            : new THREE.Color('#a4dc52');

    const nightDim = 1 - nightFactor * 0.62;
    this.uniforms.uBaseColor.value.copy(base).multiplyScalar(nightDim);
    this.uniforms.uTipColor.value.copy(tip).multiplyScalar(nightDim);
  }
}
