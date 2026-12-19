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

const inkImage = (m: Mask) => new ImageData(alphaToInk(m.alpha), m.width, m.height);

/** For the worker: needs createImageBitmap and a 2D OffscreenCanvas. */
export const offscreenIO: EngineIO = {
  async decode(photo, max) {
    const bmp = await createImageBitmap(photo).catch(() => {
      throw new Error('Could not open that picture');
    });
    const { w, h } = fitSize(bmp.width, bmp.height, max);
    const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    return ctx.getImageData(0, 0, w, h) as Pixels;
  },
  async encode(m) {
    const c = new OffscreenCanvas(m.width, m.height);
    c.getContext('2d')!.putImageData(inkImage(m), 0, 0);
    return c.convertToBlob({ type: 'image/png' });
  },
};

/** For the page itself, when a worker can't be used. */
export const domIO: EngineIO = {
  async decode(photo, max) {
    const img = await loadImage(photo);
    const { w, h } = fitSize(img.width, img.height, max);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  },
  async encode(m) {
    const c = document.createElement('canvas');
    c.width = m.width;
    c.height = m.height;
    c.getContext('2d')!.putImageData(inkImage(m), 0, 0);
    return canvasToBlob(c);
  },
};
