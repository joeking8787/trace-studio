/**
 * Turns an outline into smooth vector lines, so it stays crisp at any size: on the Stage
 * when zoomed in, in Lock mode and when printed.
 *
 * Every outline is a one-pixel centreline drawn with round pens (see routes.ts), so the
 * vector version follows the same centrelines:
 *   tracePolylines: the centreline pixels as lines, split where lines meet or end
 *   splitCorners:   splits them at sharp corners too, so smoothing can't round those off
 *   smooth:         takes the pixel stair-steps out
 *   simplify:       fewer points (Ramer–Douglas–Peucker)
 *   toPathData:     smooth curves through them (Catmull-Rom as cubic Béziers), corners kept
 * and draws them as SVG strokes of the outline's line width with round ends and joins.
 * Pure code (no DOM), so it runs in the worker.
 */
import type { Bytes } from '../sketch';
import { thin } from './morph';

/** A line through pixel centres: x0, y0, x1, y1, … A closed line ends where it starts. */
export type Polyline = Float64Array;

/** How far (px) a simplified line may stray from the smoothed one. */
export const SIMPLIFY_PX = 0.5;
/** Turns sharper than this (degrees) stay corners instead of being rounded. */
const CORNER_COS = Math.cos((60 * Math.PI) / 180);

const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DY = [0, 1, 1, 1, 0, -1, -1, -1];
/** Number of set bits in a byte. */
const BITS = Uint8Array.from({ length: 256 }, (_, b) => {
  let c = 0;
  for (let v = b; v; v &= v - 1) c++;
  return c;
});

/**
 * The lines of a one-pixel centreline (non-zero = line). A diagonal step is ignored where a
 * side step joins the same two pixels, so a corner isn't read as a tiny triangle.
 * Lone pixels become one-point lines (drawn as dots).
 */
export function tracePolylines(centre: ArrayLike<number>, w: number, h: number): Polyline[] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && centre[y * w + x] !== 0;
  const n = w * h;
  // Each pixel's links as a bit per direction (k = 0…7, clockwise from east).
  const links = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    if (!centre[p]) continue;
    const x = p % w;
    const y = (p - x) / w;
    let bits = 0;
    for (let k = 0; k < 8; k++) {
      if (!on(x + DX[k], y + DY[k])) continue;
      if (k & 1 && (on(x + DX[k], y) || on(x, y + DY[k]))) continue;
      bits |= 1 << k;
    }
    links[p] = bits;
  }
  const step = (p: number, k: number) => p + DY[k] * w + DX[k];
  const degree = (p: number) => BITS[links[p]];
  const used = new Uint8Array(n); // links already followed, same bits
  const follow = (p: number, k: number) => {
    used[p] |= 1 << k;
    used[step(p, k)] |= 1 << ((k + 4) & 7);
  };
  const lines: Polyline[] = [];
  const at = (pts: number[], p: number) => {
    const x = p % w;
    pts.push(x + 0.5, (p - x) / w + 0.5);
  };

  const walk = (start: number, k0: number) => {
    const pts: number[] = [];
    at(pts, start);
    follow(start, k0);
    let cur = step(start, k0);
    for (;;) {
      at(pts, cur);
      if (degree(cur) !== 2) break; // an end or a meeting point
      const free = links[cur] & ~used[cur];
      if (!free) break; // back where a loop started
      const k = 31 - Math.clz32(free);
      follow(cur, k);
      cur = step(cur, k);
    }
    lines.push(Float64Array.from(pts));
  };

  // Lines from every end and meeting point first, then loops with neither.
  for (const loops of [false, true]) {
    for (let p = 0; p < n; p++) {
      if (!centre[p]) continue;
      const d = degree(p);
      if (loops !== (d === 2)) continue;
      if (d === 0) {
        const pts: number[] = [];
        at(pts, p);
        lines.push(Float64Array.from(pts));
        continue;
      }
      for (let k = 0; k < 8; k++) if (links[p] & ~used[p] & (1 << k)) walk(p, k);
    }
  }
  return lines;
}

/** Pixels each side used to judge a turn: big enough to ignore stair-steps. */
const CORNER_SPAN = 3;

/**
 * Splits a traced line at its sharp corners (judged over CORNER_SPAN pixels each side, so
 * stair-steps don't count). The pieces share the corner point, which round joins draw sharp.
 */
