import { useCallback, useEffect, useRef, useState } from 'react';
import type { PictureRecord } from './db';
import { outlineClient } from './outline/client';
import type { Mask } from './outline/pipeline';
import type { ShownSketch } from './export';
import type { SketchOptions } from './sketch';

/** Time without slider changes after which the outline is saved as a PNG. */
const SETTLE_MS = 600;

interface Shown {
  /** The picture this outline belongs to (it is saved to that record even after a switch). */
  recordId: string;
  mask: Mask;
  params: SketchOptions;
  png?: Promise<Blob>;
  svg?: Promise<string>;
  saved?: boolean;
}

/**
 * The live outline of a picture on the tracing screen.
 *
 * Shows the picture's stored sketch until the live outline is ready, remakes the outline (in
 * the worker) whenever a setting changes, and returns it as a mask to draw on a canvas: no PNG
 * in between. Once the sliders rest, the PNG and the SVG are made once: the SVG replaces the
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

  const pngOf = (s: Shown) => (s.png ??= client.png(s.mask));
  const svgOf = (s: Shown) => (s.svg ??= client.svg(s.mask));
  const save = (s: Shown) => {
    if (s.saved) return;
    s.saved = true;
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
    // The first outline of a picture that already has a sketch is only shown, not saved again.
    const stored = !shown.current && !!record.sketch;
    let cancelled = false;
    const p: SketchOptions = { darkness, smoothness, style, type };
    client.render(record.id, record.photo, p).then((m) => {
      if (cancelled || !m) return;
      shown.current = { recordId: record.id, mask: m, params: p, saved: stored };
      setMask(m);
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active, record?.id, darkness, smoothness, style, type]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save once the sliders rest, and on leaving the screen.
  useEffect(() => {
    const s = shown.current;
    if (!s) return;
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
