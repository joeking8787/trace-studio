/**
 * The page's side of restyling. Uses the worker when the browser can run it (iPadOS 16.4+:
 * module workers with 2D OffscreenCanvas), otherwise does the same work on the page. A worker
 * that fails to start or errors hands its requests to the page.
 */
import { createEngine, handleRequest, type Engine, type EngineIO, type Request, type Response } from './engine';
import { domIO } from './io';
import type { TextaOptions } from '../texta';

export interface RestyleClient {
  /** The picture restyled in texta (felt-tip marker) colours, as a JPEG. */
  texta(photo: Blob, opts: TextaOptions): Promise<Blob>;
}

export interface WorkerLike {
  postMessage(msg: Request): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<Response>) => void) | null;
  onerror: ((e: Event) => void) | null;
}

export function createRestyleClient(opts: { makeWorker?: () => WorkerLike; localIO?: EngineIO } = {}): RestyleClient {
  const pending = new Map<number, { req: Request; resolve: (r: Response) => void }>();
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

  return {
    async texta(photo, o) {
      const req: Request = { type: 'texta', id: nextId++, photo, opts: o };
      let { res, viaWorker } = await send(req);
      // If the worker can't do it (an old browser quirk), the page tries once.
      if (res.type === 'error' && viaWorker) res = (await send({ ...req, id: nextId++ }, true)).res;
      if (res.type === 'texta') return res.blob;
      throw new Error(res.message);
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

let shared: RestyleClient | undefined;

/** The app's one restyle client. */
export function restyleClient(): RestyleClient {
  return (shared ??= createRestyleClient({
    makeWorker: workerSupported()
      ? () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike
      : undefined,
  }));
}
