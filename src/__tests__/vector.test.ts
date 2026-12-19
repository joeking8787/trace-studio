import { describe, expect, it } from 'vitest';
import { createPipeline } from '../lib/outline/pipeline';
import { sqDistance, thin } from '../lib/outline/morph';
import { outline } from '../lib/outline/routes';
import {
  centreToPath, centreToSvg, maskToSvg, simplify, smooth, splitCorners, toPathData, tracePolylines, type Polyline,
} from '../lib/outline/vector';
import { fixture } from './helpers/png';

/** A blank w×h centreline with `set(x, y)` to draw on it. */
function grid(w: number, h: number) {
  const m = new Uint8Array(w * h);
  return { m, set: (x: number, y: number) => void (m[y * w + x] = 1) };
}

/** A one-pixel line from (x0,y0) to (x1,y1), 8-connected (Bresenham). */
function line(set: (x: number, y: number) => void, x0: number, y0: number, x1: number, y1: number) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    set(x0, y0);
    if (x0 === x1 && y0 === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

/** Points along path data (M, L, C, Z, h0), about every half pixel. */
function samplePath(d: string): number[][] {
  const tokens = d.match(/[MLCZh]|-?\d+(\.\d+)?/g)!;
  const pts: number[][] = [];
  let i = 0;
  let start = [0, 0];
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const t = tokens[i++];
    const [x0, y0] = pts.length ? pts[pts.length - 1] : [0, 0];
    if (t === 'M') pts.push((start = [num(), num()]));
    else if (t === 'L' || t === 'Z') {
      const [x1, y1] = t === 'L' ? [num(), num()] : start;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.5));
      for (let k = 1; k <= steps; k++) pts.push([x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps]);
    } else if (t === 'h') num();
    else if (t === 'C') {
      const c = [num(), num(), num(), num(), num(), num()];
      const steps = Math.max(8, Math.ceil((Math.hypot(c[0] - x0, c[1] - y0) + Math.hypot(c[2] - c[0], c[3] - c[1]) + Math.hypot(c[4] - c[2], c[5] - c[3])) / 0.5));
      for (let k = 1; k <= steps; k++) {
        const s = k / steps, u = 1 - s;
        pts.push([
          u * u * u * x0 + 3 * u * u * s * c[0] + 3 * u * s * s * c[2] + s * s * s * c[4],
          u * u * u * y0 + 3 * u * u * s * c[1] + 3 * u * s * s * c[3] + s * s * s * c[5],
        ]);
      }
    }
  }
  return pts;
}

const distToSegment = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

const points = (p: Polyline) => p.length / 2;

describe('tracePolylines', () => {
  it('reads a straight line as one line, end to end', () => {
    const { m, set } = grid(40, 10);
    line(set, 5, 4, 30, 4);
    const lines = tracePolylines(m, 40, 10);
    expect(lines).toHaveLength(1);
    expect(points(simplify(lines[0]))).toBe(2);
    const [l] = lines;
    expect([l[0], l[l.length - 2]].sort((a, b) => a - b)).toEqual([5.5, 30.5]);
  });

  it('splits a cross into four arms that meet in the middle', () => {
    const { m, set } = grid(30, 30);
    line(set, 15, 5, 15, 25);
    line(set, 5, 15, 25, 15);
    const lines = tracePolylines(m, 30, 30);
    expect(lines).toHaveLength(4);
    // Each arm has one end in the middle.
    for (const l of lines) {
      const ends = [`${l[0]},${l[1]}`, `${l[l.length - 2]},${l[l.length - 1]}`];
      expect(ends).toContain('15.5,15.5');
    }
  });

  it('reads a ring as one closed line', () => {
    const size = 64;
    const ring = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - 32, y + 0.5 - 32);
      if (r > 18 && r < 23) ring[y * size + x] = 1;
    }
    const lines = tracePolylines(thin(ring, size, size), size, size);
    expect(lines).toHaveLength(1);
    const l = lines[0];
    expect([l[0], l[1]]).toEqual([l[l.length - 2], l[l.length - 1]]);
  });

  it('does not read a staircase corner as a triangle', () => {
    // (0,0) → (1,0) → (1,1): the diagonal (0,0)–(1,1) is the same corner.
    const { m, set } = grid(8, 8);
    set(2, 2); set(3, 2); set(3, 3); set(3, 4);
    expect(tracePolylines(m, 8, 8)).toHaveLength(1);
  });

  it('keeps a lone pixel as a dot', () => {
    const { m, set } = grid(8, 8);
    set(4, 4);
    const lines = tracePolylines(m, 8, 8);
    expect(lines).toHaveLength(1);
    expect(toPathData(lines)).toBe('M4.5 4.5h0');
  });
});

describe('splitCorners', () => {
  it('keeps the whole of a loop with a single corner (a teardrop)', () => {
    // Corner at (0,0): out along a line, round a half circle, back along a line.
    const pts: number[] = [];
    for (let t = 0; t < 20; t++) pts.push(t, 0 - t);
    for (let a = -90; a < 90; a += 3) pts.push(20 + 20 * Math.cos((a * Math.PI) / 180), 20 * Math.sin((a * Math.PI) / 180));
    for (let t = 20; t >= 0; t--) pts.push(t, t);
    const loop = Float64Array.from(pts);
    const pieces = splitCorners(loop);
    expect(pieces).toHaveLength(1);
    const [p] = pieces;
    expect(p.length).toBe(loop.length);
    expect([p[0], p[1]]).toEqual([0, 0]); // starts and ends at the corner
    expect([p[p.length - 2], p[p.length - 1]]).toEqual([0, 0]);
  });
});

