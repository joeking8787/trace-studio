# Plan: Better outline conversion

> **Superseded (2026-12-20):** Black Sketch and the outline pipeline described here were removed. Texta Colour is now how pictures are turned into something to trace; see [`docs/specs/2026-12-20-texta-default-design.md`](../specs/2026-12-20-texta-default-design.md).

Spec: [`docs/specs/2026-12-19-outline-conversion-design.md`](../specs/2026-12-19-outline-conversion-design.md)

**Approach:** measure first, then make it fast without changing how it looks (Phase 1), then improve quality route by route behind the new architecture (Phase 2), then add vector output (Phase 3). Every task follows TDD: write the failing test, implement, then `npm test && npm run build` green and commit. Each phase can ship on its own.

**Module layout at the end:**

```
src/lib/outline/
  prep.ts        decode, downscale, gray/alpha planes, stats thumbnail
  classify.ts    picture-type classifier
  filters.ts     boxBlur, guidedFilter, sobelColour, nms, hysteresis, sauvola
  quantize.ts    median-cut + mode filter + region borders
  morph.ts       zhangSuenThin, components, bridgeGaps, distanceTransform, stroke
  pipeline.ts    staged, cached render(key, params) → centreline → stroked mask
  vector.ts      (phase 3) contours → simplified Bézier SVG
  worker.ts      message handling over pipeline.ts
  client.ts      main-thread API: load(), render(), toPng(), with a fallback when no worker
src/lib/sketch.ts  kept as a thin shim over outline/ (no import changes needed elsewhere)
```

## Status (2026-12-19)

Phases 0 to 3 are done on `claude/outline-conversion-plan`. Phase 2 and Phase 3 notes are at the end of this section.

Desktop Node timings at 1000×750 (`npm run bench`; an iPad will be slower):

| | Before | After |
|---|---|---|
| Line Darkness change, bold | 46.5 ms + PNG encode, decode in `<img>` | 11.4 ms, in the worker, drawn straight to a canvas |
| Lock mode bold lines | PNG decode + 11.3 ms dilate + PNG encode | 11.2 ms from the cached picture, no PNG |
| Dilate r1 / r2 | 10.3 / 11.3 ms | 6.2 / 8.1 ms |
| Main-thread long tasks while dragging Line Darkness (Chromium) | not measured | none |

How it differs from the plan below:
- Module layout: the pure stages stay in `src/lib/sketch.ts`. `src/lib/outline/` holds `morph.ts`, `pipeline.ts`, `engine.ts` (the shared worker/page service), `io.ts`, `worker.ts` and `client.ts`. The live-outline hook is `src/lib/useOutline.ts`.
- `SKETCH_MAX` is still 1000. Raise it to 1200 only after timing on an iPad.
- Task 1.6 (stepped downscale) made no measurable difference in Chromium. The expected gain on Safari hasn't been checked.
- Worker and page decodes differ by about 0.01 % of pixels with the high-quality smoothing, so they aren't bit-identical. The pipeline's output is identical to the old `sketchAlpha` for the same pixels.

Still to check by hand on an iPad: sliders feel instant, Lock, Save Outline (PNG and SVG), the batch screen, the type chips, and the page fallback on iPadOS < 16.4.

### Phase 2 notes

What landed:
- Each picture is guessed as a drawing, flat colour art (cartoon/icon) or a photo (`src/lib/outline/classify.ts`), and the outline uses a route for that type (`routes.ts`): ink thinning for drawings, colour-region borders for flat art, guided-filter edges for photos. All 14 real fixtures in `src/__tests__/fixtures/` are classified right.
- Every route ends with the same cleanup: drop specks, bridge small gaps, thin to a one-pixel centreline, then draw with round discs.
- The tracing screen has "Drawing · Cartoon · Photo" chips under Picture. The guess is lit until the person picks one, and the pick is saved in `sketchParams.type`. The batch screen always uses the guess.
- Pictures with see-through parts are kept as PNG on import. Everything else is still JPEG 0.9.
- `npm run contact-sheet` writes `dist-review/contact.html`, with every fixture's outline next to its picture.
- The live outline is now made as soon as a sketch opens, so the guessed type shows right away. Opening a picture doesn't save its stored sketch again. An outline is always saved to the record it was made for, even after switching pictures.

