# Spec: Texta Colour as the one picture transformation

Date: 2026-12-20 · Status: built · Replaces: Black Sketch ([outline conversion spec](2026-12-19-outline-conversion-design.md)) and Search Online

## Goal

Make **Texta Colour** the way every picture is turned into something to trace, and take
out what isn't used:

- **Black Sketch** gave poor pictures to trace (grain and texture became tangles of lines).
- **Search Online** isn't used.

## What the app does now

| Where | Before | Now |
|---|---|---|
| Take Toy Photo | Texta colouring + black sketch; opens the texta colouring | Texta colouring only; opens it |
| Add Photos | "Also turn them into sketches" switch | "Also colour them in with textas" switch (on by default) |
| Add Photos tabs | Photos · Files · Search Online | Photos · Files |
| Gallery chips | All · Pictures · Sketches · … | All · Pictures · Texta · … |
| Gallery Select | Black Sketch (n) · Delete | Texta Colour (n) · Delete |
| Many pictures at once | "Making black sketches", line style chips | "Colouring in with textas", no options |
| Tracing screen, photo | Picture Fade, Size, Black Sketch, Texta Colour | Picture Fade, Size, Texta Colour |
| Tracing screen, texta | Picture Fade, Size, Black Sketch | Picture Fade (starts at none), Size |
| Tracing screen, sketch | Line Darkness, Smoothness, Picture type | (gone) |
| Save Outline | PNG, plus SVG for sketches | PNG |
| Library drawings | Line Darkness | unchanged |

Texta Colour itself is unchanged: see [the texta colour plan](../plans/2026-12-20-texta-colour.md).

## Code

- `src/lib/restyle/` (was `src/lib/outline/`): `engine` (texta requests only), `client`
  (worker with page fallback), `io` (decode, JPEG), `worker`, and only the filters
  Texta Colour uses (`filters`, `morph`, `colour`).
- Removed: `src/lib/sketch.ts`, `useOutline.ts`, the outline routes, pipeline, vector and
  classifier, `src/lib/search/`, `SearchDialog`, the Pixabay proxy (`worker/`), the
  Quick, Draw! doodles (`public/quickdraw/`, ~0.9 MB less to download) and their scripts.
- `src/lib/pixels.ts` holds the shared `Pixels` and `Bytes` types.
- `PictureRecord` loses `sketch`, `sketchSvg` and `sketchParams`; `TraceState` loses
  `smoothness`; `Subject` loses `sketch`.

## Pictures already on the iPad

- Old sketches stay inside stored records but are no longer read or shown. They go when
  their picture is deleted.
- A tracing screen remembered on a black sketch opens the Gallery instead (`loadTrace`
  drops subjects of unknown kinds).
- Pictures saved by Search Online stay as ordinary pictures (`source: 'online'`).

## Checks

- Unit tests: texta, client (worker, fallback, errors), gallery (no Black Sketch, Sketches
  or Search), trace (old sketch forgotten), db, export, images, morph.
- Browser run of the built app: an old remembered sketch, Take Toy Photo, Add Photos with
  texta on, colouring in, the Texta filter and Save Outline, with no console errors.
