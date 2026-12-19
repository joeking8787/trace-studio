import { describe, expect, it } from 'vitest';
import { createPipeline } from '../lib/outline/pipeline';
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
