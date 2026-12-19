/**
 * The outline service: decodes a picture once, then answers render and PNG requests.
 * Runs inside the worker, or on the main thread when workers can't be used; only the
 * decode/encode functions differ. Pure apart from those, so it is tested without a browser.
 */
import { createPipeline, type Mask, type RenderParams } from './pipeline';
import type { Pixels } from '../sketch';

/** Longest side used when making a sketch: fast on an iPad, still crisp. */
export const SKETCH_MAX = 1000;

export interface EngineIO {
  decode(photo: Blob, max: number): Promise<Pixels>;
  encode(mask: Mask): Promise<Blob>;
}

export type Request =
  | { type: 'render'; id: number; key: string; photo: Blob; params: RenderParams }
  | { type: 'png'; id: number; mask: Mask };

export type Response =
  | { type: 'mask'; id: number; mask: Mask }
  | { type: 'png'; id: number; blob: Blob }
  | { type: 'skipped'; id: number }
  | { type: 'error'; id: number; message: string };

/** Lets messages that are already waiting arrive, so only the newest render runs. */
const yieldTask = () => new Promise<void>((r) => setTimeout(r, 0));

/** Requests for the same picture and kind (normal or Lock) replace each other. */
export const channelOf = (key: string, p: RenderParams) => (p.lock ? `${key}|lock` : key);

export function createEngine(io: EngineIO) {
  const pipe = createPipeline();
  const latest = new Map<string, number>();
  const loading = new Map<string, Promise<void>>();

  async function ensure(key: string, photo: Blob) {
    while (!pipe.has(key)) {
      let p = loading.get(key);
      if (!p) {
        p = io.decode(photo, SKETCH_MAX).then((px) => pipe.load(key, px));
        loading.set(key, p);
        p.finally(() => loading.delete(key)).catch(() => {});
      }
      await p;
    }
  }

  return {
    pipeline: pipe,

    /** The mask, or null if a newer request for the same channel came in meanwhile. */
    async render(id: number, key: string, photo: Blob, params: RenderParams): Promise<Mask | null> {
      const ch = channelOf(key, params);
      latest.set(ch, id);
      await yieldTask();
      if (latest.get(ch) !== id) return null;
      await ensure(key, photo);
      if (latest.get(ch) !== id) return null;
      // Another picture may have pushed this one out of the cache while decoding.
      if (!pipe.has(key)) await ensure(key, photo);
      return pipe.render(key, params);
    },

    png: (mask: Mask) => io.encode(mask),
  };
}

export type Engine = ReturnType<typeof createEngine>;

/** Answers one request; `post` sends the reply, transferring mask buffers. */
export async function handleRequest(engine: Engine, req: Request, post: (res: Response, transfer?: Transferable[]) => void) {
  try {
    if (req.type === 'render') {
      const mask = await engine.render(req.id, req.key, req.photo, req.params);
      if (!mask) post({ type: 'skipped', id: req.id });
      else post({ type: 'mask', id: req.id, mask }, [mask.alpha.buffer]);
    } else {
      post({ type: 'png', id: req.id, blob: await engine.png(req.mask) });
    }
  } catch (e) {
    post({ type: 'error', id: req.id, message: e instanceof Error ? e.message : String(e) });
  }
}
