import { describe, expect, it } from 'vitest';
import { maxFilter } from '../lib/restyle/morph';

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

import { components, dropSmall, stroke } from '../lib/restyle/morph';

/** Mask from rows of '#' and '.'. */
const grid = (rows: string[]) => ({
  w: rows[0].length,
  h: rows.length,
  m: Uint8Array.from(rows.join('').split('').map((c) => (c === '#' ? 1 : 0))),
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

describe('components and clean-up', () => {
  it('counts and drops small bits', () => {
    const { w, h, m } = grid(['##....#', '##.....', '.......', '...####']);
    expect(components(m, w, h).sizes.slice(1)).toEqual([4, 1, 4]);
    expect(dropSmall(m, w, h, 2).reduce((a, v) => a + v, 0)).toBe(8);
  });
});
