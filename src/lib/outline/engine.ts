/**
 * The outline service: decodes a picture once, then answers render, PNG and SVG requests.
 * Runs inside the worker, or on the main thread when workers can't be used; only the
 * decode/encode functions differ. Pure apart from those, so it is tested without a browser.
 */
import { createPipeline, type Mask, type RenderParams } from './pipeline';
import type { Pixels } from '../sketch';
import { centreToSvg, maskToSvg } from './vector';
import { textaStyle, type TextaOptions } from '../texta';

/** Longest side used when making a sketch: fast on an iPad, still crisp. */
export const SKETCH_MAX = 1000;

/** Longest side of a Texta Colour picture: as sharp as a sketch, made in a second or two. */
export const TEXTA_MAX = 1000;

export interface EngineIO {
  decode(photo: Blob, max: number): Promise<Pixels>;
  encode(mask: Mask): Promise<Blob>;
  /** A full-colour picture as a JPEG. Needed only for Texta Colour. */
  encodeColour?(px: Pixels): Promise<Blob>;
}

export type Request =
  | { type: 'render'; id: number; key: string; photo: Blob; params: RenderParams }
  | { type: 'png'; id: number; mask: Mask }
  | { type: 'svg'; id: number; mask: Mask }
  | { type: 'texta'; id: number; photo: Blob; opts: TextaOptions };

export type Response =
  | { type: 'mask'; id: number; mask: Mask }
  | { type: 'png'; id: number; blob: Blob }
  | { type: 'svg'; id: number; svg: string }
  | { type: 'texta'; id: number; blob: Blob }
  | { type: 'skipped'; id: number }
  | { type: 'error'; id: number; message: string };

/** Lets messages that are already waiting arrive, so only the newest render runs. */
const yieldTask = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Requests for the same picture and kind (normal or Lock) replace each other. Renders for
 * saving files have no channel: they always run, and replace nothing.
 */
export const channelOf = (key: string, p: RenderParams): string | undefined =>
  (p.files ? undefined : p.lock ? `${key}|lock` : key);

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
      const replaced = () => ch !== undefined && latest.get(ch) !== id;
      if (ch !== undefined) latest.set(ch, id);
      await yieldTask();
      if (replaced()) return null;
      await ensure(key, photo);
      if (replaced()) return null;
      // Another picture may have pushed this one out of the cache while decoding.
      if (!pipe.has(key)) await ensure(key, photo);
      const mask = pipe.render(key, params);
      // Get the quick preview ready while nothing else is asked, so a first drag is quick too.
      if (ch !== undefined && !params.preview && !params.lock) {
        setTimeout(() => {
          if (!replaced() && pipe.has(key)) pipe.render(key, { ...params, preview: true });
        }, 0);
      }
      return mask;
    },

    png: (mask: Mask) => io.encode(mask),

    /** The picture restyled in texta (felt-tip marker) colours, as a JPEG. */
    async texta(photo: Blob, opts: TextaOptions): Promise<Blob> {
      if (!io.encodeColour) throw new Error('Texta Colour is not available here');
      return io.encodeColour(textaStyle(await io.decode(photo, TEXTA_MAX), opts));
    },

    /** Smooth vector version of a mask, crisp at any size. */
    svg: (mask: Mask) => (mask.lines
      ? centreToSvg(mask.lines.centre, mask.width, mask.height, mask.lines.pen)
      : maskToSvg(mask.alpha, mask.width, mask.height)),
  };
}

export type Engine = ReturnType<typeof createEngine>;

/** Answers one request; `post` sends the reply, transferring mask buffers. */
export async function handleRequest(engine: Engine, req: Request, post: (res: Response, transfer?: Transferable[]) => void) {
  try {
    if (req.type === 'render') {
      const mask = await engine.render(req.id, req.key, req.photo, req.params);
      if (!mask) post({ type: 'skipped', id: req.id });
      else post({ type: 'mask', id: req.id, mask }, mask.lines ? [mask.alpha.buffer, mask.lines.centre.buffer] : [mask.alpha.buffer]);
    } else if (req.type === 'texta') {
      post({ type: 'texta', id: req.id, blob: await engine.texta(req.photo, req.opts) });
    } else if (req.type === 'png') {
      post({ type: 'png', id: req.id, blob: await engine.png(req.mask) });
    } else {
      post({ type: 'svg', id: req.id, svg: engine.svg(req.mask) });
    }
  } catch (e) {
    post({ type: 'error', id: req.id, message: e instanceof Error ? e.message : String(e) });
  }
}
