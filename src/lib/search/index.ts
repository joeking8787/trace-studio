import { searchIconify } from './iconify';
import { PROXY, searchProxy } from './proxy';
import { searchDoodles } from './quickdraw';
import { cleanQuery, expand, isBlocked } from './safety';
import type { SourceId, WebPicture } from './types';

export type { SourceId, WebPicture } from './types';
export { cleanQuery, isBlocked } from './safety';

export interface Source {
  id: SourceId;
  label: string;
  run: (q: string, signal: AbortSignal) => Promise<WebPicture[]>;
}

/** Every source, in the order results are shown. Key-based ones only when the proxy is set. */
export const SOURCES: Source[] = [
  { id: 'kawaii', label: 'Cute drawings', run: (q, s) => searchIconify(q, 'kawaii', s) },
  { id: 'doodles', label: 'Doodles', run: (q, s) => searchDoodles(q, s) },
  { id: 'emoji', label: 'Emoji', run: (q, s) => searchIconify(q, 'emoji', s) },
  ...(PROXY
    ? ([
      { id: 'clipart', label: 'Clip art', run: (q, s) => searchProxy(q, 'clipart', s) },
      { id: 'photos', label: 'Photos', run: (q, s) => searchProxy(q, 'photos', s) },
    ] satisfies Source[])
    : []),
];

const TIMEOUT_MS = 6000;

export interface SearchOutcome {
  results: WebPicture[];
  /** Sources that failed or timed out (their results are just missing). */
  failed: SourceId[];
  blocked: boolean;
}

/**
 * Searches the chosen sources at once. A slow or broken source never blocks
 * the others; a blocked word makes no network call at all.
 */
export async function searchAll(raw: string, only: SourceId[] | 'all', sources = SOURCES): Promise<SearchOutcome> {
  const q = cleanQuery(raw);
  if (!q) return { results: [], failed: [], blocked: false };
  if (isBlocked(q)) return { results: [], failed: [], blocked: true };
  const term = expand(q);
  const picked = sources.filter((s) => only === 'all' || only.includes(s.id));
  const settled = await Promise.allSettled(picked.map(async (s) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      return await s.run(term, ctl.signal);
    } finally {
      clearTimeout(timer);
    }
  }));
  const seen = new Set<string>();
  const results: WebPicture[] = [];
  const failed: SourceId[] = [];
  settled.forEach((r, i) => {
    if (r.status === 'rejected') failed.push(picked[i].id);
    else for (const p of r.value) if (!seen.has(p.id) && !isBlocked(p.title)) { seen.add(p.id); results.push(p); }
  });
  return { results, failed, blocked: false };
}

/** Downloads a result as a Blob, exactly as the source serves it. */
export async function downloadPicture(p: WebPicture): Promise<Blob> {
  const r = await fetch(p.full).catch(() => null);
  if (r?.ok) return r.blob();
  const t = await fetch(p.thumb).catch(() => null);
  if (t?.ok) return t.blob();
  throw new Error('Could not download that picture');
}
