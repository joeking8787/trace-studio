import { describe, expect, it, vi, beforeEach } from 'vitest';
import { isOutdatedAppShellCache, PAGES_CACHE, ASSETS_CACHE } from '../lib/sw-caches';
import { holdUpdates, setupServiceWorker, type SwEnv } from '../lib/sw-register';

describe('isOutdatedAppShellCache', () => {
  it('keeps the current app-shell caches', () => {
    expect(isOutdatedAppShellCache(PAGES_CACHE)).toBe(false);
    expect(isOutdatedAppShellCache(ASSETS_CACHE)).toBe(false);
    // Workbox's own names for the precache and runtime cache (no scope in them).
    expect(isOutdatedAppShellCache('app-shell-precache-v1')).toBe(false);
    expect(isOutdatedAppShellCache('app-shell-runtime-v1')).toBe(false);
  });

  it('deletes old app-shell versions and the old generated precache', () => {
    expect(isOutdatedAppShellCache('app-shell-pages-v0')).toBe(true);
    expect(isOutdatedAppShellCache('app-shell-assets-v0')).toBe(true);
    expect(isOutdatedAppShellCache('app-shell-precache-v0')).toBe(true);
    expect(isOutdatedAppShellCache('workbox-precache-v2-https://x.github.io/trace-studio/')).toBe(true);
  });

  it('never deletes anything else (user pictures, other caches)', () => {
    for (const n of ['user-media', 'photos', 'my-drawings', 'images-v1', 'workbox-runtime', 'appshell-v1']) {
      expect(isOutdatedAppShellCache(n)).toBe(false);
    }
  });
});

function fakeEnv() {
  const swEvents = new EventTarget();
  const docEvents = new EventTarget();
  const winEvents = new EventTarget();
  const store = new Map<string, string>();
  const update = vi.fn(() => Promise.resolve());
  let t = 1_000_000;
  const env = {
    sw: Object.assign(swEvents, {
      controller: {} as ServiceWorker | null,
      register: vi.fn(() => Promise.resolve({ update } as unknown as ServiceWorkerRegistration)),
    }) as unknown as ServiceWorkerContainer,
    win: {
      addEventListener: winEvents.addEventListener.bind(winEvents),
      setInterval: vi.fn(),
      location: { reload: vi.fn() },
    },
    doc: Object.assign(docEvents, { visibilityState: 'visible' as DocumentVisibilityState }),
    session: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    now: () => t,
    online: () => true,
  };
  return {
    env: env as unknown as SwEnv,
    raw: env,
    update,
    advance: (ms: number) => (t += ms),
    fire: (target: 'sw' | 'doc' | 'win', type: string) =>
      ({ sw: swEvents, doc: docEvents, win: winEvents })[target].dispatchEvent(new Event(type)),
  };
}

describe('setupServiceWorker', () => {
  let f: ReturnType<typeof fakeEnv>;
  beforeEach(() => {
    f = fakeEnv();
  });

  it('registers sw.js with the HTTP cache bypassed', async () => {
    await setupServiceWorker(f.env).ready;
    expect(f.raw.sw.register).toHaveBeenCalledWith('./sw.js', { scope: './', updateViaCache: 'none' });
  });

  it('checks for an update when the app comes back to the foreground or online', async () => {
    await setupServiceWorker(f.env).ready;
    f.advance(60_000);
    f.fire('doc', 'visibilitychange');
    expect(f.update).toHaveBeenCalledTimes(1);
    f.fire('win', 'online'); // throttled: just checked
    expect(f.update).toHaveBeenCalledTimes(1);
    f.advance(60_000);
    f.fire('win', 'online');
    expect(f.update).toHaveBeenCalledTimes(2);
  });

  it('does not check while hidden', async () => {
    await setupServiceWorker(f.env).ready;
    f.advance(60_000);
    f.raw.doc.visibilityState = 'hidden';
    f.fire('doc', 'visibilitychange');
    expect(f.update).not.toHaveBeenCalled();
  });

  it('reloads once when a new version takes control, and never loops', async () => {
    await setupServiceWorker(f.env).ready;
    f.fire('sw', 'controllerchange');
    f.fire('sw', 'controllerchange');
    expect(f.raw.win.location.reload).toHaveBeenCalledTimes(1);

    // The reloaded page sees another controllerchange straight away: no second reload.
    const again = fakeEnv();
    again.raw.session = f.raw.session;
    again.raw.now = f.raw.now;
    await setupServiceWorker(again.env).ready;
    again.fire('sw', 'controllerchange');
    expect(again.raw.win.location.reload).not.toHaveBeenCalled();
  });

  it('does not reload on the very first install', async () => {
    (f.raw.sw as { controller: ServiceWorker | null }).controller = null;
    await setupServiceWorker(f.env).ready;
    f.fire('sw', 'controllerchange');
    expect(f.raw.win.location.reload).not.toHaveBeenCalled();
  });

  it('puts the reload off while pictures are being coloured in', async () => {
    await setupServiceWorker(f.env).ready;
    const release = holdUpdates();
    f.fire('sw', 'controllerchange');
    expect(f.raw.win.location.reload).not.toHaveBeenCalled();
    release();
    expect(f.raw.win.location.reload).toHaveBeenCalledTimes(1);
  });

  it('puts the reload off until the app is back in the foreground', async () => {
    await setupServiceWorker(f.env).ready;
    f.raw.doc.visibilityState = 'hidden';
    f.fire('sw', 'controllerchange');
    expect(f.raw.win.location.reload).not.toHaveBeenCalled();
    f.raw.doc.visibilityState = 'visible';
    f.fire('doc', 'visibilitychange');
    expect(f.raw.win.location.reload).toHaveBeenCalledTimes(1);
  });
});
