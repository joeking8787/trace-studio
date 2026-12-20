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

Everything except **Search Online**: the Gallery, Take Toy Photo,
Add Photos (from Photos or Files), Texta Colour, Black Sketch, Lock Screen,
and Save Outline (Save Image, Copy, Print).

All pictures are stored on the iPad itself (IndexedDB). Nothing is uploaded.

## The Gallery

One gallery holds everything: the app's own drawings (People, Girls, Characters,
Animals, Treats) and every picture and sketch added on this iPad. The chips along
the top narrow it down; **Pictures** and **Sketches** show only what was added here.

**Black Sketch** turns stored pictures into black line drawings to trace. It
auto-traces each picture into smooth vector lines (SVG, plus a PNG copy), all on
the iPad. Use it in two places:

- In the Gallery: tap **Select**, choose pictures (or **Select All**), tap **Black Sketch**.
- On the tracing screen, while a picture is shown: tap **Black Sketch**.

The sketch is kept next to its picture; the picture itself is never changed.

## Texta Colour

**Take Toy Photo** turns the photo into a *texta colour* drawing: as if it had been coloured
in with felt-tip markers on white paper. It keeps the photo's detail (wood grain, fur) as drawn
lines, makes the colours bright and flat like marker ink, adds marker strokes that follow the
shapes, and draws bold black outlines around the main shapes (not around texture). A black
sketch of the same photo is made too, for tracing lines only.

Any picture can be coloured this way: open it on the tracing screen and tap **Texta Colour**.
It is all made on the iPad (`src/lib/texta.ts`, in the outline worker), in a second or two, and
kept next to the picture; the picture itself is never changed. Texta colourings show in the
Gallery with a **TEXTA** tag (under **Sketches** too) and save with **Save Outline** as PNG.

## Library drawings

The 16 Girls drawings live in `public/library/` as square PNGs, black ink on a
transparent background. They were cut from one sheet with:

```bash
python3 scripts/split-sprites.py SHEET.jpg public/library jumping-joy beret-girl …
```

The script finds the white gutters between drawings, crops each one, centres it on
a square and turns the paper see-through. Names go row by row; list them in
`src/data/stencils.ts` too. Line Darkness thickens and darkens them on screen and
in saved outlines.

## Search Online

One search box looks in several free picture sources at once and shows each
picture exactly as the source made it. **Show me** picks a single source:

| Source | What you get | Setup |
|---|---|---|
| Cute drawings | Kawaii drawings and black-and-white emoji from [Iconify](https://iconify.design) (withicons Kawaii, Fluent Emoji High Contrast) | None |
| Doodles | Real doodles from Google's [Quick, Draw!](https://quickdraw.withgoogle.com/data), 8 for each of 208 kid-friendly words, kept on our own site | None |
| Emoji | Colour emoji from Iconify (Fluent, Noto, OpenMoji, Twemoji) | None |
| Clip art, Photos | [Pixabay](https://pixabay.com) with safe search on | Optional proxy, see [worker/README.md](worker/README.md) |

Keeping it kid-safe:

- A search for a blocked word (weapons, alcohol, rude words…) shows "Let's look
  for something else!" and nothing is fetched. The list is in `src/lib/search/safety.ts`.
- Every result's name or tags go through the same list.
- Only hand-picked Iconify sets are searched, Pixabay runs with `safesearch=true`,
  and the proxy repeats the word checks so they can't be skipped.
- Every Quick, Draw! doodle in `public/quickdraw/` was looked at before it was added.
  To refresh them, run `npm run quickdraw` and look at the new ones before committing.

Each saved picture keeps its credit and licence.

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
