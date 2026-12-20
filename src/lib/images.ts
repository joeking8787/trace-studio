import { canvasToBlob, loadImage } from './dom';
import { outlineClient } from './outline/client';
import { domCanvas, drawScaled, fitSize } from './outline/io';
import type { SketchOptions } from './sketch';
import { DEFAULT_TEXTA, type TextaOptions } from './texta';

export { canvasToBlob, loadImage };

/** Longest side of a stored photo. Keeps storage small but sharp enough to trace. */
const PHOTO_MAX = 2048;

/** Shrinks a picked photo to a sensible size and re-encodes it as JPEG. */
export async function normalizePhoto(file: Blob): Promise<Blob> {
  const img = await loadImage(file);
  const { w, h } = fitSize(img.width, img.height, PHOTO_MAX);
  const ctx = drawScaled(img, w, h, domCanvas) as CanvasRenderingContext2D;
  // Keep see-through parts (icons, stickers) as PNG: the outline treats them as paper and
  // draws the shape's edge. Everything else becomes a smaller JPEG.
  if (hasTransparency(ctx.getImageData(0, 0, w, h).data)) return canvasToBlob(ctx.canvas, 'image/png');
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  return canvasToBlob(ctx.canvas, 'image/jpeg', 0.9);
}

/** True when some pixels are clearly see-through (alpha below 250), in RGBA data. */
export function hasTransparency(rgba: Uint8ClampedArray | Uint8Array): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 250) return true;
  return false;
}

let oneOff = 0;

/**
 * Makes black-line art from a photo: a transparent PNG and the same lines as SVG. `key` names
 * the picture (its record id) so the outline worker can keep its pixels for the slider
 * changes that follow.
 */
export async function makeSketch(photo: Blob, opts: SketchOptions, key = `once-${++oneOff}`): Promise<{ sketch: Blob; sketchSvg: string }> {
  const client = outlineClient();
  const mask = await client.render(key, photo, opts);
  if (!mask) throw new Error('This sketch was replaced by a newer one');
  const [sketch, sketchSvg] = await Promise.all([client.png(mask), client.svg(mask)]);
  return { sketch, sketchSvg };
}

/**
 * Restyles a photo as a texta (felt-tip marker) drawing: bright marker colours, strokes and
 * bold black outlines, as a JPEG. Made on the iPad (in the outline worker when it can).
 */
export function makeTexta(photo: Blob, opts: TextaOptions = DEFAULT_TEXTA): Promise<Blob> {
  return outlineClient().texta(photo, opts);
}

/** Yields to the browser so the screen can update between heavy steps. */
export const nextFrame = () => new Promise<void>((r) => setTimeout(r, 16));
