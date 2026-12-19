# Evelyn's Trace Studio

An iPad tracing app: pick a cute stencil, snap a toy photo and turn it into a
stencil, or bring in any picture. Lay paper on the bright screen, lock it, and
trace.

It is a web app (PWA). It doesn't go through the App Store, it's free to host,
and once installed **it works completely offline**, on a plane too.

## Put it on the iPad

1. Open the app's web address in **Safari** on the iPad (while online, once).
2. Tap **Share** (the square with an arrow) → **Add to Home Screen** → **Add**.
3. Open it from the new Home Screen icon. From now on it works with no internet.

Always open it from the Home Screen icon. Pictures saved there stay on the iPad
and are not cleared, unlike plain Safari tabs, which can lose data after weeks
of not being used.

**Tips for tracing**

- Turn the iPad's brightness all the way up.
- To stop accidental swipes out of the app, use **Guided Access**:
  Settings → Accessibility → Guided Access, then triple-click the side/top
  button while tracing.

## What works offline

Everything except **Search Online**: the Kawaii Gallery, Take Toy Photo,
Add Photos (from Photos or Files), making sketches, My Pictures, Lock Screen,
and Save Outline (Save Image, Copy, Print).

All pictures are stored on the iPad itself (IndexedDB). Nothing is uploaded.

Search Online uses [Openverse](https://openverse.org), a free search of openly
licensed pictures with mature results filtered out. It needs no account or API key.

## Deploy (free) with GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds, tests and publishes the
app on every push to `main`.

1. Push this folder to a GitHub repository.
2. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or run the workflow from the **Actions** tab). The app goes live at
   `https://<your-username>.github.io/<repo-name>/`.

Updates: push a change and the installed app picks it up the next time it is
opened online. Offline, it keeps working with the version it has.

Any static host also works (Netlify, Cloudflare Pages): run `npm run build`
and upload the `dist` folder.

## Develop

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # unit tests
npm run build     # production build in dist/
npm run preview   # serve the build (service worker on) at http://localhost:4173
```

`npm run icons` redraws the PNG icons from `public/favicon.svg` (needs Playwright).

## How it's built

- React + TypeScript + Vite; `vite-plugin-pwa` precaches every file for offline use.
- Fonts (Fraunces, Quicksand, Nunito, Caveat) are bundled, not loaded from Google.
- `src/lib/sketch.ts` turns photos into line art on the device (blur → edge
  detection → threshold), so it needs no server.
- `src/lib/db.ts` keeps pictures and sketches in IndexedDB.
- Screens follow the design canvas: Gallery, Toy Photo to Stencil, Ready to
  Trace toast, Trace Lock, Save Outline, Add Photos, Making Sketches,
  My Pictures, Trace Any Picture, Search Online.