describe('smoothing and curves', () => {
  it('straightens a shallow staircase into a line close to the true one', () => {
    const { m, set } = grid(80, 30);
    line(set, 5, 5, 70, 22);
    const [l] = tracePolylines(m, 80, 30);
    const s = simplify(smooth(l));
    expect(points(s)).toBeLessThanOrEqual(3);
    for (let i = 0; i < points(s); i++) expect(distToSegment(s[2 * i], s[2 * i + 1], 5.5, 5.5, 70.5, 22.5)).toBeLessThan(0.6);
  });

  it('keeps a right-angle corner sharp', () => {
    const { m, set } = grid(40, 40);
    line(set, 5, 5, 30, 5);
    line(set, 30, 5, 30, 30);
    const d = centreToPath(m, 40, 40);
    // The corner point survives and is reached by straight segments, not a curve.
    expect(d).toContain('30.5 5.5');
    expect(d).not.toContain('C');
  });

  it('draws a ring as smooth curves on the circle', () => {
    const size = 96;
    const ring = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - 48, y + 0.5 - 48);
      if (r > 27 && r < 33) ring[y * size + x] = 1;
    }
    const d = centreToPath(thin(ring, size, size), size, size);
    expect(d).toContain('C');
    expect(d.match(/C/g)!.length).toBeLessThan(40); // far fewer pieces than pixels
    for (const [x, y] of samplePath(d)) expect(Math.abs(Math.hypot(x - 48, y - 48) - 30)).toBeLessThan(1.2);
  });
});

describe('outline SVGs', () => {
  it('follow the centreline of real outlines closely, both ways', () => {
    for (const name of ['line-doodle-cat', 'flat-noto-house', 'photo-cat']) {
      const o = outline(fixture(name).px, { darkness: 72, smoothness: 45, style: 'bold' });
      const { width: w, height: h } = o;
      const pts = samplePath(centreToPath(o.centre, w, h));
      // Every point of the path is near the centreline…
      const toCentre = sqDistance(o.centre, w, h, true);
      let far = 0;
      for (const [x, y] of pts) {
        const i = Math.min(h - 1, Math.floor(y)) * w + Math.min(w - 1, Math.floor(x));
        if (toCentre[i] > 1.5 * 1.5) far++;
      }
      expect(far / pts.length, `${name}: path away from centreline`).toBeLessThan(0.01);
      // …and every centreline pixel is near the path.
      const onPath = new Uint8Array(w * h);
      for (const [x, y] of pts) onPath[Math.min(h - 1, Math.floor(y)) * w + Math.min(w - 1, Math.floor(x))] = 1;
      const toPath = sqDistance(onPath, w, h, true);
      let missed = 0, total = 0;
      for (let i = 0; i < w * h; i++) if (o.centre[i]) {
        total++;
        if (toPath[i] > 2 * 2) missed++;
      }
      expect(missed / total, `${name}: centreline left out`).toBeLessThan(0.01);
    }
  });

  it('draw with the outline\'s pen: width, round ends and soft ink', () => {
    const p = createPipeline();
    p.load('a', fixture('line-doodle-cat').px);
    const bold = p.render('a', { darkness: 72, smoothness: 45, style: 'bold' });
    const soft = p.render('a', { darkness: 72, smoothness: 45, style: 'soft' });
    const lock = p.render('a', { darkness: 72, smoothness: 45, style: 'bold', lock: true });
    const svg = (m: typeof bold) => centreToSvg(m.lines!.centre, m.width, m.height, m.lines!.pen);
    expect(svg(bold)).toContain(`stroke-width="${Math.round(bold.lines!.pen.width * 10) / 10}"`);
    expect(svg(bold)).toContain('stroke-linecap="round"');
    expect(svg(soft)).toContain('stroke-opacity="0.75"');
    expect(lock.lines!.pen.width).toBeCloseTo(bold.lines!.pen.width * 2, 5);
  });

  it('parse as SVG', () => {
    const o = outline(fixture('flat-noto-house').px, { darkness: 72, smoothness: 45, style: 'bold' });
    const s = centreToSvg(o.centre, o.width, o.height, { width: 2, ink: 255 });
    const doc = new DOMParser().parseFromString(s, 'image/svg+xml');
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(doc.documentElement.getAttribute('viewBox')).toBe(`0 0 ${o.width} ${o.height}`);
    expect(doc.getElementsByTagName('path')[0].getAttribute('d')!.length).toBeGreaterThan(100);
  });

  it('can be made from a plain ink mask, guessing the pen width', () => {
    const w = 60, h = 20;
    const a = new Uint8ClampedArray(w * h);
    for (let y = 8; y < 12; y++) for (let x = 10; x < 50; x++) a[y * w + x] = 255; // a 4 px bar
    const s = maskToSvg(a, w, h);
    const width = Number(/stroke-width="([\d.]+)"/.exec(s)![1]);
    expect(width).toBeGreaterThan(3);
    expect(width).toBeLessThan(5);
  });
});
