/** Image filters for Texta Colour. All O(w·h), on Float32 planes. */

/** Summed-area table, (w+1)×(h+1), Float64 so big images don't lose precision. */
function integral(src: ArrayLike<number>, w: number, h: number, square = false): Float64Array {
  const W = w + 1;
  const s = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      const v = src[y * w + x];
      row += square ? v * v : v;
      s[(y + 1) * W + x + 1] = s[y * W + x + 1] + row;
    }
  }
  return s;
}

/** Mean over the (2r+1)² box around each pixel, clipped at the picture's edges. */
export function boxMean(src: ArrayLike<number>, w: number, h: number, r: number, square = false): Float32Array {
  const s = integral(src, w, h, square);
  const W = w + 1;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = s[y1 * W + x1] - s[y0 * W + x1] - s[y1 * W + x0] + s[y0 * W + x0];
      out[y * w + x] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

/**
 * Self-guided filter (He et al.): smooths flat and textured areas while keeping strong
 * edges. `eps` is in intensity² units: bigger flattens more.
 */
export function guidedFilter(I: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const mean = boxMean(I, w, h, r);
  const sq = boxMean(I, w, h, r, true);
  const a = new Float32Array(I.length), b = new Float32Array(I.length);
  for (let i = 0; i < I.length; i++) {
    const v = sq[i] - mean[i] * mean[i];
    a[i] = v / (v + eps);
    b[i] = mean[i] - a[i] * mean[i];
  }
  const ma = boxMean(a, w, h, r), mb = boxMean(b, w, h, r);
  const out = new Float32Array(I.length);
  for (let i = 0; i < I.length; i++) out[i] = ma[i] * I[i] + mb[i];
  return out;
}

/** Sobel gradient: x and y components. */
export function gradient(g: Float32Array, w: number, h: number) {
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const tl = g[i - w - 1], t = g[i - w], tr = g[i - w + 1];
    const l = g[i - 1], r = g[i + 1];
    const bl = g[i + w - 1], b = g[i + w], br = g[i + w + 1];
    gx[i] = tr + 2 * r + br - tl - 2 * l - bl;
    gy[i] = bl + 2 * b + br - tl - 2 * t - tr;
  }
  return { gx, gy };
}

/**
 * Non-maximum suppression: keeps a pixel only where its gradient strength peaks across the
 * edge, leaving thin ridges. Returns the ridge strength (0 off the ridges).
 */
export function nonMaxSuppress(mag: Float32Array, gx: Float32Array, gy: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  const T = Math.tan(Math.PI / 8), T3 = Math.tan((3 * Math.PI) / 8);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const m = mag[i];
    if (m === 0) continue;
    const ax = Math.abs(gx[i]), ay = Math.abs(gy[i]);
    let o: number;
    if (ay <= ax * T) o = 1; // gradient horizontal: compare left/right
    else if (ay >= ax * T3) o = w; // vertical: up/down
    else o = gx[i] * gy[i] > 0 ? w + 1 : w - 1; // diagonals
    const a = mag[i - o], b = mag[i + o];
    if (m > a && m >= b) out[i] = m;
  }
  return out;
}

/** Hysteresis: ridge pixels ≥ hi, plus those ≥ lo connected to them (8-neighbours). 0/1 mask. */
export function hysteresis(ridge: Float32Array, w: number, h: number, hi: number, lo: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let i = 0; i < ridge.length; i++) {
    if (ridge[i] < hi || out[i]) continue;
    out[i] = 1;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % w, py = (p - px) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const y = py + dy;
        if (y < 0 || y >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const x = px + dx;
          if (x < 0 || x >= w) continue;
          const q = y * w + x;
          if (!out[q] && ridge[q] >= lo) {
            out[q] = 1;
            stack.push(q);
          }
        }
      }
    }
  }
  return out;
}
