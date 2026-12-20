import { describe, expect, it, vi } from 'vitest';
import { createEngine, handleRequest, type Response } from '../lib/restyle/engine';
import { toLab } from '../lib/restyle/colour';
import { band, fromLab, median, textaStyle } from '../lib/texta';
import { canvas, photoLike } from './helpers/fixtures';

const at = (t: { width: number; data: ArrayLike<number> }, x: number, y: number) => {
  const i = (y * t.width + x) * 4;
  return [t.data[i], t.data[i + 1], t.data[i + 2]];
};
const chroma = (c: number[]) => {
  const [, a, b] = toLab(c[0], c[1], c[2]);
  return Math.hypot(a, b);
};
const isInk = (c: number[]) => Math.max(...c) < 60;

/** A pale pink cup shape on a wood-like table with fine dark grain lines, like a toy photo. */
function cupOnTable(size = 240) {
  let s = 3;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const grain = Array.from({ length: size }, () => rnd());
  return canvas(size, size, (x, y) => {
    if (x >= 70 && x < 170 && y >= 50 && y < 190) return [236, 206, 208];
    // Thin darker grain lines across the whole table, wobbling a little.
    const g = grain[(x + Math.round(3 * Math.sin(y / 9))) % size];
    const v = g > 0.8 ? -28 : g > 0.6 ? -12 : 0;
    return [196 + v, 160 + v, 128 + v];
  });
}

describe('texta colour', () => {
  it('turns L*a*b* back into the same sRGB colour', () => {
    for (const c of [[255, 255, 255], [12, 30, 200], [236, 206, 208], [196, 160, 128], [0, 0, 0]]) {
      const [L, a, b] = toLab(c[0], c[1], c[2]);
      const back = fromLab(L, a, b);
      for (let j = 0; j < 3; j++) expect(Math.abs(back[j] - c[j])).toBeLessThan(1.5);
    }
  });

  it('puts brightness into marker bands, keeping their order', () => {
    expect(band(10, 20)).toBe(band(12, 20));
    expect(band(25, 20)).toBeGreaterThan(band(12, 20));
    let last = -1;
    for (let L = 0; L <= 100; L += 0.5) {
      const v = band(L, 15);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });

  it('keeps steps sharp but wipes out thin lines with its median filter', () => {
    const w = 40, h = 20;
    const src = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) src[y * w + x] = x < 20 ? 20 : x === 30 ? 20 : 80;
    const m = median(src, w, h, 3, 0, 2.55);
    expect(m[10 * w + 10]).toBeCloseTo(20, 0);
    expect(m[10 * w + 25]).toBeCloseTo(80, 0);
    expect(m[10 * w + 30]).toBeCloseTo(80, 0); // the 1 px line is gone
  });

  it('makes an opaque picture of the same size, the same each time', () => {
    const px = photoLike(120, 90);
    const a = textaStyle(px);
    expect([a.width, a.height, a.data.length]).toEqual([120, 90, 120 * 90 * 4]);
    for (let i = 3; i < a.data.length; i += 4) expect(a.data[i]).toBe(255);
    expect(textaStyle(px).data).toEqual(a.data);
  });

  it('lifts pale colours into marker colours and keeps greys grey', () => {
    const px = canvas(120, 120, (x) => (x < 60 ? [236, 206, 208] : [150, 150, 150]));
    const t = textaStyle(px);
    expect(chroma(at(t, 25, 60))).toBeGreaterThan(chroma([236, 206, 208]) * 1.4);
    expect(chroma(at(t, 95, 60))).toBeLessThan(4);
  });

  it('leaves near-white as bare white paper', () => {
    const t = textaStyle(canvas(80, 80, () => [246, 244, 241]));
    for (const c of [at(t, 40, 40), at(t, 10, 70)]) for (const v of c) expect(v).toBeGreaterThan(240);
  });

  it('outlines the toy in black ink but not the wood grain', () => {
    const px = cupOnTable();
    const t = textaStyle(px);
    // Along the cup's left and right sides, every row has ink within a few pixels of the edge.
    for (let y = 70; y < 170; y += 10) {
      for (const edge of [70, 170]) {
        let found = false;
        for (let x = edge - 4; x <= edge + 4; x++) if (isInk(at(t, x, y))) found = true;
        expect(found, `ink at x≈${edge}, y=${y}`).toBe(true);
      }
    }
    // The table away from the cup has hardly any ink: grain stays colour, not outline. (Where
    // several dark grain lines bunch into one wide band, that band may still get a line.)
    let ink = 0, all = 0;
    for (let y = 10; y < 230; y++) for (let x = 5; x < 50; x++) {
      all++;
      if (isInk(at(t, x, y))) ink++;
    }
    expect(ink / all).toBeLessThan(0.04);
  });

  it('is made by the outline engine as a JPEG', async () => {
    const px = photoLike(60, 40);
    const encodeColour = vi.fn(async () => new Blob(['jpeg'], { type: 'image/jpeg' }));
    const e = createEngine({ decode: async () => px, encodeColour });
    const replies: Response[] = [];
    await handleRequest(e, { type: 'texta', id: 1, photo: new Blob(), opts: { darkness: 60, smoothness: 55 } }, (r) => replies.push(r));
    expect(replies[0]).toMatchObject({ type: 'texta', id: 1 });
    expect(encodeColour).toHaveBeenCalledWith(expect.objectContaining({ width: 60, height: 40 }));
  });

  it('answers with an error when the picture cannot be opened', async () => {
    const e = createEngine({ decode: async () => { throw new Error('Could not open that picture'); }, encodeColour: async () => new Blob() });
    const replies: Response[] = [];
    await handleRequest(e, { type: 'texta', id: 2, photo: new Blob(), opts: { darkness: 60, smoothness: 55 } }, (r) => replies.push(r));
    expect(replies[0]).toEqual({ type: 'error', id: 2, message: 'Could not open that picture' });
  });
});
