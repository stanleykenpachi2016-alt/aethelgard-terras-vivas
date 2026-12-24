import * as THREE from 'three';
import { getProceduralTextures } from '../core/Textures';
import { WATER_LEVEL, WORLD_SIZE, WorldTerrain } from './WorldTerrain';

/**
 * Stylized BotW-inspired flowing crystal river & waterfall system:
 * - Animated downstream flow normals, turquoise-to-emerald depth gradient,
 *   sky Fresnel reflection, crisp stylized shoreline foam bands, and sun sparkle.
 * - Cascading northern hillside waterfall with soft radial mist clouds.
 */
export class WaterSystem {
  public readonly group = new THREE.Group();
  private readonly waterUniforms: Record<string, THREE.IUniform>;
  private readonly waterfallUniforms: Record<string, THREE.IUniform>;
  private readonly mistParticles: THREE.Points;
  private readonly mistBasePos: Float32Array;

  constructor(private readonly terrain: WorldTerrain) {
    this.group.name = 'StylizedRiverSystem';

    this.waterUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
      uSunColor: { value: new THREE.Color('#fff4d4') },
      uSkyColor: { value: new THREE.Color('#78c9ee') },
      uDeepColor: { value: new THREE.Color('#13697a') },
      uShallowColor: { value: new THREE.Color('#47c4b8') },
      uFogColor: { value: new THREE.Color('#b6dff2') },
      uFogNear: { value: 58.0 },
      uFogFar: { value: 195.0 },
    };