Desktop Node timings at 1000 px (`npm run bench`):

| Picture | First outline | Line Darkness change | Smoothness change | Lock |
|---|---|---|---|---|
| Doodle (drawing) | 110 ms | 55 ms | 97 ms | 2 ms |
| House (flat) | 205 ms | 34 ms | 188 ms | 5 ms |
| Cat (photo) | 259 ms | 124 ms | 274 ms | 9 ms |

Against the budgets (about 20 ms desktop for Line Darkness, 200 ms for Smoothness, 600 ms first outline), these full-size numbers are over for Line Darkness on every type and for Smoothness on photos. The main cost is the cleanup that follows every threshold change: thinning, gap bridging and removing specks. Even the shared cleanup alone takes 20–26 ms.

**Fixed with previews (2026-12-19).** While a slider moves, the outline is made from a half-size copy of the picture, about 4× fewer pixels, with its own caches. The full-size outline follows 200 ms after the last change, and only the full size is saved or turned into SVG. The worker builds the half-size caches in idle time after each full outline, so the first drag is quick too. Pictures under 600 px, and Lock, always use full size.

| Per change, desktop Node, 1000 px | Line Darkness, full | Line Darkness, preview | Smoothness, full | Smoothness, preview |
|---|---|---|---|---|
| Doodle | 57 ms | 14 ms | 98 ms | 23 ms |
| House | 36 ms | 11 ms | 194 ms | 54 ms |
| Cat photo | 122 ms | 17 ms | 253 ms | 57 ms |

In Chromium, dragging Line Darkness on a 1000 px photo reaches the screen in 15–30 ms per step, measured from input to canvas draw and including the worker round trip. The full size replaces the preview about 0.2 s after letting go. The preview can lose fine texture and thin colour strips (the house loses part of an inner roof line), and that's visible only while dragging.

Known weaknesses, checked by eye on the contact sheet:
- Dog ears on the flat fixtures still show two lines about 4 px apart, where a dark outline meets a darker fill.
- Photos with busy texture (fur, grass) are still cluttered at high Line Darkness. The texture test allows up to 20 % ink in a textured patch, not the 10 % first planned.
- A drawing set to "Photo" gives double lines around each stroke. That's the point of the chips, but nothing warns about it.

### Phase 3 notes

