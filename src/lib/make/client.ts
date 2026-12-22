import { cleanWords, isBlocked } from './safety';

/**
 * Make a Picture talks to one place only: your own relay (worker/), which keeps the
 * Gemini key. Its address is set at build time:
 *   VITE_PICTURE_RELAY=https://trace-studio-draw.you.workers.dev
 * Without it the Make a Picture button isn't shown at all.
 */
export function relayUrl(): string {
  return ((import.meta.env.VITE_PICTURE_RELAY as string | undefined) ?? '').trim().replace(/\/$/, '');
}

/** Pictures the app will make in one day on this iPad. The relay keeps its own count too. */
export const DAILY_LIMIT = 20;
const COUNT_KEY = 'trace.made';
const TIMEOUT_MS = 60_000;

export type MakeErrorKind = 'offline' | 'blocked' | 'refused' | 'limit' | 'failed';

/** Why a picture wasn't made, as something the dialog can say kindly. */
export class MakeError extends Error {
  constructor(public kind: MakeErrorKind, message: string = kind) {
    super(message);
    this.name = 'MakeError';
  }
}

const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** How many pictures were made today on this iPad. */
export function madeToday(now = new Date()): number {
  try {
    const v = JSON.parse(localStorage.getItem(COUNT_KEY) ?? 'null') as { day?: string; count?: number } | null;
    return v?.day === today(now) && Number.isFinite(v.count) ? Number(v.count) : 0;
  } catch {
    return 0;
  }
}

function countMade(now = new Date()) {
  localStorage.setItem(COUNT_KEY, JSON.stringify({ day: today(now), count: madeToday(now) + 1 }));
}

const ERRORS: Record<string, MakeErrorKind> = { blocked: 'blocked', refused: 'refused', limit: 'limit' };

/**
 * Asks the relay for a line drawing of `words`. Resolves to the picture, or rejects
 * with a MakeError. Counts towards today's limit only when a picture comes back.
 */
export async function makePicture(words: string, signal?: AbortSignal, now = new Date()): Promise<Blob> {
  const w = cleanWords(words);
  if (!w || isBlocked(w)) throw new MakeError('blocked');
  if (madeToday(now) >= DAILY_LIMIT) throw new MakeError('limit');
  const relay = relayUrl();
  if (!relay) throw new MakeError('failed', 'Make a Picture is not set up');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new MakeError('offline');

  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const stop = () => timeout.abort();
  signal?.addEventListener('abort', stop);
  let res: Response;
  try {
    res = await fetch(`${relay}/draw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ words: w }),
      signal: timeout.signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new MakeError(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }

  const type = res.headers.get('Content-Type') ?? '';
  if (res.ok && type.startsWith('image/')) {
    const blob = await res.blob();
    countMade(now);
    return blob;
  }
  let code = '';
  try {
    code = String(((await res.json()) as { error?: unknown }).error ?? '');
  } catch {
    /* not JSON */
  }
  throw new MakeError(ERRORS[code] ?? (res.status === 429 ? 'limit' : 'failed'));
}
