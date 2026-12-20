// The service worker: keeps the app working offline and makes sure a new version
// reaches the iPad (or an Android phone) the next time the app is opened online.
//
// - Pages (navigations): network first, so a new version is picked up straight away;
//   the cached copy is used only when there is no connection.
// - Code and styles (JS/CSS): served from the cache instantly and refreshed in the
//   background (stale-while-revalidate). The hashed build files are also precached,
//   so the whole app works offline from the first visit.
// - sw.js itself is never cached here (the browser fetches it with no-store, see
//   `src/lib/sw-register.ts`).
//
// Pictures, drawings and settings are NOT in these caches: they live in IndexedDB
// and localStorage, which this file never touches. Cleanup deletes only old
// app-shell caches.
import { setCacheNameDetails, clientsClaim } from 'workbox-core';
import { precacheAndRoute, matchPrecache } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { APP_SHELL_PREFIX, APP_SHELL_VERSION, PAGES_CACHE, ASSETS_CACHE, isOutdatedAppShellCache } from './lib/sw-caches';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<string | { url: string; revision: string | null }> };

setCacheNameDetails({ prefix: APP_SHELL_PREFIX, suffix: APP_SHELL_VERSION, precache: 'precache', runtime: 'runtime' });

// Take over as soon as a new version is installed, rather than waiting for every
// tab to close (an installed iOS app is almost never fully closed).
self.addEventListener('install', () => {
  self.skipWaiting();
});

// Pages: network first, falling back to the cache, then to the precached index.html.
// Registered before the precache route, which would otherwise answer "/" cache-first.
const pages = new NetworkFirst({ cacheName: PAGES_CACHE, networkTimeoutSeconds: 4 });
registerRoute(
  new NavigationRoute(async (options) => {
    try {
      const res = await pages.handle(options);
      if (res) return res;
    } catch {
      // offline and not in the pages cache yet
    }
    return (await matchPrecache('index.html')) ?? Response.error();
  }),
);

// Precache every build file (code, styles, fonts, icons, library drawings) and serve
// them from the cache: their names change with every build, so they never go stale.
precacheAndRoute(self.__WB_MANIFEST);

// Code and styles that aren't precached (precached ones are answered above).
registerRoute(
  ({ request, url }) =>
    url.origin === self.location.origin &&
    !url.pathname.endsWith('/sw.js') &&
    (request.destination === 'script' || request.destination === 'style' || request.destination === 'worker'),
  new StaleWhileRevalidate({ cacheName: ASSETS_CACHE }),
);

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter(isOutdatedAppShellCache).map((n) => caches.delete(n)));
    })(),
  );
});

clientsClaim();
