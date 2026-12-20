/**
 * The page's side of outline making. Uses the worker when the browser can run it
 * (iPadOS 16.4+: module workers with 2D OffscreenCanvas), otherwise does the same work
 * on the page. A worker that fails to start or errors hands its requests to the page.
 */
import { channelOf, createEngine, handleRequest, type Engine, type EngineIO, type Request, type Response } from './engine';
import { domIO } from './io';
import type { Mask, RenderParams } from './pipeline';
import type { TextaOptions } from '../texta';

export interface OutlineClient {
  /** The outline mask, or null if a newer render of the same picture replaced this one. */
  render(key: string, photo: Blob, params: RenderParams): Promise<Mask | null>;
  /** PNG of a mask: black ink on transparent. */
  png(mask: Mask): Promise<Blob>;
  /** SVG document of a mask: smooth black paths on transparent, crisp at any size. */
  svg(mask: Mask): Promise<string>;
  /** The picture restyled in texta (felt-tip marker) colours, as a JPEG. */
  texta(photo: Blob, opts: TextaOptions): Promise<Blob>;
}

export interface WorkerLike {
  postMessage(msg: Request): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<Response>) => void) | null;
  onerror: ((e: Event) => void) | null;
}

export function createOutlineClient(opts: { makeWorker?: () => WorkerLike; localIO?: EngineIO } = {}): OutlineClient {
  const pending = new Map<number, { req: Request; resolve: (r: Response) => void }>();
  const latest = new Map<string, number>();
  let nextId = 1;
  let local: Engine | undefined;
  let worker: WorkerLike | undefined;

  const settle = (res: Response) => {
    const p = pending.get(res.id);
    if (!p) return;
    pending.delete(res.id);
    p.resolve(res);
  };
  const runLocal = (req: Request) => {
    local ??= createEngine(opts.localIO ?? domIO);
    void handleRequest(local, req, settle);
  };
  const fallBack = () => {
    worker?.terminate();
    worker = undefined;
    for (const p of pending.values()) runLocal(p.req);
  };

  if (opts.makeWorker) {
    try {
      worker = opts.makeWorker();
      worker.onmessage = (e) => settle(e.data);
      worker.onerror = (e) => {
        e.preventDefault();
        fallBack();
      };
    } catch {
      worker = undefined;
    }
  }

  const send = (req: Request, forceLocal = false) =>
    new Promise<{ res: Response; viaWorker: boolean }>((resolve) => {
      const viaWorker = !!worker && !forceLocal;
      pending.set(req.id, { req, resolve: (res) => resolve({ res, viaWorker }) });
      if (viaWorker) worker!.postMessage(req);
      else runLocal(req);
    });

  /** Sends a request; if the worker can't do it (an old browser quirk), the page tries once. */
  const ask = async (req: Request) => {
    const { res, viaWorker } = await send(req);
    if (res.type === 'error' && viaWorker) return (await send(req, true)).res;
    return res;
  };

  return {
    async render(key, photo, params) {
      const id = nextId++;
      const ch = channelOf(key, params);
      if (ch !== undefined) {
        const prev = latest.get(ch);
        latest.set(ch, id);
        if (prev !== undefined) settle({ type: 'skipped', id: prev });
      }
      const res = await ask({ type: 'render', id, key, photo, params });
      if (res.type === 'mask') return res.mask;
      if (res.type === 'skipped') return null;
      throw new Error(res.type === 'error' ? res.message : 'Unexpected reply');
    },
    async png(mask) {
      const res = await ask({ type: 'png', id: nextId++, mask });
      if (res.type === 'png') return res.blob;
      throw new Error(res.type === 'error' ? res.message : 'Unexpected reply');
    },
    async svg(mask) {
      const res = await ask({ type: 'svg', id: nextId++, mask });
      if (res.type === 'svg') return res.svg;
      throw new Error(res.type === 'error' ? res.message : 'Unexpected reply');
    },
    async texta(photo, opts) {
      const res = await ask({ type: 'texta', id: nextId++, photo, opts });
      if (res.type === 'texta') return res.blob;
      throw new Error(res.type === 'error' ? res.message : 'Unexpected reply');
    },
  };
}

function workerSupported() {
  try {
    return typeof Worker !== 'undefined' && typeof createImageBitmap === 'function'
      && typeof OffscreenCanvas !== 'undefined' && !!new OffscreenCanvas(1, 1).getContext('2d');
  } catch {
    return false;
  }
}

let shared: OutlineClient | undefined;

/** The app's one outline client. */
export function outlineClient(): OutlineClient {
  return (shared ??= createOutlineClient({
    makeWorker: workerSupported()
      ? () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike
      : undefined,
  }));
}
