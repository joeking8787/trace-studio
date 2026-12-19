import { isBlocked } from './safety';
import type { SourceId, WebPicture } from './types';

/**
 * Iconify (https://iconify.design): free, no API key, open to browser requests.
 * Only these hand-picked sets are searched, so results stay drawings and emoji.
 */
const API = 'https://api.iconify.design';

const SETS: Record<string, { source: SourceId; credit: string }> = {
  'withicons-kawaii': { source: 'kawaii', credit: 'withicons Kawaii by Evergrow · MIT' },
  'fluent-emoji-high-contrast': { source: 'kawaii', credit: 'Fluent Emoji by Microsoft · MIT' },
  'fluent-emoji': { source: 'emoji', credit: 'Fluent Emoji by Microsoft · MIT' },
  noto: { source: 'emoji', credit: 'Noto Emoji by Google · Apache 2.0' },
  openmoji: { source: 'emoji', credit: 'OpenMoji · CC BY-SA 4.0' },
  twemoji: { source: 'emoji', credit: 'Twemoji by Twitter · CC BY 4.0' },
};

/** Skin-tone copies of the same emoji would fill the grid with near-duplicates. */
const TONE = /(skin-tone|-tone[1-5]|-medium(-dark|-light)?)$/;

export function iconifyPrefixes(source: SourceId): string[] {
  return Object.keys(SETS).filter((p) => SETS[p].source === source);
}

export async function searchIconify(q: string, source: SourceId, signal?: AbortSignal): Promise<WebPicture[]> {
  const prefixes = iconifyPrefixes(source);
  const params = new URLSearchParams({ query: q, prefixes: prefixes.join(','), limit: '64' });
  const res = await fetch(`${API}/search?${params}`, { signal });
  if (!res.ok) throw new Error(`Iconify ${res.status}`);
  const { icons = [] } = (await res.json()) as { icons?: string[] };
  return icons
    .map((full) => full.split(':') as [string, string])
    .filter(([prefix, name]) => SETS[prefix] && name && !TONE.test(name) && !isBlocked(name))
    .slice(0, 24)
    .map(([prefix, name]) => ({
      id: `iconify:${prefix}:${name}`,
      title: name.replace(/-/g, ' '),
      thumb: `${API}/${prefix}/${name}.svg?height=256`,
      // Big enough to trace: the app draws the SVG at this size before saving.
      full: `${API}/${prefix}/${name}.svg?height=1024`,
      credit: SETS[prefix].credit,
      source,
    }));
}
