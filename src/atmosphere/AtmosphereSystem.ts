import * as THREE from 'three';
import { BiomeType, WeatherType } from '@shared/protocol';
import { clamp, lerp, smoothstep } from '../core/Noise';
import { getProceduralTextures } from '../core/Textures';

/**
 * Dynamic Day/Night Cycle & Weather System:
 * - Atmospheric gradient sky dome shader with sunrise, daylight, sunset, and starlit night.
 * - Sun & moon discs, twinkling starfield, drifting organic 3D cloud clusters, nocturnal fireflies.
 * - Dynamic weather (clear, cloudy, rain, storm, alpine snow) with precipitation particles & lighting.
 */
export class AtmosphereSystem {
  public readonly group = new THREE.Group();
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.Fog;

  /** Time in hours [0, 24). Starts at 9.5 (crisp golden-blue fantasy morning). */
  public worldTime = 9.5;
  /** Game hours per real minute (default ~1.6 hr/min -> full day in 15 min) */
  public timeSpeed = 1.0;
  public weather: WeatherType = 'clear';
  public autoWeather = true;

  public readonly sunDirection = new THREE.Vector3(0.4, 0.7, 0.3).normalize();
  public readonly sunColor = new THREE.Color('#fff5dd');
  public readonly skyColor = new THREE.Color('#7bc2e8');
  public readonly fogColor = new THREE.Color('#b6d9ec');
  public nightFactor = 0;

  private readonly skyUniforms: Record<string, THREE.IUniform>;
  private readonly sunDisc: THREE.Mesh;
  private readonly moonDisc: THREE.Mesh;
  private readonly stars: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly clouds: THREE.Group[] = [];
  private readonly cloudMat: THREE.MeshStandardMaterial;
  private readonly fireflies: THREE.Points;
  private readonly fireflyMat: THREE.PointsMaterial;
  private readonly fireflyBase: Float32Array;
  private readonly precipPoints: THREE.Points;
  private readonly precipMat: THREE.PointsMaterial;
  private readonly precipOffsets: Float32Array;

  private weatherTimer = 75;
  private lightningFlash = 0;

  constructor(scene: THREE.Scene) {
    this.group.name = 'AtmosphereSystem';

    // Hemisphere sky/ground ambient bounce light
    this.hemiLight = new THREE.HemisphereLight('#9dd3f5', '#4b5e3c', 0.9);
    this.group.add(this.hemiLight);

    // Primary dynamic Sun/Moon directional light with soft PCF shadows
    this.sunLight = new THREE.DirectionalLight('#fff6df', 2.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 220;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    // Smooth atmospheric distance fog
    this.fog = new THREE.Fog('#b6d9ec', 68, 235);
    scene.fog = this.fog;

    // 1. Atmospheric Gradient Sky Dome Shader
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#2c6bb5') },
      uHorizonColor: { value: new THREE.Color('#b9dff2') },
      uSunDir: { value: this.sunDirection.clone() },
      uSunGlowColor: { value: new THREE.Color('#ffdfb0') },
      uSunGlowStrength: { value: 0.45 },
    };

    const skyGeo = new THREE.SphereGeometry(320, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunGlowColor;
        uniform float uSunGlowStrength;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.58));
          float sunDot = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSunGlowColor * pow(sunDot, 10.0) * uSunGlowStrength;
          col += uSunGlowColor * pow(sunDot, 90.0) * (uSunGlowStrength * 0.9);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.group.add(skyDome);

    // 2. Sun & Moon discs
    this.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(9.5, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#fff7d6', fog: false }),
    );
    this.group.add(this.sunDisc);

    this.moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(6.8, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#d8e9ff', fog: false }),
    );
    this.group.add(this.moonDisc);

