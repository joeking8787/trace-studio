# Plan: always get the latest version, never lose pictures

Spec: [`docs/specs/2026-12-20-fresh-updates-design.md`](../specs/2026-12-20-fresh-updates-design.md)

**Goal.** The installed app (iOS Home Screen and Android Chrome) picks up new versions
without getting stuck on an old cache, while pictures, texta colourings and settings
stay safe.

**Why it got stuck.** The generated service worker didn't take control of open pages
(no `clients.claim()`), and an iOS Home Screen app is resumed rather than reloaded, so the
browser's own update check (run on navigation) rarely happened.

**Steps**
1. Switch `vite-plugin-pwa` to `injectManifest` with our own `src/sw.ts`:
   network-first navigations (4 s timeout, then cache, then precached `index.html`),
   precache for hashed build files, stale-while-revalidate for other JS/CSS,
   `skipWaiting()` on install, `clients.claim()` and cleanup on activate.
2. Cache names `app-shell-*` (`src/lib/sw-caches.ts`); cleanup deletes only outdated
   `app-shell-*` caches and the old generated `workbox-precache-v2-*` code cache.
3. `src/lib/sw-register.ts`: register with `updateViaCache: 'none'` (sw.js never comes from
   the HTTP cache); `registration.update()` on `visibilitychange` → visible, on `online`,
   and hourly while visible (throttled to once per 30 s); reload once on
   `controllerchange` (not on first install; 10 s sessionStorage guard against loops;
   deferred while hidden or while `holdUpdates()` is held).
4. `BatchScreen` holds updates while colouring pictures in.
5. Tests (`src/__tests__/sw.test.ts`), build, and a Chromium upgrade run:
   old deployed build → new build → newer build via `visibilitychange`, then offline.

**Not used from the request, and why.** A hand-written `fetch` with `cache: 'no-store'`
for sw.js isn't needed: the service worker never handles its own script, and
`updateViaCache: 'none'` makes the browser skip the HTTP cache for it.

**Known limits.** The first update after this ships still relies on the old service
worker noticing the new sw.js (on the next normal open/navigation). From then on the
foreground/online checks apply. iOS may still kill and cold-start the app, which also
checks.
