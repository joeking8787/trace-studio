/** Shape operations on 8-bit masks (0 = paper, >0 = ink). */

import type { Bytes } from '../pixels';

/**
 * Square max filter (dilation by a (2r+1)² square). Same result as the direct loop, with
 * pixels outside counting as 0, but separable: rows use van Herk/Gil-Werman (O(1) per pixel
 * for any r), columns combine whole rows so memory is read in order.
 */
export function maxFilter(src: Uint8Array | Uint8ClampedArray, w: number, h: number, r: number): Bytes {
  const out = new Uint8ClampedArray(src.length);
  if (r < 1) {
    out.set(src);
    return out;
  }
  const tmp = new Uint8ClampedArray(src.length);
  const g = new Uint8ClampedArray(w + 2 * r);
  const hh = new Uint8ClampedArray(w + 2 * r);
  for (let y = 0; y < h; y++) {
    max1d(src.subarray(y * w, y * w + w), w, r, g, hh, tmp.subarray(y * w, y * w + w));
  }
  for (let y = 0; y < h; y++) {
    const o = y * w;
    const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
    out.set(tmp.subarray(y0 * w, y0 * w + w), o);
    for (let yy = y0 + 1; yy <= y1; yy++) {
      const t = yy * w;
      for (let x = 0; x < w; x++) {
        const v = tmp[t + x];
        if (v > out[o + x]) out[o + x] = v;
      }
    }
  }
  return out;
}

/** res[i] = max(a[i-r..i+r]) for i in [0, n), with zeros outside. `g`, `hh` are scratch of n+2r. */
function max1d(a: Uint8Array | Uint8ClampedArray, n: number, r: number, g: Uint8ClampedArray, hh: Uint8ClampedArray, res: Uint8ClampedArray) {
  const k = 2 * r + 1;
  const m = n + 2 * r; // padded length: index j holds a[j - r], zeros outside
  // g: running max from the start of each block of k; hh: running max from the end of each block.
  for (let start = 0; start < m; start += k) {
    const end = Math.min(start + k, m);
    let v = 0;
    for (let j = start; j < end; j++) {
      const x = j - r;
      const c = x >= 0 && x < n ? a[x] : 0;
      if (c > v) v = c;
      g[j] = v;
    }
    v = 0;
    for (let j = end - 1; j >= start; j--) {
      const x = j - r;
      const c = x >= 0 && x < n ? a[x] : 0;
      if (c > v) v = c;
      hh[j] = v;
    }
  }
  // Padded window [i, i+k-1] is centred on a[i].
  for (let i = 0; i < n; i++) {
    const p = hh[i], q = g[i + k - 1];
    res[i] = p > q ? p : q;
  }
}

/**
 * Draws a 1 px centreline as a round-ended line `width` px wide, anti-aliased, ink up to `ink`.
 * Stamps a soft disc on every line pixel (keeping the darkest), which is the same as
 * thresholding the distance to the line but much faster for thin lines.
 */
export function stroke(centre: ArrayLike<number>, w: number, h: number, width: number, ink = 255): Bytes {
  const out = new Uint8ClampedArray(w * h);
  const r = Math.max(0.5, width / 2);
  const R = Math.ceil(r + 0.5);
  const size = 2 * R + 1;
  const disc = new Uint8ClampedArray(size * size);
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const a = r + 0.5 - Math.hypot(dx, dy);
    disc[(dy + R) * size + dx + R] = a <= 0 ? 0 : a >= 1 ? ink : Math.round(a * ink);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!centre[y * w + x]) continue;
    const y0 = Math.max(0, y - R), y1 = Math.min(h - 1, y + R);
    const x0 = Math.max(0, x - R), x1 = Math.min(w - 1, x + R);
    for (let yy = y0; yy <= y1; yy++) {
      const row = yy * w, drow = (yy - y + R) * size + R - x;
      for (let xx = x0; xx <= x1; xx++) {
        const v = disc[drow + xx];
        if (v > out[row + xx]) out[row + xx] = v;
      }
    }
  }
  return out;
}

/** 8-connected components: a label per pixel (0 = paper, 1.. = component) and each one's size. */
export function components(m: ArrayLike<number>, w: number, h: number) {
  const labels = new Int32Array(w * h);
  const sizes: number[] = [0];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || labels[s]) continue;
    const id = sizes.length;
    let size = 0;
    labels[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      size++;
      const px = p % w, py = (p - px) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const y = py + dy;
        if (y < 0 || y >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const x = px + dx;
          if (x < 0 || x >= w) continue;
          const q = y * w + x;
          if (m[q] && !labels[q]) {
            labels[q] = id;
            stack.push(q);
          }
        }
      }
    }
    sizes.push(size);
  }
  return { labels, sizes };
}

/** Removes connected bits with fewer than `minSize` pixels (stray marks, texture fragments). */
export function dropSmall(m: Uint8Array, w: number, h: number, minSize: number): Uint8Array {
  const { labels, sizes } = components(m, w, h);
  const out = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) if (m[i] && sizes[labels[i]] >= minSize) out[i] = 1;
  return out;
}
