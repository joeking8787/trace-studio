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
