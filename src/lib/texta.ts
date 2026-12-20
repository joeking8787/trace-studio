/**
 * Texta Colour: restyles a photo as if it were drawn with felt-tip markers (textas) on white
 * paper, entirely on the device:
 *
 *   1. smooth the photo but keep its edges (guided filter per colour channel)
 *   2. flatten colours into a few marker shades: brightness in bands, colour from a heavier
 *      blur, brighter and more saturated, near-white becomes bare paper
 *   3. marker strokes: streaks that run along the shapes (line integral convolution of noise
 *      along the edge direction), stronger in darker shades, like layered marker passes
 *   4. bold black ink outlines on the main shapes, never on texture such as wood grain
 *
 * Pure code (no DOM), so it runs in the outline worker or on the page, and in tests.
 */
import type { Bytes, Pixels } from './pixels';
import { boxMean, gradient, guidedFilter, hysteresis, nonMaxSuppress } from './restyle/filters';
import { dropSmall, maxFilter, stroke } from './restyle/morph';
import { toLab } from './restyle/colour';

export interface TextaOptions {
  /** 0–100: how many lines the black ink outline keeps. */
  darkness: number;
  /** 0–100: how much small detail is smoothed away (in colours and lines). */
  smoothness: number;
  /** Seed for the marker-stroke texture, so the same photo looks the same each time. */
  seed?: number;
}

export const DEFAULT_TEXTA: TextaOptions = { darkness: 60, smoothness: 55 };

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** CIE L*a*b* → sRGB (0–255). */
export function fromLab(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  const R = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  const G = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  const B = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  const gam = (c: number) => 255 * clamp(c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055, 0, 1);
  return [gam(R), gam(G), gam(B)];
}

/** Brightness in marker bands with soft edges, so a band border is a clean line, not jaggies. */
export function band(L: number, step: number, soft = 0.18): number {
  const k = L / step;
  const lo = Math.floor(k);
  const f = k - lo;
  // Smooth step only near the band edge.
  const t = f < 1 - soft ? 0 : (f - (1 - soft)) / soft;
  return (lo + t * t * (3 - 2 * t)) * step + step * 0.5;
}

/** Edge direction field (unit vectors along edges) from a smoothed structure tensor. */
function flowField(g: Float32Array, w: number, h: number, r: number) {
  const n = w * h;
  const xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = g[i + 1] - g[i - 1], gy = g[i + w] - g[i - w];
      xx[i] = gx * gx;
      yy[i] = gy * gy;
      xy[i] = gx * gy;
    }
  }
  const sxx = boxMean(xx, w, h, r), syy = boxMean(yy, w, h, r), sxy = boxMean(xy, w, h, r);
  const tx = new Float32Array(n), ty = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = sxx[i], b = sxy[i], c = syy[i];
    const strength = Math.sqrt((a - c) * (a - c) + 4 * b * b);
    // Angle of the gradient; strokes run across it (along the edge).
    const theta = 0.5 * Math.atan2(2 * b, a - c) + Math.PI / 2;
    // Where there is no clear edge, strokes go up and down, as a child colours in.
    const k = clamp(strength / 400, 0, 1);
    let vx = Math.cos(theta) * k, vy = Math.sin(theta) * k + (1 - k);
    const len = Math.hypot(vx, vy) || 1;
    vx /= len;
    vy /= len;
    tx[i] = vx;
    ty[i] = vy;
  }
  return { tx, ty };
}

