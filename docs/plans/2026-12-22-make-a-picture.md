# Plan: Make a Picture

Spec: [make a picture design](../specs/2026-12-22-make-a-picture-design.md)

## Approach

The app → your relay (Cloudflare Worker, keeps the Gemini key) → Gemini image model
(`generateContent` with an IMAGE response). The relay returns the PNG/JPEG bytes
directly; the app stores it like an added photo.

Gemini request (REST, `https://generativelanguage.googleapis.com/v1beta/models/<MODEL>:generateContent`,
header `x-goog-api-key`):

```json
{ "contents": [{ "parts": [{ "text": "<fixed colouring-page instructions + her words>" }] }],
  "generationConfig": { "responseModalities": ["TEXT", "IMAGE"], "imageConfig": { "aspectRatio": "1:1" } },
  "safetySettings": [ four categories at BLOCK_LOW_AND_ABOVE ] }
```

The picture is the first `candidates[0].content.parts[].inlineData` (`mimeType`, base64
`data`). The model name is a relay setting (`GEMINI_MODEL`, default
`gemini-3.1-flash-image`) so it can change without touching the app.

## Steps

1. `src/lib/make/safety.ts`: word list, `cleanWords`, `isBlocked`, idea list.
2. `src/lib/make/prompt.ts`: `buildPrompt(words)` (shared by relay and tests), `titleFrom`.
3. `src/lib/make/client.ts`: `RELAY` from `VITE_PICTURE_RELAY`, `makePicture(words, signal)`
   → Blob or a `MakeError` with a kind (`offline | blocked | refused | limit | failed`);
   daily count helpers (`madeToday`, `countMade`, `DAILY_LIMIT`).
4. `worker/index.ts` + `wrangler.toml` + `README.md`: POST `/draw` `{ words }` →
   image bytes; JSON `{ error }` with 400/403/429/422/502; origin check; KV daily count
   (optional binding `COUNTS`, limit `DAILY_LIMIT`).
5. `MakePictureDialog.tsx` (compose → drawing → result, kind messages), Toolbar button
   (only when `RELAY`), `SparkleIcon`, styles.
6. App: `source: 'made'`, keep → record → tracing screen with fade 0; Gallery MADE tag.
7. Deploy workflow passes `VITE_PICTURE_RELAY: ${{ vars.PICTURE_RELAY_URL }}`.
8. Tests: safety, prompt, client (mock fetch: success, each error, timeout, daily count),
   relay (origin, blocked, Gemini request shape, picture/none/limit), dialog flow, gallery tag.
9. Browser check of the built app with the relay mocked in Playwright.

## Known limits

- Needs the grown-up setup (Gemini API key with billing, Cloudflare Worker) before the
  button appears. A paid Gemini app subscription doesn't cover the API.
- The relay address is visible in the app's code; the origin check, word list and daily
  limits are what stop misuse, plus a Google budget cap.
- Gemini can still draw something odd; Try Again is one tap, and nothing is kept unless
  she taps Trace it.
- Not checked against the live Gemini API here (no key in this environment); the request
  follows Google's documented format and the model name is changeable in the relay.
