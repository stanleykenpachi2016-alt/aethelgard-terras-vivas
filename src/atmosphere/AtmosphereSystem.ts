import * as THREE from 'three';
import { WeatherType } from '@shared/protocol';
import { clamp, lerp, smoothstep } from '../core/Noise';
import { getProceduralTextures } from '../core/Textures';

export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter';

/**
 * Dynamic Environmental Simulation System:
 * - Full 24h Day/Night cycle with BotW-inspired sunlit warmth & turquoise-indigo sky scattering.
 * - 4 Dynamic Seasons (Spring, Summer, Autumn, Winter) affecting sky palette, lighting warmth,
 *   fog, snow precipitation, and crop growth rates.
 * - Dynamic Weather (Clear, Cloudy, Rain, Storm with lightning, Winter Snow), wind & nocturnal fireflies.
 */
export class AtmosphereSystem {
  public readonly group = new THREE.Group();
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.Fog;

  /** Starts at golden afternoon (15:25) for sculptural BotW sunlight & rich warm/cool shadows */
  public worldTime = 15.4;
  public timeSpeed = 1.0;
  public season: SeasonType = 'spring';
  public weather: WeatherType = 'clear';
  public autoWeather = true;
  public windStrength = 1.0;

  public readonly sunDirection = new THREE.Vector3(0.45, 0.72, 0.32).normalize();
  public readonly sunColor = new THREE.Color('#ffe2a8');
  public readonly skyColor = new THREE.Color('#6ec0ec');
  public readonly fogColor = new THREE.Color('#a8d8f0');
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

  private weatherTimer = 95;
  private lightningFlash = 0;

