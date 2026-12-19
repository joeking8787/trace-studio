/**
 * Turns a picture into clean 1 px centrelines, the right way for its type, then draws them
 * in the chosen style. Settings are tuned at 1000 px on the long side and scale with size.
 *
 *   line  (doodles, black-line drawings): keep the dark strokes themselves → one line each
 *   flat  (icons, emoji, clip art):       borders between colour areas + dark strokes
 *   photo:                                edge-preserving smoothing → thin, connected edges
 *
 * Stages, so slider changes redo only what they must:
 *   prepare(px)                  per picture
 *   evidence(prep, type, s)      per picture + type + Smoothness (the slow part)
 *   centreline(prep, ev, d, s)   + Line Darkness
 *   styled(prep, centre, style)  + line style / Lock (cheap)
 */
import { toGray, blur, type Bytes, type LineStyle, type Pixels, type SketchOptions } from '../sketch';
import { classify, pictureStats, type PictureType } from './classify';
import { boxMean, chamferToPaper, gradient, guidedFilter, hysteresis, localStats, nonMaxSuppress, stretch } from './filters';
import { boundary, breakBlocks, bridgeGaps, components, dropSmall, maxFilter, stroke, thin } from './morph';
import { CLEAR, deltaE, labelPixels, medianCut, toLab } from './quantize';

export type { PictureType };

export interface Prep {
  width: number;
  height: number;
  px: Pixels;
  /** Brightness, see-through counted as white paper. */
  gray: Float32Array;
  /** The type the classifier picked. */
  auto: PictureType;
  /** Size relative to the 1000 px the settings are tuned at. */
  scale: number;
  diag: number;
}

export function prepare(px: Pixels): Prep {
  const { width: w, height: h } = px;
  return {
    width: w, height: h, px, gray: toGray(px), auto: classify(pictureStats(px)),
    scale: Math.max(w, h) / 1000, diag: Math.hypot(w, h),
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ---------------------------------------------------------------- evidence

export type Evidence =
  | { kind: 'line'; g: Float32Array; mean: Float32Array; std: Float32Array }
  | { kind: 'flat'; labels: Uint8Array; de: number[][]; ink: boolean[]; inkLines: Uint8Array; region: Int32Array; narrowPx: Uint8Array; contrast: Float32Array; centres: Uint8Array }
  | { kind: 'photo'; ridge: Float32Array; values: { hist: Uint32Array; max: number; count: number } };

/** The slow, Line-Darkness-independent part. `s` is Smoothness, 0–1. */
export function evidence(p: Prep, type: PictureType, s: number): Evidence {
  const { width: w, height: h, scale } = p;
  if (type === 'line') {
    const rb = Math.round(s * 2 * scale);
    const g = rb >= 1 ? blur(p.gray, w, h, rb) : p.gray;
    const { mean, std } = localStats(g, w, h, Math.max(5, Math.round(25 * scale)));
    return { kind: 'line', g, mean, std };
  }
  if (type === 'flat') {
    const palette = medianCut(p.px, Math.round(12 - 8 * s));
    const labels = labelPixels(p.px, palette);
    const lab = palette.map((c) => toLab(c[0], c[1], c[2]));
    const de = lab.map((a) => lab.map((b) => deltaE(a, b)));
    // Dark colours are ink: drawn strokes or solid shapes, handled like a line drawing.
    const ink = lab.map((l) => l[0] < 30);
    const inkMask = new Uint8Array(w * h);
    for (let i = 0; i < inkMask.length; i++) if (labels[i] !== CLEAR && ink[labels[i]]) inkMask[i] = 1;
    return { kind: 'flat', labels, de, ink, inkLines: inkLines(inkMask, w, h, scale), ...narrowRegions(labels, de, ink, w, h, scale) };
  }
  // photo
  const L = stretch(p.gray);
  const r = Math.max(1, Math.round((2 + 8 * s) * scale));
  const Ls = guidedFilter(L, w, h, r, (10 + 45 * s) ** 2);
  const n = w * h, d = p.px.data;
  const ca = new Float32Array(n), cb = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = d[i * 4 + 3] / 255, R = d[i * 4] * a + 255 * (1 - a), G = d[i * 4 + 1] * a + 255 * (1 - a), B = d[i * 4 + 2] * a + 255 * (1 - a);
    ca[i] = R - G;
    cb[i] = (R + G) / 2 - B;
  }
  const chans = [
    { g: gradient(Ls, w, h), k: 1 },
    { g: gradient(boxMean(ca, w, h, r), w, h), k: 0.6 },
    { g: gradient(boxMean(cb, w, h, r), w, h), k: 0.6 },
  ];
  // Per pixel, the channel that changes most decides strength and direction.
  const mag = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let best = 0;
    for (const c of chans) {
      const x = c.g.gx[i] * c.k, y = c.g.gy[i] * c.k, m = Math.sqrt(x * x + y * y);
      if (m > best) {
        best = m;
        gx[i] = x;
        gy[i] = y;
      }
    }
    mag[i] = best;
  }
  const ridge = nonMaxSuppress(mag, gx, gy, w, h);
  // Histogram of ridge strengths above the noise floor, for Line Darkness percentiles.
  let max = 0;
  for (let i = 0; i < n; i++) if (ridge[i] > max) max = ridge[i];
  const hist = new Uint32Array(1024);
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (ridge[i] < 12) continue;
    hist[Math.min(1023, Math.floor((ridge[i] / max) * 1024))]++;
    count++;
  }
  const values = { hist, max, count };
  return { kind: 'photo', ridge, values };
}

