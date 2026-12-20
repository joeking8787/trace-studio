# Phase 4 evaluation: subject focus (background removal)

> **Superseded (2026-12-20):** Black Sketch and the outline pipeline described here were removed. Texta Colour is now how pictures are turned into something to trace; see [`docs/specs/2026-12-20-texta-default-design.md`](../specs/2026-12-20-texta-default-design.md).

Date: 2026-12-19. Status: **evaluated, not built. Decision (2026-12-19): leave subject focus out.** Look at option 2 again only if busy photos turn out to be common.

## Question

The plan's Phase 4: "On-device background removal so photos lose background clutter. Look at small segmentation models (< 10 MB, WASM or WebGPU) against iPad performance before committing to it."

Idea: find the main subject of a photo, then drop outline lines that are well outside it. The subject's own edge and a small margin are kept.

## What was compared

1. **Border colour model (no download).** Learn the background's colours from the picture's border ring: k-means, 4 colours, at 256 px. Grow the background inward through similar colours, without crossing strong colour steps. What's left is the subject. A confidence check skips focus unless all of these hold:
   - the subject covers 3–85 % of the picture
   - the border colours explain at least 80 % of the border
   - the subject is one compact piece: edge length² / (4π·area) below 6, where a disc is 1
2. **U²-Net-p**, a general "main subject" (salient object) detector:
   - model: 4.6 MB ONNX, Apache-2.0
   - runs in the browser with onnxruntime-web 1.31 (MIT) on its WebAssembly backend, with one thread. That's what an iPad web app gets without cross-origin isolation.
   - input 320×320, mask thresholded at 0.5

Test pictures:
- the three photo fixtures (cat close-up, coffee cup on a wooden table, astronaut in front of a flag and shuttle)
- two synthetic "toy" pictures: the teddy icon on a plain floor with light falloff, grain and a soft shadow, and the dog icon on a busy photo. There's no real toy photo among the fixtures, so these are only stand-ins.

Focus was applied to the app's own Phase 2 outlines, at Line Darkness 72, Smoothness 45, bold. Lines more than 2 % of the picture's diagonal outside the mask were dropped.

## Results

Timings are desktop Chromium. An iPad will be slower: expect 2–4× for WebAssembly on an older iPad. That hasn't been measured.

| Picture | Border model | U²-Net-p | Ink removed: border model | Ink removed: U²-Net-p |
|---|---|---|---|---|
| Cat close-up | skipped (shape check) | good mask, keeps the cat | — | 3 % |
| Coffee on wood | good mask | good mask, cleaner | 13 % | 21 % |
| Astronaut, flag, shuttle | skipped (busy border) | good: drops flag and shuttle | — | 21 % |
| Teddy on plain floor (synthetic) | very good | very good | 0 % | 0 % |
| Dog on busy photo (synthetic) | skipped (busy border) | keeps the dog and part of the person | — | 25 % |

![Masks: dimmed parts are background](img/2026-12-19-subject-focus-masks.jpg)

![Outlines now, with border-model focus, with U²-Net-p focus](img/2026-12-19-subject-focus-outlines.jpg)

| | Border model | U²-Net-p |
|---|---|---|
| Time per new picture (desktop) | about 40 ms | about 1.35 s (plus 0.4 s once, to load the model) |
| Extra download (compressed) | none | about 7.8 MB: model 4.1 MB, runtime 3.7 MB. The whole app is about 0.6 MB today. |
| Runs | in the outline worker, plain TypeScript | in a worker; needs the ONNX runtime's WebAssembly (15 MB uncompressed) |
| Licences | ours | Apache-2.0 (U²-Net weights), MIT (onnxruntime-web) |

## Findings

- **The free method helps least where help is needed.** It is only confident on plain backgrounds, and there the Phase 2 photo route already gives clean outlines (teddy: 0 % removed). Coffee is the one real gain (13 %).
- **Without the shape check, the free method can be confidently wrong.** On the cat close-up, the cat touches the border and shares colours with the background, so the first version kept only fragments of the eyes and nose. Focus would have erased real lines. The shape check catches this on all five pictures, but five pictures is a small sample.
- **U²-Net-p removes real clutter on busy photos** (astronaut, coffee: about a fifth of the ink, all of it background). It isn't perfect: on the dog test it also kept part of the person behind.
- **Its costs are large for this app:**
  - a download about 13× the size of the whole app (fine over Wi-Fi once, but the app is meant to work offline from the first visit)
  - 1.35 s per new picture on desktop, likely 3–6 s on an older iPad. That's once per picture, not per slider move: the mask can be kept with the record.
  - memory use on iPad hasn't been measured. The runtime's WebAssembly heap is the main risk on older iPads.

## Options

1. **Don't add subject focus.** The Phase 2 photo route already copes with plain backgrounds, which are the usual toy photos. No cost.
2. **Optional "Clean up busy photos" download (U²-Net-p).** Off by default, with a one-off 7.8 MB download behind a setting. It would run only on pictures read as photos, once per picture in a worker, with the mask saved with the record and a chip to turn focus off for a picture. Before building it, time it and check memory on the oldest iPad the app supports.
3. **Border model only.** Free and fast, but the gain is small (one picture in five here) and it needs a careful confidence check to avoid erasing lines.

Recommendation: **option 1 for now, option 2 if busy photos turn out to be common.** Option 3's gain is too small to justify the risk of erasing lines.
