# Plan: Texta Colour by default; remove Black Sketch and Search Online

Spec: [`docs/specs/2026-12-20-texta-default-design.md`](../specs/2026-12-20-texta-default-design.md)

1. **Remove Search Online**: `SearchDialog`, `src/lib/search/`, search tests, the
   Add Photos tab, App wiring, `worker/` proxy, `public/quickdraw/`, the quickdraw
   script, and `VITE_SEARCH_PROXY` in the deploy workflow.
2. **Remove Black Sketch**: sketch subject, live outline on the Stage (Smoothness,
   Picture type, vector lines), sketch fields on records, SVG export, the outline
   pipeline and its tests.
3. **Slim the image code** to what Texta Colour uses; rename `lib/outline` → `lib/restyle`.
4. **Texta everywhere**: Take Toy Photo (texta only), Add Photos switch, Gallery Select
   and the Texta filter, colouring many pictures at once.
5. **Keep old data safe**: forget remembered sketches, ignore stored sketch blobs.
6. **Tests**: rewrite client tests for texta; update gallery, trace, db, export, morph.
7. **Check**: `npm test`, `npm run build`, browser run of the built app.
8. **Docs**: README, this plan, the spec, superseded notes, CLAUDE.md.
9. **Ship**: pull request, merge to `main` (deploys).