    const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE * 0.92, WORLD_SIZE * 0.92, 80, 80);
    waterGeo.rotateX(-Math.PI / 2);

    const pos = waterGeo.attributes.position as THREE.BufferAttribute;
    const depths = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      depths[i] = Math.max(0, WATER_LEVEL - this.terrain.getHeight(wx, wz));
    }
    waterGeo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

    const waterMat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aDepth;
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vDepth;
        varying float vWave;

        void main() {
          vec3 p = position;
          // Downstream flow animation along +X
          float w1 = sin(p.x * 0.48 - uTime * 2.15) * cos(p.z * 0.42 + uTime * 1.1);
          float w2 = sin((p.x * 0.85 + p.z * 0.55) - uTime * 2.65) * 0.45;
          float amp = smoothstep(0.0, 0.6, aDepth) * 0.085;
          p.y += (w1 + w2) * amp;
          vWave = w1 + w2;
          vDepth = aDepth;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;

        varying vec3 vWorldPos;
        varying float vDepth;
        varying float vWave;

        void main() {
          float nx = cos(vWorldPos.x * 0.9 - uTime * 2.6) * 0.12 + sin(vWorldPos.z * 1.5 + uTime * 1.6) * 0.07;
          float nz = sin(vWorldPos.z * 0.95 - uTime * 2.1) * 0.12 + cos(vWorldPos.x * 1.3 - uTime * 2.4) * 0.07;
          vec3 N = normalize(vec3(nx, 1.0, nz));
          vec3 V = normalize(cameraPosition - vWorldPos);

          float depthT = clamp(vDepth / 2.6, 0.0, 1.0);
          vec3 waterCol = mix(uShallowColor, uDeepColor, smoothstep(0.0, 1.0, depthT));

          // Stylized sky bounce reflection
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          waterCol = mix(waterCol, uSkyColor, clamp(fresnel * 0.68 + 0.1, 0.0, 0.8));

          // Crisp sunlit river glints
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 110.0);
          waterCol += uSunColor * spec * 1.05;

          // Painterly caustic bands moving downstream
          float flowCaustic = sin(vWorldPos.x * 1.6 - uTime * 2.8 + sin(vWorldPos.z * 1.2)) * 0.5 + 0.5;
          waterCol += vec3(0.1, 0.18, 0.16) * smoothstep(0.65, 0.96, flowCaustic) * (1.0 - depthT * 0.65);

          // Crisp stylized BotW shoreline foam rim
          float foamEdge = 1.0 - smoothstep(0.03, 0.45, vDepth);
          float foamWave = smoothstep(0.2, 0.72, sin(vWorldPos.x * 1.5 - uTime * 2.8 + vWorldPos.z * 1.1 + vWave * 2.4) * 0.5 + 0.5);
          float foam = foamEdge * (0.55 + 0.45 * foamWave);
          waterCol = mix(waterCol, vec3(0.95, 0.99, 1.0), foam * 0.78);

          float camDist = length(cameraPosition - vWorldPos);
          float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
          waterCol = mix(waterCol, uFogColor, fogFactor);

          float alpha = mix(0.66, 0.93, depthT);
          alpha = max(alpha, foam * 0.88);
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
    });

    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = WATER_LEVEL;
    waterMesh.renderOrder = 2;
    this.group.add(waterMesh);

    // Cascading forest waterfall at northern rocky cliff
    this.waterfallUniforms = {
      uTime: { value: 0 },
      uTint: { value: new THREE.Color('#7de4ee') },
    };

    const wfGeo = new THREE.CylinderGeometry(3.2, 4.6, 16.5, 22, 18, true, -Math.PI * 0.35, Math.PI * 0.7);
    const wfPos = wfGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < wfPos.count; i++) {
      const y = wfPos.getY(i);
      const t = (y + 8.25) / 16.5;
      wfPos.setZ(i, wfPos.getZ(i) + Math.sin((1 - t) * Math.PI * 0.5) * 3.6);
    }
    wfGeo.computeVertexNormals();

    const wfMat = new THREE.ShaderMaterial({
      uniforms: this.waterfallUniforms,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uTint;
        varying vec2 vUv;
        void main() {
          float flow1 = sin(vUv.x * 26.0 + sin(vUv.y * 8.0 + uTime * 3.4)) * 0.5 + 0.5;
          float flow2 = sin(vUv.y * 22.0 + uTime * 8.8 + vUv.x * 9.0) * 0.5 + 0.5;
          float streaks = mix(flow1, flow2, 0.55);
          float edgeFade = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
          float bottomSplash = 1.0 - smoothstep(0.0, 0.28, vUv.y);
          vec3 col = mix(uTint, vec3(0.96, 0.99, 1.0), clamp(streaks * 0.68 + bottomSplash * 0.78, 0.0, 1.0));
          float alpha = (0.5 + streaks * 0.35 + bottomSplash * 0.25) * edgeFade;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
        }
      `,
    });

    const waterfallMesh = new THREE.Mesh(wfGeo, wfMat);
    waterfallMesh.position.set(this.terrain.waterfallOrigin.x, 7.6, this.terrain.waterfallOrigin.z - 0.4);
    waterfallMesh.renderOrder = 3;
    this.group.add(waterfallMesh);

    // Soft radial waterfall mist puffs
    const mistCount = 95;
    const mistPositions = new Float32Array(mistCount * 3);
    this.mistBasePos = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      this.mistBasePos[i * 3] = this.terrain.waterfallOrigin.x + (Math.random() - 0.5) * 9.0;
      this.mistBasePos[i * 3 + 1] = WATER_LEVEL + 0.4 + Math.random() * 5.0;
      this.mistBasePos[i * 3 + 2] = this.terrain.waterfallOrigin.z + 5.0 + (Math.random() - 0.5) * 6.0;
      mistPositions[i * 3] = this.mistBasePos[i * 3];
      mistPositions[i * 3 + 1] = this.mistBasePos[i * 3 + 1];
      mistPositions[i * 3 + 2] = this.mistBasePos[i * 3 + 2];
    }
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPositions, 3));
    const mistMat = new THREE.PointsMaterial({
      color: '#eaf9ff',
      map: getProceduralTextures().softParticle,
      size: 2.5,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      alphaTest: 0.01,
    });
    this.mistParticles = new THREE.Points(mistGeo, mistMat);
    this.group.add(this.mistParticles);
  }

  public update(
    _dt: number,
    elapsed: number,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyColor: THREE.Color,
    fogColor: THREE.Color,
  ): void {
    this.waterUniforms.uTime.value = elapsed;
    this.waterUniforms.uSunDir.value.copy(sunDir);
    this.waterUniforms.uSunColor.value.copy(sunColor);
    this.waterUniforms.uSkyColor.value.copy(skyColor);
    this.waterUniforms.uFogColor.value.copy(fogColor);
    this.waterfallUniforms.uTime.value = elapsed;

    const mPos = this.mistParticles.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mPos.count; i++) {
      const cycle = (elapsed * 0.52 + i * 0.13) % 1.0;
      mPos.setX(i, this.mistBasePos[i * 3] + Math.sin(elapsed * 1.4 + i) * 0.9);
      mPos.setY(i, WATER_LEVEL + 0.35 + cycle * 4.8);
      mPos.setZ(i, this.mistBasePos[i * 3 + 2] + cycle * 2.2);
    }
    mPos.needsUpdate = true;
  }
}