export function splitCorners(p: Polyline): Polyline[] {
  const closed = isClosed(p);
  const n = p.length / 2 - (closed ? 1 : 0);
  const k = CORNER_SPAN;
  if (n < 2 * k + 1) return [p];
  const idx = (i: number) => (i + n) % n;
  const turn = new Float64Array(n).fill(1); // cosine of the turn at each point
  for (let i = closed ? 0 : k; i < (closed ? n : n - k); i++) {
    const a = idx(i - k), b = idx(i + k);
    const ux = p[2 * i] - p[2 * a], uy = p[2 * i + 1] - p[2 * a + 1];
    const vx = p[2 * b] - p[2 * i], vy = p[2 * b + 1] - p[2 * i + 1];
    const l = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
    if (l > 0) turn[i] = (ux * vx + uy * vy) / l;
  }
  // Corners: the sharpest turn among its neighbours.
  const cuts: number[] = [];
  for (let i = 0; i < n; i++) {
    if (turn[i] >= CORNER_COS) continue;
    let best = true;
    for (let j = -k; j <= k && best; j++) {
      if (j === 0) continue;
      const o = closed ? idx(i + j) : i + j;
      if (o < 0 || o >= n) continue;
      if (turn[o] < turn[i] || (turn[o] === turn[i] && j < 0)) best = false;
    }
    if (best) cuts.push(i);
  }
  if (!cuts.length) return [p];
  const piece = (from: number, to: number) => { // from..to inclusive, wrapping when closed
    const steps = closed ? (to - from + n) % n || n : to - from; // one corner: all the way round
    const out = new Float64Array((steps + 1) * 2);
    for (let k = 0; k <= steps; k++) {
      const i = idx(from + k);
      out[2 * k] = p[2 * i];
      out[2 * k + 1] = p[2 * i + 1];
    }
    return out;
  };
  const pieces: Polyline[] = [];
  if (closed) {
    for (let c = 0; c < cuts.length; c++) pieces.push(piece(cuts[c], cuts[(c + 1) % cuts.length]));
  } else {
    let from = 0;
    for (const c of cuts) {
      pieces.push(piece(from, c));
      from = c;
    }
    pieces.push(piece(from, n - 1));
  }
  return pieces;
}

const isClosed = (p: Polyline) => p.length > 4 && p[0] === p[p.length - 2] && p[1] === p[p.length - 1];

/** Takes out pixel stair-steps: two passes of a [1 2 1] average. Ends (meeting points) stay put. */
export function smooth(p: Polyline): Polyline {
  const closed = isClosed(p);
  const n = p.length / 2 - (closed ? 1 : 0); // a closed line's last point repeats its first
  if (n < 3) return p;
  let a = p.slice(0, n * 2);
  for (let pass = 0; pass < 2; pass++) {
    const b = a.slice();
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
      const l = (i + n - 1) % n;
      const r = (i + 1) % n;
      b[2 * i] = (a[2 * l] + 2 * a[2 * i] + a[2 * r]) / 4;
      b[2 * i + 1] = (a[2 * l + 1] + 2 * a[2 * i + 1] + a[2 * r + 1]) / 4;
    }
    a = b;
  }
  if (!closed) return a;
  const out = new Float64Array(a.length + 2);
  out.set(a);
  out[a.length] = a[0];
  out[a.length + 1] = a[1];
  return out;
}

