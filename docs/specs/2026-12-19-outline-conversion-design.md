# Spec: Better "any picture → traceable outline" conversion

> **Superseded (2026-12-20):** Black Sketch and the outline pipeline described here were removed. Texta Colour is now how pictures are turned into something to trace; see [`docs/specs/2026-12-20-texta-default-design.md`](../specs/2026-12-20-texta-default-design.md).

Date: 2026-12-19 · Status: draft for review · Scope: `src/lib/sketch.ts`, `src/lib/images.ts`, `src/components/Stage.tsx`, `src/components/BatchScreen.tsx`, `src/App.tsx`, `src/lib/db.ts`, `src/lib/export.ts`

## 1. Goal

Whatever picture comes in (a toy photo, a photo from the camera roll, a colour emoji, a kawaii icon, a Quick, Draw! doodle, Pixabay clip art), turn it into **clean, single, continuous black lines on a white or transparent background** that a child can trace through paper on an iPad. It must stay fully on-device and offline, with the sliders responding at once.

"Traceable" means, and the tests check for:

1. **One line per edge.** No double outlines along strokes the picture already has.
2. **Closed, connected contours** around the main shapes, with few broken dashes.
3. **Little clutter.** No speckle or texture noise (fur, grass, JPEG ringing) and no lone dots.
4. **Even, controllable weight.** Line width is set on purpose and stays round, never blocky.
5. **Crisp at any size.** No visible pixel stair-steps when scaled up on the Stage, when locked, or when printed.

## 2. How it works today (analysis)

Pipeline (`sketchAlpha`, `src/lib/sketch.ts:128`): luminance → two-pass box blur (radius 1–5 from Smoothness) → Sobel magnitude → global percentile threshold (keep 2.5–14 % of pixels, from Line Darkness) → threshold → remove pixels with fewer than 2 neighbours → 3×3 dilate for "bold". Runs on the main thread at most 1000 px (`SKETCH_MAX`), then is encoded to PNG.

Measured on a 1000×750 image (desktop V8 in Node; expect an iPad to be 2–4× slower): bold 48 ms, fine 30 ms, soft 42 ms. Of that, gray+blur takes 11 ms, Sobel 4 ms and a radius-2 dilate 11.5 ms. PNG encode/decode (`toBlob`, `loadImage`) comes on top of that and wasn't measured. The 20 existing tests pass.

### 2.1 Quality problems

| # | Problem | Where | Effect on tracing |
|---|---|---|---|
| Q1 | **Double lines on line art.** Sobel fires on both sides of a dark stroke. Checked: an 8 px black bar gives `....####....####....` | `sketch.ts:128` | Doodles, kawaii icons, B/W emoji and clip-art outlines (most Search results) come out as two parallel lines. This is the worst problem. |
| Q2 | **No thinning.** The thresholded gradient is a band 2–4 px wide, with no non-maximum suppression | `sketch.ts:136-143` | Lines are lumpy and uneven, and "bold" makes them blobs |
| Q3 | **One global threshold for the whole image** (`percentile`) | `sketch.ts:89-102` | A high-contrast area eats the budget, so faint but important outlines (a face on a pale background) disappear while the busy area is cluttered |
| Q4 | **The fixed "keep %" ignores content.** A simple icon has far fewer edge pixels than 2.5–14 %, so the threshold drops to its `max*0.04` floor and picks up JPEG noise | `sketch.ts:100,132` | Speckles around flat clip art and emoji |
| Q5 | **Speck removal is pixel-level only** (fewer than 2 neighbours) | `sketch.ts:148` | Short fragments and blobs of 3–30 px stay |
| Q6 | **Texture isn't separated from structure.** A box blur smooths edges as much as texture | `sketch.ts:42` | Fur, hair, grass and fabric turn into scribbles. Raising Smoothness to fix that also blurs away real outlines |
| Q7 | **Transparency and colour are lost on import.** `normalizePhoto` flattens onto white and re-encodes as JPEG q0.9 | `images.ts:43-49` | Icon and emoji edges get ringing (feeding Q4), and the clean alpha silhouette (the best outline for a PNG icon) is thrown away |
| Q8 | **Aliased downscale.** A single `drawImage` from as much as 2048 px down to 1000 px | `images.ts:60` | Stair-stepped, noisy gradients on fine detail |
| Q9 | **Square dilation kernel** | `sketch.ts:106`, `images.ts:78-88` | Blocky ends and corners on bold and Lock lines |
| Q10 | **Raster output is 1000 px at most** | `images.ts:6`, `export.ts` | Pixelated when the Stage scales up (up to 6×), in Lock mode and in printed outlines |
| Q11 | Only grayscale gradients | `toGray` | Colour boundaries of equal brightness are weak (rare, minor) |

