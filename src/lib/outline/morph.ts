/** Shape operations on 8-bit masks (0 = paper, >0 = ink). */

export type Bytes = Uint8ClampedArray<ArrayBuffer>;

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

const INF = 1e20;

/** Felzenszwalb 1D squared distance transform of f (length n) into d. */
function dt1(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/**
 * Squared Euclidean distance from each pixel to the nearest "feature" pixel: an ink pixel
 * when `toInk`, otherwise a paper pixel (outside the picture counts as paper then). O(w·h).
 */
export function sqDistance(m: ArrayLike<number>, w: number, h: number, toInk: boolean): Float32Array {
  const pad = toInk ? 0 : 1; // a border of paper around the picture
  const W = w + 2 * pad, H = h + 2 * pad;
  const g = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const xx = x - pad, yy = y - pad;
    const inside = xx >= 0 && yy >= 0 && xx < w && yy < h;
    const ink = inside && m[yy * w + xx] > 0;
    g[y * W + x] = ink === toInk ? 0 : INF;
  }
  const n = Math.max(W, H);
  const f = new Float32Array(n), d = new Float32Array(n), z = new Float32Array(n + 1);
  const v = new Int32Array(n);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = g[y * W + x];
    dt1(f, H, d, v, z);
    for (let y = 0; y < H; y++) g[y * W + x] = d[y];
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = g[y * W + x];
    dt1(f, W, d, v, z);
    const yy = y - pad;
    if (yy < 0 || yy >= h) continue;
    for (let x = pad; x < W - pad; x++) out[yy * w + x - pad] = d[x];
  }
  return out;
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

/** 0/1 copy of a mask. */
export const binary = (m: ArrayLike<number>) => {
  const out = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) out[i] = m[i] ? 1 : 0;
  return out;
};

/** Zhang–Suen deletion rule for each 8-neighbour pattern (bit k = neighbour P2..P9), per sub-step. */
const ZS = [0, 1].map((step) => {
  const lut = new Uint8Array(256);
  for (let code = 0; code < 256; code++) {
    const p = (k: number) => (code >> k) & 1; // p(0) = P2 (north), clockwise to p(7) = P9
    const b = p(0) + p(1) + p(2) + p(3) + p(4) + p(5) + p(6) + p(7);
    if (b < 2 || b > 6) continue;
    let a = 0;
    for (let k = 0; k < 8; k++) if (!p(k) && p((k + 1) % 8)) a++;
    if (a !== 1) continue;
    const [p2, p4, p6, p8] = [p(0), p(2), p(4), p(6)];
    if (step === 0 ? (p2 && p4 && p6) || (p4 && p6 && p8) : (p2 && p4 && p8) || (p2 && p6 && p8)) continue;
    lut[code] = 1;
  }
  return lut;
});

/**
 * Zhang–Suen thinning: shrinks every stroke to a 1 px centreline, keeping it connected.
 * Followed by a pass that removes the leftover corner pixels of 2-px staircases.
 */
export function thin(m: ArrayLike<number>, w: number, h: number): Uint8Array {
  const W = w + 2;
  const img = new Uint8Array(W * (h + 2));
  let count = 0;
  for (let i = 0; i < m.length; i++) if (m[i]) count++;
  let live = new Int32Array(count);
  count = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!m[y * w + x]) continue;
    const i = (y + 1) * W + x + 1;
    img[i] = 1;
    live[count++] = i;
  }
  const N = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1]; // P2..P9 clockwise from north
  const code = (i: number) =>
    img[i - W] | (img[i - W + 1] << 1) | (img[i + 1] << 2) | (img[i + W + 1] << 3)
    | (img[i + W] << 4) | (img[i + W - 1] << 5) | (img[i - 1] << 6) | (img[i - W - 1] << 7);
  const del = new Int32Array(count);
  let changed = true;
  while (changed) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      const lut = ZS[step];
      let nd = 0;
      for (let k = 0; k < count; k++) {
        const i = live[k];
        if (img[i] && lut[code(i)]) del[nd++] = i;
      }
      if (nd) changed = true;
      for (let k = 0; k < nd; k++) img[del[k]] = 0;
    }
    let kept = 0;
    for (let k = 0; k < count; k++) if (img[live[k]]) live[kept++] = live[k];
    count = kept;
  }
  live = live.subarray(0, count);
  // Staircase clean-up: drop a pixel whose removal keeps its neighbours connected and that
  // sits in an L of three (two 4-neighbours at a right angle with the diagonal between empty).
  for (const i of live) {
    if (!img[i]) continue;
    const n = img[i - W], e = img[i + 1], s = img[i + W], wv = img[i - 1];
    const corner = (n && e && !img[i - W + 1] && !s && !wv) || (e && s && !img[i + W + 1] && !n && !wv)
      || (s && wv && !img[i + W - 1] && !n && !e) || (wv && n && !img[i - W - 1] && !s && !e);
    if (!corner) continue;
    // Only if no other neighbour would be cut off.
    let others = 0;
    for (const o of N) if (img[i + o]) others++;
    if (others === 2) img[i] = 0;
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = img[(y + 1) * W + x + 1];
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

/** Ink pixels that touch paper through an edge (4-neighbour) or the picture's border. */
export function boundary(m: ArrayLike<number>, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!m[i]) continue;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]) out[i] = 1;
  }
  return out;
}