/** Ramer–Douglas–Peucker: keeps the points needed to stay within `eps`, and both ends. */
export function simplify(p: Polyline, eps = SIMPLIFY_PX): Polyline {
  const n = p.length / 2;
  if (n <= 2) return p;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const eps2 = eps * eps;
  const stack = [0, n - 1];
  // A closed line starts and ends at one point: split it at the point farthest from there.
  if (isClosed(p)) {
    let far = 0;
    let best = -1;
    for (let i = 1; i < n - 1; i++) {
      const d = (p[2 * i] - p[0]) ** 2 + (p[2 * i + 1] - p[1]) ** 2;
      if (d > best) {
        best = d;
        far = i;
      }
    }
    keep[far] = 1;
    stack.splice(0, 2, 0, far, far, n - 1);
  }
  while (stack.length) {
    const j = stack.pop()!;
    const i = stack.pop()!;
    if (j - i < 2) continue;
    const ax = p[2 * i], ay = p[2 * i + 1];
    const dx = p[2 * j] - ax, dy = p[2 * j + 1] - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let wi = -1;
    for (let k = i + 1; k < j; k++) {
      const px = p[2 * k] - ax, py = p[2 * k + 1] - ay;
      let d2: number;
      if (len2 === 0) d2 = px * px + py * py;
      else {
        // Distance to the segment, not the endless line through it.
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
        d2 = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      }
      if (d2 > worst) {
        worst = d2;
        wi = k;
      }
    }
    if (worst > eps2) {
      keep[wi] = 1;
      stack.push(i, wi, wi, j);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[2 * i], p[2 * i + 1]);
  return Float64Array.from(out);
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** SVG path data for lines: smooth curves, with sharp turns left as corners. */
export function toPathData(lines: Polyline[]): string {
  let d = '';
  for (const p of lines) {
    const closed = isClosed(p);
    const n = p.length / 2 - (closed ? 1 : 0);
    if (n === 1) {
      d += `M${r1(p[0])} ${r1(p[1])}h0`; // a dot, with round caps
      continue;
    }
    // Neighbouring points; an open line's ends repeat themselves.
    const idx = (i: number) => (closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
    const x = (i: number) => p[2 * idx(i)];
    const y = (i: number) => p[2 * idx(i) + 1];
    const corner = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) continue;
      const ux = x(i) - x(i - 1), uy = y(i) - y(i - 1);
      const vx = x(i + 1) - x(i), vy = y(i + 1) - y(i);
      const l = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
      corner[i] = l === 0 || (ux * vx + uy * vy) / l < CORNER_COS ? 1 : 0;
    }
    d += `M${r1(x(0))} ${r1(y(0))}`;
    const segments = closed ? n : n - 1;
    for (let i = 0; i < segments; i++) {
      const j = idx(i + 1);
      if (n === 2 || (corner[i] && corner[j])) {
        d += closed && j === 0 ? 'Z' : `L${r1(x(j))} ${r1(y(j))}`;
        continue;
      }
      const seg = Math.hypot(x(j) - x(i), y(j) - y(i));
      // Catmull-Rom tangents, at most half the segment long so curves never loop.
      const handle = (tx: number, ty: number) => {
        const len = Math.hypot(tx, ty);
        const k = len > 0 ? Math.min(1, seg / 2 / len) : 0;
        return [tx * k, ty * k];
      };
      const [ax, ay] = corner[i] ? [0, 0] : handle((x(i + 1) - x(i - 1)) / 6, (y(i + 1) - y(i - 1)) / 6);
      const [bx, by] = corner[j] ? [0, 0] : handle((x(i + 2) - x(i)) / 6, (y(i + 2) - y(i)) / 6);
      d += `C${r1(x(i) + ax)} ${r1(y(i) + ay)} ${r1(x(j) - bx)} ${r1(y(j) - by)} ${r1(x(j))} ${r1(y(j))}`;
    }
    if (closed && !d.endsWith('Z')) d += 'Z';
  }
  return d;
}

/** Path data for a centreline. */
export function centreToPath(centre: ArrayLike<number>, w: number, h: number): string {
  return toPathData(tracePolylines(centre, w, h).flatMap(splitCorners).map((l) => simplify(smooth(l))));
}

/** How an outline's lines are drawn. */
export interface Pen {
  /** Line width in pixels of the outline. */
  width: number;
  /** Ink strength, 0–255 (soft lines are lighter). */
  ink: number;
}

/** A standalone SVG document: black strokes on a clear background, `w`×`h` user units. */
export function svgDocument(d: string, w: number, h: number, pen: Pen): string {
  const opacity = pen.ink < 255 ? ` stroke-opacity="${Math.round((pen.ink / 255) * 100) / 100}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`
    + `<path fill="none" stroke="#000" stroke-width="${r1(pen.width)}" stroke-linecap="round" stroke-linejoin="round"${opacity} d="${d}"/></svg>`;
}

/** The SVG of an outline from its centreline and pen. */
export function centreToSvg(centre: ArrayLike<number>, w: number, h: number, pen: Pen): string {
  return svgDocument(centreToPath(centre, w, h), w, h, pen);
}

/**
 * The SVG of any ink mask without a known centreline: thinned to one, with the pen width
 * worked out from how much ink there is per pixel of line.
 */
export function maskToSvg(alpha: Bytes, w: number, h: number): string {
  let peak = 0;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] > peak) peak = alpha[i];
  const ink = new Uint8Array(alpha.length);
  let area = 0;
  for (let i = 0; i < alpha.length; i++) {
    area += alpha[i] / (peak || 1);
    if (peak && alpha[i] >= peak / 2) ink[i] = 1;
  }
  const centre = thin(ink, w, h);
  let length = 0;
  for (let i = 0; i < centre.length; i++) if (centre[i]) length++;
  return centreToSvg(centre, w, h, { width: Math.max(1, length ? area / length : 1), ink: peak || 255 });
}
