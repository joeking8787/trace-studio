/** Measurements of a line-art alpha mask (0 = paper, >0 = ink), used by quality tests. */

export const inkCount = (a: ArrayLike<number>) => {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i]) n++;
  return n;
};

/** Number of separate ink runs along row `y`. */
export function inkRuns(a: ArrayLike<number>, w: number, y: number): number {
  let runs = 0;
  let inside = false;
  for (let x = 0; x < w; x++) {
    const on = !!a[y * w + x];
    if (on && !inside) runs++;
    inside = on;
  }
  return runs;
}

/** True if any 2×2 block is fully inked (a line is wider than 1 px somewhere). */
export function has2x2(a: ArrayLike<number>, w: number, h: number): boolean {
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const i = y * w + x;
    if (a[i] && a[i + 1] && a[i + w] && a[i + w + 1]) return true;
  }
  return false;
}

/** Number of 8-connected ink components. */
export function components(a: ArrayLike<number>, w: number, h: number): number {
  const seen = new Uint8Array(w * h);
  let n = 0;
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!a[i] || seen[i]) continue;
    n++;
    seen[i] = 1;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % w, py = (p - px) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = px + dx, y = py + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const q = y * w + x;
        if (a[q] && !seen[q]) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
  }
  return n;
}

/** Share of all ink that lies inside the rectangle [x0, x1) × [y0, y1). */
export function inkFractionInside(a: ArrayLike<number>, w: number, h: number, x0: number, y0: number, x1: number, y1: number) {
  let inside = 0, all = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!a[y * w + x]) continue;
    all++;
    if (x >= x0 && x < x1 && y >= y0 && y < y1) inside++;
  }
  return all ? inside / all : 0;
}
