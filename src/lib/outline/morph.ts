/** Shape operations on 8-bit masks (0 = paper, >0 = ink). */

export type Bytes = Uint8ClampedArray<ArrayBuffer>;

/**
 * Square max filter (dilation by a (2r+1)² square). Same result as the direct loop, with
 * pixels outside counting as 0, but separable: rows use van Herk/Gil-Werman (O(1) per pixel
 * for any r), columns combine whole rows so memory is read in order.
 */
export function maxFilter(src: Uint8ClampedArray, w: number, h: number, r: number): Bytes {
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
function max1d(a: Uint8ClampedArray, n: number, r: number, g: Uint8ClampedArray, hh: Uint8ClampedArray, res: Uint8ClampedArray) {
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