// ---------------------------------------------------------------- centrelines

/**
 * Ink → lines, the way a child would trace it: a drawn stroke becomes its centreline; a solid
 * shape (a filled eye, a silhouette) becomes its outline. A part counts as solid when it is
 * wide for its area (a disc scores 1, a stroke much more) or much thicker in places than its
 * own strokes (a horse's body next to its legs).
 */
export function inkLines(ink: Uint8Array, w: number, h: number, scale: number): Uint8Array {
  const dist = chamferToPaper(ink, w, h);
  const skel = thin(ink, w, h);
  const { labels, sizes } = components(ink, w, h);
  const n = sizes.length;
  const maxR = new Float32Array(n);
  const radii: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    const c = labels[i];
    if (dist[i] > maxR[c]) maxR[c] = dist[i];
    if (skel[i]) radii[c].push(dist[i]);
  }
  const solid = sizes.map((area, c) => {
    if (c === 0 || maxR[c] < Math.max(2.5, 3 * scale)) return false;
    if (area < 4 * Math.PI * maxR[c] * maxR[c]) return true;
    const r = radii[c].sort((x, y) => x - y);
    const median = r[r.length >> 1] ?? maxR[c];
    return maxR[c] > 2.5 * median;
  });
  const solidPx = new Uint8Array(ink.length);
  for (let i = 0; i < ink.length; i++) if (ink[i] && solid[labels[i]]) solidPx[i] = 1;
  const rim = boundary(solidPx, w, h);
  const out = new Uint8Array(ink.length);
  for (let i = 0; i < ink.length; i++) if (rim[i] || (skel[i] && !solid[labels[i]])) out[i] = 1;
  return out;
}

function lineCandidates(p: Prep, ev: Extract<Evidence, { kind: 'line' }>, d: number): Uint8Array {
  const k = 0.45 - 0.35 * d; // Sauvola: smaller k picks up fainter strokes
  const ink = new Uint8Array(p.width * p.height);
  for (let i = 0; i < ink.length; i++) {
    const g = ev.g[i];
    // Clearly dark is ink; otherwise darker than its surroundings by enough.
    if (g < 100 || (g < 235 && g < ev.mean[i] * (1 + k * (ev.std[i] / 128 - 1)))) ink[i] = 1;
  }
  return inkLines(ink, p.width, p.height, p.scale);
}

