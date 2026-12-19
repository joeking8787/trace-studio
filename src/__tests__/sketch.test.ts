import { describe, expect, it } from 'vitest';
import { blur, dilate, sketchAlpha, type Pixels } from '../lib/sketch';

/** White image with a filled dark square in the middle. */
function square(size = 64, from = 20, to = 44): Pixels {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const inside = x >= from && x < to && y >= from && y < to;
    data[i] = data[i + 1] = data[i + 2] = inside ? 30 : 250;
    data[i + 3] = 255;
  }
  return { width: size, height: size, data };
}
const at = (a: Uint8ClampedArray, w: number, x: number, y: number) => a[y * w + x];

describe('sketchAlpha', () => {
  it('draws ink on the edge of a shape and leaves flat areas blank', () => {
    const a = sketchAlpha(square(), { darkness: 72, smoothness: 0, style: 'fine' });
    expect(at(a, 64, 20, 32)).toBe(255); // left edge
    expect(at(a, 64, 32, 32)).toBe(0); // middle of the square
    expect(at(a, 64, 5, 5)).toBe(0); // background
  });

  it('bold lines are thicker than fine ones', () => {
    const count = (a: Uint8ClampedArray) => a.reduce((n, v) => n + (v ? 1 : 0), 0);
    const fine = sketchAlpha(square(), { darkness: 50, smoothness: 0, style: 'fine' });
    const bold = sketchAlpha(square(), { darkness: 50, smoothness: 0, style: 'bold' });
    expect(count(bold)).toBeGreaterThan(count(fine));
  });

  it('soft lines are grey, never full ink', () => {
    const a = sketchAlpha(square(), { darkness: 72, smoothness: 0, style: 'soft' });
    expect(Math.max(...a)).toBeLessThanOrEqual(190);
    expect(Math.max(...a)).toBeGreaterThan(0);
  });

  it('a blank picture gives a blank sketch', () => {
    const a = sketchAlpha(square(32, 0, 0), { darkness: 100, smoothness: 50, style: 'bold' });
    expect(a.every((v) => v === 0)).toBe(true);
  });
});

describe('helpers', () => {
  it('blur keeps a flat image flat', () => {
    const g = new Float32Array(100).fill(128);
    expect(blur(g, 10, 10, 2).every((v) => Math.abs(v - 128) < 1e-3)).toBe(true);
  });
  it('dilate grows a dot into a 3×3 block', () => {
    const a = new Uint8ClampedArray(25);
    a[12] = 255;
    expect(dilate(a, 5, 5, 1).filter((v) => v).length).toBe(9);
  });
});
