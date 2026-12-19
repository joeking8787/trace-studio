/**
 * Turns a photo into black line art, entirely on the device (no network).
 *
 * Steps: grayscale → blur (Smoothness) → Sobel edge strength → keep the
 * strongest edges (Line Darkness decides how many) → draw them as black
 * pixels on a transparent background, optionally thickened.
 */

import { maxFilter } from './outline/morph';

export type Bytes = Uint8ClampedArray<ArrayBuffer>;

export type LineStyle = 'bold' | 'fine' | 'soft';

export interface SketchOptions {
  /** 0–100: more lines and darker as it grows. */
  darkness: number;
  /** 0–100: blurs away small detail and noise before finding edges. */
  smoothness: number;
  style: LineStyle;
  /** How to read the picture: a line drawing, flat colour art, or a photo. Unset: guess. */
  type?: 'line' | 'flat' | 'photo';
}

export const DEFAULT_SKETCH: SketchOptions = { darkness: 72, smoothness: 45, style: 'bold' };

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA
}

export function toGray({ width, height, data }: Pixels): Float32Array {
  const g = new Float32Array(width * height);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) {
    const a = data[p + 3] / 255;
    // Transparent pixels count as white paper.
    const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    g[i] = lum * a + 255 * (1 - a);
  }
  return g;
}

/** Separable box blur, run twice (close to a Gaussian). */
export function blur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  if (radius < 1) return src;
  let a = src;
  let b = new Float32Array(src.length);
  for (let pass = 0; pass < 2; pass++) {
    // horizontal
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let x = -radius; x <= radius; x++) sum += a[row + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        b[row + x] = sum / (radius * 2 + 1);
        sum += a[row + clamp(x + radius + 1, 0, w - 1)] - a[row + clamp(x - radius, 0, w - 1)];
      }
    }
    // vertical
    const c = new Float32Array(src.length);
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -radius; y <= radius; y++) sum += b[clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        c[y * w + x] = sum / (radius * 2 + 1);
        sum += b[clamp(y + radius + 1, 0, h - 1) * w + x] - b[clamp(y - radius, 0, h - 1) * w + x];
      }
    }
    a = c;
    b = new Float32Array(src.length);
  }
  return a;
}

export function sobel(g: Float32Array, w: number, h: number): Float32Array {
  const m = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const tl = g[i - w - 1], t = g[i - w], tr = g[i - w + 1];
      const l = g[i - 1], r = g[i + 1];
      const bl = g[i + w - 1], b = g[i + w], br = g[i + w + 1];
      const gx = tr + 2 * r + br - tl - 2 * l - bl;
      const gy = bl + 2 * b + br - tl - 2 * t - tr;
      m[i] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  return m;
}

const BINS = 1024;

/**
 * Edge strength of a picture at one Smoothness, with its histogram. This is the slow part;
 * Line Darkness and line style only need a new threshold on it, so it is worth keeping.
 */
export interface EdgeMap {
  width: number;
  height: number;
  mag: Float32Array;
  max: number;
  hist: Uint32Array;
}

/** Blur radius for a Smoothness value: only 5 different radii exist (1–5). */
export const smoothRadius = (smoothness: number) => Math.round(1 + (clamp(smoothness, 0, 100) / 100) * 4);

export function edgeMap(gray: Float32Array, w: number, h: number, smoothness: number): EdgeMap {
  const mag = sobel(blur(gray, w, h, smoothRadius(smoothness)), w, h);
  let max = 0;
  for (let i = 0; i < mag.length; i++) if (mag[i] > max) max = mag[i];
  const hist = new Uint32Array(BINS);
  if (max > 0) for (let i = 0; i < mag.length; i++) hist[Math.min(BINS - 1, Math.floor((mag[i] / max) * BINS))]++;
  return { width: w, height: h, mag, max, hist };
}

/** Value below which `1 - keep` of the magnitudes fall. */
function percentile(e: EdgeMap, keep: number): number {
  if (e.max === 0) return Infinity;
  const target = e.mag.length * keep;
  let acc = 0;
  for (let b = BINS - 1; b >= 0; b--) {
    acc += e.hist[b];
    if (acc >= target) return Math.max((b / BINS) * e.max, e.max * 0.04);
  }
  return 0;
}

/** Thickens lines by `radius` pixels (alpha max filter). */
export function dilate(alpha: Uint8ClampedArray, w: number, h: number, radius = 1): Bytes {
  return maxFilter(alpha, w, h, radius);
}

/** Line art from an edge map: Line Darkness picks the threshold, the style the look. */
export function edgesToAlpha(e: EdgeMap, opts: SketchOptions): Bytes {
  const { width: w, height: h, mag } = e;
  const keep = 0.025 + (clamp(opts.darkness, 0, 100) / 100) * 0.115;
  const t = percentile(e, keep);
  let alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < mag.length; i++) {
    if (opts.style === 'soft') {
      alpha[i] = Math.round(clamp((mag[i] - t * 0.6) / (t * 0.8), 0, 1) * 190);
    } else {
      alpha[i] = mag[i] >= t ? 255 : 0;
    }
  }
  alpha = removeSpecks(alpha, w, h);
  if (opts.style === 'bold') alpha = dilate(alpha, w, h, 1);
  return alpha;
}

/** Returns the alpha mask of the line art (0 = paper, 255 = ink). */
export function sketchAlpha(px: Pixels, opts: SketchOptions): Bytes {
  return edgesToAlpha(edgeMap(toGray(px), px.width, px.height, opts.smoothness), opts);
}

/** Extra-bold, full-ink version for Lock mode, so lines show through paper. */
export function lockAlpha(alpha: Uint8ClampedArray, w: number, h: number): Bytes {
  const solid = new Uint8ClampedArray(alpha.length);
  for (let i = 0; i < alpha.length; i++) solid[i] = alpha[i] ? 255 : 0;
  return dilate(solid, w, h, Math.max(1, Math.round(Math.max(w, h) / 600)));
}

/** Drops isolated ink pixels with fewer than two inked neighbours. */
function removeSpecks(a: Bytes, w: number, h: number): Bytes {
  const out = new Uint8ClampedArray(a);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!a[i]) continue;
      let n = 0;
      if (a[i - 1]) n++;
      if (a[i + 1]) n++;
      if (a[i - w]) n++;
      if (a[i + w]) n++;
      if (a[i - w - 1]) n++;
      if (a[i - w + 1]) n++;
      if (a[i + w - 1]) n++;
      if (a[i + w + 1]) n++;
      if (n < 2) out[i] = 0;
    }
  }
  return out;
}

/** Black ink at `alpha`, as RGBA pixels. */
export function alphaToInk(alpha: Bytes): Bytes {
  const out = new Uint8ClampedArray(alpha.length * 4);
  for (let i = 0; i < alpha.length; i++) out[i * 4 + 3] = alpha[i];
  return out;
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}