/**
 * Areas of one colour, and which of them are narrow strokes (outlines, whiskers): those are
 * drawn as one centreline instead of a border on each side. `contrast` is each area's biggest
 * colour difference to a neighbouring area, so faint strokes go first as Line Darkness drops.
 */
function narrowRegions(labels: Uint8Array, de: number[][], inkLabel: boolean[], w: number, h: number, scale: number) {
  const n = w * h;
  const region = new Int32Array(n).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let s0 = 0; s0 < n; s0++) {
    if (region[s0] >= 0 || labels[s0] === CLEAR) continue;
    const id = sizes.length, l = labels[s0];
    let size = 0;
    region[s0] = id;
    stack.push(s0);
    while (stack.length) {
      const p = stack.pop()!;
      size++;
      const x = p % w;
      for (let k = 0; k < 4; k++) {
        const q = k === 0 ? (x > 0 ? p - 1 : -1) : k === 1 ? (x < w - 1 ? p + 1 : -1) : k === 2 ? p - w : p + w;
        if (q < 0 || q >= n || region[q] >= 0 || labels[q] !== l) continue;
        region[q] = id;
        stack.push(q);
      }
    }
    sizes.push(size);
  }
  // Thickness: distance to the nearest pixel of another area.
  const own = new Uint8Array(n);
  const maxR = new Float32Array(sizes.length);
  const contrast = new Float32Array(sizes.length);
  for (let i = 0; i < n; i++) {
    const r = region[i];
    if (r < 0) continue;
    const x = i % w;
    // A pixel on the area's edge (or the picture's) has distance ~1.
    let inner = 1;
    for (let k = 0; k < 4; k++) {
      const q = k === 0 ? (x > 0 ? i - 1 : -1) : k === 1 ? (x < w - 1 ? i + 1 : -1) : k === 2 ? i - w : i + w;
      if (q < 0 || q >= n) {
        inner = 0;
        continue;
      }
      if (region[q] !== r) {
        inner = 0;
        const other = labels[q];
        const c = other === CLEAR ? 100 : de[labels[i]][other];
        if (c > contrast[r]) contrast[r] = c;
      }
    }
    own[i] = inner;
  }
  // Half-width of each area: the biggest distance from its pixels to its edge.
  const d = chamferToPaper(own, w, h);
  for (let i = 0; i < n; i++) {
    const r = region[i];
    if (r >= 0 && d[i] + 1 > maxR[r]) maxR[r] = d[i] + 1;
  }
  // Only thin strips (whiskers, thin coloured lines): long for their width, and narrow.
  const limit = Math.max(2, 15 * scale);
  const narrowPx = new Uint8Array(n);
  const thinArea = sizes.map((a, r) => maxR[r] <= limit && a >= 6 * Math.PI * maxR[r] * maxR[r]);
  for (let i = 0; i < n; i++) if (region[i] >= 0 && thinArea[region[i]] && !inkLabel[labels[i]]) narrowPx[i] = 1;
  return { region, narrowPx, contrast, centres: thin(narrowPx, w, h) };
}

function flatCandidates(p: Prep, ev: Extract<Evidence, { kind: 'flat' }>, d: number): Uint8Array {
  const { width: w, height: h } = p;
  const { labels, de, ink, region, narrowPx, contrast, centres } = ev;
  const t = 28 - 22 * d; // colour difference (ΔE) a line needs
  const out = new Uint8Array(ev.inkLines);
  for (let i = 0; i < out.length; i++) if (centres[i] && contrast[region[i]] >= t) out[i] = 1;
  const skip = (i: number) => narrowPx[i] === 1 || (labels[i] !== CLEAR && ink[labels[i]]);
  const mark = (i: number, j: number) => {
    const a = labels[i], b = labels[j];
    if (a === b || skip(i) || skip(j)) return; // strokes and ink are drawn as their centreline
    if (a === CLEAR) out[j] = 1;
    else if (b === CLEAR || de[a][b] >= t) out[i] = 1;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x < w - 1) mark(i, i + 1);
    if (y < h - 1) mark(i, i + w);
  }
  return thin(out, w, h);
}

