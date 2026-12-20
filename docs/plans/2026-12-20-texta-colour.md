# Texta Colour for Take Toy Photo

**Goal:** Take Toy Photo turns a real photo into a "texta colour" drawing (felt-tip
markers on white paper, with black outlines) instead of only a black line sketch.
It must work offline on the iPad, like the rest of the app.

## Approach

All on the device, in plain TypeScript (`src/lib/texta.ts`), run in the outline worker:

1. **Lab colour, lightly smoothed.** A small guided filter removes camera noise but keeps
   detail such as wood grain.
2. **Marker shades.** Brightness is stretched only when its range is squashed, gets a soft
   S-curve, then goes into soft-edged bands (65 % banded, 35 % real shading). Colour comes
   from a heavier smoothing, is lifted ×1.2 to ×2 (greys stay grey) and capped so it is
   never neon. Near-white, colourless parts become bare paper; pale colours never do.
3. **Drawn detail.** A difference of box blurs darkens fine dark lines (grain, hair).
4. **Marker strokes.** Noise smeared along the edge direction (line integral convolution
   over a structure-tensor flow field, up and down where there is no edge), stronger in
   darker shades.
5. **Black ink outlines**, the hard part: texture must not get outlines.
   - median filter (r = 5 px at 1000 px) removes thin texture but keeps steps sharp;
   - gradients of L*, a*, b*, each weighted by how coherent they are over a window
     (texture gradients cancel out, edges agree);
   - non-max suppression, hysteresis with an absolute contrast floor and a density cap
     (at most ~2 % of the picture), long pieces only;
   - plus small high-contrast marks (eyes, mouths) next to really dark pixels.
   - Very dark marks are filled solid black.

## Integration

- Engine/worker: new `texta` request → JPEG (`EngineIO.encodeColour`), 1000 px long side.
- `PictureRecord.texta`, `Subject { kind: 'texta' }`.
- Take Toy Photo makes the texta colouring and the black sketch, then opens the texta one.
- Stage shows texta pictures like photos (fade starts at 0, size), with a pill note;
  photos get a **Texta Colour** button.
- Gallery tiles tagged **TEXTA** (All and Sketches); they can be deleted on their own.
- Save Outline saves the texta picture as PNG.

## Results

Before → after → the hand-made target, on the cup photo:
![cup](../specs/img/2026-12-20-texta-colour-cup.jpg)

Test fixtures (cat, coffee, astronaut, cup):
![fixtures](../specs/img/2026-12-20-texta-colour-fixtures.jpg)

## Known limits

- Edges with almost no contrast in the photo (the cup's base against the table) get no
  outline: classical filters can't tell them from the grain beside them. A learned model
  (segmentation or style transfer, e.g. ONNX in the browser) could, at a cost of several MB
  offline download; left for later.
- Busy textures (cat fur) still get some short squiggly outlines.
- Colours stay true to the photo's hue (a salmon-pink cup stays salmon-pink); it doesn't
  "imagine" a cleaner colour as a person would.
- Takes about 2 s for a 1000 px picture on a desktop machine; untested on an iPad.
