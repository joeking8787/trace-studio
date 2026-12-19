import { useCallback, useEffect, useRef, useState } from 'react';
import type { PictureRecord } from './db';
import { outlineClient } from './outline/client';
import type { Mask } from './outline/pipeline';
import type { SketchOptions } from './sketch';

/** Time without slider changes after which the outline is saved as a PNG. */
const SETTLE_MS = 600;

interface Shown {
  mask: Mask;
  params: SketchOptions;
  png?: Promise<Blob>;
  saved?: boolean;
}

/**
 * The live outline of a picture on the tracing screen.
 *
 * Shows the picture's stored sketch until a slider moves, then remakes the outline (in the
 * worker) and returns it as a mask to draw on a canvas: no PNG in between. Once the sliders
 * rest, the PNG is made once and handed to `onSave`. While `locked`, also makes the
 * extra-bold Lock version. `current()` gives the PNG of what is on screen now, for Save Outline.
 */
export function useLiveOutline({ record, active, params, locked, onSave }: {
  record: PictureRecord | undefined;
  /** False for stencils and photos shown as they are. */
  active: boolean;
  params: SketchOptions;
  locked: boolean;
  onSave: (recordId: string, sketch: Blob, params: SketchOptions) => void;
}) {
  const client = outlineClient();
  const [mask, setMask] = useState<Mask>();
  const [lockMask, setLockMask] = useState<Mask>();
  const shown = useRef<Shown>();
  const skipFirst = useRef(!!record?.sketch);
  const latest = useRef({ record, onSave });
  latest.current = { record, onSave };

  const pngOf = (s: Shown) => (s.png ??= client.png(s.mask));
  const save = (s: Shown) => {
    const rec = latest.current.record;
    if (s.saved || !rec) return;
    s.saved = true;
    pngOf(s).then((b) => latest.current.onSave(rec.id, b, s.params)).catch(() => {});
  };

  // Remake when Line Darkness, Smoothness or the style change.
  const { darkness, smoothness, style } = params;
  useEffect(() => {
    if (!active || !record) return;
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    let cancelled = false;
    const p = { darkness, smoothness, style };
    client.render(record.id, record.photo, p).then((m) => {
      if (cancelled || !m) return;
      shown.current = { mask: m, params: p };
      setMask(m);
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active, record?.id, darkness, smoothness, style]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save once the sliders rest, and on leaving the screen.
  useEffect(() => {
    const s = shown.current;
    if (!s) return;
    const t = setTimeout(() => save(s), SETTLE_MS);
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
    client.render(record.id, record.photo, { darkness, smoothness, style, lock: true })
      .then((m) => !cancelled && m && setLockMask(m))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locked, active, record?.id, darkness, smoothness, style]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = useCallback(async (): Promise<Blob | undefined> => {
    const s = shown.current;
    return s ? pngOf(s) : latest.current.record?.sketch;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { mask: active ? (locked && lockMask) || mask : undefined, current };
}