/** Ridge strength of a clearly visible edge (about 30 grey levels): always counts as strong. */
const VISIBLE = 160;

function photoCandidates(p: Prep, ev: Extract<Evidence, { kind: 'photo' }>, d: number): Uint8Array {
  const { hist, max, count } = ev.values;
  if (!count) return new Uint8Array(p.width * p.height);
  const keep = 0.03 + 0.22 * d; // share of ridge pixels that count as strong edges
  let acc = 0, b = 1023;
  for (; b > 0; b--) {
    acc += hist[b];
    if (acc >= count * keep) break;
  }
  const pct = (b / 1024) * max;
  // A busy picture (many strong ridges) would otherwise push the bar above plain outlines.
  const hi = Math.max(40, Math.min(pct, VISIBLE * (1.6 - d)));
  const lo = Math.max(16, hi * 0.45);
  const edges = hysteresis(ev.ridge, p.width, p.height, hi, lo);
  // A thin dark line in a photo has an edge on each side: merge edges a few px apart.
  const merged = maxFilter(edges, p.width, p.height, Math.max(1, Math.round(1.5 * p.scale)));
  return thin(merged, p.width, p.height);
}

/** Clean 1 px centrelines for Line Darkness `d` and Smoothness `s` (both 0–1). */
export function centreline(p: Prep, ev: Evidence, d: number, s: number): Uint8Array {
  const c = ev.kind === 'line' ? lineCandidates(p, ev, d) : ev.kind === 'flat' ? flatCandidates(p, ev, d) : photoCandidates(p, ev, d);
  // Smoothness also drops short bits (photos break texture into many: drop longer ones);
  // small gaps close so outlines can be traced round.
  const share = ev.kind === 'photo' ? 0.008 + 0.03 * s : 0.003 + 0.012 * s;
  const kept = dropSmall(c, p.width, p.height, Math.max(ev.kind === 'photo' ? 6 : 3, Math.round(p.diag * share)));
  // Thin once more: joins (outline meets centreline, bridges) can leave 2-px spots.
  const lines = thin(bridgeGaps(kept, p.width, p.height, Math.round(p.diag * 0.006)), p.width, p.height);
  return breakBlocks(lines, p.width, p.height);
}

// ---------------------------------------------------------------- style

const WIDTH: Record<LineStyle, number> = { fine: 2, soft: 2, bold: 4.5 };

/** Line width in px for a style (Lock: extra bold so lines show through paper). */
export const lineWidth = (p: Prep, style: LineStyle, lock = false) =>
  Math.max(1, (lock ? WIDTH.bold * 2 : WIDTH[style]) * p.scale);

export function styled(p: Prep, centre: Uint8Array, style: LineStyle, lock = false): Bytes {
  // Keep the ink in step with the pen in pipeline.ts (the SVG draws the same lines).
  return stroke(centre, p.width, p.height, lineWidth(p, style, lock), style === 'soft' && !lock ? 190 : 255);
}

// ---------------------------------------------------------------- one shot

export interface Outline {
  width: number;
  height: number;
  alpha: Bytes;
  centre: Uint8Array;
  type: PictureType;
}

/** Smoothness is cached in steps of 5. */
export const smoothStep = (smoothness: number) => Math.round(clamp01(smoothness / 100) * 20) / 20;

/** Everything in one go (tests, one-off sketches). */
export function outline(px: Pixels, o: SketchOptions & { type?: PictureType; lock?: boolean }, prep = prepare(px)): Outline {
  const type = o.type ?? prep.auto;
  const s = smoothStep(o.smoothness);
  const centre = centreline(prep, evidence(prep, type, s), clamp01(o.darkness / 100), s);
  return { width: prep.width, height: prep.height, alpha: styled(prep, centre, o.style, o.lock), centre, type };
}
