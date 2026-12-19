import { useCallback, useEffect, useRef, useState } from 'react';
import type { PictureRecord } from './db';
import { outlineClient } from './outline/client';
import type { Mask } from './outline/pipeline';
import type { ShownSketch } from './export';
import type { SketchOptions } from './sketch';

/** Time after the full-size outline appears, without changes, before it is saved as a PNG. */
const SETTLE_MS = 600;
/** Time after the last slider change before the full-size outline replaces the quick preview. */
const REST_MS = 200;

interface Shown {
  /** The picture this outline belongs to (it is saved to that record even after a switch). */
  recordId: string;
  photo: Blob;
  mask: Mask;
  /** A quick half-size outline shown while a slider moves; files are made from the full size. */
  preview?: boolean;
  params: SketchOptions;
  /** The full-size mask, for files, when a preview is shown. */
  full?: Promise<Mask>;
  png?: Promise<Blob>;
  svg?: Promise<string>;
  saved?: boolean;
}

/**
 * The live outline of a picture on the tracing screen.
 *
 * Shows the picture's stored sketch until the live outline is ready, remakes the outline (in
 * the worker) whenever a setting changes, and returns it as a mask to draw on a canvas: no PNG
 * in between. While a slider moves the outline is a quick half-size preview; the full-size
 * one follows REST_MS after the last change. Once the sliders rest, the PNG and the SVG are made once: the SVG replaces the
 * canvas on screen (crisp at any zoom) and both are handed to `onSave`. While `locked`, also
 * makes the extra-bold Lock version, shown as SVG too. `current()` gives the files of what is
 * on screen now, for Save Outline.
 */
export function useLiveOutline({ record, active, params, locked, onSave }: {
  record: PictureRecord | undefined;
  /** False for stencils and photos shown as they are. */
  active: boolean;
  params: SketchOptions;
  locked: boolean;
  onSave: (recordId: string, sketch: Blob, params: SketchOptions, svg?: string) => void;
}) {
  const client = outlineClient();
  const [mask, setMask] = useState<Mask>();
  const [lockMask, setLockMask] = useState<Mask>();
  // The SVG of a mask, once made (it belongs to that mask only).
  const [vector, setVector] = useState<{ mask: Mask; svg: string }>();
  const [lockVector, setLockVector] = useState<{ mask: Mask; svg: string }>();
  const shown = useRef<Shown>();
  const latest = useRef({ record, onSave });
  latest.current = { record, onSave };

  /** The full-size mask of what is shown (made now if a preview is showing). */
  // Made once per outline, on its own channel, so live renders can't replace it (nor it them).
  const fullOf = (s: Shown): Promise<Mask> => (s.preview
    ? (s.full ??= client.render(s.recordId, s.photo, { ...s.params, files: true }).then((m) => {
      if (!m) throw new Error('Replaced by a newer outline');
      return m;
    }))
    : Promise.resolve(s.mask));
  const pngOf = (s: Shown) => (s.png ??= fullOf(s).then((m) => client.png(m)));
  const svgOf = (s: Shown) => (s.svg ??= fullOf(s).then((m) => client.svg(m)));
  // The settings of the sketch the record holds (as far as this screen knows), per picture.
  const kept = useRef<{ id: string; params?: SketchOptions }>();
  const save = (s: Shown) => {
    if (s.saved) return;
    s.saved = true;
    if (kept.current?.id === s.recordId) kept.current.params = s.params;
    // The SVG is a bonus: if it fails, the PNG is still kept.
    Promise.all([pngOf(s), svgOf(s).catch(() => undefined)])
      .then(([png, svg]) => latest.current.onSave(s.recordId, png, s.params, svg))
      .catch(() => {});
  };

  // Another picture: keep any unsaved outline of the last one, then start afresh.
  const shownId = useRef(record?.id);
  if (shownId.current !== record?.id) {
    shownId.current = record?.id;
    if (shown.current) save(shown.current);
    shown.current = undefined;
    if (mask) setMask(undefined);
    if (lockMask) setLockMask(undefined);
    if (vector) setVector(undefined);
    if (lockVector) setLockVector(undefined);
  }

  // Remake when Line Darkness, Smoothness, the style or the picture type change.
  const { darkness, smoothness, style, type } = params;
  useEffect(() => {
    if (!active || !record) return;
    const first = !shown.current;
    const p: SketchOptions = { darkness, smoothness, style, type };
    // An outline with the settings of the record's sketch is only shown, not saved again. Older
    // records don't know their settings: theirs are taken to be the ones they open with.
    if (kept.current?.id !== record.id) {
      kept.current = { id: record.id, params: record.sketch ? record.sketchParams ?? p : undefined };
    }
    const stored = !!kept.current.params && sameSettings(kept.current.params, p);
    let cancelled = false;
    const show = (preview: boolean) => client.render(record.id, record.photo, { ...p, preview }).then((m) => {
      if (cancelled || !m) return;
      shown.current = { recordId: record.id, photo: record.photo, mask: m, params: p, preview, saved: stored };
      setMask(m);
    }).catch(() => {});
    let rest: ReturnType<typeof setTimeout> | undefined;
    if (first) void show(false);
    else {
      // A slider moved: a quick preview now, the full size once it rests.
      void show(true);
      rest = setTimeout(() => void show(false), REST_MS);
    }
    return () => {
      cancelled = true;
      clearTimeout(rest);
    };
  }, [active, record?.id, darkness, smoothness, style, type]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save once the sliders rest, and on leaving the screen.
  useEffect(() => {
    const s = shown.current;
    if (!s || s.preview) return; // the full size is on its way
    const t = setTimeout(() => {
      save(s);
      svgOf(s).then((svg) => shown.current === s && setVector({ mask: s.mask, svg })).catch(() => {});
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [mask]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    if (shown.current) save(shown.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Extra-bold lines while locked, from the same settings.
  useEffect(() => {
    setLockMask(undefined);
    if (!locked || !active || !record) return;
    let cancelled = false;
    client.render(record.id, record.photo, { darkness, smoothness, style, type, lock: true })
      .then(async (m) => {
        if (cancelled || !m) return;
        setLockMask(m);
        const svg = await client.svg(m);
        if (!cancelled) setLockVector({ mask: m, svg });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locked, active, record?.id, darkness, smoothness, style, type]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = useCallback(async (): Promise<ShownSketch | undefined> => {
    const s = shown.current;
    if (s) return { png: await pngOf(s), svg: await svgOf(s).catch(() => undefined) };
    const rec = latest.current.record;
    return rec?.sketch ? { png: rec.sketch, svg: rec.sketchSvg } : undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shownMask = active ? (locked && lockMask) || mask : undefined;
  const v = shownMask && shownMask === lockMask ? lockVector : vector;
  return { mask: shownMask, svg: v && v.mask === shownMask ? v.svg : undefined, current };
}

function sameSettings(a: SketchOptions, b: SketchOptions) {
  return a.darkness === b.darkness && a.smoothness === b.smoothness && a.style === b.style && a.type === b.type;
}
