# Evelyn's Trace Studio

An iPad tracing app: pick a cute stencil, snap a toy photo and see it coloured
in with textas, or bring in any picture. Lay paper on the bright screen, lock it,
and trace.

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

Everything except making new pictures with Make a Picture: the Gallery, Take Toy Photo, Add Photos (from Photos
or Files), Texta Colour, Lock Screen, and Save Outline (Save Image, Copy, Print).
Drawings already made with Make a Picture work offline too.

All pictures are stored on the iPad itself (IndexedDB). Nothing is uploaded; Make a
Picture sends only the words asked for.

## Make a Picture (online)

Evelyn says or types what she'd like to trace ("a bunny riding a bike"), and Google Gemini
draws it as a simple black-outline colouring page. Kept drawings go in the Gallery with a
**MADE** tag and open on the tracing screen; they work offline afterwards.

**With the Gemini app (how it works now, no setup, no extra cost)**

1. Tap **Make a Picture**, say or type what to draw (or tap an idea), tap **Open Gemini**.
   The app copies a full colouring-page request and opens Gemini.
2. In Gemini, tap the message box, **Paste**, and send. When the picture comes, **press and
   hold** it and tap **Copy**.
3. Come back to Trace Studio: it opens at **Got your picture?** Tap **Paste Picture**
   (tap the small Paste bubble the iPad shows). If Copy wasn't there, save the picture to
   Photos instead and tap **Choose from Photos**.

Words on a kid-safety list are refused before anything is copied. Guided Access (below)
stops app switching, so turn it off to use this. Whether the link opens the Gemini app or
the Gemini website is up to the iPad; both work.

**Built in (optional)**: with a Gemini API key and the small relay in
[`worker/`](worker/README.md), Make a Picture draws inside the app in one tap, with daily
limits. The API costs a few cents per picture (no monthly fee); a Gemini app subscription
doesn't cover it. Once set up, the button uses this instead of the Gemini app.

## The Gallery

One gallery holds everything: the app's own drawings (People, Girls, Characters,
Animals, Treats) and every picture, Make a Picture drawing and texta colouring added on
this iPad. The chips
along the top narrow it down; **Pictures** and **Texta** show only what was added here.

## Texta Colour

Texta Colour is how the app turns pictures into something to trace: as if the picture
had been coloured in with felt-tip markers on white paper. It keeps the photo's detail
(wood grain, fur) as drawn lines, makes the colours bright and flat like marker ink, adds
marker strokes that follow the shapes, and draws bold black outlines around the main
shapes (not around texture).

- **Take Toy Photo** colours the photo in straight away and shows it, ready to trace.
- **Add Photos** colours the new pictures in too (the switch is on unless turned off).
- In the Gallery: tap **Select**, choose pictures (or **Select All**), tap **Texta Colour**.
- On the tracing screen, while a photo is shown: tap **Texta Colour**.

It is all made on the iPad (`src/lib/texta.ts`, in a worker), in a second or two, and
kept next to the picture; the picture itself is never changed. Texta colourings have a
**TEXTA** tag in the Gallery and save with **Save Outline** as PNG.

The old **Black Sketch** (black line drawings) and **Search Online** were taken out in
December 2026: the sketches were poor to trace and the search wasn't used.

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

## Deploy (free) with GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds, tests and publishes the
app on every push to `main`.

1. Push this folder to a GitHub repository.
2. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or run the workflow from the **Actions** tab). The app goes live at
   `https://<your-username>.github.io/<repo-name>/`.

Updates: push a change and the installed app picks it up the next time it is
opened or brought back to the front while online (it checks for a new version
then, and when the connection comes back), and reloads itself once to run it.
Offline, it keeps working with the version it has. Pictures, texta colourings and
settings are kept in the iPad's storage (IndexedDB/localStorage), never in the
app's code cache, so updates never touch them.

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

- React + TypeScript + Vite; `vite-plugin-pwa` builds our own service worker
  (`src/sw.ts`) that precaches every file for offline use. Pages are network-first,
  code is stale-while-revalidate, and cleanup deletes only old `app-shell-*` caches.
  `src/lib/sw-register.ts` registers it and handles update checks and the reload.
- Fonts (Fraunces, Quicksand, Nunito, Caveat) are bundled, not loaded from Google.
- `src/lib/texta.ts` restyles photos as texta colour drawings on the device, so it
  needs no server. `src/lib/restyle/` runs it in a worker (with the page as fallback)
  and holds its image filters.
- `src/lib/db.ts` keeps pictures and their texta colourings in IndexedDB.
- Screens follow the design canvas: Gallery, Toy Photo, Ready to Trace toast,
  Trace Lock, Save Outline, Add Photos, Colouring In, Trace Any Picture.

See [CLAUDE.md](CLAUDE.md) for how changes are built, checked and shipped.