const DX = [0, 1, 1, 1, 0, -1, -1, -1];
const DY = [-1, -1, 0, 1, 1, 1, 0, -1];

/**
 * Joins line ends to nearby lines, so outlines close: from each end of a 1 px centreline,
 * looks ahead up to `maxGap` px (within about ±35° of the line's direction) for another
 * stretch of line and draws a straight bridge to it. Changes `m` in place.
 */
export function bridgeGaps(m: Uint8Array, w: number, h: number, maxGap: number): Uint8Array {
  if (maxGap < 2) return m;
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1;
  const ends: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!m[y * w + x]) continue;
    let n = 0;
    for (let k = 0; k < 8; k++) if (at(x + DX[k], y + DY[k])) n++;
    if (n === 1) ends.push(y * w + x);
  }
  const used = new Set<number>();
  const own = new Set<number>();
  for (const e of ends) {
    if (used.has(e)) continue;
    // Walk back along the line from its end: those pixels are "its own" and give the direction.
    own.clear();
    let cur = e, prev = -1, steps = 0;
    const back = maxGap * 2 + 4;
    let tipX = e % w, tipY = (e - tipX) / w, bx = tipX, by = tipY;
    while (steps < back) {
      own.add(cur);
      const cx = cur % w, cy = (cur - cx) / w;
      let next = -1, count = 0;
      for (let k = 0; k < 8; k++) {
        const x = cx + DX[k], y = cy + DY[k];
        if (!at(x, y)) continue;
        const q = y * w + x;
        if (q === prev || own.has(q)) continue;
        next = q;
        count++;
      }
      if (count !== 1) break;
      prev = cur;
      cur = next;
      steps++;
      if (steps <= 6) {
        bx = cur % w;
        by = (cur - bx) / w;
      }
    }
    // Neighbours of the walked pixels count as own too (avoids bridging to itself sideways).
    for (const p of [...own]) {
      const px = p % w, py = (p - px) / w;
      for (let k = 0; k < 8; k++) if (at(px + DX[k], py + DY[k])) own.add((py + DY[k]) * w + px + DX[k]);
    }
    let dx = tipX - bx, dy = tipY - by;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    dx /= len;
    dy /= len;
    let target = -1;
    search: for (let d = 2; d <= maxGap; d++) {
      for (const ang of [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6]) {
        const c = Math.cos(ang), s = Math.sin(ang);
        const x = Math.round(tipX + d * (dx * c - dy * s)), y = Math.round(tipY + d * (dx * s + dy * c));
        if (at(x, y) && !own.has(y * w + x)) {
          target = y * w + x;
          break search;
        }
      }
    }
    if (target < 0) continue;
    const tx = target % w, ty = (target - tx) / w;
    const n = Math.max(Math.abs(tx - tipX), Math.abs(ty - tipY));
    for (let k = 1; k < n; k++) {
      m[Math.round(tipY + ((ty - tipY) * k) / n) * w + Math.round(tipX + ((tx - tipX) * k) / n)] = 1;
    }
    used.add(e);
    used.add(target);
  }
  return m;
}

/**
 * Removes one pixel from every fully inked 2×2 block (left where many lines meet), choosing
 * one whose neighbours stay connected without it. Changes `m` in place.
 */
export function breakBlocks(m: Uint8Array, w: number, h: number): Uint8Array {
  const ring = [-w - 1, -w, -w + 1, 1, w + 1, w, w - 1, -1]; // clockwise
  const removable = (i: number) => {
    const x = i % w, y = (i - x) / w;
    if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) return false;
    // Neighbours stay connected if the inked ones form one run round the ring, where a
    // run may also jump a corner between two inked edge neighbours.
    const on = ring.map((o) => m[i + o] === 1);
    let runs = 0;
    for (let k = 0; k < 8; k++) if (on[k] && !on[(k + 7) % 8]) runs++;
    if (runs === 1) return true;
    // Corner gaps: an empty corner between two inked edge neighbours still connects them.
    const bridged = on.slice();
    for (const k of [0, 2, 4, 6]) if (on[(k + 7) % 8] && on[(k + 1) % 8]) bridged[k] = true;
    runs = 0;
    for (let k = 0; k < 8; k++) if (bridged[k] && !bridged[(k + 7) % 8]) runs++;
    return runs === 1;
  };
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const i = y * w + x;
    if (!(m[i] && m[i + 1] && m[i + w] && m[i + w + 1])) continue;
    for (const j of [i, i + 1, i + w, i + w + 1]) {
      if (removable(j)) {
        m[j] = 0;
        break;
      }
    }
  }
  return m;
}
