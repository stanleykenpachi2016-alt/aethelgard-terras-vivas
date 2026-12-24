/**
 * Deterministic 2D Value/Gradient Noise, FBM, Ridged Multifractal, and Domain Warping
 * Produces smooth, organic, continuous heightfields (zero block/voxel artifacts).
 */
export class OrganicNoise {
  private readonly perm: Uint8Array;
  private readonly grad2: ReadonlyArray<[number, number]> = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071],
  ];

  constructor(seed = 1337) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let s = seed >>> 0;
    for (let i = 255; i > 0; i--) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const j = s % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
    }
  }

  private fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  private lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
  }

  private dotGrad(hash: number, x: number, y: number): number {
    const g = this.grad2[hash % this.grad2.length];
    return g[0] * x + g[1] * y;
  }

  /** Smooth Perlin-style 2D gradient noise in roughly [-1, 1] */
  noise2D(x: number, y: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;

    const u = this.fade(xf);
    const v = this.fade(yf);

    const aa = this.perm[this.perm[X] + Y];
    const ab = this.perm[this.perm[X] + Y + 1];
    const ba = this.perm[this.perm[X + 1] + Y];
    const bb = this.perm[this.perm[X + 1] + Y + 1];

    const x1 = this.lerp(this.dotGrad(aa, xf, yf), this.dotGrad(ba, xf - 1, yf), u);
    const x2 = this.lerp(this.dotGrad(ab, xf, yf - 1), this.dotGrad(bb, xf - 1, yf - 1), u);
    return this.lerp(x1, x2, v);
  }

  /** Fractional Brownian Motion for rolling natural terrain */
  fbm(x: number, y: number, octaves = 5, lacunarity = 2.02, gain = 0.5): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise2D(x * freq, y * freq);
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return sum / norm;
  }

  /** Ridged multifractal noise for dramatic natural mountain ranges */
  ridged(x: number, y: number, octaves = 4): number {
    let sum = 0;
    let amp = 0.55;
    let freq = 1;
    let weight = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      let signal = 1 - Math.abs(this.noise2D(x * freq, y * freq));
      signal = signal * signal * weight;
      weight = Math.min(1, Math.max(0, signal * 1.8));
      sum += signal * amp;
      norm += amp;
      freq *= 2.1;
      amp *= 0.48;
    }
    return sum / norm;
  }

  /** Domain-warped FBM for organic geological flow */
  warpedFbm(x: number, y: number, warpStrength = 0.65): number {
    const wx = this.fbm(x + 5.2, y + 1.3, 3) * warpStrength;
    const wy = this.fbm(x + 1.7, y + 9.2, 3) * warpStrength;
    return this.fbm(x + wx, y + wy, 5);
  }
}

export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