### 2.2 Performance and correctness problems

| # | Problem | Where |
|---|---|---|
| P1 | Every slider tick re-runs the **whole** pipeline (gray, blur, Sobel) even when only Line Darkness changed, which only needs a new threshold | `Stage.tsx:36-53` |
| P2 | All processing **runs on the main thread**, so pinch and drag gestures stutter while a sketch is made, and the batch screen blocks between frames | `images.ts:66`, `BatchScreen.tsx:41` |
| P3 | Each preview **round-trips through PNG**: encode (`toBlob`), make a blob URL, decode in `<img>` | `images.ts:66-74` |
| P4 | Lock mode **decodes the PNG it just made**, re-thresholds it (which loses the "soft" grey) and dilates with an O(n·r²) loop | `images.ts:78-88` |
| P5 | Dilation is O(w·h·r²). A separable or distance-transform version is O(w·h) whatever the radius | `sketch.ts:106` |
| P6 | **Line style isn't kept.** The batch screen's Bold/Fine/Soft choice is lost: the Stage always remakes with `style: 'bold'` | `Stage.tsx:44` |
| P7 | **Sketch settings aren't kept with the picture.** Darkness and Smoothness live only in `trace.current` (localStorage). Reopening a picture resets the sliders to 72/45 while the saved sketch may have been made with other values, so the sliders don't match what is shown | `trace.ts:31`, `db.ts:8` |
| P8 | The pixel cache is keyed by the `Blob` object (a `WeakMap`), so it is empty again after every reload or IDB read | `images.ts:53` |
| P9 | There are no quality-regression tests and no benchmark | `__tests__/sketch.test.ts` |

## 3. Design

### 3.1 Overview

```
picture (Blob)
  └─► decode + good downscale (createImageBitmap, stepped halving), keep alpha
        └─► classify:  LINE ART │ FLAT ART (icons, emoji, clip art) │ PHOTO
              ├─ LINE ART  → "ink" route:    adaptive threshold of dark strokes → thin to centreline
              ├─ FLAT ART  → "region" route: colour quantize → region borders ∪ alpha silhouette
              └─ PHOTO     → "edge" route:   contrast stretch → edge-preserving smooth →
                                             colour gradient → non-max suppression → hysteresis
        └─► 1 px centreline mask
              └─► cleanup: drop components shorter than L (from Smoothness), bridge gaps ≤ g px
                    └─► stroke: distance-transform thickening to the target width (round)
                          ├─► preview: putImageData onto a <canvas> (no PNG)
                          ├─► saved:   PNG once, when the slider settles / on leaving the Stage
                          └─► (phase 3) vector: contour trace → smoothed SVG paths
```

Everything runs in a **Web Worker**. The UI thread only sends a bitmap and parameters, and draws the mask it gets back.

### 3.2 Input preparation (fixes Q7, Q8)

- `normalizePhoto` keeps **PNG when the source has transparency** (or is ≤ 1024 px and has few colours), otherwise JPEG as now. Flattening to white happens only in the processing step, which keeps the alpha channel alongside.
- Decode with `createImageBitmap(blob, { resizeWidth, resizeHeight, resizeQuality: 'high' })` when available, otherwise stepped 2× `drawImage` halving down to the working size.
- Working size goes from 1000 to **1200 px on the long side**. Phase 1's speed-ups pay for it, and the width can be adjusted after measuring.

### 3.3 Picture-type classifier (fixes Q1, Q4)

Cheap statistics on a 256 px thumbnail, all at once:

- `lightFrac`: share of pixels with L > 0.85 (paper)
- `darkFrac`: share with L < 0.35
- `midFrac` = 1 − light − dark
- `colours`: number of populated bins in a 4×4×4 RGB histogram holding > 0.3 % of pixels
- `alphaFrac`: share of pixels that are transparent

Rules (to be tuned against the fixture set in §5):

- **LINE ART** if `lightFrac + alphaFrac > 0.6` and `midFrac < 0.12`: a light background with dark strokes and few mid-tones.
- **FLAT ART** if `colours ≤ 24`, or `alphaFrac > 0.1`.
- otherwise **PHOTO**.

The chosen type is saved on the record. A small kid-friendly chip row on the Stage ("Drawing · Cartoon · Photo") shows it and lets an adult override it. Auto stays the default.

### 3.4 The three routes

