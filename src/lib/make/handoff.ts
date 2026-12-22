import { buildPrompt } from './prompt';

/**
 * Make a Picture with the Gemini app: Trace Studio writes the request, copies it, opens
 * Gemini, and takes the picture back in when she returns. No key, relay or cost.
 */
export const GEMINI_URL = 'https://gemini.google.com/app';

/** What she pastes into Gemini: the colouring-page instructions around her words. */
export function handoffPrompt(words: string): string {
  return `Create an image: ${buildPrompt(words)}`;
}

const PENDING_KEY = 'trace.handoff';
/** A hand-off older than this is forgotten. */
export const PENDING_MS = 30 * 60 * 1000;

export interface Pending {
  words: string;
  at: number;
}

/** Remembers that she went to Gemini for `words`, so coming back reopens Paste Picture. */
export function savePending(words: string, now = Date.now()) {
  localStorage.setItem(PENDING_KEY, JSON.stringify({ words, at: now }));
}

export function loadPending(now = Date.now()): Pending | null {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null') as Pending | null;
    if (!p || typeof p.words !== 'string' || typeof p.at !== 'number') return null;
    return now - p.at < PENDING_MS && now >= p.at - 60_000 ? p : null;
  } catch {
    return null;
  }
}

export function clearPending() {
  localStorage.removeItem(PENDING_KEY);
}

/** Copies text. Uses the Clipboard API, or an old-style hidden text box where it's missing. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the old way */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Paste isn't possible here (not supported, or she didn't allow it). */
export class PasteDenied extends Error {
  constructor() {
    super('Paste is not allowed');
    this.name = 'PasteDenied';
  }
}

/**
 * The picture she copied, or null when what's copied isn't a picture. iPadOS shows its
 * own small "Paste" bubble first. Throws PasteDenied when pasting isn't possible.
 */
export async function readClipboardImage(): Promise<Blob | null> {
  if (!navigator.clipboard?.read) throw new PasteDenied();
  let items: ClipboardItems;
  try {
    items = await navigator.clipboard.read();
  } catch {
    throw new PasteDenied();
  }
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith('image/'));
    if (type) return item.getType(type);
  }
  return null;
}
