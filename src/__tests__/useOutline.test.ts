import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PictureRecord } from '../lib/db';
import type { SketchOptions } from '../lib/sketch';
import { useLiveOutline } from '../lib/useOutline';

// The real client and engine, on the page, with an 800×600 picture (big enough for previews).
vi.mock('../lib/outline/client', async (importOriginal) => {
  const m = await importOriginal<typeof import('../lib/outline/client')>();
  const { photoLike } = await import('./helpers/fixtures');
  const px = photoLike(800, 600);
  const c = m.createOutlineClient({ localIO: { decode: async () => px, encode: async () => new Blob(['png']) } });
  return { ...m, outlineClient: () => c };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base: SketchOptions = { darkness: 72, smoothness: 45, style: 'bold' };
let n = 0;
const record = (withSketch: boolean): PictureRecord => ({
  id: `r${++n}`, name: 'Cat', createdAt: 0, source: 'photos', photo: new Blob(['photo']),
  ...(withSketch ? { sketch: new Blob(['old']), sketchParams: base } : {}),
});

type Live = ReturnType<typeof useLiveOutline>;
let root: Root;
let out: Live;
const onSave = vi.fn();

function Probe({ rec, params }: { rec: PictureRecord; params: SketchOptions }) {
  out = useLiveOutline({ record: rec, active: true, params, locked: false, onSave });
  return null;
}
const show = (rec: PictureRecord, params: SketchOptions) => act(() => root.render(createElement(Probe, { rec, params })));

/** Lets `ms` pass in steps, so React shows each reply (and runs its effects) as it comes. */
async function wait(ms: number) {
  for (let t = 0; t < ms; t += 50) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(Math.min(50, ms - t));
      for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); // let replies arrive
    });
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onSave.mockReset();
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('live outline', () => {
  it('only shows the first outline of a picture whose sketch has the same settings', async () => {
    await show(record(true), base);
    await wait(2000);
    expect(out.mask?.width).toBe(800);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves a change made before the first outline appeared', async () => {
    const rec = record(true);
    await show(rec, base);
    await show(rec, { ...base, darkness: 30 }); // the first outline isn't there yet
    await wait(2000);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][2]).toMatchObject({ darkness: 30 });
  });

  it('saving files while a preview shows leaves the full-size outline on its way', async () => {
    const rec = record(false);
    await show(rec, base);
    await wait(2000);
    onSave.mockReset();
    await show(rec, { ...base, darkness: 40 });
    await wait(100);
    expect(out.mask?.width).toBe(400); // the quick preview
    await wait(100); // the full size is asked for now…
    const files = out.current(); // …and Save Outline opens at the same moment
    await wait(2000);
    expect((await files)?.png).toBeInstanceOf(Blob);
    expect(out.mask?.width).toBe(800);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][2]).toMatchObject({ darkness: 40 });
  });
});
