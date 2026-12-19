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

describe('new outlines at 1000 px, by picture type', async () => {
  const { createPipeline } = await import('../lib/outline/pipeline');
  const { fixture } = await import('./helpers/png');
  /** A fixture scaled up (nearest pixel), so timings match the app. */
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
  for (const name of ['line-doodle-cat', 'flat-noto-house', 'photo-cat']) {
    const px = name.startsWith('photo') ? photo : big(name);
    const p = createPipeline();
    p.load('a', px);
    let d = 0, sm = 0;
    bench(`${name}: first outline (prepare + all steps)`, () => {
      const q = createPipeline();
      q.load('x', px);
      q.render('x', { darkness: 72, smoothness: 45, style: 'bold' });
    });
    bench(`${name}: Line Darkness change`, () => void p.render('a', { darkness: (d = (d + 7) % 100), smoothness: 45, style: 'bold' }));
    bench(`${name}: Smoothness change`, () => void p.render('a', { darkness: 72, smoothness: (sm = (sm + 15) % 100), style: 'bold' }));
    bench(`${name}: Lock version`, () => void p.render('a', { darkness: 72, smoothness: 45, style: 'bold', lock: true }));
    // While a slider moves: the half-size preview (what the screen shows until it rests).
    const q = createPipeline();
    q.load('a', px);
    q.render('a', { darkness: 72, smoothness: 45, style: 'bold', preview: true });
    let qd = 0, qs = 0;
    bench(`${name}: Line Darkness change, preview`, () => void q.render('a', { darkness: (qd = (qd + 7) % 100), smoothness: 45, style: 'bold', preview: true }));
    bench(`${name}: Smoothness change, preview`, () => void q.render('a', { darkness: 72, smoothness: (qs = (qs + 15) % 100), style: 'bold', preview: true }));
  }
});

describe('vector outline (Phase 3), 1200 px', async () => {
  const { fixture } = await import('./helpers/png');
  const { lineWidth, outline, prepare } = await import('../lib/outline/routes');
  const { centreToSvg } = await import('../lib/outline/vector');
  for (const name of ['line-doodle-cat', 'flat-noto-house', 'photo-cat']) {
    const f = fixture(name).px;
    const k = 1200 / Math.max(f.width, f.height);
    const w = Math.round(f.width * k), h = Math.round(f.height * k);
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s0 = (Math.min(f.height - 1, Math.floor(y / k)) * f.width + Math.min(f.width - 1, Math.floor(x / k))) * 4;
      data.set(f.data.subarray(s0, s0 + 4), (y * w + x) * 4);
    }
    const px = { width: w, height: h, data };
    const o = outline(px, { darkness: 72, smoothness: 45, style: 'bold' });
    const pen = { width: lineWidth(prepare(px), 'bold'), ink: 255 };
    bench(`${name}: outline to SVG`, () => void centreToSvg(o.centre, o.width, o.height, pen));
  }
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
