/**
 * Makes outlines from pictures, keeping the slow steps so slider changes are quick:
 *   per picture:                     prepare (grayscale, picture type)
 *   per picture+type+Smoothness:     evidence (smoothing, edges or colour areas), last 2
 *   per picture+…+Line Darkness:     the clean centrelines (last one)
 * Line style and Lock only restyle the centrelines, which is cheap.
 * A `preview` render (while a slider moves) uses a half-size copy of the picture with its own
 * caches: about 4× fewer pixels, so it keeps up with the slider. The full-size outline is
 * made once the slider rests.
 * Pure code (no DOM), so it runs the same in a worker or on the main thread.
 */
import type { Bytes, Pixels, SketchOptions } from '../sketch';
import { centreline, evidence, lineWidth, prepare, smoothStep, styled, type Evidence, type PictureType, type Prep } from './routes';
import type { Pen } from './vector';

export interface RenderParams extends SketchOptions {
  /** Extra-bold full-ink lines for Lock mode. */
  lock?: boolean;
  /** Quick half-size outline while a slider moves (pictures over PREVIEW_MIN px). */
  preview?: boolean;
  /** A full-size outline for saving files: never replaced by a newer render, nor replacing one. */
  files?: boolean;
}

/** Pictures smaller than this (long side) get no half-size preview: it would lose detail. */
export const PREVIEW_MIN = 600;

export interface Mask {
  width: number;
  height: number;
  /** 0 = paper, 255 = full ink. */
  alpha: Bytes;
  /** How the picture was read (the guess, unless the settings chose one). */
  type: PictureType;
  /** The one-pixel centreline (non-zero = line) and the pen it is drawn with, for the SVG. */
  lines?: { centre: Uint8Array; pen: Pen };
}

/** One size of a picture and its caches. */
interface Level {
  prep: Prep;
  evidence: Map<string, Evidence>; // oldest first
  last?: { id: string; centre: Uint8Array };
}

interface Entry extends Level {
  /** The half-size copy for previews, made on first use. */
  preview?: Level;
}

/** Half-size copy of a picture: each pixel averages a 2×2 block, weighted by how opaque it is. */
export function halve(px: Pixels): Pixels {
  const w = px.width >> 1, h = px.height >> 1, W = px.width, src = px.data;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (const o of [(2 * y * W + 2 * x) * 4, (2 * y * W + 2 * x + 1) * 4, ((2 * y + 1) * W + 2 * x) * 4, ((2 * y + 1) * W + 2 * x + 1) * 4]) {
        const al = src[o + 3];
        r += src[o] * al;
        g += src[o + 1] * al;
        b += src[o + 2] * al;
        a += al;
      }
      const i = (y * w + x) * 4;
      if (a) {
        data[i] = r / a;
        data[i + 1] = g / a;
        data[i + 2] = b / a;
      }
      data[i + 3] = a / 4;
    }
  }
  return { width: w, height: h, data };
}

const MAX_EVIDENCE = 2;

export function createPipeline(maxPictures = 2) {
  const entries = new Map<string, Entry>(); // oldest first
  const stats = { prepares: 0, previews: 0, evidenceBuilds: 0, centreBuilds: 0 };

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
      stats.prepares++;
      touch(entries, key, { prep: prepare(px), evidence: new Map() });
      while (entries.size > maxPictures) entries.delete(entries.keys().next().value!);
    },

    /** The type the classifier picked for a loaded picture. */
    autoType: (key: string) => get(key).prep.auto,

    render(key: string, p: RenderParams): Mask {
      const entry = get(key);
      let e: Level = entry;
      if (p.preview && !p.lock && Math.max(entry.prep.width, entry.prep.height) >= PREVIEW_MIN) {
        if (!entry.preview) {
          stats.previews++;
          // Same picture type as the full size, so the preview reads it the same way.
          entry.preview = { prep: { ...prepare(halve(entry.prep.px)), auto: entry.prep.auto }, evidence: new Map() };
        }
        e = entry.preview;
      }
      const { prep } = e;
      const type = p.type ?? entry.prep.auto;
      const s = smoothStep(p.smoothness);
      const evKey = `${type}|${s}`;
      const id = `${evKey}|${p.darkness}`;
      let centre = e.last?.id === id ? e.last.centre : undefined;
      if (!centre) {
        let ev = e.evidence.get(evKey);
        if (!ev) {
          stats.evidenceBuilds++;
          ev = evidence(prep, type, s);
          while (e.evidence.size >= MAX_EVIDENCE) e.evidence.delete(e.evidence.keys().next().value!);
        }
        touch(e.evidence, evKey, ev);
        stats.centreBuilds++;
        centre = centreline(prep, ev, Math.min(1, Math.max(0, p.darkness / 100)), s);
        e.last = { id, centre };
      }
      const pen = { width: lineWidth(prep, p.style, p.lock), ink: p.style === 'soft' && !p.lock ? 190 : 255 };
      return {
        width: prep.width, height: prep.height, alpha: styled(prep, centre, p.style, p.lock), type,
        lines: { centre: centre.slice(), pen }, // a copy: the cached one stays here
      };
    },
  };
}

export type Pipeline = ReturnType<typeof createPipeline>;