How it differs from Task 3.1: the vectoriser follows the **centrelines**, not the edges of the drawn ink. A first version traced the ink's edges as the spec said. At app sizes the strokes have only two alpha levels (full ink, plus one 40 % edge pixel), so those edges kept the pixel stair-steps and came out thinner than the lines. Every outline is already a one-pixel centreline drawn with a round pen, so `src/lib/outline/vector.ts` now:
- follows the centreline pixels as lines, split where lines meet or end (a diagonal step that a side step already covers is ignored, so corners aren't read as tiny triangles)
- splits lines at sharp corners, judged over 3 pixels each side, so smoothing can't round them off
- smooths out stair-steps (two passes of a [1 2 1] average), simplifies (RDP, 0.5 px), and fits Catmull-Rom curves
- emits one SVG `<path>` of strokes at the outline's pen width, with round caps and joins, and lighter ink for Soft

`maskToSvg` still handles a plain ink mask, by thinning it and working out the pen width from the ink per pixel of line.

What landed:
- Masks carry their centreline and pen. The worker answers `svg` requests (`client.svg(mask)`).
- Tracing screen: the canvas is the live preview while a slider moves. Once it settles (600 ms) the SVG replaces it. Lock shows an SVG with double-width strokes.
- Records keep `sketchSvg` next to `sketch` (the PNG stays for thumbnails and as a fallback). Pictures from before Phase 3 get their SVG the first time they are opened and a slider is moved.
- Save Outline draws the SVG at 2400 px on the long side (2688 px with the margin). The popover adds "Save as SVG", turned and flipped as on screen, on white.
- Turning by 90° no longer adds a pixel to the saved picture's size (cos 90° rounding).

Timings at 1200 px, desktop Node (`npm run bench`), centreline to SVG: doodle 7 ms, house 12 ms, cat photo 46 ms (budget 80 ms). SVGs are smaller than the PNGs (doodle 5 KB against 10 KB).

Checked in Chromium: the SVG shows after opening and after a slider settles, the canvas shows while dragging, Lock, the 2688 px save, and the downloaded SVG. Not checked: Safari and iPad. That covers drawing SVG images onto a canvas for the big PNG, and whether the share sheet accepts `.svg` files; if not, the popover downloads the file instead.

---

## Phase 0: Baseline (½ day)

### Task 0.1: Benchmark script
- Create `scripts/bench.ts`: synthetic 1200×900 photo-like and line-art images. Time each stage of `sketchAlpha` and the whole run for each style, median of 7 runs.
- Add `"bench": "vitest bench"` with `src/__tests__/outline.bench.ts` (vitest `bench()`), so no new tooling is needed.
- Record the baseline numbers in the PR description.

### Task 0.2: Fixture corpus and quality helpers
- `src/__tests__/fixtures/synthetic.ts`: generators `bar(w)`, `ring()`, `outlinedBlob()`, `twoTone(rgbA, rgbB)`, `noiseSquareInFrame()`, `blank()`.
- `src/__tests__/fixtures/*.png`: about 12 small CC0/MIT images (see spec §5), with a `LICENSES.md` giving the source of each.
- `src/__tests__/helpers/metrics.ts`: `inkRuns(row)`, `has2x2(mask)`, `components(mask)`, `eulerNumber(mask)`, `inkFractionInside(mask, rect)`.
- Add the spec §5 checks as `it.todo` (or `it.fails`) so the gap is visible. Q1 (`inkRuns` on the 8 px bar === 1) **fails today**, as confirmed.

---

## Phase 1: Speed and correctness, same look (2–3 days)

Visual output must stay pixel-identical, or within ±1 % ink, to the current `sketchAlpha` for the same params. Add a test asserting that.

### Task 1.1: Persist sketch params (P6, P7)
- `src/lib/db.ts`: add an optional `sketchParams` to `PictureRecord` (spec §3.8).
- `src/lib/trace.ts`: `newTrace(subject, params?)` seeds darkness and smoothness from params.
- `src/App.tsx`: `pick()` passes `rec.sketchParams`. `onToyPhoto` and `onSketch` save params. `onSketch(recordId, blob, params)`.
- `src/components/Stage.tsx:44`: use `record.sketchParams?.style ?? 'bold'`.
- `src/components/BatchScreen.tsx:41`: save `{darkness: 72, smoothness: 45, style}` on the record.
- Tests: `db.test.ts` round-trips params. A new `trace.test.ts` case for `newTrace` seeding.

### Task 1.2: Faster morphology (P5)
- `morph.ts`: `dilateSquare(alpha, w, h, r)` as a separable running max (van Herk/Gil-Werman, or two 1D passes with a monotonic deque), O(n) for any r.
- `sketch.ts` `dilate` delegates to it. The existing test "dilate grows a dot into a 3×3 block" must still pass. Add a random-mask test against the old O(r²) version for r = 1..4.

### Task 1.3: Staged cache in the pure pipeline (P1, P8)
- `pipeline.ts`: `createPipeline()` returns `{ load(key, pixels), render(key, params) }`. It caches gray (per key), blurred plus Sobel magnitude (per key + smoothness), and the percentile histogram (per key + smoothness). A darkness-only change re-thresholds from the cached magnitude.
- Keys are record ids, in an LRU of 3.
- Test: a spy shows `sobel` called once across 5 renders that change only darkness. Output equals `sketchAlpha`.

### Task 1.4: Web Worker plus client with fallback (P2)
- `worker.ts`: handles `load`, `render`, `toPng`. Transfer the `ArrayBuffer`. Track the latest `jobId` per key and drop superseded results.
- `client.ts`: `outlineClient()` uses `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })` when `Worker` and `OffscreenCanvas` exist, otherwise calls the pipeline directly on the main thread.
- `vite.config.ts`: check that the worker chunk is in `dist/` and in the workbox precache manifest (`globPatterns` already covers `**/*.js`). Run the check with `npm run build`, then grep `dist/sw.js`.
- Tests: `client.test.ts` in jsdom (no Worker) takes the fallback and returns the same mask. Worker message handling is tested by importing `worker.ts`'s `handle(msg)` directly.

### Task 1.5: Canvas preview, PNG only when settled (P3, P4)
- `Stage.tsx`: for sketch subjects, render `<canvas>` sized to the mask in place of `<img>`, painting black with the mask as alpha. A `useOutline(record, params)` hook in `hooks.ts` returns `{mask, w, h}` from the client (debounce 0 ms for darkness, 80 ms for smoothness).
- PNG encode (`client.toPng(key)`) runs 600 ms after the last change and on unmount. That result goes to `onSketch` (IDB) and to `onShownSketch` (Save Outline).
- Lock bold: `client.render(key, {...params, lock: true})` re-strokes from the cached mask, which replaces `boldSketch`'s decode and re-encode. Remove `boldSketch` once nothing uses it.
- Check by hand on a device or in the iPad simulator: drag and pinch stay smooth while dragging the sliders (Performance panel: no long tasks > 50 ms).

### Task 1.6: Better decode and downscale (Q8)
- `prep.ts`: `decodeToPixels(blob, max)` uses `createImageBitmap` with `resizeQuality: 'high'` when supported, otherwise stepped halving. Raise `SKETCH_MAX` to 1200 only once 1.3–1.5 are measured under budget.
- This changes how it looks slightly (it gets better), so update the ±1 % identity test to compare only at equal input pixels.

**Phase 1 exit:** baseline vs new bench numbers; all the old tests plus the new ones green; build OK; precache includes the worker.

---

## Phase 2: Quality (4–6 days)

Each route sits behind `type` in params. Until 2.6 lands, the classifier is off and `type: 'photo'` maps to the legacy path, so each task can ship alone.

### Task 2.1: Keep alpha, PNG for icons (Q7)
- `images.ts` `normalizePhoto`: detect alpha (scan the decoded thumbnail). If any alpha < 250, re-encode as PNG, otherwise JPEG q0.9 as now.
- `prep.ts` keeps an alpha plane next to the gray one.
- Test: a transparent PNG survives as `image/png` with alpha. An opaque photo stays JPEG.

### Task 2.2: Thinning, components, gap bridging, round stroke (Q2, Q5, Q9)
- `morph.ts`: `zhangSuenThin`, `labelComponents` (union-find), `dropShort(mask, minLen)`, `bridgeGaps(mask, maxGap)`, `distanceTransform` (Felzenszwalb 1D two-pass), `stroke(centre, width, aa=true)`.
- Unit tests: thinning a 7 px bar gives a 1 px line. `dropShort` removes a 10 px fragment and keeps a 200 px line. `bridgeGaps` joins a line broken by a 4 px gap. The stroke of a single dot is a disc whose area is within 15 % of πr².
- Wire into the legacy photo path: threshold → thin → clean → stroke. This alone fixes the lumpy lines.

### Task 2.3: Ink route for line art (Q1)
- `filters.ts`: `sauvola(gray, w, h, win, k)` using integral images (sum and sum of squares).
- `pipeline.ts` route `line`: sauvola → thin → clean → stroke.
- Tests: the 8 px and 2 px bars give one run each. A Quick, Draw! fixture: ≥ 95 % of the original stroke pixels lie within 3 px of output ink, and no row has two runs where the original had one.

### Task 2.4: Region route for flat art (Q4, Q11)
- `quantize.ts`: `medianCut(rgb, alpha, k)`, `modeFilter3(labels)`, `regionBorders(labels, alpha, minDeltaE)`. ΔE comes from a small sRGB→Lab conversion.
- Route `flat`: quantize (k from smoothness) → mode filter → borders ∪ alpha silhouette → thin → clean → stroke.
- Tests: `twoTone(red, green)` gives one border line. A transparent emoji fixture gives a closed outer silhouette (one outer component). A JPEG-ringed icon at default settings gives less than 1 % of ink as components shorter than L.

### Task 2.5: Edge route for photos (Q2, Q3, Q6)
- `filters.ts`: `contrastStretch`, `guidedFilter(I, r, eps)` (box filters reused from `blur`), `sobelColour` (max over L, a, b, or over R, G, B), `nonMaxSuppress(mag, gx, gy)`, `hysteresis(nms, hi, lo)` (BFS from strong pixels), and optional `localNormalise(mag, R)`.
- Percentiles come from NMS ridge pixels only.
- Tests: `noiseSquareInFrame` gives ≥ 90 % of ink on the frame at smoothness 45. A blank image gives no ink. A darkness sweep is monotonic. A faint circle (contrast 12) next to a strong square (contrast 200) has both outlines present.

### Task 2.6: Classifier plus UI chips
- `classify.ts`: stats from a 256 px thumbnail (spec §3.3), returning `'line' | 'flat' | 'photo'`.
- Tune thresholds against the fixtures. Target ≥ 11/12 correct, with a table test listing each fixture's expected type.
- Store the type in `sketchParams.type` the first time it is made.
- `Stage.tsx`: a chip row "Drawing · Cartoon · Photo" (existing `.chips`/`.chip` styles) for sketch subjects. A change re-renders and persists.
- `BatchScreen.tsx`: classify each picture automatically (no UI change).

### Task 2.7: Contact sheet for review
- `scripts/contact-sheet.mjs`: Playwright loads a small page (`scripts/review.html`) that runs `client.ts` on every fixture × route × style, and writes `dist-review/contact.html` plus a PNG. Add `"contact-sheet"` to package.json and `dist-review/` to `.gitignore`.

**Phase 2 exit:** every spec §5 check green; bench within budgets; contact sheet reviewed by an adult; tested on a real iPad with a toy photo, a camera-roll photo, an emoji, a kawaii icon, a doodle and Pixabay clip art.

---

## Phase 3: Crisp at any size (2–3 days)

### Task 3.1: Vectoriser
- `vector.ts`: `traceContours(alpha, w, h)` (marching squares, sub-pixel), `rdp(points, eps)`, `toBezierPath(points)` (Catmull-Rom → cubic), `maskToSvg(mask, w, h): string`.
- Tests: a filled square becomes about 4 corners after RDP. A disc's path area is within 3 % of the raster area. Output parses as SVG in jsdom. Timing: 1200 px doodle ≤ 80 ms (bench).

### Task 3.2: Use the vector on the Stage, in Lock and in export
- Stage: render the SVG for sketch subjects once the settled render finishes (the canvas stays as the live preview while dragging sliders).
- `export.ts`: rasterise the SVG at 2400 px (long side) for Save Outline. Add "Save as SVG" to `SavePopover.tsx`.
- Store `sketchSvg?: string` on the record next to `sketch` (PNG kept for thumbnails and fallback).
- Test: the `renderOutline` canvas size is ≥ 2400 px for a sketch subject.

---

## Phase 4 (optional, not scheduled): subject focus
On-device background removal so photos lose background clutter. Look at small segmentation models (< 10 MB, WASM or WebGPU) against iPad performance before committing to it.

**Evaluated 2026-12-19, not built.** See `docs/specs/2026-12-19-subject-focus-evaluation.md`. In short:
- A free border-colour method only helps where outlines are already clean.
- U²-Net-p (4.6 MB model plus the ONNX runtime, about 7.8 MB compressed, about 13× today's app) clearly removes clutter from busy photos. It takes about 1.35 s per picture on desktop, and hasn't been timed on an iPad.
- Recommended: leave it out for now, or offer it as an optional download if busy photos are common.
- **Decision (2026-12-19): left out.** Look again only if busy photos turn out to be common.

---

## Order and estimates

| Phase | Tasks | Estimate | Ships alone |
|---|---|---|---|
| 0 | 0.1–0.2 | ½ day | yes (tests only) |
| 1 | 1.1–1.6 | 2–3 days | yes: faster, settings kept, same look |
| 2 | 2.1–2.7 | 4–6 days | yes, route by route |
| 3 | 3.1–3.2 | 2–3 days | yes |

Highest value for the effort: **1.1** (a real bug: settings and style are lost), **2.3** (double lines on every doodle, icon and clip-art result), **1.3 + 1.5** (sliders feel instant).
