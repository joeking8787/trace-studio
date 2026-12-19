import { canvasToBlob, loadImage } from './dom';
import { outlineClient } from './outline/client';
import { domCanvas, drawScaled, fitSize } from './outline/io';
import type { SketchOptions } from './sketch';

export { canvasToBlob, loadImage };

/** Longest side of a stored photo. Keeps storage small but sharp enough to trace. */
const PHOTO_MAX = 2048;

/** Shrinks a picked photo to a sensible size and re-encodes it as JPEG. */
export async function normalizePhoto(file: Blob): Promise<Blob> {
  const img = await loadImage(file);
  const { w, h } = fitSize(img.width, img.height, PHOTO_MAX);
  const ctx = drawScaled(img, w, h, domCanvas) as CanvasRenderingContext2D;
  // JPEG has no transparency: put see-through parts on white paper.
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  return canvasToBlob(ctx.canvas, 'image/jpeg', 0.9);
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

/** Yields to the browser so the screen can update between heavy steps. */
export const nextFrame = () => new Promise<void>((r) => setTimeout(r, 16));
