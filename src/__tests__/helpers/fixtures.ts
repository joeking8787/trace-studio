/** Synthetic test pictures, made in code so they need no files or licences. */
import type { Pixels } from '../../lib/pixels';

type RGB = [number, number, number];

export function canvas(w: number, h: number, paint: (x: number, y: number) => RGB | [...RGB, number]): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = paint(x, y);
    const i = (y * w + x) * 4;
    data[i] = c[0];
    data[i + 1] = c[1];
    data[i + 2] = c[2];
    data[i + 3] = c.length > 3 ? (c as number[])[3] : 255;
  }
  return { width: w, height: h, data };
}

const WHITE: RGB = [250, 250, 250];
const BLACK: RGB = [10, 10, 10];

/** White picture with one vertical black stroke `width` px wide in the middle (like a drawn line). */
export const bar = (width: number, size = 64) =>
  canvas(size, size, (x) => (x >= (size - width) / 2 && x < (size + width) / 2 ? BLACK : WHITE));

/** A filled dark square on white. */
export const square = (size = 64, from = 20, to = 44) =>
  canvas(size, size, (x, y) => (x >= from && x < to && y >= from && y < to ? [30, 30, 30] : WHITE));

/** A black ring (circle outline, 4 px) on white. */
export const ring = (size = 96) => {
  const c = size / 2, r = size * 0.32;
  return canvas(size, size, (x, y) => (Math.abs(Math.hypot(x - c, y - c) - r) < 2 ? BLACK : WHITE));
};

/** Two flat colours side by side. */
export const twoTone = (a: RGB, b: RGB, size = 64) => canvas(size, size, (x) => (x < size / 2 ? a : b));

/** A noisy "fur" texture square inside a plain dark frame, on white. */
export function noiseSquareInFrame(size = 128, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  return canvas(size, size, (x, y) => {
    const m = size * 0.15, t = 3;
    const inFrame = x >= m && x < size - m && y >= m && y < size - m;
    const onFrame = inFrame && (x < m + t || x >= size - m - t || y < m + t || y >= size - m - t);
    if (onFrame) return [40, 40, 40];
    if (inFrame) {
      const v = 150 + rnd() * 70;
      return [v, v, v];
    }
    return WHITE;
  });
}

/** Photo-like: smooth shading plus noise, for timing. */
export function photoLike(w: number, h: number, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  return canvas(w, h, (x, y) => {
    const v = 128 + 90 * Math.sin(x / 17) * Math.cos(y / 23) + rnd() * 30;
    return [v, v * 0.9, v * 0.8];
  });
}

/** Line-art-like: many thin dark strokes on white, for timing. */
export function lineArtLike(w: number, h: number) {
  return canvas(w, h, (x, y) => {
    const d = Math.abs(((x * 0.7 + y * 1.3) % 60) - 30);
    const e = Math.abs(Math.hypot(x - w / 2, y - h / 2) % 90 - 45);
    return d < 2 || e < 1.5 ? BLACK : WHITE;
  });
}

export const blank = (size = 32) => canvas(size, size, () => WHITE);
