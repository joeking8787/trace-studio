import { describe, expect, it } from 'vitest';
import { createPipeline, halve } from '../lib/outline/pipeline';
import { outline } from '../lib/outline/routes';
import type { SketchOptions } from '../lib/sketch';
import { square } from './helpers/fixtures';
import { fixture } from './helpers/png';

const px = fixture('line-doodle-cat').px;

describe('outline pipeline', () => {
  it('gives exactly what a one-shot outline gives, for any settings and type', () => {
    const p = createPipeline();
    p.load('a', px);
    for (const style of ['bold', 'fine', 'soft'] as const) for (const darkness of [0, 72]) for (const smoothness of [0, 100]) {
      const o: SketchOptions = { darkness, smoothness, style };
      expect(p.render('a', o).alpha).toEqual(outline(px, o).alpha);
    }
    const photo = { darkness: 50, smoothness: 50, style: 'fine' as const, type: 'photo' as const };
    expect(p.render('a', photo).alpha).toEqual(outline(px, photo).alpha);
  });

  it('reports the type it used', () => {
    const p = createPipeline();
    p.load('a', px);
    expect(p.autoType('a')).toBe('line');
    expect(p.render('a', { darkness: 72, smoothness: 45, style: 'bold' }).type).toBe('line');
    expect(p.render('a', { darkness: 72, smoothness: 45, style: 'bold', type: 'photo' }).type).toBe('photo');
  });

  it('style and Lock changes only restyle; Line Darkness reuses the slow step', () => {
    const p = createPipeline();
    p.load('a', px);
    const o: SketchOptions = { darkness: 72, smoothness: 45, style: 'bold' };
    p.render('a', o);
    p.render('a', { ...o, style: 'fine' });
    p.render('a', { ...o, lock: true });
    expect(p.stats).toMatchObject({ evidenceBuilds: 1, centreBuilds: 1 });
    for (const darkness of [10, 30, 50]) p.render('a', { ...o, darkness });
    expect(p.stats).toMatchObject({ evidenceBuilds: 1, centreBuilds: 4 });
    p.render('a', { ...o, smoothness: 46 }); // same Smoothness step
    expect(p.stats.evidenceBuilds).toBe(1);
    p.render('a', { ...o, smoothness: 90 });
    p.render('a', { ...o, smoothness: 45 }); // still cached
    expect(p.stats.evidenceBuilds).toBe(2);
  });

  it('Lock lines are bolder than bold', () => {
    const p = createPipeline();
    p.load('a', px);
    const ink = (a: Uint8ClampedArray) => a.reduce((n, v) => n + v, 0);
    const o: SketchOptions = { darkness: 72, smoothness: 45, style: 'bold' };
    expect(ink(p.render('a', { ...o, lock: true }).alpha)).toBeGreaterThan(ink(p.render('a', o).alpha) * 1.5);
  });

  it('keeps only the most recent pictures', () => {
    const p = createPipeline(2);
    p.load('a', px);
    p.load('b', square());
    p.render('a', { darkness: 1, smoothness: 1, style: 'bold' }); // a is now newest
    p.load('c', square());
    expect([p.has('a'), p.has('b'), p.has('c')]).toEqual([true, false, true]);
    expect(() => p.render('b', { darkness: 1, smoothness: 1, style: 'bold' })).toThrow();
  });
});

describe('quick previews while a slider moves', () => {
  /** A fixture scaled up (nearest pixel) to `size`, like a photo in the app. */
  const big = (name: string, size = 1000) => {
    const f = fixture(name).px;
    const k = size / Math.max(f.width, f.height);
    const w = Math.round(f.width * k), h = Math.round(f.height * k);
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s0 = (Math.min(f.height - 1, Math.floor(y / k)) * f.width + Math.min(f.width - 1, Math.floor(x / k))) * 4;
      data.set(f.data.subarray(s0, s0 + 4), (y * w + x) * 4);
    }
    return { width: w, height: h, data };
  };
  const opts = { darkness: 72, smoothness: 45, style: 'bold' } as const;

  it('are half size, read as the same type, and leave the full size untouched', () => {
    const p = createPipeline();
    const px = big('line-doodle-cat');
    p.load('a', px);
    const full = p.render('a', opts);
    const preview = p.render('a', { ...opts, preview: true });
    expect([preview.width, preview.height]).toEqual([px.width >> 1, px.height >> 1]);
    expect(preview.type).toBe(full.type);
    expect(p.stats.previews).toBe(1);
    // The full size still comes from its own cache, and is the same as before.
    const builds = p.stats.centreBuilds;
    expect(p.render('a', opts).alpha).toEqual(full.alpha);
    expect(p.stats.centreBuilds).toBe(builds);
  });

  it('show roughly the same lines as the full size', () => {
    for (const name of ['line-doodle-cat', 'flat-noto-house', 'photo-cat']) {
      const p = createPipeline();
      p.load('a', big(name));
      const full = p.render('a', opts);
      const preview = p.render('a', { ...opts, preview: true });
      const len = (m: typeof full) => m.lines!.centre.reduce((s, v) => s + (v ? 1 : 0), 0);
      // Half size: about half the line length. Fine texture (fur) and thin colour strips can
      // drop out at half size, which is fine for a preview shown only while a slider moves.
      const ratio = len(preview) / (len(full) / 2);
      expect(ratio, name).toBeGreaterThan(0.65);
      expect(ratio, name).toBeLessThan(1.3);
    }
  });

  it('are skipped for small pictures and for Lock', () => {
    const p = createPipeline();
    p.load('small', fixture('line-doodle-cat').px); // 400 px
    expect(p.render('small', { ...opts, preview: true }).width).toBe(400);
    p.load('big', big('line-doodle-cat'));
    expect(p.render('big', { ...opts, lock: true, preview: true }).width).toBe(1000);
    expect(p.stats.previews).toBe(0);
  });
});

describe('halve', () => {
  it('averages 2×2 blocks, ignoring the colour of see-through pixels', () => {
    // Left pixel opaque red, right pixel fully clear "black": the result stays red, half clear.
    const data = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0]);
    const out = halve({ width: 2, height: 2, data });
    expect([out.width, out.height]).toEqual([1, 1]);
    expect(Array.from(out.data)).toEqual([255, 0, 0, 128]);
  });
});
