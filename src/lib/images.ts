import { canvasToBlob, loadImage } from './dom';
import { outlineClient } from './outline/client';
import { SKETCH_MAX } from './outline/engine';
import { fitSize } from './outline/io';
import { alphaToInk, dilate, type SketchOptions } from './sketch';

export { canvasToBlob, loadImage };

/** Longest side of a stored photo. Keeps storage small but sharp enough to trace. */
const PHOTO_MAX = 2048;

function canvasFor(img: CanvasImageSource & { width: number; height: number }, max: number) {
  const { w, h } = fitSize(img.width, img.height, max);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return { c, ctx, w, h };
}

/** Shrinks a picked photo to a sensible size and re-encodes it as JPEG. */
export async function normalizePhoto(file: Blob): Promise<Blob> {
  const img = await loadImage(file);
  const { c, ctx, w, h } = canvasFor(img, PHOTO_MAX);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvasToBlob(c, 'image/jpeg', 0.9);
}

let oneOff = 0;

/**
 * Makes black-line art (transparent PNG) from a photo. `key` names the picture (its record
 * id) so the outline worker can keep its pixels for the slider changes that follow.
 */
export async function makeSketch(photo: Blob, opts: SketchOptions, key = `once-${++oneOff}`): Promise<Blob> {
  const client = outlineClient();
  const mask = await client.render(key, photo, opts);
  if (!mask) throw new Error('This sketch was replaced by a newer one');
  return client.png(mask);
}

/** Thicker version of a sketch, for Lock mode, so lines show through paper. */
export async function boldSketch(sketch: Blob): Promise<Blob> {
  const img = await loadImage(sketch);
  const { c, ctx, w, h } = canvasFor(img, SKETCH_MAX);
  ctx.drawImage(img, 0, 0, w, h);
  const id = ctx.getImageData(0, 0, w, h);
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = id.data[i * 4 + 3] ? 255 : 0;
  const thick = dilate(alpha, w, h, Math.max(1, Math.round(Math.max(w, h) / 600)));
  ctx.putImageData(new ImageData(alphaToInk(thick), w, h), 0, 0);
  return canvasToBlob(c);
}

/** Yields to the browser so the screen can update between heavy steps. */
export const nextFrame = () => new Promise<void>((r) => setTimeout(r, 16));
