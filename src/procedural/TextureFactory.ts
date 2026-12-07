import * as THREE from 'three';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Generates a bright, high-contrast neon grid tile texture so material.color
 * controls tile tint cleanly without double-darkening.
 */
export function createNeonGridTexture(
  gridColor = '#5cf6ff',
  fillColor = '#cfc2f5'
): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);

  ctx.fillStyle = fillColor;
  ctx.fillRect(0, 0, size, size);

  // Weathered deck plate: grime blotches, scuffs, panel seams and rivets (Blade Runner grime under the neon)
  const rand = seededRandom(4242);
  for (let i = 0; i < 18; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 50;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(25, 12, 50, ${0.1 + rand() * 0.14})`);
    g.addColorStop(1, 'rgba(25, 12, 50, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 520; i++) {
    const bright = rand() > 0.55;
    ctx.fillStyle = bright ? 'rgba(255, 255, 255, 0.12)' : 'rgba(20, 10, 45, 0.14)';
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 3, 1 + rand() * 3);
  }
  ctx.strokeStyle = 'rgba(30, 16, 60, 0.22)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * Math.PI;
    const l = 10 + rand() * 40;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(25, 12, 50, 0.35)';
  ctx.fillRect(size / 2 - 1, 12, 2, size - 24);
  for (const [rx, ry] of [[20, 20], [size - 20, 20], [20, size - 20], [size - 20, size - 20]]) {
    ctx.fillStyle = 'rgba(25, 12, 50, 0.45)';
    ctx.beginPath();
    ctx.arc(rx, ry, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.beginPath();
    ctx.arc(rx - 1, ry - 1, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp glowing outer neon border
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 8;
  ctx.globalAlpha = 0.92;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  // Inner synth sub-grid
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.36;
  for (let i = 1; i < 4; i++) {
    const p = (size / 4) * i;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a high-readability lane road texture with glowing rails and directional feel.
 */
export function createPathChevronTexture(railColor = '#00f0ff'): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);

  ctx.fillStyle = '#9b8ce0';
  ctx.fillRect(0, 0, size, size);

  // Glossy center strip
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, 'rgba(255, 42, 133, 0.45)');
  grad.addColorStop(0.15, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(0.5, 'rgba(0, 240, 255, 0.2)');
  grad.addColorStop(0.85, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(1, 'rgba(255, 42, 133, 0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = railColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, size - 6, size - 6);

  // Subtle circuit diamond center
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(size / 2, 48);
  ctx.lineTo(size - 48, size / 2);
  ctx.lineTo(size / 2, size - 48);
  ctx.lineTo(48, size / 2);
  ctx.closePath();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a lush Vaporwave twilight sky gradient for scene.background.
 */
export function createVaporwaveSkyTexture(
  topHex = '#1a0b3b',
  midHex = '#4b1a78',
  horizonHex = '#ff6b9d'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, topHex);
  grad.addColorStop(0.48, midHex);
  grad.addColorStop(0.82, horizonHex);
  grad.addColorStop(1.0, '#1e0f3d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createWetAsphaltRoughnessTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);

  ctx.fillStyle = '#555555';
  ctx.fillRect(0, 0, size, size);

  // Glossy puddle streaks for Blade Runner wet reflections
  for (let i = 0; i < 36; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 12 + Math.random() * 34;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, '#0c0c0c');
    grad.addColorStop(1, 'rgba(85,85,85,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a bright cracked erosion texture so damaged walls/ridges stand out unmistakably.
 */
export function createCrackedErosionTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);

  ctx.fillStyle = '#d4b8e8';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#ff1a75';
  ctx.lineWidth = 6;
  for (let i = 0; i < 10; i++) {
    let x = Math.random() * size;
    let y = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      x += (Math.random() - 0.5) * 90;
      y += (Math.random() - 0.5) * 90;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.strokeRect(3, 3, size - 6, size - 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------------------------
// Megacity backdrop textures (see "Art direction" in CLAUDE.md)
// ---------------------------------------------------------------------------------------------

/** Small seeded PRNG so the generated city (and its textures) look the same every load. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type FacadeStyle = 'warm' | 'cool' | 'neon';

const FACADE_LIGHTS: Record<FacadeStyle, [string, number][]> = {
  warm: [['#ffb347', 6], ['#ffe2a8', 4], ['#ff7b4a', 1]],
  cool: [['#9fe8ff', 4], ['#e8f0ff', 4], ['#ffc98a', 2]],
  neon: [['#ffc98a', 4], ['#ff6fcf', 1], ['#7ef9ff', 2], ['#e8f0ff', 2]],
};

function pickWeighted(rand: () => number, list: [string, number][]): string {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [c, w] of list) {
    r -= w;
    if (r <= 0) return c;
  }
  return list[0][0];
}

/**
 * Brutalist facade: weathered concrete floor bands, recessed dark glass, rain stains (map),
 * plus a matching emissive map of lit windows. One texture tile = 8 x 16 world units (32px per unit).
 */
export function createFacadeTextures(style: FacadeStyle, seed: number): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const rand = seededRandom(seed);
  const W = 256;
  const H = 512;
  const [mapCanvas, m] = createCanvas(W);
  mapCanvas.height = H;
  const [emCanvas, e] = createCanvas(W);
  emCanvas.height = H;

  m.fillStyle = '#2b2536';
  m.fillRect(0, 0, W, H);
  // Concrete speckle
  for (let i = 0; i < 2600; i++) {
    const v = rand();
    m.fillStyle = v > 0.5 ? `rgba(255,255,255,${0.03 + rand() * 0.05})` : `rgba(0,0,0,${0.05 + rand() * 0.1})`;
    m.fillRect(rand() * W, rand() * H, 1 + rand() * 2, 1 + rand() * 2);
  }
  e.fillStyle = '#000';
  e.fillRect(0, 0, W, H);

  const cell = 32;
  for (let row = 0; row < H / cell; row++) {
    const y = row * cell;
    // Floor slab band
    m.fillStyle = '#3d3549';
    m.fillRect(0, y, W, 8);
    m.fillStyle = 'rgba(0,0,0,0.35)';
    m.fillRect(0, y + 8, W, 2);
    const r = rand();
    const floorLit = r < 0.1 ? 0.85 : r < 0.5 ? 0.3 : 0.06;
    const floorColor = pickWeighted(rand, FACADE_LIGHTS[style]);
    for (let col = 0; col < W / cell; col++) {
      const x = col * cell;
      m.fillStyle = '#0e0b17';
      m.fillRect(x + 4, y + 12, cell - 8, cell - 15);
      // Glass sheen
      m.fillStyle = 'rgba(120, 110, 190, 0.12)';
      m.fillRect(x + 4, y + 12, cell - 8, 3);
      if (rand() < floorLit) {
        const c = rand() < 0.7 ? floorColor : pickWeighted(rand, FACADE_LIGHTS[style]);
        e.globalAlpha = 0.35 + rand() * 0.5;
        e.fillStyle = c;
        e.fillRect(x + 5, y + 13, cell - 10, cell - 17);
        // Blinds / silhouettes
        if (rand() < 0.4) {
          e.fillStyle = 'rgba(0,0,0,0.55)';
          for (let b = 0; b < 4; b++) e.fillRect(x + 5, y + 14 + b * 4, cell - 10, 1.5);
        }
        e.globalAlpha = 1;
      }
    }
  }
  // Rain stains streaking down from each slab
  for (let i = 0; i < 70; i++) {
    const x = rand() * W;
    const y = Math.floor(rand() * (H / cell)) * cell + 10;
    const len = 20 + rand() * 90;
    const g = m.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, 'rgba(8,4,14,0.45)');
    g.addColorStop(1, 'rgba(8,4,14,0)');
    m.fillStyle = g;
    m.fillRect(x, y, 2 + rand() * 5, len);
  }

  const toTex = (c: HTMLCanvasElement) => {
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };
  return { map: toTex(mapCanvas), emissive: toTex(emCanvas) };
}

const CJK_FONT = '"Yu Gothic UI", "Yu Gothic", "Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", "MS Gothic", sans-serif';

/** Vertical neon shop signs ("ネオン", "未来"...): an atlas of 8 columns, 64 x 512 px each. */
export const SIGN_ATLAS_COLUMNS = 8;
export function createVerticalSignAtlas(): THREE.CanvasTexture {
  const words = ['ネオン', '未来', '電脳', '夢', '酒場', 'ホテル', '寿司', '雨'];
  const colors = ['#ff4ecd', '#4cf6ff', '#ffd166', '#ff2a85', '#34ffd2', '#b46bff', '#ff7b4a', '#7ef9ff'];
  const colW = 64;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = colW * SIGN_ATLAS_COLUMNS;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#07040d';
  ctx.fillRect(0, 0, canvas.width, H);
  words.forEach((word, i) => {
    const x = i * colW;
    const c = colors[i];
    ctx.save();
    ctx.shadowColor = c;
    ctx.shadowBlur = 10;
    ctx.strokeStyle = c;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 5, 6, colW - 10, H - 12);
    ctx.fillStyle = c;
    const chars = [...word];
    const size = Math.min(52, (H - 40) / chars.length - 6);
    ctx.font = `900 ${size}px ${CJK_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const step = (H - 30) / chars.length;
    chars.forEach((ch, j) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillText(ch, x + colW / 2, 15 + step * (j + 0.5));
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = c;
      ctx.globalAlpha = 0.55;
      ctx.fillText(ch, x + colW / 2, 15 + step * (j + 0.5));
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    });
    ctx.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Animated holographic advert (CRT-ish: scanlines, chroma ghost, occasional tearing).
 * Call update() every frame; it repaints at ~12 fps.
 */
export class HoloAdTexture {
  public readonly texture: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private lastPaint = -1;

  constructor(private readonly variant: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 128;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.paint(0);
  }

  public update(time: number): void {
    if (time - this.lastPaint < 1 / 12) return;
    this.paint(time);
  }

  private paint(t: number): void {
    this.lastPaint = t;
    const ctx = this.ctx;
    const W = 256;
    const H = 128;
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const v = this.variant % 4;

    if (v === 0) {
      // DREAMWAVE: sliced sun over a scrolling perspective grid
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#2a0a52');
      g.addColorStop(1, '#ff2a85');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(64, 70, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff2a85';
      for (let i = 0; i < 5; i++) ctx.fillRect(20, 74 + i * 7, 90, 2 + i * 0.6);
      ctx.strokeStyle = 'rgba(76,246,255,0.8)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        const y = 96 + ((i * 6 + t * 18) % 32);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.shadowColor = '#4cf6ff';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#e8fbff';
      ctx.font = `900 30px ${CJK_FONT}`;
      ctx.fillText('夢', 180, 40);
      ctx.font = '800 18px ui-monospace, monospace';
      ctx.fillText('DREAMWAVE', 180, 80);
    } else if (v === 1) {
      // SYNTH COLA: can + rising bubbles
      ctx.fillStyle = '#0a1a3a';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(76,246,255,0.5)';
      for (let i = 0; i < 14; i++) {
        const x = (i * 37) % W;
        const y = H - ((t * 30 + i * 23) % (H + 20));
        ctx.beginPath();
        ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(52, 64);
      ctx.rotate(Math.sin(t * 1.3) * 0.12);
      ctx.fillStyle = '#ff2a85';
      ctx.fillRect(-18, -40, 36, 80);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-18, -6, 36, 10);
      ctx.fillStyle = '#e0e0f0';
      ctx.fillRect(-16, -44, 32, 5);
      ctx.restore();
      ctx.shadowColor = '#ff2a85';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 26px ui-monospace, monospace';
      ctx.fillText('SYNTH', 170, 40);
      ctx.fillText('COLA', 170, 70);
      ctx.font = `700 16px ${CJK_FONT}`;
      ctx.fillStyle = '#4cf6ff';
      ctx.fillText('シンセ・コーラ', 170, 100);
    } else if (v === 2) {
      // KAIRO DYNAMICS: rotating wireframe cube
      ctx.fillStyle = '#100418';
      ctx.fillRect(0, 0, W, H);
      const a = t * 0.9;
      const pts: [number, number][] = [];
      for (let i = 0; i < 8; i++) {
        const x = i & 1 ? 1 : -1;
        const y = i & 2 ? 1 : -1;
        const z = i & 4 ? 1 : -1;
        const rx = x * Math.cos(a) - z * Math.sin(a);
        const rz = x * Math.sin(a) + z * Math.cos(a);
        const ry = y * Math.cos(a * 0.6) - rz * Math.sin(a * 0.6);
        pts.push([60 + rx * 26, 64 + ry * 26]);
      }
      ctx.strokeStyle = '#ffd166';
      ctx.shadowColor = '#ffd166';
      ctx.shadowBlur = 8;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        for (const b of [1, 2, 4]) {
          const j = i ^ b;
          if (j < i) continue;
          ctx.beginPath();
          ctx.moveTo(pts[i][0], pts[i][1]);
          ctx.lineTo(pts[j][0], pts[j][1]);
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#ffe2a8';
      ctx.font = '900 22px ui-monospace, monospace';
      ctx.fillText('KAIRO', 182, 46);
      ctx.font = '700 13px ui-monospace, monospace';
      ctx.fillText('DYNAMICS', 182, 72);
      ctx.font = `700 15px ${CJK_FONT}`;
      ctx.fillStyle = '#ff7b4a';
      ctx.fillText('より人間らしく', 182, 98);
    } else {
      // ネオン未来: marching katakana ticker
      ctx.fillStyle = '#1a0420';
      ctx.fillRect(0, 0, W, H);
      ctx.shadowColor = '#ff4ecd';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#ff8cdf';
      ctx.font = `900 46px ${CJK_FONT}`;
      ctx.fillText('ネオン未来', W / 2, 52);
      ctx.shadowBlur = 6;
      ctx.font = '700 14px ui-monospace, monospace';
      ctx.fillStyle = '#4cf6ff';
      const ticker = 'OPEN 24H  //  ATTENTION CITIZENS  //  RAIN ADVISORY  //  ';
      const off = (t * 40) % 480;
      ctx.textAlign = 'left';
      ctx.fillText(ticker + ticker, -off, 104);
    }

    // CRT treatment: scanlines + chroma ghost + rare tear
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
    if (Math.sin(t * 1.7 + this.variant * 2.1) > 0.93) {
      const y = Math.floor(((t * 97) % 1) * H);
      ctx.drawImage(this.canvas, 0, y, W, 14, 8 - ((t * 400) % 16), y, W, 14);
    }
    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}
