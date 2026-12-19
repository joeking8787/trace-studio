import { describe, expect, it, vi } from 'vitest';
import { createOutlineClient, type WorkerLike } from '../lib/outline/client';
import { createEngine, handleRequest, type EngineIO, type Request } from '../lib/outline/engine';
import { outline } from '../lib/outline/routes';
import { noiseSquareInFrame } from './helpers/fixtures';

const px = noiseSquareInFrame();
const photo = new Blob(['photo']);
const opts = { darkness: 72, smoothness: 45, style: 'bold' as const };
const io = (tag = 'png'): EngineIO => ({ decode: async () => px, encode: async () => new Blob([tag]) });

/** A stand-in worker that runs the real engine in-process. */
class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  sent: Request[] = [];
  terminated = false;
  engine = createEngine(this.ioImpl);
  constructor(private ioImpl: EngineIO) {}
  postMessage(req: Request) {
    this.sent.push(req);
    void handleRequest(this.engine, req, (res) => this.onmessage?.({ data: res } as MessageEvent));
  }
  terminate() {
    this.terminated = true;
  }
}

describe('outline client', () => {
  it('renders through the worker', async () => {
    const w = new FakeWorker(io());
    const c = createOutlineClient({ makeWorker: () => w, localIO: io('local') });
    expect((await c.render('a', photo, opts))!.alpha).toEqual(outline(px, opts).alpha);
    expect(w.sent).toHaveLength(1);
    expect(await (await c.png({ width: 1, height: 1, alpha: new Uint8ClampedArray(1), type: 'line' })).text()).toBe('png');
    expect(await c.svg({ width: 2, height: 2, alpha: new Uint8ClampedArray(4), type: 'line' })).toContain('viewBox="0 0 2 2"');
    expect(w.sent).toHaveLength(3);
  });

  it('works on the page when there is no worker', async () => {
    const c = createOutlineClient({ localIO: io('local') });
    expect((await c.render('a', photo, opts))!.alpha).toEqual(outline(px, opts).alpha);
    expect(await (await c.png({ width: 1, height: 1, alpha: new Uint8ClampedArray(1), type: 'line' })).text()).toBe('local');
  });

  it('a newer render of the same picture replaces an older one at once', async () => {
    const c = createOutlineClient({ localIO: io() });
    const first = c.render('a', photo, { ...opts, darkness: 10 });
    const second = c.render('a', photo, { ...opts, darkness: 90 });
    expect(await first).toBeNull();
    expect(await second).not.toBeNull();
  });

  it('a render for files is never replaced, and replaces nothing', async () => {
    const c = createOutlineClient({ localIO: io() });
    const live = c.render('a', photo, opts);
    const files = c.render('a', photo, { ...opts, files: true });
    const newer = c.render('a', photo, { ...opts, darkness: 90 });
    expect(await live).toBeNull();
    expect(await files).not.toBeNull();
    expect(await newer).not.toBeNull();
  });

  it('hands waiting requests to the page if the worker breaks', async () => {
    const w = new FakeWorker(io());
    w.postMessage = vi.fn(); // never answers
    const c = createOutlineClient({ makeWorker: () => w, localIO: io() });
    const r = c.render('a', photo, opts);
    w.onerror!({ preventDefault() {} } as Event);
    expect((await r)!.alpha).toEqual(outline(px, opts).alpha);
    expect(w.terminated).toBe(true);
  });

  it('retries on the page when the worker reports an error', async () => {
    const w = new FakeWorker({ decode: async () => { throw new Error('no 2D canvas'); }, encode: async () => new Blob() });
    const c = createOutlineClient({ makeWorker: () => w, localIO: io() });
    expect(await c.render('a', photo, opts)).not.toBeNull();
  });

  it('uses the page when the worker cannot start', async () => {
    const c = createOutlineClient({ makeWorker: () => { throw new Error('blocked'); }, localIO: io() });
    expect(await c.render('a', photo, opts)).not.toBeNull();
  });
});
