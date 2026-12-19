import { alphaToInk, dilate, sketchAlpha, type SketchOptions } from './sketch';

/** Longest side of a stored photo. Keeps storage small but sharp enough to trace. */
const PHOTO_MAX = 2048;
/** Longest side used when making a sketch: fast on an iPad, still crisp. */
const SKETCH_MAX = 1000;

export function loadImage(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof src !== 'string') URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      if (typeof src !== 'string') URL.revokeObjectURL(url);
      reject(new Error('Could not open that picture'));
    };
    img.src = url;
  });
}

function canvasFor(img: CanvasImageSource & { width: number; height: number }, max: number) {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * s));
  const h = Math.max(1, Math.round(img.height * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return { c, ctx, w, h };
}

export function canvasToBlob(c: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save picture'))), type, quality),
  );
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

/** Cached pixels of one photo, so slider changes re-run only the edge step. */
const pixelCache = new WeakMap<Blob, ImageData>();

async function photoPixels(photo: Blob): Promise<ImageData> {
  const hit = pixelCache.get(photo);
  if (hit) return hit;
  const img = await loadImage(photo);
  const { ctx, w, h } = canvasFor(img, SKETCH_MAX);
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  pixelCache.set(photo, data);
  return data;
}

/** Makes black-line art (transparent PNG) from a photo. */
export async function makeSketch(photo: Blob, opts: SketchOptions): Promise<Blob> {
  const px = await photoPixels(photo);
  const alpha = sketchAlpha(px, opts);
  const c = document.createElement('canvas');
  c.width = px.width;
  c.height = px.height;
  c.getContext('2d')!.putImageData(new ImageData(alphaToInk(alpha), px.width, px.height), 0, 0);
  return canvasToBlob(c);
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
