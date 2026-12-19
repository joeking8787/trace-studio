/**
 * Quality checks from the outline spec (docs/specs/2026-12-19-outline-conversion-design.md §5).
 * `it.fails` marks a known gap of the current algorithm: it passes while the gap is there,
 * and starts failing (so it must be switched to `it`) once Phase 2 fixes it.
 */
import { describe, expect, it } from 'vitest';
import { sketchAlpha, type SketchOptions } from '../lib/sketch';
import { bar, blank, noiseSquareInFrame, ring, square } from './helpers/fixtures';
import { components, has2x2, inkCount, inkFractionInside, inkRuns } from './helpers/metrics';

const fine: SketchOptions = { darkness: 72, smoothness: 0, style: 'fine' };

describe('outline quality: what already holds', () => {
  it('blank in, blank out, for every style', () => {
    for (const style of ['bold', 'fine', 'soft'] as const) {
      expect(inkCount(sketchAlpha(blank(), { darkness: 100, smoothness: 50, style }))).toBe(0);
    }
  });

  it('more Line Darkness never means less ink', () => {
    const px = noiseSquareInFrame();
    let prev = -1;
    for (const darkness of [0, 25, 50, 75, 100]) {
      const n = inkCount(sketchAlpha(px, { darkness, smoothness: 45, style: 'fine' }));
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
  });

  it('a filled shape gives one closed outline', () => {
    const a = sketchAlpha(square(), fine);
    expect(components(a, 64, 64)).toBe(1);
  });

  // Synthetic noise doesn't show Q6 (texture clutter on real photos): the blur removes it and the
  // strong frame sets the global threshold. A real photo fixture is needed to show that gap.
  it('texture inside a framed shape is ignored, the frame kept', () => {
    const a = sketchAlpha(noiseSquareInFrame(), { darkness: 72, smoothness: 45, style: 'fine' });
    // The frame band is 3 px at 15 % in from each side; count ink within 6 px of it.
    const m = Math.round(128 * 0.15);
    const inner = inkFractionInside(a, 128, 128, m + 9, m + 9, 128 - m - 9, 128 - m - 9);
    expect(inner).toBeLessThan(0.1);
  });
});

describe('outline quality: known gaps (fixed in Phase 2)', () => {
  it.fails('Q1: a thick drawn stroke gives one line, not two', () => {
    const a = sketchAlpha(bar(8), fine);
    expect(inkRuns(a, 64, 32)).toBe(1);
  });

  it.fails('Q2: lines are thinned to 1 px before styling', () => {
    const a = sketchAlpha(ring(), fine);
    expect(has2x2(a, 96, 96)).toBe(false);
  });

});
