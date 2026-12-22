/**
 * Trace Studio picture relay (Cloudflare Worker, free tier).
 *
 * Keeps the Gemini API key out of the app, repeats the kid-safety word check, wraps
 * Evelyn's words in fixed colouring-page instructions, and returns only a picture.
 * Setup steps are in worker/README.md.
 *
 *   POST /draw  { "words": "a bunny riding a bike" }
 *     200 image/png (or image/jpeg)  the drawing
 *     400 { error: "blocked" }       empty, too long or a word on the safety list
 *     403 { error: "origin" }        not from the app's address
 *     422 { error: "refused" }       Gemini wouldn't draw it, or sent no picture
 *     429 { error: "limit" }         today's limit is used up
 *     502 { error: "failed" }        Gemini error
 */
import { buildPrompt } from '../src/lib/make/prompt';
import { cleanWords, isBlocked, MAX_WORDS } from '../src/lib/make/safety';

/** A Workers KV namespace, as much of it as the relay uses. */
interface Counts {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

export interface Env {
  GEMINI_KEY: string;
  /** The app's origin, e.g. https://joeking8787.github.io */
  ALLOWED_ORIGIN: string;
  /** The Gemini image model, e.g. gemini-3.1-flash-image */
  GEMINI_MODEL?: string;
  /** Pictures per day for everyone together (only enforced when COUNTS is bound). */
  DAILY_LIMIT?: string;
  COUNTS?: Counts;
}

export const DEFAULT_MODEL = 'gemini-3.1-flash-image';
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const SAFETY = ['HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_DANGEROUS_CONTENT']
  .map((category) => ({ category, threshold: 'BLOCK_LOW_AND_ABOVE' }));

function cors(env: Env, extra: HeadersInit = {}): Headers {
  const h = new Headers(extra);
  h.set('Access-Control-Allow-Origin', env.ALLOWED_ORIGIN || '*');
  h.set('Vary', 'Origin');
  return h;
}
const fail = (env: Env, error: string, status: number) =>
  new Response(JSON.stringify({ error }), { status, headers: cors(env, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }) });

/** The Gemini request body for her words. */
export function geminiRequest(words: string) {
  return {
    contents: [{ role: 'user', parts: [{ text: buildPrompt(words) }] }],
    generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '1:1' } },
    safetySettings: SAFETY,
  };
}

interface GeminiPart { inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } }
interface GeminiResponse { candidates?: { content?: { parts?: GeminiPart[] } }[] }

/** The first picture in a Gemini response, or null. */
export function pictureFrom(body: GeminiResponse): { type: string; bytes: Uint8Array<ArrayBuffer> } | null {
  for (const c of body.candidates ?? []) {
    for (const p of c.content?.parts ?? []) {
      const data = p.inlineData?.data ?? p.inline_data?.data;
      const type = p.inlineData?.mimeType ?? p.inline_data?.mime_type ?? '';
      if (data && type.startsWith('image/')) {
        const bin = atob(data);
        const bytes = new Uint8Array(new ArrayBuffer(bin.length));
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return { type, bytes };
      }
    }
  }
  return null;
}

const day = () => new Date().toISOString().slice(0, 10);

export async function draw(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get('Origin') ?? '';
  if (env.ALLOWED_ORIGIN && origin !== env.ALLOWED_ORIGIN) return fail(env, 'origin', 403);

  let raw = '';
  try {
    raw = String(((await request.json()) as { words?: unknown }).words ?? '');
  } catch {
    return fail(env, 'blocked', 400);
  }
  const words = cleanWords(raw);
  if (!words || raw.length > MAX_WORDS * 2 || isBlocked(words)) return fail(env, 'blocked', 400);

  const limit = Number(env.DAILY_LIMIT ?? '40');
  const key = `made:${day()}`;
  if (env.COUNTS) {
    const used = Number((await env.COUNTS.get(key)) ?? '0');
    if (used >= limit) return fail(env, 'limit', 429);
  }

  const model = env.GEMINI_MODEL || DEFAULT_MODEL;
  const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
    body: JSON.stringify(geminiRequest(words)),
  });
  // A safety block comes back as 200 with no picture (handled below); errors are setup or Google trouble.
  if (!res.ok) return fail(env, 'failed', 502);
  const pic = pictureFrom((await res.json()) as GeminiResponse);
  if (!pic) return fail(env, 'refused', 422);

  if (env.COUNTS) {
    const used = Number((await env.COUNTS.get(key)) ?? '0');
    await env.COUNTS.put(key, String(used + 1), { expirationTtl: 60 * 60 * 48 });
  }
  return new Response(pic.bytes, { headers: cors(env, { 'Content-Type': pic.type, 'Cache-Control': 'no-store' }) });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: cors(env, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' }) });
    }
    const url = new URL(request.url);
    if (url.pathname !== '/draw') return fail(env, 'not found', 404);
    if (request.method !== 'POST') return fail(env, 'method', 405);
    try {
      return await draw(request, env);
    } catch {
      return fail(env, 'failed', 502);
    }
  },
};
