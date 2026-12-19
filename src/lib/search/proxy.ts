import { isBlocked } from './safety';
import type { SourceId, WebPicture } from './types';

/**
 * Sources that need an API key (Pixabay) go through the small search proxy in
 * worker/, so the key never ships in the app. Set its address at build time:
 * VITE_SEARCH_PROXY=https://trace-studio-search.example.workers.dev
 * Without it, these sources are simply not offered.
 */
export const PROXY = (import.meta.env.VITE_SEARCH_PROXY as string | undefined)?.replace(/\/$/, '') ?? '';

export async function searchProxy(q: string, source: 'photos' | 'clipart', signal?: AbortSignal): Promise<WebPicture[]> {
  if (!PROXY) return [];
  const res = await fetch(`${PROXY}/search?${new URLSearchParams({ q, kind: source })}`, { signal });
  if (!res.ok) throw new Error(`Proxy ${res.status}`);
  const { results = [] } = (await res.json()) as { results?: Omit<WebPicture, 'source'>[] };
  return results
    .filter((r) => r && typeof r.thumb === 'string' && typeof r.full === 'string' && !isBlocked(r.title ?? ''))
    .map((r) => ({ ...r, id: String(r.id), title: String(r.title ?? 'Picture').slice(0, 40), credit: String(r.credit ?? ''), source: source as SourceId }));
}
