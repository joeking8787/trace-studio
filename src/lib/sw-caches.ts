// Cache names used by the service worker, and the rule for which ones cleanup may
// delete. Kept apart from `src/sw.ts` so the rule can be tested without a browser.
//
// Only the app's own code (the "app shell") is ever stored in Cache Storage.
// Pictures, drawings and settings are in IndexedDB and localStorage and are never
// touched here. Any cache that isn't clearly app-shell code is left alone.

export const APP_SHELL_PREFIX = 'app-shell';
/** Bump to throw away every old runtime cache in one go. */
export const APP_SHELL_VERSION = 'v1';

export const PAGES_CACHE = `${APP_SHELL_PREFIX}-pages-${APP_SHELL_VERSION}`;
export const ASSETS_CACHE = `${APP_SHELL_PREFIX}-assets-${APP_SHELL_VERSION}`;
/** Workbox names these `<prefix>-<name>-<suffix>` (see setCacheNameDetails in sw.ts). */
export const PRECACHE_CACHE = `${APP_SHELL_PREFIX}-precache-${APP_SHELL_VERSION}`;
export const RUNTIME_CACHE = `${APP_SHELL_PREFIX}-runtime-${APP_SHELL_VERSION}`;
const CURRENT = [PAGES_CACHE, ASSETS_CACHE, PRECACHE_CACHE, RUNTIME_CACHE];

/** Code caches from the older, generated service worker (before `app-shell-*`). */
const LEGACY_CODE_CACHES = ['workbox-precache-v2-'];

export function isOutdatedAppShellCache(name: string): boolean {
  if (name.startsWith(`${APP_SHELL_PREFIX}-`)) {
    const current = CURRENT.includes(name);
    return !current;
  }
  return LEGACY_CODE_CACHES.some((p) => name.startsWith(p));
}
