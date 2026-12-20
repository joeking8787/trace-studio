# Design: fresh updates, safe pictures

**What changes for the child/parent.** Nothing visible. When a new version has been
published, the app updates the next time it is opened or brought back to the front while
online, and reloads itself once (a quick flash). The tracing screen is remembered, so it
comes back as it was. While pictures are being coloured in, the reload waits until that
screen is closed.

**Caching**
| Request | Strategy | Cache |
|---|---|---|
| Page navigations | Network first (4 s), then cache, then precached `index.html` | `app-shell-pages-v1` |
| Build files (hashed JS/CSS, fonts, icons, library) | Precache | `app-shell-precache-v1` |
| Other same-origin JS/CSS/workers | Stale-while-revalidate | `app-shell-assets-v1` |
| `sw.js` | Never cached (`updateViaCache: 'none'`) | — |

**Data.** No data changes. Pictures and colourings stay in IndexedDB (`trace-studio`),
settings and the tracing screen in localStorage. Cleanup deletes only outdated
`app-shell-*` caches and the old `workbox-precache-v2-*` code cache from the previous
service worker; any other cache, IndexedDB and localStorage are never touched.

**Pictures already on the iPad.** Untouched. Checked in Chromium by upgrading from the
currently deployed build with a picture, a setting and an unrelated cache in place: all
three were still there after both updates and offline.
