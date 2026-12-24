import { WeatherType } from '@shared/protocol';

/**
 * Procedural Web Audio synthesizer for atmospheric fantasy soundscapes & gameplay SFX.
 * Generates wind, rain, daytime birdsong, nighttime crickets, footsteps, gathering,
 * construction thuds, and merchant chimes with zero external file dependencies.
 */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private enabled = true;
  private initialized = false;
  private ambienceTimer = 2.5;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.35 : 0;
      this.masterGain.connect(this.ctx.destination);

      this.setupAmbienceLoops();
      this.initialized = true;
    } catch {
      // Headless browsers without audio hardware fail gracefully
    }
  }

  private setupAmbienceLoops(): void {
    if (!this.ctx || !this.masterGain) return;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 3.2;
    }

    // Gentle wind breeze
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 0.8;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.08;
    windSrc.connect(windFilter).connect(this.windGain).connect(this.masterGain);
    windSrc.start();

    // Soft rainfall loop (faded in during rain/storm)
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1100;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.0;
    rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.masterGain);
    rainSrc.start();
  }

  public isMuted(): boolean {
    return !this.enabled;
  }

  public toggleMute(): boolean {
    this.enabled = !this.enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? 0.35 : 0, this.ctx.currentTime, 0.08);
    }
    return this.enabled;
  }

  public updateAmbience(dt: number, nightFactor: number, weather: WeatherType): void {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const targetRain = weather === 'storm' ? 0.24 : weather === 'rain' ? 0.14 : 0;
    const targetWind = weather === 'storm' ? 0.22 : weather === 'cloudy' ? 0.12 : 0.07;
    this.rainGain?.gain.setTargetAtTime(targetRain, now, 0.5);
    this.windGain?.gain.setTargetAtTime(targetWind, now, 0.5);

    this.ambienceTimer -= dt;
    if (this.ambienceTimer <= 0) {
      this.ambienceTimer = 3.5 + Math.random() * 5.5;
      if (nightFactor < 0.45 && weather === 'clear') {
        this.playBirdChirp();
      } else if (nightFactor > 0.6) {
        this.playCricketChirp();
      }
    }
  }

  private playTone(freq: number, duration: number, type: OscillatorType, volume: number, endFreq?: number): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playBirdChirp(): void {
    const base = 1850 + Math.random() * 700;
    this.playTone(base, 0.09, 'sine', 0.05, base * 1.28);
    setTimeout(() => this.playTone(base * 1.15, 0.11, 'sine', 0.04, base * 0.92), 110);
  }

  private playCricketChirp(): void {
    this.playTone(3600, 0.04, 'triangle', 0.025, 3450);
    setTimeout(() => this.playTone(3600, 0.04, 'triangle', 0.022, 3450), 75);
  }

  public playFootstep(inWater: boolean): void {
    if (inWater) {
      this.playTone(280 + Math.random() * 80, 0.08, 'sine', 0.06, 140);
    } else {
      this.playTone(95 + Math.random() * 30, 0.05, 'triangle', 0.055, 55);
    }
  }

  public playGather(isCrystal = false): void {
    if (isCrystal) {
      this.playTone(740, 0.22, 'sine', 0.14, 1180);
      setTimeout(() => this.playTone(980, 0.25, 'sine', 0.1, 1480), 70);
    } else {
      this.playTone(155, 0.11, 'triangle', 0.18, 72);
      setTimeout(() => this.playTone(230, 0.08, 'sine', 0.09, 130), 65);
    }
  }

  public playBuild(): void {
    this.playTone(180, 0.12, 'triangle', 0.18, 110);
    setTimeout(() => this.playTone(340, 0.14, 'sine', 0.12, 510), 60);
  }

  public playCoin(): void {
    this.playTone(987, 0.1, 'sine', 0.12, 1318);
    setTimeout(() => this.playTone(1318, 0.18, 'sine', 0.11, 1568), 80);
  }

  public playDoor(): void {
    this.playTone(140, 0.18, 'sawtooth', 0.05, 195);
  }
}