**Ink route (line art).** Strokes are already lines, so the app keeps them rather than finding their edges.
1. Gray (alpha → white). Local threshold with Sauvola, window ≈ 2 % of the long side, computed with integral images in O(n).
2. Ink = dark pixels. Line Darkness moves the threshold a little (it picks up fainter pencil).
3. Thin to a 1 px centreline (Zhang-Suen), then re-thicken in the common stroke step. Every input then gets a consistent line weight.

**Region route (flat art, emoji, icons).**
1. Quantize colours with median-cut to k colours. k = 4–12 from Smoothness (smoother means fewer colours, so fewer inner lines).
2. Mode filter (3×3 majority) to drop anti-aliasing fringe.
3. Border pixels are those where the label changes. Add the alpha silhouette border (alpha crossing 50 %).
4. Line Darkness decides which borders stay: only borders whose ΔE between the two colours is above a threshold, so pale shading borders go first.

**Edge route (photos).**
1. Robust contrast stretch (1st to 99th percentile of L). Optionally CLAHE-lite on 8×8 tiles for dark or flat photos.
2. Edge-preserving smoothing: **guided filter** (O(n), from box filters, which the code already has) or 2–3 iterations of a fast bilateral approximation. Smoothness sets the radius and ε. This flattens texture while keeping outlines (Q6).
3. Gradient: Sobel on L plus the colour channels, keeping the per-pixel max (Q11).
4. **Non-maximum suppression** along the gradient direction gives 1 px ridges (Q2).
5. **Hysteresis**: high threshold from a percentile of the **NMS ridge pixels only** (not all pixels, which fixes Q4), low = 0.4 × high. Keep weak ridges connected to strong ones. Line Darkness moves the percentile.
6. Optional local normalisation: divide the gradient by a large-radius local mean of the gradient before thresholding, so faint outlines on pale areas survive (Q3).

### 3.5 Cleanup (fixes Q5)

- Label 8-connected components of the 1 px mask (two-pass union-find, O(n)). Drop components whose pixel count (≈ length) is below `L = (0.004 + 0.02·smooth) × diagonal`.
- Bridge gaps: for each endpoint (exactly one neighbour), look ≤ g px (g ≈ 0.6 % of diagonal) along its direction for another component's pixel and draw a straight bridge. This closes outlines so they can be traced (goal 2).

### 3.6 Stroke (fixes Q9, P4, P5)

- Euclidean distance transform of the centreline mask (Felzenszwalb, O(n)). Ink where distance ≤ w/2, with a 1 px anti-aliased edge, so caps and joins come out round.
- Widths at 1200 px: Fine 1.5 px, Bold 3.5 px, Lock = current × 1.6 (as `stencilStroke` does now). Soft = Fine at 190 alpha, as now.
- Lock mode reuses the cached centreline in the worker, so it needs no PNG decode.

### 3.7 Worker and caching (fixes P1, P2, P3, P8)

- `src/lib/sketch.worker.ts`, a module worker (`new Worker(new URL('./sketch.worker.ts', import.meta.url), { type: 'module' })`). vite-plugin-pwa already precaches the emitted chunk, so it works offline.
- Messages:
  `load {key, bitmap}` → `analysis {type}`;
  `render {key, jobId, params}` → `mask {jobId, w, h, alpha: ArrayBuffer}` (transferred).
  A newer `jobId` supersedes older ones, so stale renders are dropped.
- Cache per `key` (the record id, not the Blob): stage 1 prep (gray, alpha, labels); stage 2, from Smoothness, the smoothed gradient or quantized labels; stage 3, from Line Darkness, the centreline. A Line Darkness change re-runs only stage 3 plus the stroke. Keep the last 3 keys (LRU).
- The Stage draws the mask straight onto a `<canvas>` (`putImageData` of black + alpha) inside the existing transform wrapper, replacing the `<img src=blobURL>` for sketches.
- PNG encoding (`OffscreenCanvas.convertToBlob` in the worker) happens only when the settings settle (≥ 600 ms idle) or the Stage closes. That PNG is what goes to IDB and Save Outline.
- Fallback: if `Worker` or `OffscreenCanvas` is missing, the same pure functions run on the main thread (the current behaviour), so nothing breaks on older iPadOS.

### 3.8 Persistence (fixes P6, P7)

Extend `PictureRecord` with an optional field (no IDB migration, `db.ts` version stays 1):

```ts
sketchParams?: { v: 2; type: 'line' | 'flat' | 'photo'; darkness: number; smoothness: number; style: LineStyle };
```

- `newTrace()` for a sketch subject takes its darkness and smoothness from `sketchParams` when present.
- The Stage passes `record.sketchParams.style` (default 'bold') instead of the hard-coded `'bold'`.
- Batch saves the params it used.
- Old records without `sketchParams` keep their stored sketch until the sliders are first touched (as now), then get v2 params.

