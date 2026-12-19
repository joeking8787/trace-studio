import { describe, expect, it, vi } from 'vitest';
import { createEngine, handleRequest, type EngineIO, type Response } from '../lib/outline/engine';
import { outline } from '../lib/outline/routes';
import { noiseSquareInFrame, photoLike } from './helpers/fixtures';

const px = noiseSquareInFrame();
const photo = new Blob(['photo']);
const fakeIO = (): EngineIO & { decodes: number } => {
  const io = {
    decodes: 0,
    decode: vi.fn(async () => {
      io.decodes++;
      return px;
    }),
    encode: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
  };
  return io;
};
const opts = { darkness: 72, smoothness: 45, style: 'bold' as const };

describe('outline engine', () => {
  it('renders the outline, decoding each picture once', async () => {
    const io = fakeIO();
    const e = createEngine(io);
    expect((await e.render(1, 'a', photo, opts))!.alpha).toEqual(outline(px, opts).alpha);
    await e.render(2, 'a', photo, { ...opts, darkness: 10 });
    expect(io.decodes).toBe(1);
  });

  it('gets the quick preview ready after a full outline, while idle', async () => {
    const big = photoLike(800, 600);
    const e = createEngine({ decode: async () => big, encode: async () => new Blob() });
    await e.render(1, 'a', photo, opts);
    expect(e.pipeline.stats.previews).toBe(0);
    await new Promise((r) => setTimeout(r, 10));
    expect(e.pipeline.stats.previews).toBe(1);
    // The first preview request then reuses it.
    const builds = e.pipeline.stats.evidenceBuilds;
    expect((await e.render(2, 'a', photo, { ...opts, darkness: 40, preview: true }))!.width).toBe(400);
    expect(e.pipeline.stats.evidenceBuilds).toBe(builds);
  });

  it('decodes once when two requests for a new picture come together', async () => {
    const io = fakeIO();
    const e = createEngine(io);
    await Promise.all([e.render(1, 'a', photo, opts), e.render(2, 'a', photo, { ...opts, lock: true })]);
    expect(io.decodes).toBe(1);
  });

  it('skips a render once a newer one for the same picture is waiting', async () => {
    const e = createEngine(fakeIO());
    const [first, second] = await Promise.all([
      e.render(1, 'a', photo, { ...opts, darkness: 10 }),
      e.render(2, 'a', photo, { ...opts, darkness: 90 }),
    ]);
    expect(first).toBeNull();
    expect(second!.alpha).toEqual(outline(px, { ...opts, darkness: 90 }).alpha);
  });

  it('a render for files neither replaces another nor is replaced', async () => {
    const e = createEngine(fakeIO());
    const [live, files, newer] = await Promise.all([
      e.render(1, 'a', photo, opts),
      e.render(2, 'a', photo, { ...opts, files: true }),
      e.render(3, 'a', photo, { ...opts, darkness: 90 }),
    ]);
    expect(live).toBeNull(); // replaced by the newer live render only
    expect(files!.alpha).toEqual(outline(px, opts).alpha);
    expect(newer).not.toBeNull();
  });

  it('a Lock render does not replace a normal one', async () => {
    const e = createEngine(fakeIO());
    const [normal, lock] = await Promise.all([e.render(1, 'a', photo, opts), e.render(2, 'a', photo, { ...opts, lock: true })]);
    expect(normal).not.toBeNull();
    expect(lock).not.toBeNull();
  });

  it('answers requests as worker messages, transferring the mask', async () => {
    const e = createEngine(fakeIO());
    const out: [Response, Transferable[] | undefined][] = [];
    await handleRequest(e, { type: 'render', id: 7, key: 'a', photo, params: opts }, (r, t) => out.push([r, t]));
    const [res, transfer] = out[0];
    expect(res.type).toBe('mask');
    if (res.type === 'mask') expect(transfer).toEqual([res.mask.alpha.buffer, res.mask.lines!.centre.buffer]);

    await handleRequest(e, { type: 'png', id: 8, mask: { width: 1, height: 1, alpha: new Uint8ClampedArray(1), type: 'line' } }, (r) => out.push([r, undefined]));
    expect(out[1][0]).toMatchObject({ type: 'png', id: 8 });

    const mask = { width: 4, height: 4, alpha: new Uint8ClampedArray(16).fill(255), type: 'line' as const };
    await handleRequest(e, { type: 'svg', id: 9, mask }, (r) => out.push([r, undefined]));
    expect(out[2][0]).toMatchObject({ type: 'svg', id: 9 });
    if (out[2][0].type === 'svg') expect(out[2][0].svg).toMatch(/^<svg [^>]*viewBox="0 0 4 4"/);
  });

  it('reports a picture that cannot be opened', async () => {
    const e = createEngine({ decode: async () => { throw new Error('Could not open that picture'); }, encode: async () => new Blob() });
    const out: Response[] = [];
    await handleRequest(e, { type: 'render', id: 1, key: 'a', photo, params: opts }, (r) => out.push(r));
    expect(out).toEqual([{ type: 'error', id: 1, message: 'Could not open that picture' }]);
  });
});
