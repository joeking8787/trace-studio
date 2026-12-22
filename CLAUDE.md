# Trace Studio: notes for AI assistants

An offline iPad tracing web app (PWA) for a young child. React + TypeScript + Vite,
`vite-plugin-pwa`, pictures kept in IndexedDB on the iPad. See [README.md](README.md)
for what the app does and how it is put on the iPad.

## Ground rules

- **Works offline, always.** Everything runs on the device: no servers, no network calls,
  no online APIs, no fonts or scripts from a CDN. New assets must be precached
  (`vite.config.ts` → `injectManifest.globPatterns`).
- **One exception: Make a Picture** (added 2026-12-22 at the user's request). It talks
  only to the user's own relay (`worker/`, Cloudflare Worker holding the Gemini key),
  whose address comes from `VITE_PICTURE_RELAY` at build time (GitHub variable
  `PICTURE_RELAY_URL`). With no address the button opens the Gemini app hand-off instead
  (`GeminiHandoffDialog`, `src/lib/make/handoff.ts`): copy the request, open
  `gemini.google.com/app`, paste the picture back. Offline the relay version says so kindly.
  Safety words are checked in the app and again in the relay (`src/lib/make/safety.ts`);
  daily limits in both. Don't add other network features without being asked.
- **Updates must never touch the user's things.** Pictures, drawings and settings live in
  IndexedDB/localStorage only, never in Cache Storage. The service worker (`src/sw.ts`)
  deletes only outdated `app-shell-*` caches (rule in `src/lib/sw-caches.ts`). Hold off the
  update reload during work that mustn't be interrupted with `holdUpdates()`
  (`src/lib/sw-register.ts`), as `BatchScreen` does.
- **Kid-friendly.** Plain words a child or parent understands in the UI ("Colouring it in
  with textas…", not "Processing"). Big touch targets. Nothing that can lead out of the app, except Open Gemini in the
  hand-off (asked for by the user).
- **Texta Colour is the one picture transformation** of stored pictures (`src/lib/texta.ts`, run in a worker
  by `src/lib/restyle/`). Black Sketch and Search Online were removed on purpose
  (2026-12-20); don't bring them back unless asked.
- Pictures are never changed: transformations are kept next to the picture in its record.
- Keep old data loading: records and remembered tracing screens from older versions must
  not break the app (see `loadTrace`).
- Australian/British spelling in the UI: colour, texta.

## Default build process for a feature

When asked to build a feature, follow these steps in order. Don't stop to ask between
them unless a decision is genuinely the user's to make.

1. **Plan.** Read the code that the feature touches. Write a short plan in
   `docs/plans/YYYY-MM-DD-<topic>.md` (goal, approach, steps, known limits).
2. **Design spec.** For anything that changes what the app does or looks like, write or
   update `docs/specs/YYYY-MM-DD-<topic>-design.md`: what changes, where in the UI, data
   changes, what happens to pictures already on the iPad. Mark older specs that it
   replaces as superseded at the top.
3. **Branch.** Work on `claude/<topic>`, never straight on `main`.
4. **Build with tests.** Add or update Vitest tests in `src/__tests__/` alongside the code.
   Image work: also look at the result on real photos (the fixtures in
   `src/__tests__/fixtures/` or photos the user sent) and iterate until it looks right.
5. **Check.** All of these must pass:
   ```bash
   npm test
   npm run build
   ```
   For UI changes, run the built app (`npm run preview`, port 4173) with Playwright
   (Chromium is pre-installed) through the changed flows, take screenshots, and check
   there are no console errors. Use a test agent for this if it helps.
6. **Docs.** Update README.md, the plan/spec, and this file if the rules change.
7. **Ship by default.** Commit, push the branch, open a pull request on GitHub, and
   **merge it into `main`**. Pushing to `main` runs `.github/workflows/deploy.yml`, which
   tests, builds and publishes to GitHub Pages; the installed app updates the next time
   it is opened online. Do this without asking first; report the PR link, and say if the
   deploy failed.

   In cloud sessions `gh pr create` may be blocked; use the REST API:
   ```bash
   gh api repos/joeking8787/trace-studio/pulls -f title='…' -f head='claude/<topic>' -f base='main' -F body=@body.md
   gh api -X PUT repos/joeking8787/trace-studio/pulls/<n>/merge -f merge_method=merge
   gh api repos/joeking8787/trace-studio/actions/runs --jq '.workflow_runs[0] | {status, conclusion, html_url}'
   ```

## Layout

- `src/App.tsx`: screens and flows (Gallery, Stage, colouring many pictures, dialogs).
- `src/components/`: `Stage` (tracing screen), `GalleryScreen`, `BatchScreen`
  (colouring many pictures), `AddPhotosDialog`, `MakePictureDialog`, `GeminiHandoffDialog`, `SavePopover`,
  `Toolbar`, `StencilArt`.
- `src/lib/texta.ts`: the Texta Colour filter (pure code, tested without a browser).
- `src/lib/restyle/`: worker engine, client with page fallback, image IO, filters.
- `src/lib/db.ts` (IndexedDB), `trace.ts` (what's on the tracing screen), `export.ts`
  (Save Outline), `images.ts` (photo import, `makeTexta`).
- `src/sw.ts` (service worker), `src/lib/sw-register.ts` (registration, update checks,
  reload once), `src/lib/sw-caches.ts` (cache names, cleanup rule).
- `src/data/stencils.ts` + `public/library/`: the built-in drawings.
- `src/components/MakePictureDialog.tsx`, `GeminiHandoffDialog.tsx`, `src/lib/make/` (safety
  words and ideas, the prompt, the relay client and daily count, the Gemini hand-off), `worker/` (the relay and its setup README).
- `docs/plans/`, `docs/specs/`: plans and design specs, newest dated last.
