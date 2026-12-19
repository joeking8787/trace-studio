/**
 * Trace Studio search proxy (Cloudflare Worker, free tier).
 *
 * Keeps the Pixabay API key out of the app, repeats the kid-safety checks so
 * they can't be skipped, and caches each search for 24 hours (Pixabay asks for
 * that). Setup steps are in worker/README.md.
 *
 *   GET /search?q=cat&kind=photos|clipart  → { results: [{ id, title, thumb, full, credit }] }
 *   GET /image?url=https://pixabay.com/... → the picture, with CORS, for saving in the app
 */
import { cleanQuery, isBlocked } from '../src/lib/search/safety';

export interface Env {
  PIXABAY_KEY: string;
  /** The app's origin, e.g. https://joeking8787.github.io */
  ALLOWED_ORIGIN: string;
}

interface PixabayHit { id: number; tags: string; previewURL: string; webformatURL: string; user: string }

const DAY = 60 * 60 * 24;
const IMAGE_HOSTS = ['pixabay.com', 'cdn.pixabay.com'];

function cors(env: Env, extra: HeadersInit = {}): Headers {
  const h = new Headers(extra);
  h.set('Access-Control-Allow-Origin', env.ALLOWED_ORIGIN || '*');
  h.set('Vary', 'Origin');
  return h;
}
const json = (env: Env, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors(env, { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${DAY}` }) });

export async function search(url: URL, env: Env): Promise<Response> {
  const q = cleanQuery(url.searchParams.get('q') ?? '');
  const kind = url.searchParams.get('kind') === 'clipart' ? 'clipart' : 'photos';
  if (!q || isBlocked(q)) return json(env, { results: [] });
  const api = new URL('https://pixabay.com/api/');
  api.search = new URLSearchParams({
    key: env.PIXABAY_KEY, q, safesearch: 'true', per_page: '30', lang: 'en',
    image_type: kind === 'clipart' ? 'vector' : 'photo',
  }).toString();
  const res = await fetch(api.toString());
  if (!res.ok) return json(env, { results: [], error: `Pixabay ${res.status}` }, 502);
  const { hits = [] } = (await res.json()) as { hits?: PixabayHit[] };
  const self = `${url.origin}/image?url=`;
  const results = hits
    .filter((h) => !isBlocked(h.tags))
    .map((h) => ({
      id: `pixabay:${h.id}`,
      title: (h.tags.split(',')[0] || 'Picture').trim(),
      thumb: h.previewURL,
      full: self + encodeURIComponent(h.webformatURL),
      credit: `${h.user} on Pixabay`,
    }));
  return json(env, { results });
}

export async function image(url: URL, env: Env): Promise<Response> {
  let target: URL;
  try {
    target = new URL(url.searchParams.get('url') ?? '');
  } catch {
    return new Response('Bad url', { status: 400, headers: cors(env) });
  }
  if (target.protocol !== 'https:' || !IMAGE_HOSTS.includes(target.hostname)) {
    return new Response('Host not allowed', { status: 403, headers: cors(env) });
  }
  const res = await fetch(target.toString());
  const type = res.headers.get('Content-Type') ?? '';
  if (!res.ok || !type.startsWith('image/')) return new Response('Not found', { status: 404, headers: cors(env) });
  return new Response(res.body, { headers: cors(env, { 'Content-Type': type, 'Cache-Control': `public, max-age=${DAY}` }) });
}

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(env, { 'Access-Control-Allow-Methods': 'GET' }) });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors(env) });
    const url = new URL(request.url);
    const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
    const hit = await cache?.match(request);
    if (hit) return hit;
    const res = url.pathname === '/search' ? await search(url, env)
      : url.pathname === '/image' ? await image(url, env)
      : new Response('Not found', { status: 404, headers: cors(env) });
    if (cache && res.ok) ctx.waitUntil(cache.put(request, res.clone()));
    return res;
  },
};
