/** Few-colour version of flat art (icons, emoji, clip art), for drawing borders between colours. */
import type { Pixels } from '../sketch';

export const CLEAR = 255; // label of see-through pixels

/** sRGB (0–255) → CIE L*a*b*. */
export function toLab(r: number, g: number, b: number): [number, number, number] {
  const lin = (c: number) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const R = lin(r), G = lin(g), B = lin(b);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export const deltaE = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

/** Median-cut palette of at most `k` colours from the opaque pixels. */
export function medianCut(px: Pixels, k: number): [number, number, number][] {
  const n = px.width * px.height;
  const step = Math.max(1, Math.floor(n / 40000));
  const s: number[] = [];
  for (let i = 0; i < n; i += step) {
    const p = i * 4;
    if (px.data[p + 3] >= 128) s.push((px.data[p] << 16) | (px.data[p + 1] << 8) | px.data[p + 2]);
  }
  if (!s.length) return [];
  const ch = (c: number, j: number) => (c >> (16 - 8 * j)) & 255;
  let boxes: number[][] = [s];
  while (boxes.length < k) {
    let best = -1, bestRange = 0, bestCh = 0;
    boxes.forEach((b, bi) => {
      if (b.length < 2) return;
      for (let j = 0; j < 3; j++) {
        let lo = 255, hi = 0;
        for (const c of b) {
          const v = ch(c, j);
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        if (hi - lo > bestRange) {
          bestRange = hi - lo;
          best = bi;
          bestCh = j;
        }
      }
    });
    if (best < 0 || bestRange < 8) break; // nothing left worth splitting
    const b = boxes[best].sort((p, q) => ch(p, bestCh) - ch(q, bestCh));
    const mid = b.length >> 1;
    boxes = [...boxes.slice(0, best), b.slice(0, mid), b.slice(mid), ...boxes.slice(best + 1)];
  }
  return boxes.map((b) => {
    let r = 0, g = 0, bl = 0;
    for (const c of b) {
      r += ch(c, 0);
      g += ch(c, 1);
      bl += ch(c, 2);
    }
    return [r / b.length, g / b.length, bl / b.length];
  });
}

/** Palette index of every pixel (CLEAR where see-through), then a 3×3 majority clean-up. */
export function labelPixels(px: Pixels, palette: number[][]): Uint8Array {
  const n = px.width * px.height;
  const lut = new Int16Array(32768).fill(-1);
  const labels = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    if (px.data[p + 3] < 128) {
      labels[i] = CLEAR;
      continue;
    }
    const key = ((px.data[p] >> 3) << 10) | ((px.data[p + 1] >> 3) << 5) | (px.data[p + 2] >> 3);
    let l = lut[key];
    if (l < 0) {
      const r = (px.data[p] & 0xf8) + 4, g = (px.data[p + 1] & 0xf8) + 4, b = (px.data[p + 2] & 0xf8) + 4;
      let best = 0, bd = Infinity;
      palette.forEach((c, j) => {
        const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
        if (d < bd) {
          bd = d;
          best = j;
        }
      });
      l = lut[key] = best;
    }
    labels[i] = l;
  }
  return majority(labels, px.width, px.height);
}

/** Replaces a label by the one most of its 3×3 neighbourhood has (5 or more of 9): removes fringes. */
function majority(src: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(src);
  const count = new Uint8Array(256);
  const seen: number[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    seen.length = 0;
    let best = src[i], bc = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const l = src[i + dy * w + dx];
      if (!count[l]) seen.push(l);
      const c = ++count[l];
      if (c > bc) {
        bc = c;
        best = l;
      }
    }
    if (bc >= 5) out[i] = best;
    for (const l of seen) count[l] = 0;
  }
  return out;
}
