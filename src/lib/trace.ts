/** What is on the tracing screen, and how it is placed. */

import type { SketchOptions } from './sketch';

export type Subject =
  | { kind: 'stencil'; id: string }
  | { kind: 'sketch'; recordId: string }
  | { kind: 'photo'; recordId: string }
  | { kind: 'texta'; recordId: string };

export interface Placement {
  /** Offset of the centre from the middle of the screen, in px. */
  x: number;
  y: number;
  scale: number;
  /** Degrees. */
  rotate: number;
  flip: boolean;
}

export interface TraceState {
  subject: Subject;
  place: Placement;
  darkness: number;
  smoothness: number;
  fade: number;
}

export const HOME: Placement = { x: 0, y: 0, scale: 1, rotate: 0, flip: false };

/** `saved` is the picture's stored sketch settings, so its sliders match its sketch. */
export function newTrace(subject: Subject, saved?: SketchOptions): TraceState {
  // A texta colouring is shown bright (its colours are the point); a photo starts a little faded.
  return { subject, place: { ...HOME }, darkness: saved?.darkness ?? 72, smoothness: saved?.smoothness ?? 45,
    fade: subject.kind === 'texta' ? 0 : 30 };
}

export function sameSubject(a: Subject | undefined, b: Subject | undefined) {
  if (!a || !b || a.kind !== b.kind) return false;
  return a.kind === 'stencil' ? a.id === (b as typeof a).id : a.recordId === (b as typeof a).recordId;
}

const KEY = 'trace.current';

export function loadTrace(): TraceState | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as TraceState) : null;
  } catch {
    return null;
  }
}

export function storeTrace(t: TraceState | null) {
  if (t) localStorage.setItem(KEY, JSON.stringify(t));
  else localStorage.removeItem(KEY);
}

export const clampScale = (s: number) => Math.min(6, Math.max(0.2, s));

/** Size slider (0–100) ↔ scale. 60 means "fits the page" (scale 1). */
export const sizeToScale = (v: number) => clampScale(2 ** ((v - 60) / 30));
export const scaleToSize = (s: number) => Math.round(Math.min(100, Math.max(0, 60 + 30 * Math.log2(s))));

/** Stencil stroke width from Line Darkness; Lock mode makes it extra bold. */
export const stencilStroke = (darkness: number, locked = false) => (1.4 + (darkness / 100) * 2) * (locked ? 1.6 : 1);

export const darknessWord = (v: number) => (v < 30 ? 'light' : v < 60 ? 'medium' : v < 88 ? 'dark!' : 'extra dark!');
export const smoothWord = (v: number) => (v < 30 ? 'lots of detail' : v < 65 ? 'just right' : 'extra smooth');
export const fadeWord = (v: number) => (v < 8 ? 'none' : v < 45 ? 'a little' : v < 75 ? 'lots' : 'very faded');
export const sizeWord = (s: number) => (s < 0.88 ? 'smaller' : s > 1.14 ? 'bigger' : 'fits the page');