### 3.9 Vector output (phase 3, fixes Q10)

- Trace the stroked ink mask's contours (marching squares with sub-pixel interpolation on the anti-aliased alpha), simplify (Ramer–Douglas–Peucker, ε ≈ 0.5 px), and fit smooth curves (Catmull-Rom → cubic Bézier). Emit an SVG `<path>` with fill-rule evenodd.
  - *As built:* the outline's one-pixel centreline is followed instead and drawn as SVG strokes at the pen width with round ends. The drawn ink has too little anti-aliasing for its edges to come out smooth. See the plan's Phase 3 notes.
- Use: the Stage renders the SVG (crisp at 6× and in Lock), Save Outline exports a PNG rasterised at 2400–3000 px from the SVG, and offers "Save as SVG" for printing at any size.
- Write it in-house (about 250 lines). Don't use potrace, which is GPL. An Unlicense tracer such as imagetracerjs is an acceptable alternative after review.

### 3.10 UI changes (kept small and kid-friendly)

- Sliders unchanged: Line Darkness (how many lines) and Smoothness (how much small detail). Their meanings now hold for every picture type.
- New: a "Picture is: Drawing · Cartoon · Photo" chip row under the sliders for sketch subjects, with the auto choice preselected.
- The Batch screen keeps Bold/Fine/Soft, and adds nothing more.

## 4. Non-goals

- ML background removal or subject segmentation (models are tens of MB and run slowly on older iPads). This may come back as an optional phase 4.
- Any server-side processing. The app stays offline-first and nothing is uploaded.
- Changing how stencils (built-in vector art) render.

## 5. Acceptance criteria and tests

**Fixture corpus** (`src/__tests__/fixtures/`): synthetic images made in code (bar, ring, filled shape with an outline, two-tone, noise texture, gradient), plus about 12 small CC0/MIT images, each ≤ 300 px: 3 Quick, Draw! doodles (already in `public/quickdraw`), 3 Iconify kawaii or emoji (MIT/Apache, licence noted), 3 photos of toys or animals, 3 clip-art pieces.

**Automated checks** (vitest):

| Check | Pass |
|---|---|
| Single line: an 8 px and a 2 px black bar → ink route → exactly one run of ink per row | 1 run |
| Thin centreline before stroking: no 2×2 fully inked block in the centreline mask | 0 blocks |
| Closed shape: filled circle → outline is one component, with an Euler number of 0 (one hole) | yes |
| Clutter: a noise-texture square inside a flat frame at Smoothness 45 → ≥ 90 % of ink lies on the frame | ≥ 90 % |
| Blank in, blank out (all routes) | 0 ink |
| Classifier: synthetic + fixture types correct | ≥ 11/12 fixtures |
| Line Darkness monotonic: more darkness → ink count doesn't go down | yes |
| Params persist: a record made with Fine/30/80 reopens with those values | yes |

**Performance budgets**, measured by `npm run bench` (Node), with checks by hand on an iPad (target: 9th-gen iPad, A13):

| Operation at 1200 px | Budget (iPad) |
|---|---|
| Line Darkness change → new preview drawn | ≤ 60 ms |
| Smoothness change → new preview | ≤ 200 ms |
| First sketch of a new photo (decode + classify + render) | ≤ 600 ms |
| Longest main-thread task while sketching | ≤ 16 ms (worker path) |
| Lock mode bold version | ≤ 40 ms |

**Visual review**: `npm run contact-sheet` renders every fixture × 3 routes × 3 styles to `dist-review/contact.html` via Playwright, for an adult to look over before merging changes to the algorithm.

## 6. Risks and open questions

1. **Classifier mistakes** (for example a photo of a drawing). The override chips are the safety net, and the corpus tuning is the main lever.
2. **Safari `OffscreenCanvas`**: 2D works from iPadOS 16.4 and `createImageBitmap` resize options from 17. Feature-detect, then fall back as described above.
3. **Memory**: the cache holds about 8 Float32 planes × 1.44 M px ≈ 46 MB per key. Keep only one full key plus small thumbnails, or store planes at Uint8 or Uint16 where precision allows.
4. **Open question**: should Line Darkness also control **line width** (as it does for stencils via `stencilStroke`) rather than only line count? The spec keeps the current meaning (count) and leaves width to the style.
5. **Open question**: should Search results that are already line art (doodles, high-contrast emoji) skip conversion and be traced as they are? The ink route gives nearly the same result with consistent weight, so the spec proposes always converting.