    // 3. Night Starfield
    const starCount = 520;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85);
      const r = 285;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const softSprite = getProceduralTextures().softParticle;
    this.starMat = new THREE.PointsMaterial({
      color: '#eef6ff',
      map: softSprite,
      size: 2.4,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.group.add(this.stars);

    // 4. Stylized Soft 3D Cloud Clusters drifting across the sky
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      opacity: 0.88,
      fog: false,
    });
    const puffGeo = new THREE.IcosahedronGeometry(5.5, 2);
    for (let c = 0; c < 18; c++) {
      const cluster = new THREE.Group();
      const puffs = 3 + (c % 3);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(puffGeo, this.cloudMat);
        puff.position.set((p - 1) * 5.2, (p % 2) * 1.4, ((p * 3) % 3 - 1) * 2.4);
        const s = 0.72 + ((c + p) % 4) * 0.24;
        puff.scale.set(s * 1.4, s * 0.58, s * 1.05);
        cluster.add(puff);
      }
      cluster.position.set(
        ((c * 43) % 280) - 140,
        58 + (c % 5) * 6,
        ((c * 67) % 280) - 140,
      );
      this.group.add(cluster);
      this.clouds.push(cluster);
    }

    // 5. Nocturnal Fireflies & Enchanted Wisps
    const ffCount = 140;
    const ffPos = new Float32Array(ffCount * 3);
    this.fireflyBase = new Float32Array(ffCount * 3);
    for (let i = 0; i < ffCount; i++) {
      // Concentrate heavily in Magical Forest (east) and Temperate Forest / Meadow
      const inMagic = i < 75;
      const x = inMagic ? 32 + Math.random() * 75 : -75 + Math.random() * 145;
      const z = inMagic ? -25 + Math.random() * 75 : -20 + Math.random() * 85;
      const y = 3 + Math.random() * 6.5;
      this.fireflyBase[i * 3] = x;
      this.fireflyBase[i * 3 + 1] = y;
      this.fireflyBase[i * 3 + 2] = z;
      ffPos[i * 3] = x;
      ffPos[i * 3 + 1] = y;
      ffPos[i * 3 + 2] = z;
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      color: '#a3ffda',
      map: softSprite,
      size: 0.72,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fireflies = new THREE.Points(ffGeo, this.fireflyMat);
    this.group.add(this.fireflies);

    // 6. Camera-centered Precipitation Particles (Rain / Alpine Snow)
    const pCount = 700;
    const pPos = new Float32Array(pCount * 3);
    this.precipOffsets = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      this.precipOffsets[i * 3] = (Math.random() - 0.5) * 62;
      this.precipOffsets[i * 3 + 1] = Math.random() * 34;
      this.precipOffsets[i * 3 + 2] = (Math.random() - 0.5) * 62;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    this.precipMat = new THREE.PointsMaterial({
      color: '#cfe8ff',
      map: softSprite,
      size: 0.42,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      alphaTest: 0.01,
    });
    this.precipPoints = new THREE.Points(pGeo, this.precipMat);
    this.group.add(this.precipPoints);
  }

  public getWeatherDisplayName(w: WeatherType = this.weather): string {
    switch (w) {
      case 'clear':
        return 'Céu Limpo';
      case 'cloudy':
        return 'Nublado';
      case 'rain':
        return 'Chuva Suave';
      case 'storm':
        return 'Tempestade';
      case 'snow':
        return 'Nevasca Alpina';
    }
  }

  public formatClock(): string {
    const h = Math.floor(this.worldTime) % 24;
    const m = Math.floor((this.worldTime - Math.floor(this.worldTime)) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  public advanceToDawn(): void {
    this.worldTime = 6.4;
  }

  public update(dt: number, elapsed: number, focusPos: THREE.Vector3, currentBiome: BiomeType): void {
    const clampedDt = Math.min(dt, 0.05);

    // Advance 24h cycle smoothly
    this.worldTime = (this.worldTime + (clampedDt * this.timeSpeed) / 36) % 24;

    // Periodic autonomous weather shifts
    if (this.autoWeather) {
      this.weatherTimer -= clampedDt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = 85 + Math.random() * 65;
        const pool: WeatherType[] = ['clear', 'clear', 'cloudy', 'rain', 'storm'];
        this.weather = pool[Math.floor(Math.random() * pool.length)];
      }
    }

    // Effective weather switches to snow automatically when exploring high Snowy Mountains during wet weather
    const effectiveWeather: WeatherType =
      this.weather === 'snow' || (currentBiome === 'mountain' && (this.weather === 'rain' || this.weather === 'storm'))
        ? 'snow'
        : this.weather;

    // Sun orbital elevation from worldTime (sunrise ~6:00, noon ~12:00, sunset ~18:00)
    const sunAngle = ((this.worldTime - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const azim = Math.cos(sunAngle);
    this.sunDirection.set(azim * 0.78, elev, 0.42).normalize();

    const dayFactor = smoothstep(-0.14, 0.25, elev);
    const sunsetFactor = clamp(1 - Math.abs(elev - 0.04) / 0.24, 0, 1);
    this.nightFactor = 1 - dayFactor;

    const weatherDim =
      effectiveWeather === 'storm' ? 0.52 : effectiveWeather === 'rain' ? 0.68 : effectiveWeather === 'cloudy' ? 0.82 : 1.0;

    // Sky palette blending across dawn, noon, crimson sunset, and deep indigo night
    const topDay = new THREE.Color('#2d74c4');
    const topSunset = new THREE.Color('#3b3c70');
    const topNight = new THREE.Color('#091126');

    const horDay = new THREE.Color('#b6def2');
    const horSunset = new THREE.Color('#f49562');
    const horNight = new THREE.Color('#162340');

    const topCol = topNight.clone().lerp(topDay, dayFactor).lerp(topSunset, sunsetFactor * 0.65);
    const horCol = horNight.clone().lerp(horDay, dayFactor).lerp(horSunset, sunsetFactor * 0.82);

    if (weatherDim < 1) {
      const overcast = new THREE.Color('#6f7e8d').multiplyScalar(0.35 + dayFactor * 0.65);
      topCol.lerp(overcast, (1 - weatherDim) * 1.15);
      horCol.lerp(overcast, (1 - weatherDim) * 1.15);
    }

    this.skyColor.copy(horCol);
    this.fogColor.copy(horCol);
    this.skyUniforms.uTopColor.value.copy(topCol);
    this.skyUniforms.uHorizonColor.value.copy(horCol);
    this.skyUniforms.uSunDir.value.copy(this.sunDirection);
    this.skyUniforms.uSunGlowColor.value.set(sunsetFactor > 0.3 ? '#ff9d5c' : '#ffebc2');
    this.skyUniforms.uSunGlowStrength.value = (0.28 + sunsetFactor * 0.65) * dayFactor * weatherDim;

    // Sun & Moon positions anchored around player camera
    this.sunDisc.position.copy(focusPos).addScaledVector(this.sunDirection, 260);
    this.sunDisc.visible = elev > -0.1;

    const moonDir = this.sunDirection.clone().negate();
    this.moonDisc.position.copy(focusPos).addScaledVector(moonDir, 260);
    this.moonDisc.visible = elev < 0.1;

    // Lightning flash in storm
    if (effectiveWeather === 'storm' && Math.random() < clampedDt * 0.18) {
      this.lightningFlash = 1.0;
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - clampedDt * 4.5);

    // Light rig following player for crisp local shadows
    const activeDir = elev >= 0 ? this.sunDirection : moonDir;
    this.sunLight.position.copy(focusPos).addScaledVector(activeDir, 90);
    this.sunLight.target.position.copy(focusPos);

    const sunDayCol = new THREE.Color('#fff4d6').lerp(new THREE.Color('#ff9d57'), sunsetFactor * 0.72);
    const moonCol = new THREE.Color('#8bb6ff');
    this.sunColor.copy(elev >= 0 ? sunDayCol : moonCol);
    this.sunLight.color.copy(this.sunColor);

    const baseSunIntensity = elev >= 0 ? lerp(0.25, 2.15, dayFactor) * weatherDim : 0.45 * weatherDim;
    this.sunLight.intensity = baseSunIntensity + this.lightningFlash * 3.2;

    this.hemiLight.color.copy(horCol);
    this.hemiLight.groundColor.set(this.nightFactor > 0.5 ? '#182428' : '#4a5d3d');
    this.hemiLight.intensity = lerp(0.38, 0.92, dayFactor) * (0.75 + 0.25 * weatherDim) + this.lightningFlash * 0.8;

    // Atmospheric fog adapts with weather & biome
    this.fog.color.copy(this.fogColor);
    this.fog.near = effectiveWeather === 'storm' ? 35 : effectiveWeather === 'rain' || effectiveWeather === 'snow' ? 45 : 72;
    this.fog.far = effectiveWeather === 'storm' ? 145 : effectiveWeather === 'rain' || effectiveWeather === 'snow' ? 165 : 240;

    // Starfield fade-in at night
    this.starMat.opacity = clamp(this.nightFactor * 1.15 - (1 - weatherDim) * 1.2, 0, 0.95);
    this.stars.position.copy(focusPos);

    // Drift soft 3D clouds smoothly across the sky
    const cloudWind = effectiveWeather === 'storm' ? 6.5 : 1.8;
    this.cloudMat.color.copy(horCol).lerp(new THREE.Color('#ffffff'), dayFactor * 0.65 * weatherDim);
    for (const c of this.clouds) {
      c.position.x += cloudWind * clampedDt;
      if (c.position.x > 165) c.position.x = -165;
    }

    // Nocturnal fireflies gently bobbing in the magical woods & meadows
    const ffOpacity = clamp((this.nightFactor - 0.15) * 1.2, 0, 0.95);
    this.fireflyMat.opacity = ffOpacity;
    if (ffOpacity > 0.02) {
      const fPos = this.fireflies.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fPos.count; i++) {
        fPos.setXYZ(
          i,
          this.fireflyBase[i * 3] + Math.sin(elapsed * 0.9 + i) * 1.8,
          this.fireflyBase[i * 3 + 1] + Math.cos(elapsed * 1.3 + i * 0.7) * 0.9,
          this.fireflyBase[i * 3 + 2] + Math.cos(elapsed * 0.8 + i) * 1.8,
        );
      }
      fPos.needsUpdate = true;
    }

    // Precipitation particles (Rain / Snow)
    const precipActive = effectiveWeather === 'rain' || effectiveWeather === 'storm' || effectiveWeather === 'snow';
    this.precipMat.opacity = precipActive ? (effectiveWeather === 'snow' ? 0.85 : 0.58) : 0;
    if (precipActive) {
      const isSnow = effectiveWeather === 'snow';
      this.precipMat.color.set(isSnow ? '#f2f7ff' : '#b8d7f5');
      this.precipMat.size = isSnow ? 0.36 : 0.22;
      const fallSpeed = isSnow ? 3.2 : effectiveWeather === 'storm' ? 28 : 20;

      const pPos = this.precipPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pPos.count; i++) {
        let oy = this.precipOffsets[i * 3 + 1] - fallSpeed * clampedDt;
        if (oy < -2) oy = 32;
        this.precipOffsets[i * 3 + 1] = oy;
        const driftX = isSnow ? Math.sin(elapsed * 1.8 + i) * 1.4 : -2.5;
        pPos.setXYZ(
          i,
          focusPos.x + this.precipOffsets[i * 3] + driftX,
          focusPos.y + oy,
          focusPos.z + this.precipOffsets[i * 3 + 2],
        );
      }
      pPos.needsUpdate = true;
    }
  }
}