/** Streaks: white noise smeared along the flow field (line integral convolution), −1…1. */
function strokes(w: number, h: number, tx: Float32Array, ty: Float32Array, length: number, seed: number): Float32Array {
  const n = w * h;
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  // Noise with streak-width blobs: one random value per 2×2 block, so strokes have body.
  const noise = new Float32Array(n);
  const bw = (w + 1) >> 1;
  const cells = new Float32Array(bw * ((h + 1) >> 1));
  for (let i = 0; i < cells.length; i++) cells[i] = rnd() * 2 - 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) noise[y * w + x] = cells[(y >> 1) * bw + (x >> 1)];
  const out = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = noise[y * w + x], cnt = 1;
      for (const dir of [1, -1]) {
        let px = x + 0.5, py = y + 0.5;
        let pvx = 0, pvy = 0;
        for (let k = 0; k < length; k++) {
          const i = (py | 0) * w + (px | 0);
          let vx = tx[i], vy = ty[i];
          // Keep going the same way: the field has no sign.
          if (vx * pvx + vy * pvy < 0) {
            vx = -vx;
            vy = -vy;
          }
          pvx = vx;
          pvy = vy;
          px += vx * dir;
          py += vy * dir;
          if (px < 0 || py < 0 || px >= w || py >= h) break;
          sum += noise[(py | 0) * w + (px | 0)];
          cnt++;
        }
      }
      out[y * w + x] = sum / Math.sqrt(cnt); // keep contrast as strokes grow longer
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak) for (let i = 0; i < n; i++) out[i] = clamp((out[i] / peak) * 2.2, -1, 1);
  return out;
}

export interface Texta {
  width: number;
  height: number;
  /** The coloured picture, opaque RGBA. */
  data: Bytes;
}

/** Strength below which a fraction `keep` of the values lie, from the top. */
function topPercentile(v: Float32Array, keep: number): number {
  let max = 0;
  for (let i = 0; i < v.length; i++) if (v[i] > max) max = v[i];
  if (!max) return Infinity;
  const hist = new Uint32Array(1024);
  for (let i = 0; i < v.length; i++) hist[Math.min(1023, Math.floor((v[i] / max) * 1024))]++;
  const target = v.length * keep;
  let acc = 0;
  for (let b = 1023; b >= 0; b--) {
    acc += hist[b];
    if (acc >= target) return (b / 1024) * max;
  }
  return 0;
}

/**
 * Median of each (2r+1)² window, with a sliding histogram: values are binned as
 * (v − lo) × k into 0–255, so this suits L* (k 2.55) and the colour axes a*, b* (lo −64, k 2).
 */
export function median(src: Float32Array, w: number, h: number, r: number, lo: number, k: number): Float32Array {
  const q = new Uint8Array(w * h);
  for (let i = 0; i < q.length; i++) q[i] = clamp(Math.round((src[i] - lo) * k), 0, 255);
  const out = new Float32Array(w * h);
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    hist.fill(0);
    let cnt = 0;
    const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
    for (let x = -r - 1; x < w; x++) {
      const add = x + r, drop = x - r - 1;
      if (add < w) for (let yy = y0; yy <= y1; yy++) {
        hist[q[yy * w + add]]++;
        cnt++;
      }
      if (drop >= 0) for (let yy = y0; yy <= y1; yy++) {
        hist[q[yy * w + drop]]--;
        cnt--;
      }
      if (x < 0) continue;
      const half = cnt >> 1;
      let acc = 0, b = 0;
      for (; b < 255; b++) {
        acc += hist[b];
        if (acc > half) break;
      }
      out[y * w + x] = b / k + lo;
    }
  }
  return out;
}

/**
 * The black outlines a child would draw first: only the strong, long edges (the toy against
 * the table, its face), never texture such as wood grain or fur. Thin and anti-aliased.
 */
