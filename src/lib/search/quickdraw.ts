import type { WebPicture } from './types';

/**
 * Doodles from Google's Quick, Draw! (CC BY 4.0), pre-picked by
 * scripts/make-quickdraw.mjs and served from the app's own site.
 */
type Stroke = [number[], number[]];
const BASE = './quickdraw/';
const CREDIT = 'Quick, Draw! by Google · CC BY 4.0';

let index: Promise<string[]> | null = null;
function categories(signal?: AbortSignal): Promise<string[]> {
  index ??= fetch(`${BASE}index.json`, { signal })
    .then((r) => (r.ok ? (r.json() as Promise<string[]>) : []))
    .catch(() => {
      index = null;
      return [];
    });
  return index;
}

/** Categories whose name matches the search: "cat" → cat; "bear" → bear, teddy-bear. */
export function matchCategories(q: string, all: string[]): string[] {
  const w = q.replace(/s$/, '');
  return all.filter((c) => c === q || c === w || c.split(/[\s-]/).includes(w)).slice(0, 3);
}

/** A doodle (256×256 strokes) as an SVG with black lines, unchanged otherwise. */
export function doodleSvg(strokes: Stroke[], size = 512): string {
  const lines = strokes
    .map(([xs, ys]) => `<polyline points="${xs.map((x, i) => `${x},${ys[i]}`).join(' ')}"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-12 -12 280 280">`
    + `<g fill="none" stroke="#000" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${lines}</g></svg>`;
}

const dataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export async function searchDoodles(q: string, signal?: AbortSignal): Promise<WebPicture[]> {
  const cats = matchCategories(q, await categories(signal));
  const out: WebPicture[] = [];
  for (const c of cats) {
    const r = await fetch(`${BASE}${c.replace(/\s+/g, '-')}.json`, { signal });
    if (!r.ok) continue;
    const drawings = (await r.json()) as Stroke[][];
    drawings.forEach((d, i) => out.push({
      id: `quickdraw:${c}:${i}`,
      title: `${c} doodle`,
      thumb: dataUrl(doodleSvg(d, 256)),
      full: dataUrl(doodleSvg(d, 1024)),
      credit: CREDIT,
      source: 'doodles',
    }));
  }
  return out;
}
