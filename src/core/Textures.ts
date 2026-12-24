import * as THREE from 'three';

function createCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX = 1,
  repeatY = 1,
  isLinear = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isLinear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextures {
  terrainDetail: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  furBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  stoneMasonry: THREE.CanvasTexture;
  roofShingle: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  softParticle: THREE.CanvasTexture;
}

let cachedTextures: ProceduralTextures | null = null;

export function getProceduralTextures(): ProceduralTextures {
  if (cachedTextures) return cachedTextures;

  // Painterly high-detail BotW ground weave (rich grass brushstrokes, pebbles, clover mottling)
  const terrainDetail = createCanvasTexture(
    512,
    (ctx, s) => {
      ctx.fillStyle = '#dadcd4';
      ctx.fillRect(0, 0, s, s);
      // Layered painterly organic soil/moss blotches
      for (let i = 0; i < 1200; i++) {
        const x = (i * 137.5) % s;
        const y = (i * 251.3) % s;
        const r = 6 + (i % 18);
        const shade = 195 + ((i * 23) % 52);
        ctx.fillStyle = `rgba(${shade}, ${shade + 5}, ${shade - 8}, 0.24)`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Painterly directional grass-blade strokes (Studio Ghibli / BotW look)
      for (let i = 0; i < 2400; i++) {
        const x = (i * 73.9) % s;
        const y = (i * 193.1) % s;
        const bright = i % 3 === 0;
        ctx.strokeStyle = bright ? 'rgba(245, 250, 224, 0.28)' : 'rgba(128, 146, 114, 0.28)';
        ctx.lineWidth = 1.4 + (i % 2) * 0.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + ((i % 7) - 3), y - 6, x + ((i % 9) - 4), y - 13);
        ctx.stroke();
      }
    },
    32,
    32,
  );

  // Micro-relief bump map for terrain soil, turf, and granite cliff strata
  const terrainBump = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1600; i++) {
        const x = (i * 61.7) % s;
        const y = (i * 109.3) % s;
        const r = 2 + (i % 8);
        const v = 85 + ((i * 37) % 110);
        ctx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.32)`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    32,
    32,
    true,
  );

  // Fine directional fur/coat bump map for realistic stylized Deer, Wolf, Fox & Horse surfaces
  const furBump = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2200; i++) {
        const x = (i * 43.1) % s;
        const y = (i * 89.7) % s;
        const v = i % 2 === 0 ? 190 : 70;
        ctx.strokeStyle = `rgba(${v}, ${v}, ${v}, 0.28)`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 2, y + 9);
        ctx.stroke();
      }
    },
    6,
    6,
    true,
  );

  // Soft Ambient Occlusion contact shadow disc under characters, animals, and props
  const contactShadow = createCanvasTexture(
    128,
    (ctx, s) => {
      const grad = ctx.createRadialGradient(s / 2, s / 2, s * 0.08, s / 2, s / 2, s * 0.48);
      grad.addColorStop(0, 'rgba(14, 24, 20, 0.56)');
      grad.addColorStop(0.55, 'rgba(14, 24, 20, 0.25)');
      grad.addColorStop(1, 'rgba(14, 24, 20, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    1,
    1,
  );
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  const bark = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#5e4633';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 180; i++) {
        const x = (i * 19.3) % s;
        const w = 2 + (i % 6);
        const dark = i % 2 === 0;
        ctx.fillStyle = dark ? 'rgba(42, 28, 18, 0.38)' : 'rgba(116, 91, 66, 0.25)';
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 5, s * 0.35, x - 4, s * 0.7, x + 2, s);
        ctx.lineTo(x + w, s);
        ctx.bezierCurveTo(x - 4 + w, s * 0.7, x + 5 + w, s * 0.35, x + w, 0);
        ctx.closePath();
        ctx.fill();
      }
    },
    2,
    2,
  );

  const woodPlank = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#9a6f47';
      ctx.fillRect(0, 0, s, s);
      const planks = 6;
      const ph = s / planks;
      for (let p = 0; p < planks; p++) {
        const y0 = p * ph;
        const tone = (p % 3) * 8 - 8;
        ctx.fillStyle = `rgb(${152 + tone}, ${109 + tone}, ${70 + tone})`;
        ctx.fillRect(0, y0, s, ph - 2);
        ctx.strokeStyle = 'rgba(78, 48, 25, 0.22)';
        ctx.lineWidth = 1.4;
        for (let g = 0; g < 6; g++) {
          const gy = y0 + 5 + g * (ph / 6.5);
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.bezierCurveTo(s * 0.3, gy + Math.sin(p + g) * 3, s * 0.7, gy - Math.cos(p + g) * 3, s, gy);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(54, 34, 18, 0.65)';
        ctx.fillRect(0, y0 + ph - 2, s, 2);
      }
    },
    2,
    2,
  );

  const stoneMasonry = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#686b6e';
      ctx.fillRect(0, 0, s, s);
      const rows = 6;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * 34;
        const cols = 4;
        const cw = s / cols;
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + offset;
          const y = r * rh;
          const shade = 122 + (((r * 13 + c * 29) % 36) - 18);
          ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 4})`;
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, cw - 6, rh - 6, 8);
          ctx.fill();
          ctx.strokeStyle = 'rgba(215, 220, 225, 0.18)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    },
    2,
    2,
  );

  const roofShingle = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#5f3728';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * 20;
        for (let c = -1; c < 7; c++) {
          const x = c * 40 + offset;
          const y = r * rh;
          const v = ((r * 7 + c * 11) % 24) - 12;
          ctx.fillStyle = `rgb(${114 + v}, ${62 + Math.floor(v * 0.6)}, ${45 + Math.floor(v * 0.5)})`;
          ctx.beginPath();
          ctx.roundRect(x + 2, y + 2, 36, rh - 3, [2, 2, 7, 7]);
          ctx.fill();
          ctx.fillStyle = 'rgba(35, 18, 12, 0.35)';
          ctx.fillRect(x + 2, y + rh - 3, 36, 2);
        }
      }
    },
    2,
    2,
  );

  const plaster = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#e7dcc8';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 650; i++) {
        const x = (i * 67.3) % s;
        const y = (i * 113.9) % s;
        const r = 4 + (i % 12);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(208, 194, 170, 0.22)' : 'rgba(250, 244, 232, 0.25)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    1,
    1,
  );

  const softParticle = createCanvasTexture(
    64,
    (ctx, s) => {
      const grad = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.38, 'rgba(255, 255, 255, 0.72)');
      grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.2)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    1,
    1,
  );
  softParticle.wrapS = THREE.ClampToEdgeWrapping;
  softParticle.wrapT = THREE.ClampToEdgeWrapping;

  cachedTextures = {
    terrainDetail,
    terrainBump,
    furBump,
    contactShadow,
    bark,
    woodPlank,
    stoneMasonry,
    roofShingle,
    plaster,
    softParticle,
  };
  return cachedTextures;
}
