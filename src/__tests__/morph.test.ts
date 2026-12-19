import { describe, expect, it } from 'vitest';
import { maxFilter } from '../lib/outline/morph';

/** The original O(w·h·r²) square dilation, kept here as the reference. */
function reference(alpha: Uint8ClampedArray, w: number, h: number, radius: number) {
  const out = new Uint8ClampedArray(alpha.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -radius; dx <= radius; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        best = Math.max(best, alpha[yy * w + xx]);
      }
    }
    out[y * w + x] = best;
  }
  return out;
}

describe('maxFilter', () => {
  it('matches the reference square dilation for radius 0–5 on random masks', () => {
    let s = 3;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const [w, h] of [[1, 1], [7, 3], [31, 17], [64, 40]]) {
      const a = new Uint8ClampedArray(w * h).map(() => (rnd() < 0.08 ? Math.floor(rnd() * 256) : 0));
      for (let r = 0; r <= 5; r++) expect(maxFilter(a, w, h, r)).toEqual(reference(a, w, h, r));
    }
  });
  it('does not change its input', () => {
    const a = new Uint8ClampedArray(25);
    a[12] = 255;
    maxFilter(a, 5, 5, 1);
    expect(a.filter((v) => v).length).toBe(1);
  });
});

import { binary, boundary, bridgeGaps, components, dropSmall, sqDistance, stroke, thin } from '../lib/outline/morph';
import { has2x2, inkCount, inkRuns, components as countComponents } from './helpers/metrics';

/** Mask from rows of '#' and '.'. */
const grid = (rows: string[]) => ({
  w: rows[0].length,
  h: rows.length,
  m: Uint8Array.from(rows.join('').split('').map((c) => (c === '#' ? 1 : 0))),
});
const show = (m: ArrayLike<number>, w: number) =>
  Array.from({ length: m.length / w }, (_, y) => Array.from({ length: w }, (_, x) => (m[y * w + x] ? '#' : '.')).join(''));

describe('sqDistance', () => {
  it('matches brute force', () => {
    const { w, h, m } = grid(['.......', '..#....', '.......', '.....#.', '.......']);
    const d = sqDistance(m, w, h, true);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const want = Math.min((x - 2) ** 2 + (y - 1) ** 2, (x - 5) ** 2 + (y - 3) ** 2);
      expect(d[y * w + x]).toBe(want);
    }
  });
  it('distance to paper treats outside as paper', () => {
    const { w, h, m } = grid(['#####', '#####', '#####']);
    const d = sqDistance(m, w, h, false);
    expect(d[1 * w + 2]).toBe(4); // middle of a 3-high strip: 2 px to the outside
    expect(d[0]).toBe(1);
  });
});

describe('stroke', () => {
  it('a dot becomes a round disc of about the right area', () => {
    const w = 41, c = new Uint8Array(w * w);
    c[20 * w + 20] = 1;
    const s = stroke(c, w, w, 16);
    const area = s.reduce((a, v) => a + v / 255, 0);
    expect(Math.abs(area - Math.PI * 64) / (Math.PI * 64)).toBeLessThan(0.05);
    expect(s[20 * w + 20]).toBe(255);
    expect(s[20 * w + 29]).toBe(0);
  });
  it('a line gets the asked width', () => {
    const w = 40, c = new Uint8Array(w * w);
    for (let x = 5; x < 35; x++) c[20 * w + x] = 1;
    const s = stroke(c, w, w, 5);
    let col = 0;
    for (let y = 0; y < w; y++) col += s[y * w + 20] / 255;
    expect(col).toBeCloseTo(5, 0);
  });
});

describe('thin', () => {
  it('a thick bar becomes one 1-px line', () => {
    const w = 30, h = 20, m = new Uint8Array(w * h);
    for (let y = 7; y < 14; y++) for (let x = 3; x < 27; x++) m[y * w + x] = 1;
    const t = thin(m, w, h);
    for (let x = 7; x < 23; x++) { // the ends shorten by a few px
      let col = 0;
      for (let y = 0; y < h; y++) col += t[y * w + x];
      expect(col).toBe(1);
    }
    expect(countComponents(t, w, h)).toBe(1);
  });
  it('a thick ring stays one closed loop, 1 px wide', () => {
    const w = 60, m = new Uint8Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - 30, y - 30);
      if (d > 15 && d < 22) m[y * w + x] = 1;
    }
    const t = thin(m, w, w);
    expect(countComponents(t, w, w)).toBe(1);
    expect(has2x2(t, w, w)).toBe(false);
    expect(inkRuns(t, w, 30)).toBe(2); // crosses the loop twice
    // Every pixel has exactly 2 neighbours on a closed 1-px loop (no spurs, no thick bits).
    for (let i = 0; i < t.length; i++) {
      if (!t[i]) continue;
      let n = 0;
      for (const o of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) n += t[i + o];
      expect(n).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('components and clean-up', () => {
  it('counts and drops small bits', () => {
    const { w, h, m } = grid(['##....#', '##.....', '.......', '...####']);
    expect(components(m, w, h).sizes.slice(1)).toEqual([4, 1, 4]);
    expect(inkCount(dropSmall(m, w, h, 2))).toBe(8);
  });
  it('boundary keeps the rim of a filled shape', () => {
    const { w, h, m } = grid(['.....', '.###.', '.###.', '.###.', '.....']);
    expect(show(boundary(m, w, h), w)).toEqual(['.....', '.###.', '.#.#.', '.###.', '.....']);
  });
  it('binary turns any ink into 1', () => {
    expect([...binary([0, 3, 255])]).toEqual([0, 1, 1]);
  });
});

describe('bridgeGaps', () => {
  it('joins a line broken by a small gap', () => {
    const w = 40, h = 9, m = new Uint8Array(w * h);
    for (let x = 2; x < 18; x++) m[4 * w + x] = 1;
    for (let x = 22; x < 38; x++) m[4 * w + x] = 1;
    bridgeGaps(m, w, h, 6);
    expect(inkRuns(m, w, 4)).toBe(1);
  });
  it('leaves a gap bigger than the limit', () => {
    const w = 40, h = 9, m = new Uint8Array(w * h);
    for (let x = 2; x < 12; x++) m[4 * w + x] = 1;
    for (let x = 28; x < 38; x++) m[4 * w + x] = 1;
    bridgeGaps(m, w, h, 6);
    expect(inkRuns(m, w, 4)).toBe(2);
  });
  it('closes a nearly closed circle', () => {
    const w = 50, m = new Uint8Array(w * w);
    for (let a = 0.25; a < Math.PI * 2 - 0.25; a += 0.005) m[Math.round(25 + 18 * Math.sin(a)) * w + Math.round(25 + 18 * Math.cos(a))] = 1;
    const t = thin(m, w, w);
    bridgeGaps(t, w, w, 12);
    let ends = 0;
    for (let i = 0; i < t.length; i++) {
      if (!t[i]) continue;
      let n = 0;
      for (const o of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) n += t[i + o];
      if (n === 1) ends++;
    }
    expect(ends).toBe(0);
  });
});

import { breakBlocks } from '../lib/outline/morph';

describe('breakBlocks', () => {
  it('opens a 2×2 block where two lines cross, keeping both lines connected', () => {
    const { w, h, m } = grid(['......', '..#...', '..##..', '..##..', '...#..', '......']);
    breakBlocks(m, w, h);
    expect(has2x2(m, w, h)).toBe(false);
    expect(countComponents(m, w, h)).toBe(1);
  });
});
