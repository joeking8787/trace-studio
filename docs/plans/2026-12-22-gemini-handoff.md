# Plan: Gemini hand-off

Spec: [Gemini hand-off design](../specs/2026-12-22-gemini-handoff-design.md)

## Steps

1. `src/lib/make/handoff.ts`: `GEMINI_URL`, `handoffPrompt(words)` ("Create an image: " +
   `buildPrompt`), `savePending/loadPending/clearPending` (30 min), `copyText` (Clipboard
   API with a hidden-textarea fallback), `readClipboardImage` (`navigator.clipboard.read`,
   first `image/*` item; `null` if none; throws `'denied'` if not allowed/supported).
2. `prompt.ts`: "suitable for a five-year-old" → "suitable for children".
3. `GeminiHandoffDialog.tsx` (steps `ask` / `back`), sharing the ideas, safety check and
   styles with `MakePictureDialog`.
4. App: toolbar button always shown; dialog chosen by `relayUrl()`; on start and on
   `visibilitychange` → visible, a pending hand-off reopens the dialog at step 2; keep via
   the existing `keepMade`.
5. Toolbar: drop `canMake`; six tools always (wrapping labels on narrow screens).
6. Tests: handoff lib, dialog flow (copy + link, blocked, paste ok / empty / denied,
   Photos, Cancel forgets), toolbar.
7. Browser check: both steps, paste with a granted clipboard, return reopening step 2.

## Known limits

See the spec: link target (app vs website), no pre-filled request, paste permission.
Can only be tried for real on the iPad.