export function inkOutline(L: Float32Array, A: Float32Array, B: Float32Array, w: number, h: number, darkness: number, scale: number): Bytes {
  // Heavy edge-keeping smoothing wipes out low-contrast texture before looking for edges.
  // A median filter wipes out thin texture (grain lines, hairs) but keeps steps sharp.
  const r = Math.max(2, Math.round(5 * scale));
  const sL = median(L, w, h, r, 0, 2.55);
  const sA = median(A, w, h, r, -64, 2);
  const sB = median(B, w, h, r, -64, 2);
  const n = w * h;
  const mag = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n);
  // Texture (wood grain, fur, fabric) has gradients that point every which way and cancel out
  // over a small window; a real edge has gradients that agree. Their ratio (0–1) keeps edges.
  const wr = Math.max(2, Math.round(5 * scale));
  for (const [ch, k] of [[sL, 1], [sA, 2], [sB, 2]] as const) {
    const g = gradient(ch, w, h);
    const m = new Float32Array(n);
    for (let i = 0; i < n; i++) m[i] = Math.hypot(g.gx[i], g.gy[i]);
    const mx = boxMean(g.gx, w, h, wr), my = boxMean(g.gy, w, h, wr), mm = boxMean(m, w, h, wr);
    for (let i = 0; i < n; i++) {
      const coh = Math.hypot(mx[i], my[i]) / (mm[i] + 1);
      const v = m[i] * k * coh;
      if (v > mag[i]) {
        mag[i] = v;
        gx[i] = g.gx[i];
        gy[i] = g.gy[i];
      }
    }
  }
  const ridge = nonMaxSuppress(mag, gx, gy, w, h);
  const d = clamp(darkness, 0, 100) / 100;
  // Line Darkness keeps more edges; never below a firm contrast floor (L* step × Sobel's 4).
  // A busy picture (fur, dark wood) keeps only its strongest edges: at most a small share
  // of the picture becomes outline, however much texture it has.
  const hi = Math.max(4 * (10 - 5 * d), topPercentile(ridge, 0.012 + 0.012 * d));
  let lines = hysteresis(ridge, w, h, hi, hi * 0.15);
  lines = dropSmall(lines, w, h, Math.round((90 - 50 * d) * scale));
  // Small, very high-contrast things the median rounds off (eyes, a mouth): edges of the
  // lightly smoothed brightness where the step is big.
  const fine = guidedFilter(L, w, h, Math.max(1, Math.round(2 * scale)), 4 ** 2);
  const fg = gradient(fine, w, h);
  const fm = new Float32Array(n);
  for (let i = 0; i < n; i++) fm[i] = Math.hypot(fg.gx[i], fg.gy[i]);
  const fineHi = 4 * (34 - 10 * d);
  const fineRidge = nonMaxSuppress(fm, fg.gx, fg.gy, w, h);
  const fineTop = Math.max(fineHi, topPercentile(fineRidge, 0.006));
  const small = dropSmall(hysteresis(fineRidge, w, h, fineTop, fineTop * 0.5), w, h, Math.round(20 * scale));
  // Only around really dark marks (eyes, a mouth): dark wood grain is never that dark.
  const dark = new Uint8Array(n);
  for (let i = 0; i < n; i++) dark[i] = L[i] < 28 ? 1 : 0;
  const nearDark = maxFilter(dark, w, h, Math.max(2, Math.round(4 * scale)));
  for (let i = 0; i < n; i++) if (small[i] && nearDark[i]) lines[i] = 1;
  return stroke(lines, w, h, Math.max(1.2, 2.6 * scale), 255);
}

