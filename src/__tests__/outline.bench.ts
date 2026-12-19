/** Timing of the outline pipeline. Run with `npm run bench`. Numbers are desktop-Node; an iPad is slower. */
import { bench, describe } from 'vitest';
import { blur, dilate, sketchAlpha, sobel, toGray } from '../lib/sketch';
import { lineArtLike, photoLike } from './helpers/fixtures';

const W = 1000, H = 750;
const photo = photoLike(W, H);
const lines = lineArtLike(W, H);
const gray = toGray(photo);
const blurred = blur(gray, W, H, 3);
const sparse = new Uint8ClampedArray(W * H).map((_, i) => (i % 7 ? 0 : 255));

describe('whole sketch, 1000×750', () => {
  for (const style of ['bold', 'fine', 'soft'] as const) {
    bench(`photo, ${style}`, () => void sketchAlpha(photo, { darkness: 72, smoothness: 45, style }));
  }
  bench('line art, bold', () => void sketchAlpha(lines, { darkness: 72, smoothness: 45, style: 'bold' }));
});

describe('stages, 1000×750', () => {
  bench('toGray', () => void toGray(photo));
  bench('blur r3', () => void blur(gray, W, H, 3));
  bench('sobel', () => void sobel(blurred, W, H));
  bench('dilate r1', () => void dilate(sparse, W, H, 1));
  bench('dilate r2 (Lock)', () => void dilate(sparse, W, H, 2));
});

describe('slider changes with the cached pipeline, 1000×750', async () => {
  const { createPipeline } = await import('../lib/outline/pipeline');
  const p = createPipeline();
  p.load('a', photo);
  let d = 0;
  bench('Line Darkness change (bold)', () => void p.render('a', { darkness: (d = (d + 7) % 100), smoothness: 45, style: 'bold' }));
  bench('Lock version (bold)', () => void p.render('a', { darkness: 72, smoothness: 45, style: 'bold', lock: true }));
});

describe('shape operations, 1000×750', async () => {
  const { thin, stroke, sqDistance, components } = await import('../lib/outline/morph');
  const ring = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x - 500, y - 375);
    if ((d > 200 && d < 212) || (d > 300 && d < 304) || Math.abs(((x + y) % 97) - 48) < 3) ring[y * W + x] = 1;
  }
  const centre = thin(ring, W, H);
  bench('thin (strokes 4–12 px)', () => void thin(ring, W, H));
  bench('sqDistance', () => void sqDistance(centre, W, H, true));
  bench('stroke 3.5 px', () => void stroke(centre, W, H, 3.5));
  bench('components', () => void components(ring, W, H));
});