  constructor(scene: THREE.Scene, isMobile = false) {
    this.group.name = 'DynamicAtmosphereSystem';

    // Cool cerulean sky vs deep emerald forest bounce (BotW painterly contrast)
    this.hemiLight = new THREE.HemisphereLight('#78c6f2', '#2d4728', 0.88);
    this.group.add(this.hemiLight);

    // Golden-hour sculptural directional sun casting crisp soft shadows
    this.sunLight = new THREE.DirectionalLight('#ffdfa0', 2.55);
    this.sunLight.castShadow = true;
    const shadowRes = isMobile ? 1024 : 1024;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 160;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    this.fog = new THREE.Fog('#bde2f4', 58, 195);
    scene.fog = this.fog;

    // 1. Stylized Atmospheric Sky Dome
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#2874c7') },
      uHorizonColor: { value: new THREE.Color('#bce2f5') },
      uSunDir: { value: this.sunDirection.clone() },
      uSunGlowColor: { value: new THREE.Color('#ffe5b8') },
      uSunGlowStrength: { value: 0.45 },
    };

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
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.56));
          float sunDot = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSunGlowColor * pow(sunDot, 10.0) * uSunGlowStrength;
          col += uSunGlowColor * pow(sunDot, 90.0) * (uSunGlowStrength * 0.9);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(280, 32, 20), skyMat));

    this.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(8.5, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#fff8db', fog: false }),
    );
    this.group.add(this.sunDisc);

    this.moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(6.2, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#d8e9ff', fog: false }),
    );
    this.group.add(this.moonDisc);

    const softSprite = getProceduralTextures().softParticle;

    // 2. Twinkling Starfield
    const starCount = 460;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85);
      const r = 245;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: '#eef6ff',
      map: softSprite,
      size: 2.3,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.group.add(this.stars);

    // 3. Soft Drifting 3D Stylized Clouds
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });
    const puffGeo = new THREE.IcosahedronGeometry(5.2, 2);
    for (let c = 0; c < 16; c++) {
      const cluster = new THREE.Group();
      const puffs = 3 + (c % 3);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(puffGeo, this.cloudMat);
        puff.position.set((p - 1) * 4.8, (p % 2) * 1.3, ((p * 3) % 3 - 1) * 2.2);
        const s = 0.72 + ((c + p) % 4) * 0.24;
        puff.scale.set(s * 1.45, s * 0.55, s * 1.05);
        cluster.add(puff);
      }
      cluster.position.set(((c * 43) % 240) - 120, 52 + (c % 5) * 5.5, ((c * 67) % 240) - 120);
      this.group.add(cluster);
      this.clouds.push(cluster);
    }

    // 4. Nocturnal Forest Fireflies
    const ffCount = 110;
    const ffPos = new Float32Array(ffCount * 3);
    this.fireflyBase = new Float32Array(ffCount * 3);
    for (let i = 0; i < ffCount; i++) {
      const x = (Math.random() - 0.5) * 120;
      const z = (Math.random() - 0.5) * 120;
      const y = 2.6 + Math.random() * 5.5;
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
      color: '#b8ff9e',
      map: softSprite,
      size: 0.72,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fireflies = new THREE.Points(ffGeo, this.fireflyMat);
    this.group.add(this.fireflies);

    // 5. Precipitation Particles (Rain / Winter Snowflakes)
    const pCount = 650;
    const pPos = new Float32Array(pCount * 3);
    this.precipOffsets = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      this.precipOffsets[i * 3] = (Math.random() - 0.5) * 56;
      this.precipOffsets[i * 3 + 1] = Math.random() * 32;
      this.precipOffsets[i * 3 + 2] = (Math.random() - 0.5) * 56;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    this.precipMat = new THREE.PointsMaterial({
      color: '#d8edff',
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

  public getSeasonDisplayName(s: SeasonType = this.season): string {
    switch (s) {
      case 'spring':
        return '🌸 Primavera';
      case 'summer':
        return '☀️ Verão';
      case 'autumn':
        return '🍂 Outono';
      case 'winter':
        return '❄️ Inverno';
    }
  }

  public getWeatherDisplayName(): string {
    if (this.season === 'winter' && (this.weather === 'rain' || this.weather === 'storm')) {
      return 'Nevasca';
    }
    switch (this.weather) {
      case 'clear':
        return 'Céu Limpo';
      case 'cloudy':
        return 'Nublado';
      case 'rain':
        return 'Chuva Suave';
      case 'storm':
        return 'Tempestade';
    }
  }

  public getSeasonGrowthMultiplier(): number {
    switch (this.season) {
      case 'spring':
        return 1.35;
      case 'summer':
        return 1.15;
      case 'autumn':
        return 0.85;
      case 'winter':
        return 0.35;
    }
  }

  public formatClock(): string {
    const h = Math.floor(this.worldTime) % 24;
    const m = Math.floor((this.worldTime - Math.floor(this.worldTime)) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  public advanceToDawn(): void {
    this.worldTime = 6.5;
  }

  public update(dt: number, elapsed: number, focusPos: THREE.Vector3): void {
    const clampedDt = Math.min(dt, 0.05);
    this.worldTime = (this.worldTime + (clampedDt * this.timeSpeed) / 36) % 24;

    if (this.autoWeather) {
      this.weatherTimer -= clampedDt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = 95 + Math.random() * 65;
        const pool: WeatherType[] = ['clear', 'clear', 'cloudy', 'rain', 'storm'];
        this.weather = pool[Math.floor(Math.random() * pool.length)];
      }
    }

    const isSnow = this.season === 'winter' && (this.weather === 'rain' || this.weather === 'storm' || this.weather === 'cloudy');
    const sunAngle = ((this.worldTime - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const azim = Math.cos(sunAngle);
    this.sunDirection.set(azim * 0.78, elev, 0.42).normalize();

    const dayFactor = smoothstep(-0.14, 0.25, elev);
    const sunsetFactor = clamp(1 - Math.abs(elev - 0.04) / 0.24, 0, 1);
    this.nightFactor = 1 - dayFactor;

    const weatherDim =
      this.weather === 'storm' ? 0.54 : this.weather === 'rain' ? 0.7 : this.weather === 'cloudy' ? 0.84 : 1.0;

    // Seasonal sky & atmosphere tinting
    const topDay =
      this.season === 'autumn'
        ? new THREE.Color('#3b73b5')
        : this.season === 'winter'
          ? new THREE.Color('#5a86b5')
          : this.season === 'summer'
            ? new THREE.Color('#1f6fd1')
            : new THREE.Color('#2d79cf');

    const horDay =
      this.season === 'autumn'
        ? new THREE.Color('#ebd0b2')
        : this.season === 'winter'
          ? new THREE.Color('#d2e4f0')
          : new THREE.Color('#bce4f7');

    const topSunset = new THREE.Color('#423f75');
    const topNight = new THREE.Color('#0a1329');
    const horSunset = new THREE.Color('#f79a63');
    const horNight = new THREE.Color('#182848');

    const topCol = topNight.clone().lerp(topDay, dayFactor).lerp(topSunset, sunsetFactor * 0.65);
    const horCol = horNight.clone().lerp(horDay, dayFactor).lerp(horSunset, sunsetFactor * 0.82);

    if (weatherDim < 1) {
      const overcast = new THREE.Color('#748394').multiplyScalar(0.38 + dayFactor * 0.62);
      topCol.lerp(overcast, (1 - weatherDim) * 1.1);
      horCol.lerp(overcast, (1 - weatherDim) * 1.1);
    }

    this.skyColor.copy(horCol);
    this.fogColor.copy(horCol);
    this.skyUniforms.uTopColor.value.copy(topCol);
    this.skyUniforms.uHorizonColor.value.copy(horCol);
    this.skyUniforms.uSunDir.value.copy(this.sunDirection);
    this.skyUniforms.uSunGlowColor.value.set(sunsetFactor > 0.3 ? '#ff9d5c' : '#ffebc2');
    this.skyUniforms.uSunGlowStrength.value = (0.3 + sunsetFactor * 0.65) * dayFactor * weatherDim;

    this.sunDisc.position.copy(focusPos).addScaledVector(this.sunDirection, 235);
    this.sunDisc.visible = elev > -0.1;

    const moonDir = this.sunDirection.clone().negate();
    this.moonDisc.position.copy(focusPos).addScaledVector(moonDir, 235);
    this.moonDisc.visible = elev < 0.1;

    if (this.weather === 'storm' && Math.random() < clampedDt * 0.18) this.lightningFlash = 1.0;
    this.lightningFlash = Math.max(0, this.lightningFlash - clampedDt * 4.5);

    const activeDir = elev >= 0 ? this.sunDirection : moonDir;
    this.sunLight.position.copy(focusPos).addScaledVector(activeDir, 76);
    this.sunLight.target.position.copy(focusPos);

    const seasonalWarmth = this.season === 'autumn' ? '#ffdfa8' : this.season === 'winter' ? '#e8f4ff' : '#fff5db';
    const sunDayCol = new THREE.Color(seasonalWarmth).lerp(new THREE.Color('#ff9d57'), sunsetFactor * 0.72);
    const moonCol = new THREE.Color('#8bb6ff');
    this.sunColor.copy(elev >= 0 ? sunDayCol : moonCol);
    this.sunLight.color.copy(this.sunColor);

    const baseSunIntensity = elev >= 0 ? lerp(0.3, 2.3, dayFactor) * weatherDim : 0.48 * weatherDim;
    this.sunLight.intensity = baseSunIntensity + this.lightningFlash * 3.2;

    this.hemiLight.color.copy(horCol);
    this.hemiLight.groundColor.set(
      this.nightFactor > 0.5
        ? '#18262e'
        : this.season === 'autumn'
          ? '#6e5838'
          : this.season === 'winter'
            ? '#7c8f9e'
            : '#4f6b42',
    );
    this.hemiLight.intensity = lerp(0.4, 0.96, dayFactor) * (0.76 + 0.24 * weatherDim) + this.lightningFlash * 0.8;

    this.fog.color.copy(this.fogColor);
    this.fog.near = this.weather === 'storm' ? 32 : this.weather === 'rain' || isSnow ? 42 : 62;
    this.fog.far = this.weather === 'storm' ? 132 : this.weather === 'rain' || isSnow ? 152 : 205;

    this.starMat.opacity = clamp(this.nightFactor * 1.15 - (1 - weatherDim) * 1.2, 0, 0.95);
    this.stars.position.copy(focusPos);

    this.windStrength = this.weather === 'storm' ? 3.5 : this.weather === 'rain' ? 2.0 : 1.0;
    this.cloudMat.color.copy(horCol).lerp(new THREE.Color('#ffffff'), dayFactor * 0.68 * weatherDim);
    for (const c of this.clouds) {
      c.position.x += 1.6 * this.windStrength * clampedDt;
      if (c.position.x > 135) c.position.x = -135;
    }

    // Nocturnal fireflies (hidden in winter)
    const ffOpacity = this.season === 'winter' ? 0 : clamp((this.nightFactor - 0.15) * 1.2, 0, 0.92);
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

    const precipActive = this.weather === 'rain' || this.weather === 'storm' || isSnow;
    this.precipMat.opacity = precipActive ? (isSnow ? 0.88 : 0.62) : 0;
    if (precipActive) {
      this.precipMat.color.set(isSnow ? '#f5f9ff' : '#c0ddf8');
      this.precipMat.size = isSnow ? 0.45 : 0.28;
      const fallSpeed = isSnow ? 3.4 : this.weather === 'storm' ? 28 : 20;
      const pPos = this.precipPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pPos.count; i++) {
        let oy = this.precipOffsets[i * 3 + 1] - fallSpeed * clampedDt;
        if (oy < -2) oy = 30;
        this.precipOffsets[i * 3 + 1] = oy;
        const driftX = isSnow ? Math.sin(elapsed * 1.8 + i) * 1.6 : -2.5;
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
