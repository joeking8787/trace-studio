/**
 * Makes outlines from pictures, keeping the slow steps so slider changes are quick:
 *   per picture:                     prepare (grayscale, picture type)
 *   per picture+type+Smoothness:     evidence (smoothing, edges or colour areas), last 2
 *   per picture+…+Line Darkness:     the clean centrelines (last one)
 * Line style and Lock only restyle the centrelines, which is cheap.
 * Pure code (no DOM), so it runs the same in a worker or on the main thread.
 */
import type { Bytes, Pixels, SketchOptions } from '../sketch';
import { centreline, evidence, lineWidth, prepare, smoothStep, styled, type Evidence, type PictureType, type Prep } from './routes';
import type { Pen } from './vector';

export interface RenderParams extends SketchOptions {
  /** Extra-bold full-ink lines for Lock mode. */
  lock?: boolean;
}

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

interface Entry {
  prep: Prep;
  evidence: Map<string, Evidence>; // oldest first
  last?: { id: string; centre: Uint8Array };
}

const MAX_EVIDENCE = 2;

export function createPipeline(maxPictures = 2) {
  const entries = new Map<string, Entry>(); // oldest first
  const stats = { prepares: 0, evidenceBuilds: 0, centreBuilds: 0 };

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
      const e = get(key);
      const { prep } = e;
      const type = p.type ?? prep.auto;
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
