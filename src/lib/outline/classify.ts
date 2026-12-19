/** Guesses what kind of picture this is, so it can be turned into lines the right way. */
import type { Pixels } from '../sketch';

export type PictureType = 'line' | 'flat' | 'photo';

export interface PictureStats {
  /** Share of pixels that are see-through. */
  clear: number;
  /** Shares of opaque pixels that are light paper, dark ink, or in between. */
  light: number;
  dark: number;
  mid: number;
  /** Colours (4×4×4 bins) holding at least 0.3 % of the opaque pixels. */
  colours: number;
  /** Share of opaque pixels whose right-hand neighbour has the very same colour (±2): flat fills. */
  same: number;
}

export function pictureStats(px: Pixels): PictureStats {
  const n = px.width * px.height;
  const step = Math.max(1, Math.floor(n / 65536)); // a ~256×256 sample is plenty
  const bins = new Uint32Array(64);
  let total = 0, opaque = 0, clear = 0, light = 0, dark = 0, same = 0;
  for (let i = 0; i < n; i += step) {
    total++;
    const p = i * 4;
    if (px.data[p + 3] < 128) {
      clear++;
      continue;
    }
    opaque++;
    const r = px.data[p], g = px.data[p + 1], b = px.data[p + 2];
    const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (l > 0.85) light++;
    else if (l < 0.35) dark++;
    bins[((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6)]++;
    if ((i + 1) % px.width && Math.abs(px.data[p + 4] - r) + Math.abs(px.data[p + 5] - g) + Math.abs(px.data[p + 6] - b) <= 2) same++;
  }
  const o = Math.max(1, opaque);
  let colours = 0;
  for (const c of bins) if (c >= o * 0.003) colours++;
  return { clear: clear / total, light: light / o, dark: dark / o, mid: (o - light - dark) / o, colours, same: same / o };
}

/**
 * line:  dark strokes (or solid dark shapes) on light paper or on nothing;
 * flat:  flat colour fills (icons, emoji, clip art), or anything see-through;
 * photo: everything else.
 */
export function classify(s: PictureStats): PictureType {
  const paperish = s.clear + (1 - s.clear) * s.light;
  const midAll = (1 - s.clear) * s.mid;
  if (paperish > 0.55 && midAll < 0.06) return 'line';
  // Photos have grain: neighbours almost never match exactly (fixtures: photos 0.15–0.22, flat art 0.56+).
  if (s.clear > 0.05 || s.same > 0.4) return 'flat';
  return 'photo';
}
