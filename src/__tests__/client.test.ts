import { describe, expect, it, vi } from 'vitest';
import { createRestyleClient, type WorkerLike } from '../lib/restyle/client';
import { createEngine, handleRequest, type EngineIO, type Request } from '../lib/restyle/engine';
import { photoLike } from './helpers/fixtures';

const px = photoLike(40, 30);
const photo = new Blob(['photo']);
const opts = { darkness: 60, smoothness: 55 };
const io = (tag = 'jpeg'): EngineIO => ({ decode: async () => px, encodeColour: async () => new Blob([tag]) });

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

describe('restyle client', () => {
  it('makes texta colourings through the worker', async () => {
    const w = new FakeWorker(io('worker'));
    const c = createRestyleClient({ makeWorker: () => w, localIO: io('local') });
    expect(await (await c.texta(photo, opts)).text()).toBe('worker');
    expect(w.sent).toHaveLength(1);
  });

  it('works on the page when there is no worker', async () => {
    const c = createRestyleClient({ localIO: io('local') });
    expect(await (await c.texta(photo, opts)).text()).toBe('local');
  });

  it('hands waiting requests to the page if the worker breaks', async () => {
    const w = new FakeWorker(io('worker'));
    w.postMessage = vi.fn(); // never answers
    const c = createRestyleClient({ makeWorker: () => w, localIO: io('local') });
    const r = c.texta(photo, opts);
    w.onerror!({ preventDefault() {} } as Event);
    expect(await (await r).text()).toBe('local');
    expect(w.terminated).toBe(true);
  });

  it('retries on the page when the worker reports an error', async () => {
    const w = new FakeWorker({ decode: async () => { throw new Error('no 2D canvas'); }, encodeColour: async () => new Blob() });
    const c = createRestyleClient({ makeWorker: () => w, localIO: io('local') });
    expect(await (await c.texta(photo, opts)).text()).toBe('local');
  });

  it('uses the page when the worker cannot start', async () => {
    const c = createRestyleClient({ makeWorker: () => { throw new Error('blocked'); }, localIO: io('local') });
    expect(await (await c.texta(photo, opts)).text()).toBe('local');
  });

  it('passes on an error the page cannot get past', async () => {
    const c = createRestyleClient({ localIO: { decode: async () => { throw new Error('Could not open that picture'); }, encodeColour: async () => new Blob() } });
    await expect(c.texta(photo, opts)).rejects.toThrow('Could not open that picture');
  });
});
