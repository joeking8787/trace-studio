/**
 * Makes outlines from pictures, keeping the slow steps so slider changes are quick:
 *   per picture:            grayscale
 *   per picture+Smoothness: edge map (blur + Sobel + histogram), last 2 radii
 *   per picture+settings:   the finished mask, for Lock mode
 * Line Darkness and line style changes reuse the edge map and only re-threshold.
 * Pure code (no DOM), so it runs the same in a worker or on the main thread.
 */
import {
  edgeMap, edgesToAlpha, lockAlpha, smoothRadius, toGray,
  type Bytes, type EdgeMap, type Pixels, type SketchOptions,
} from '../sketch';

export interface RenderParams extends SketchOptions {
  /** Extra-bold full-ink lines for Lock mode. */
  lock?: boolean;
}

export interface Mask {
  width: number;
  height: number;
  /** 0 = paper, 255 = full ink. */
  alpha: Bytes;
}

interface Entry {
  width: number;
  height: number;
  gray: Float32Array;
  edges: Map<number, EdgeMap>; // by blur radius, oldest first
  last?: { key: string; alpha: Bytes };
}

const MAX_RADII = 2;

export function createPipeline(maxPictures = 2) {
  const entries = new Map<string, Entry>(); // oldest first
  const stats = { edgeBuilds: 0, grayBuilds: 0 };

  const touch = <K, V>(m: Map<K, V>, k: K, v: V) => {
    m.delete(k);
    m.set(k, v);
  };

  function get(key: string): Entry {
    const e = entries.get(key);
    if (!e) throw new Error(`Picture ${key} is not loaded`);
    touch(entries, key, e);
    return e;
  }

  return {
    stats,
    has: (key: string) => entries.has(key),

    load(key: string, px: Pixels) {
      stats.grayBuilds++;
      touch(entries, key, { width: px.width, height: px.height, gray: toGray(px), edges: new Map() });
      while (entries.size > maxPictures) entries.delete(entries.keys().next().value!);
    },

    render(key: string, p: RenderParams): Mask {
      const e = get(key);
      const { width: w, height: h } = e;
      const id = `${p.darkness}|${smoothRadius(p.smoothness)}|${p.style}`;
      let alpha = e.last?.key === id ? e.last.alpha : undefined;
      if (!alpha) {
        const r = smoothRadius(p.smoothness);
        let edges = e.edges.get(r);
        if (!edges) {
          stats.edgeBuilds++;
          edges = edgeMap(e.gray, w, h, p.smoothness);
          while (e.edges.size >= MAX_RADII) e.edges.delete(e.edges.keys().next().value!);
        }
        touch(e.edges, r, edges);
        alpha = edgesToAlpha(edges, p);
        e.last = { key: id, alpha };
      }
      return { width: w, height: h, alpha: p.lock ? lockAlpha(alpha, w, h) : alpha.slice() };
    },
  };
}

export type Pipeline = ReturnType<typeof createPipeline>;