/** Restyles `px` (best at about 1000 px on the long side) as a texta-colour drawing. */
export function textaStyle(px: Pixels, o: TextaOptions = DEFAULT_TEXTA): Texta {
  const { width: w, height: h, data: d } = px;
  const n = w * h;
  const scale = Math.max(w, h) / 1000;
  const s = clamp(o.smoothness, 0, 100) / 100;

  // Lab of the picture, transparent pixels counted as white paper.
  const L = new Float32Array(n), A = new Float32Array(n), Bb = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = d[i * 4 + 3] / 255;
    const lab = toLab(d[i * 4] * a + 255 * (1 - a), d[i * 4 + 1] * a + 255 * (1 - a), d[i * 4 + 2] * a + 255 * (1 - a));
    L[i] = lab[0];
    A[i] = lab[1];
    Bb[i] = lab[2];
  }

  // 1. Light edge-keeping smoothing: removes camera noise, keeps grain and detail.
  const r = Math.max(1, Math.round((1 + 3 * s) * scale));
  const sL = guidedFilter(L, w, h, r, (2 + 4 * s) ** 2);
  // Colour changes less often than brightness: flat colour areas, like one marker each.
  const cr = Math.max(1, Math.round((2 + 4 * s) * scale));
  const fa = guidedFilter(A, w, h, cr, 30), fb = guidedFilter(Bb, w, h, cr, 30);

  // 2. Drawn detail: difference of Gaussians on brightness darkens fine dark lines (wood grain,
  //    hair, creases) the way a marker tip would draw them.
  const g1 = boxMean(boxMean(sL, w, h, Math.max(1, Math.round(1 * scale))), w, h, Math.max(1, Math.round(1 * scale)));
  const g2 = boxMean(boxMean(sL, w, h, Math.max(2, Math.round(3 * scale))), w, h, Math.max(2, Math.round(3 * scale)));

  // 3. Marker strokes along the shapes.
  const { tx, ty } = flowField(boxMean(L, w, h, Math.max(1, Math.round(2 * scale))), w, h, Math.max(3, Math.round(8 * scale)));
  const streak = strokes(w, h, tx, ty, Math.max(5, Math.round(14 * scale)), o.seed ?? 7);

  // 4. Black ink outlines.
  const ink = inkOutline(L, A, Bb, w, h, o.darkness, scale);

  // Stretch brightness so the picture uses the full range, as markers on white paper do.
  // Only ever widens the range (a dim, flat photo); a picture that already reaches from dark
  // to light, or one flat colour, is left as it is.
  const lo = Math.min(20, 100 - topPercentile(Float32Array.from(sL, (v) => 100 - v), 0.01));
  const hiL = Math.max(85, topPercentile(sL, 0.01));
  const span = hiL - lo;

  const out = new Uint8ClampedArray(n * 4);
  const step = 12 + 6 * s; // brightness band height in L*
  for (let i = 0; i < n; i++) {
    let l = clamp(((sL[i] - lo) / span) * 100, 0, 100);
    // A soft S-curve for punch, then markers are bright: lift the mid tones.
    const t = l / 100;
    l = 100 * (t * t * (3 - 2 * t) * 0.45 + t * 0.55);
    // Marker shades: mostly banded, a little of the real shading left so it isn't poster-flat.
    let lb = band(l, step) * 0.65 + l * 0.35;
    // Detail lines.
    const dog = (g1[i] - g2[i]) * 1.0;
    if (dog < 0) lb += Math.max(-28, dog * 2.2);
    let a = fa[i], b = fb[i];
    const chroma = Math.hypot(a, b);
    // Colours are lifted (marker ink is pure and bright); greys stay grey.
    const boost = 1.2 + 0.85 * clamp((chroma - 3) / 6, 0, 1);
    // Markers are bright, but not neon: cap the colour strength.
    const capped = Math.min(chroma * boost, 62) / (chroma || 1);
    a *= capped;
    b *= capped;
    // Nearly white and colourless is bare paper; a pale colour (a pastel toy) stays coloured.
    const colourful = clamp((chroma - 3) / 4, 0, 1);
    const paper = clamp((l - 90) / 7, 0, 1) * (1 - colourful);
    // Even the palest marker leaves some colour: keep coloured things off pure white.
    lb = Math.min(lb, 100 - 12 * colourful);
    lb = lb * (1 - paper) + 100 * paper;
    a *= 1 - paper * 0.7;
    b *= 1 - paper * 0.7;
    // Strokes show more where the colour is laid on thick (darker), not on bare paper.
    const depth = clamp((100 - lb) / 55, 0, 1);
    lb += streak[i] * (1.5 + 3.5 * depth) * (1 - paper);
    let [cR, cG, cB] = fromLab(clamp(lb, 0, 100), a, b);
    // Very dark small things (eyes, a nose) are solid black marker.
    const k = Math.max(ink[i] / 255, clamp((7 - l) / 6, 0, 1));
    if (k) {
      cR = cR * (1 - k) + 24 * k;
      cG = cG * (1 - k) + 22 * k;
      cB = cB * (1 - k) + 28 * k;
    }
    out[i * 4] = cR;
    out[i * 4 + 1] = cG;
    out[i * 4 + 2] = cB;
    out[i * 4 + 3] = 255;
  }
  return { width: w, height: h, data: out };
}
