/**
 * The restyle service: turns a picture into its Texta Colour version. Runs inside the worker,
 * or on the main thread when workers can't be used; only the decode/encode functions differ.
 * Pure apart from those, so it is tested without a browser.
 */
import type { Pixels } from '../pixels';
import { textaStyle, type TextaOptions } from '../texta';

/** Longest side of a Texta Colour picture: sharp on the iPad, made in a second or two. */
export const TEXTA_MAX = 1000;

export interface EngineIO {
  decode(photo: Blob, max: number): Promise<Pixels>;
  /** A full-colour picture as a JPEG. */
  encodeColour(px: Pixels): Promise<Blob>;
}

export type Request = { type: 'texta'; id: number; photo: Blob; opts: TextaOptions };

export type Response =
  | { type: 'texta'; id: number; blob: Blob }
  | { type: 'error'; id: number; message: string };

export function createEngine(io: EngineIO) {
  return {
    /** The picture restyled in texta (felt-tip marker) colours, as a JPEG. */
    async texta(photo: Blob, opts: TextaOptions): Promise<Blob> {
      return io.encodeColour(textaStyle(await io.decode(photo, TEXTA_MAX), opts));
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;

/** Answers one request; `post` sends the reply. */
export async function handleRequest(engine: Engine, req: Request, post: (res: Response) => void) {
  try {
    post({ type: 'texta', id: req.id, blob: await engine.texta(req.photo, req.opts) });
  } catch (e) {
    post({ type: 'error', id: req.id, message: e instanceof Error ? e.message : String(e) });
  }
}
