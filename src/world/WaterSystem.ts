import * as THREE from 'three';
import { getProceduralTextures } from '../core/Textures';
import { WATER_LEVEL, WORLD_SIZE, WorldTerrain } from './WorldTerrain';

/**
 * Stylized realistic fantasy water system:
 * - Animated reflective lake & river shader with depth color, Fresnel sky bounce,
 *   organic wave ripples, shoreline foam, and sunlit/moonlit specular sparkle.
 * - Animated cascading waterfall with flowing foam & rising mist spray particles.
 * - Living school of 3D fish swimming smoothly under the clear lake water.
 */
export class WaterSystem {
  public readonly group = new THREE.Group();
  private readonly waterUniforms: Record<string, THREE.IUniform>;
  private readonly waterfallUniforms: Record<string, THREE.IUniform>;
  private readonly mistParticles: THREE.Points;
  private readonly mistBasePos: Float32Array;
  private readonly fishes: Array<{ mesh: THREE.Group; angle: number; radius: number; speed: number; depth: number; center: THREE.Vector2 }> = [];

  constructor(private readonly terrain: WorldTerrain) {
    this.group.name = 'WaterSystem';

    // 1. Main reflective lake & river water plane
    this.waterUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
      uSunColor: { value: new THREE.Color('#fff5dc') },
      uSkyColor: { value: new THREE.Color('#7ec8e8') },
      uDeepColor: { value: new THREE.Color('#0c4f68') },
      uShallowColor: { value: new THREE.Color('#32a8a4') },
      uFogColor: { value: new THREE.Color('#a8d4e6') },
      uFogNear: { value: 65.0 },
      uFogFar: { value: 230.0 },
    };

