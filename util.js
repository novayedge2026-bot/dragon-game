// util.js — small math, noise and procedural texture helpers
import * as THREE from './three.module.min.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeNoise(seed = 1) {
  const s = seed * 137.13;
  const h = (i, j) => {
    const n = Math.sin(i * 127.1 + j * 311.7 + s) * 43758.5453123;
    return n - Math.floor(n);
  };
  function vn(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = smooth(xf), v = smooth(yf);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  }
  function fbm(x, y, oct = 4, lac = 2.03, gain = 0.5) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * vn(x * freq, y * freq);
      norm += amp; amp *= gain; freq *= lac;
    }
    return sum / norm;
  }
  function ridged(x, y, oct = 4) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      const n = 1 - Math.abs(vn(x * freq, y * freq) * 2 - 1);
      sum += amp * n * n; norm += amp; amp *= 0.52; freq *= 2.07;
    }
    return sum / norm;
  }
  return { vn, fbm, ridged };
}

// soft round puff used for clouds / smoke
export function puffTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.72)');
  grd.addColorStop(0.75, 'rgba(255,255,255,0.22)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// glowing dot for fire / sparks
export function glowTexture(size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.3, 'rgba(255,240,190,0.9)');
  grd.addColorStop(0.6, 'rgba(255,140,40,0.45)');
  grd.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// voronoi-ish scale pattern for dragon skin
export function scaleTexture(base = '#3f7f4e', dark = '#254e31', light = '#7fbf72') {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const cols = 16, rows = 16;
  const w = S / cols, h = S / rows;
  const rnd = mulberry32(7);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const off = (y % 2) * w * 0.5;
      const cx = x * w + off + w * 0.5 + (rnd() - 0.5) * 4;
      const cy = y * h + h * 0.5 + (rnd() - 0.5) * 4;
      const r = w * (0.5 + rnd() * 0.12);
      const grd = g.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.1, cx, cy, r);
      grd.addColorStop(0, light);
      grd.addColorStop(0.65, base);
      grd.addColorStop(1, dark);
      g.beginPath();
      g.ellipse(cx, cy, r * 0.92, r * 0.78, 0, 0, Math.PI * 2);
      g.fillStyle = grd;
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.28)';
      g.lineWidth = 1.2;
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 5);
  t.anisotropy = 4;
  return t;
}

// leathery membrane texture with veins
export function membraneTexture(base = '#8f1220', vein = '#3a0710') {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const rnd = mulberry32(31);
  g.strokeStyle = vein;
  for (let i = 0; i < 26; i++) {
    g.globalAlpha = 0.25 + rnd() * 0.35;
    g.lineWidth = 0.6 + rnd() * 1.6;
    g.beginPath();
    const x0 = rnd() * S, y0 = rnd() * S;
    g.moveTo(x0, y0);
    let x = x0, y = y0;
    for (let k = 0; k < 4; k++) {
      x += (rnd() - 0.5) * 90;
      y += (rnd() - 0.5) * 90;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// word label sprite
export function wordSprite(text, sub) {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 62px -apple-system,Segoe UI,Tahoma,Arial';
  g.shadowColor = 'rgba(0,0,0,0.85)';
  g.shadowBlur = 18;
  g.fillStyle = '#fff8e0';
  g.fillText(text, W / 2, H / 2 - (sub ? 26 : 0), W - 40);
  if (sub) {
    g.font = 'bold 44px -apple-system,Segoe UI,Tahoma,Arial';
    g.fillStyle = '#ffd166';
    g.fillText(sub, W / 2, H / 2 + 44, W - 40);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
