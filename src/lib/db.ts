import { openDB, type IDBPDatabase } from 'idb';

/**
 * Everything Evelyn adds is kept in IndexedDB on the iPad itself.
 * Nothing is uploaded anywhere.
 */
export interface PictureRecord {
  id: string;
  name: string;
  createdAt: number;
  /**
   * 'made' is a line drawing from Make a Picture (Gemini). 'online' is for pictures saved
   * by the old Search Online, still kept on some iPads.
   */
  source: 'toy' | 'photos' | 'made' | 'online';
  /** The picture exactly as it was added (JPEG). */
  photo: Blob;
  /** The picture restyled as a texta (felt-tip marker) colour drawing (JPEG), if any. */
  texta?: Blob;
  /** The words a Make a Picture drawing was made from. */
  prompt?: string;
  /** Where an online picture came from, for credit. */
  credit?: string;
}

const DB_NAME = 'trace-studio';
const STORE = 'pictures';

let dbp: Promise<IDBPDatabase> | null = null;

function db() {
  dbp ??= openDB(DB_NAME, 1, {
    upgrade(d) {
      const s = d.createObjectStore(STORE, { keyPath: 'id' });
      s.createIndex('createdAt', 'createdAt');
    },
  });
  return dbp;
}

export function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function listPictures(): Promise<PictureRecord[]> {
  const all = (await (await db()).getAllFromIndex(STORE, 'createdAt')) as PictureRecord[];
  return all.reverse(); // newest first
}

export async function getPicture(id: string): Promise<PictureRecord | undefined> {
  return (await db()).get(STORE, id);
}

export async function putPicture(rec: PictureRecord): Promise<void> {
  await (await db()).put(STORE, rec);
}

export async function deletePicture(id: string): Promise<void> {
  await (await db()).delete(STORE, id);
}

/** Asks the browser not to clear our storage when space runs low. */
export async function askPersistentStorage() {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) {
      await navigator.storage.persist?.();
    }
  } catch {
    /* not supported: fine */
  }
}

/** "Picture 12": a friendly running number for new pictures. */
export function nextName(prefix = 'Picture'): string {
  const key = 'trace.counter';
  const n = Number(localStorage.getItem(key) ?? '0') + 1;
  localStorage.setItem(key, String(n));
  return `${prefix} ${n}`;
}
