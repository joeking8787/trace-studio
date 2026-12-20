// Registers the service worker and makes sure the app always picks up new versions,
// on iOS Safari (Home Screen app) and Android Chrome alike.
//
// - sw.js is fetched with the HTTP cache bypassed (`updateViaCache: 'none'`), so a
//   stale copy is never used to decide whether there is an update.
// - An installed iOS app is usually resumed rather than reloaded, so the browser's own
//   update check rarely runs. We ask for one whenever the app comes back to the
//   foreground, when the connection comes back, and every hour while it is open.
// - When a new version takes control, the page reloads once to run the new code.
//   Pictures and settings are in IndexedDB/localStorage, so a reload loses nothing;
//   the tracing screen is remembered too. A reload is put off while pictures are being
//   coloured (see `holdUpdates`) or while the app is in the background.

const RELOAD_STAMP = 'sw.reloadedAt';
/** Never reload twice within this many ms (guards against reload loops). */
const RELOAD_GUARD_MS = 10_000;
/** Don't ask the server for sw.js more often than this. */
const CHECK_THROTTLE_MS = 30_000;
const HOURLY_MS = 60 * 60 * 1000;

export interface SwEnv {
  sw: ServiceWorkerContainer;
  win: Pick<Window, 'addEventListener' | 'setInterval'> & { location: { reload(): void } };
  doc: Pick<Document, 'addEventListener' | 'visibilityState'>;
  session: Pick<Storage, 'getItem' | 'setItem'>;
  now: () => number;
  online: () => boolean;
}

let holds = 0;
let pendingReload: (() => void) | null = null;

/** Put off the update reload while something must not be interrupted. Returns a release function. */
export function holdUpdates(): () => void {
  holds++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds--;
    if (holds === 0 && pendingReload) pendingReload();
  };
}

export function setupServiceWorker(env: SwEnv, url = './sw.js') {
  const { sw, win, doc, session, now } = env;
  let registration: ServiceWorkerRegistration | undefined;
  let lastCheck = 0;
  // A page that starts without a controller is being taken over for the first time
  // (first install): no reload is needed for that.
  let hadController = !!sw.controller;
  let reloading = false;

  const check = () => {
    if (!registration || !env.online()) return;
    const t = now();
    if (t - lastCheck < CHECK_THROTTLE_MS) return;
    lastCheck = t;
    registration.update().catch(() => {
      // offline or server hiccup: try again next time
    });
  };

  const reloadOnce = () => {
    pendingReload = null;
    if (reloading) return;
    if (holds > 0 || doc.visibilityState === 'hidden') {
      pendingReload = reloadOnce;
      return;
    }
    const last = Number(session.getItem(RELOAD_STAMP) ?? '0');
    if (now() - last < RELOAD_GUARD_MS) return; // just reloaded for an update: don't loop
    reloading = true;
    session.setItem(RELOAD_STAMP, String(now()));
    win.location.reload();
  };

  sw.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    reloadOnce();
  });

  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState !== 'visible') return;
    if (pendingReload && holds === 0) pendingReload();
    else check();
  });
  win.addEventListener('online', check);
  win.setInterval(() => {
    if (doc.visibilityState === 'visible') check();
  }, HOURLY_MS);

  const ready = sw
    .register(url, { scope: './', updateViaCache: 'none' })
    .then((reg) => {
      registration = reg;
      lastCheck = now(); // registering just fetched sw.js
      return reg;
    })
    .catch(() => undefined);

  return { ready, check };
}

/** Called once from main.tsx. Does nothing in dev or where service workers aren't supported. */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const env: SwEnv = {
    sw: navigator.serviceWorker,
    win: window,
    doc: document,
    session: sessionStorage,
    now: () => Date.now(),
    online: () => navigator.onLine,
  };
  setupServiceWorker(env);
}
