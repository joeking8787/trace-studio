import { describe, expect, it } from 'vitest';
import { createPipeline } from '../lib/outline/pipeline';
import { lockAlpha, sketchAlpha, type SketchOptions } from '../lib/sketch';
import { noiseSquareInFrame, square } from './helpers/fixtures';

const px = noiseSquareInFrame();

describe('outline pipeline', () => {
  it('gives exactly what sketchAlpha gives, for any settings', () => {
    const p = createPipeline();
    p.load('a', px);
    for (const style of ['bold', 'fine', 'soft'] as const) for (const darkness of [0, 72, 100]) for (const smoothness of [0, 45, 100]) {
      const o: SketchOptions = { darkness, smoothness, style };
      expect(p.render('a', o).alpha).toEqual(sketchAlpha(px, o));
    }
  });

  it('Line Darkness and style changes reuse the edge map', () => {
    const p = createPipeline();
    p.load('a', px);
    for (const darkness of [10, 30, 50, 70, 90]) p.render('a', { darkness, smoothness: 45, style: 'bold' });
    p.render('a', { darkness: 90, smoothness: 45, style: 'soft' });
    expect(p.stats.edgeBuilds).toBe(1);
    p.render('a', { darkness: 90, smoothness: 46, style: 'soft' }); // same blur radius
    expect(p.stats.edgeBuilds).toBe(1);
    p.render('a', { darkness: 90, smoothness: 100, style: 'soft' });
    expect(p.stats.edgeBuilds).toBe(2);
    p.render('a', { darkness: 20, smoothness: 45, style: 'soft' }); // still cached
    expect(p.stats.edgeBuilds).toBe(2);
  });

  it('Lock gives the extra-bold version of the same lines', () => {
    const p = createPipeline();
    p.load('a', px);
    const o: SketchOptions = { darkness: 72, smoothness: 45, style: 'soft' };
    expect(p.render('a', { ...o, lock: true }).alpha).toEqual(lockAlpha(sketchAlpha(px, o), 128, 128));
  });

  it('returned masks are copies, safe to transfer or change', () => {
    const p = createPipeline();
    p.load('a', px);
    const o: SketchOptions = { darkness: 72, smoothness: 45, style: 'bold' };
    p.render('a', o).alpha.fill(0);
    expect(p.render('a', o).alpha).toEqual(sketchAlpha(px, o));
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