    const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE * 0.9, WORLD_SIZE * 0.9, 128, 128);
    waterGeo.rotateX(-Math.PI / 2);

    // Store terrain depth per water vertex so shoreline foam & depth absorption look organic
    const pos = waterGeo.attributes.position as THREE.BufferAttribute;
    const depths = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const th = this.terrain.getHeight(wx, wz);
      depths[i] = Math.max(0, WATER_LEVEL - th);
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
          float w1 = sin(p.x * 0.38 + uTime * 1.65) * cos(p.z * 0.31 + uTime * 1.25);
          float w2 = sin((p.x * 0.72 - p.z * 0.58) + uTime * 2.15) * 0.5;
          float amp = smoothstep(0.0, 0.65, aDepth) * 0.095;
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
          // Animated organic surface normal perturbation
          float nx = cos(vWorldPos.x * 0.85 + uTime * 2.1) * 0.11 + sin(vWorldPos.z * 1.45 - uTime * 1.8) * 0.08;
          float nz = sin(vWorldPos.z * 0.92 + uTime * 1.9) * 0.11 + cos(vWorldPos.x * 1.35 + uTime * 2.4) * 0.08;
          vec3 N = normalize(vec3(nx, 1.0, nz));
          vec3 V = normalize(cameraPosition - vWorldPos);

          // Depth-driven watercolor gradient
          float depthT = clamp(vDepth / 3.4, 0.0, 1.0);
          vec3 waterCol = mix(uShallowColor, uDeepColor, smoothstep(0.0, 1.0, depthT));

          // Fresnel sky reflection
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
          waterCol = mix(waterCol, uSkyColor, clamp(fresnel * 0.72 + 0.08, 0.0, 0.82));

          // Sun/moon specular glints
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 96.0);
          waterCol += uSunColor * spec * 0.95;

          // Subtle caustic shimmer in shallows
          float shimmer = sin(vWorldPos.x * 1.7 + uTime * 2.3) * sin(vWorldPos.z * 1.9 - uTime * 1.7);
          waterCol += vec3(0.07, 0.12, 0.12) * max(shimmer, 0.0) * (1.0 - depthT);

          // Soft organic shoreline foam
          float foamBand = (1.0 - smoothstep(0.03, 0.42, vDepth));
          float foamRipple = smoothstep(0.15, 0.65, sin(vWorldPos.x * 1.3 + vWorldPos.z * 1.1 + uTime * 2.6 + vWave * 2.0) * 0.5 + 0.5);
          float foam = foamBand * (0.45 + 0.55 * foamRipple);
          waterCol = mix(waterCol, vec3(0.92, 0.97, 0.99), foam * 0.68);

          // Distance atmospheric fog
          float camDist = length(cameraPosition - vWorldPos);
          float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
          waterCol = mix(waterCol, uFogColor, fogFactor);

          float alpha = mix(0.62, 0.92, depthT);
          alpha = max(alpha, foam * 0.85);
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
    });

    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = WATER_LEVEL;
    waterMesh.renderOrder = 2;
    this.group.add(waterMesh);

    // 2. Animated Cascading Waterfall at northern cliff
    this.waterfallUniforms = {
      uTime: { value: 0 },
      uTint: { value: new THREE.Color('#7de0eb') },
    };

    const wfGeo = new THREE.CylinderGeometry(3.4, 4.8, 17.5, 22, 18, true, -Math.PI * 0.35, Math.PI * 0.7);
    const wfPos = wfGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < wfPos.count; i++) {
      const y = wfPos.getY(i);
      const t = (y + 8.75) / 17.5; // 0 bottom .. 1 top
      // Smooth curved arc pouring outward from cliff
      const forwardPush = Math.sin((1 - t) * Math.PI * 0.5) * 3.8;
      wfPos.setZ(i, wfPos.getZ(i) + forwardPush);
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
          float flow1 = sin(vUv.x * 26.0 + sin(vUv.y * 8.0 + uTime * 3.2)) * 0.5 + 0.5;
          float flow2 = sin(vUv.y * 22.0 + uTime * 8.5 + vUv.x * 9.0) * 0.5 + 0.5;
          float streaks = mix(flow1, flow2, 0.55);
          float edgeFade = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
          float bottomSplash = 1.0 - smoothstep(0.0, 0.28, vUv.y);
          vec3 col = mix(uTint, vec3(0.95, 0.99, 1.0), clamp(streaks * 0.65 + bottomSplash * 0.75, 0.0, 1.0));
          float alpha = (0.48 + streaks * 0.35 + bottomSplash * 0.25) * edgeFade;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
        }
      `,
    });

    const waterfallMesh = new THREE.Mesh(wfGeo, wfMat);
    waterfallMesh.position.set(
      this.terrain.waterfallOrigin.x,
      8.0,
      this.terrain.waterfallOrigin.z - 0.5,
    );
    waterfallMesh.renderOrder = 3;
    this.group.add(waterfallMesh);

    // 3. Rising waterfall mist & spray particles
    const mistCount = 110;
    const mistPositions = new Float32Array(mistCount * 3);
    this.mistBasePos = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      const rx = (Math.random() - 0.5) * 9.5;
      const ry = Math.random() * 5.2;
      const rz = (Math.random() - 0.5) * 6.5;
      this.mistBasePos[i * 3] = this.terrain.waterfallOrigin.x + rx;
      this.mistBasePos[i * 3 + 1] = WATER_LEVEL + 0.4 + ry;
      this.mistBasePos[i * 3 + 2] = this.terrain.waterfallOrigin.z + 5.2 + rz;
      mistPositions[i * 3] = this.mistBasePos[i * 3];
      mistPositions[i * 3 + 1] = this.mistBasePos[i * 3 + 1];
      mistPositions[i * 3 + 2] = this.mistBasePos[i * 3 + 2];
    }
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPositions, 3));
    const mistMat = new THREE.PointsMaterial({
      color: '#e8f8ff',
      map: getProceduralTextures().softParticle,
      size: 2.35,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      alphaTest: 0.01,
    });
    this.mistParticles = new THREE.Points(mistGeo, mistMat);
    this.group.add(this.mistParticles);

    // 4. Aquatic wildlife: Organic sculpted fish swimming beneath Crystal Lake
    this.spawnLakeFish();
  }

  private spawnLakeFish(): void {
    const fishColors = ['#e07a3f', '#d9a441', '#4aa3c7', '#e5c158'];
    for (let i = 0; i < 12; i++) {
      const fish = new THREE.Group();
      const bodyGeo = new THREE.SphereGeometry(0.24, 10, 8);
      bodyGeo.scale(1.85, 0.72, 0.55);
      const mat = new THREE.MeshStandardMaterial({
        color: fishColors[i % fishColors.length],
        roughness: 0.32,
        metalness: 0.25,
      });
      const body = new THREE.Mesh(bodyGeo, mat);
      fish.add(body);

      const tailGeo = new THREE.ConeGeometry(0.16, 0.34, 6);
      tailGeo.rotateZ(-Math.PI / 2);
      const tail = new THREE.Mesh(tailGeo, mat);
      tail.position.x = -0.45;
      tail.name = 'tail';
      fish.add(tail);

      const radius = 5.5 + (i % 5) * 3.1;
      const angle = (i / 12) * Math.PI * 2;
      const depth = -0.48 - (i % 3) * 0.35;
      const center = new THREE.Vector2(
        this.terrain.lakeCenter.x + (i % 2 === 0 ? 2 : -3),
        this.terrain.lakeCenter.y + (i % 3) * 2 - 2,
      );
      this.group.add(fish);
      this.fishes.push({
        mesh: fish,
        angle,
        radius,
        speed: 0.24 + (i % 4) * 0.08,
        depth,
        center,
      });
    }
  }

  public update(
    dt: number,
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

    // Animate rising waterfall spray mist
    const mPos = this.mistParticles.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mPos.count; i++) {
      const cycle = (elapsed * 0.55 + i * 0.13) % 1.0;
      mPos.setX(i, this.mistBasePos[i * 3] + Math.sin(elapsed * 1.4 + i) * 0.9);
      mPos.setY(i, WATER_LEVEL + 0.3 + cycle * 4.8);
      mPos.setZ(i, this.mistBasePos[i * 3 + 2] + cycle * 2.2);
    }
    mPos.needsUpdate = true;

    // Animate swimming fish in smooth undulating curves
    for (const f of this.fishes) {
      f.angle += f.speed * dt;
      const x = f.center.x + Math.cos(f.angle) * f.radius;
      const z = f.center.y + Math.sin(f.angle) * (f.radius * 0.82);
      const y = Math.max(this.terrain.getHeight(x, z) + 0.35, WATER_LEVEL + f.depth);
      f.mesh.position.set(x, Math.min(WATER_LEVEL - 0.3, y), z);
      f.mesh.rotation.y = -f.angle + Math.PI / 2;
      const tail = f.mesh.getObjectByName('tail');
      if (tail) tail.rotation.y = Math.sin(elapsed * 11 + f.angle) * 0.38;
    }
  }
}
