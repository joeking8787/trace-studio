/** Decoding pictures to pixels and masks to PNG: in a worker (OffscreenCanvas) or on the page. */
import { canvasToBlob, loadImage } from '../dom';
import { alphaToInk, type Pixels } from '../sketch';
import type { EngineIO } from './engine';
import type { Mask } from './pipeline';

/** Size that fits `max` on the longest side, never enlarged. */
export function fitSize(w: number, h: number, max: number) {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Surface = { canvas: CanvasImageSource; ctx: Ctx };

/**
 * Draws `src` at w×h, halving step by step first when it is more than twice as big.
 * One big drawImage skips pixels (aliasing): fine detail turns into false edges.
 */
export function drawScaled(src: CanvasImageSource & { width: number; height: number }, w: number, h: number,
  make: (w: number, h: number, final: boolean) => Surface): Ctx {
  let cur: CanvasImageSource = src;
  let cw = src.width, ch = src.height;
  while (cw >= w * 2 && ch >= h * 2) {
    cw = Math.round(cw / 2);
    ch = Math.round(ch / 2);
    const s = make(cw, ch, false);
    s.ctx.imageSmoothingQuality = 'high';
    s.ctx.drawImage(cur, 0, 0, cw, ch);
    cur = s.canvas;
  }
  const out = make(w, h, true);
  out.ctx.imageSmoothingQuality = 'high';
  out.ctx.drawImage(cur, 0, 0, w, h);
  return out.ctx;
}

const offscreen = (w: number, h: number, final: boolean): Surface => {
  const canvas = new OffscreenCanvas(w, h);
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: final })! };
};

export const domCanvas = (w: number, h: number, final: boolean): Surface => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: final })! };
};

const inkImage = (m: Mask) => new ImageData(alphaToInk(m.alpha), m.width, m.height);

/** For the worker: needs createImageBitmap and a 2D OffscreenCanvas. */
export const offscreenIO: EngineIO = {
  async decode(photo, max) {
    const bmp = await createImageBitmap(photo).catch(() => {
      throw new Error('Could not open that picture');
    });
    const { w, h } = fitSize(bmp.width, bmp.height, max);
    const ctx = drawScaled(bmp, w, h, offscreen);
    bmp.close();
    return ctx.getImageData(0, 0, w, h) as Pixels;
  },
  async encode(m) {
    const c = new OffscreenCanvas(m.width, m.height);
    c.getContext('2d')!.putImageData(inkImage(m), 0, 0);
    return c.convertToBlob({ type: 'image/png' });
  },
  async encodeColour(px) {
    const c = new OffscreenCanvas(px.width, px.height);
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
    return c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  },
};

/** For the page itself, when a worker can't be used. */
export const domIO: EngineIO = {
  async decode(photo, max) {
    const img = await loadImage(photo);
    const { w, h } = fitSize(img.width, img.height, max);
    return drawScaled(img, w, h, domCanvas).getImageData(0, 0, w, h);
  },
  async encode(m) {
    const c = document.createElement('canvas');
    c.width = m.width;
    c.height = m.height;
    c.getContext('2d')!.putImageData(inkImage(m), 0, 0);
    return canvasToBlob(c);
  },
  async encodeColour(px) {
    const c = document.createElement('canvas');
    c.width = px.width;
    c.height = px.height;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
    return canvasToBlob(c, 'image/jpeg', 0.92);
  },
};
