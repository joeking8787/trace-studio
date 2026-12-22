# Spec: Make a Picture (Gemini line drawings)

Date: 2026-12-22 · Status: built · Without a relay, the toolbar button now opens the
[Gemini app hand-off](2026-12-22-gemini-handoff-design.md) instead of being hidden.

## Goal

Evelyn says or types what she wants to trace ("a bunny riding a bike"). The app asks
Google Gemini for a simple black-outline colouring-page drawing of it, and she traces it.
This works only while the iPad is online. Everything else stays offline, and the drawing
stays on the iPad once it's kept.

Non-goals: colour pictures (Texta Colour already does that), editing a drawing by
talking to it, sharing or uploading anything except the words she asks for.

Anti-goals (a failure even if it works): anything scary or grown-up reaching her; a
surprise bill; the app breaking or looking broken offline or before it's set up; her
getting lost outside the app.

## Who uses it

Evelyn, by herself, while the iPad is online. A grown-up sets it up once (Gemini API key
plus a small relay), following `worker/README.md`.

## What she sees

**Toolbar**: a new **Make a Picture** button (sparkle wand, butter yellow), between Add
Photos and Save Outline. It is shown only when the app was built with a relay address
(`VITE_PICTURE_RELAY`), so nothing half-working appears before setup.

**The Make a Picture dialog** (same look as Add Photos):

```
 Cancel            Make a Picture              [ Draw it! ]
                 3 more today
 ┌────────────────────────────────────────────────────────┐
 │ What should I draw?                                     │
 │ [ a bunny riding a bike                             ]   │
 │  Tap 🎤 on the keyboard to say it                        │
 └────────────────────────────────────────────────────────┘
  Ideas:  (a unicorn eating ice cream) (a cat in a rocket) (a dinosaur at the beach) 🔀
```

- A big text box (up to 80 letters), keyboard opens straight away; the iPad keyboard's
  microphone lets her say it.
- Three idea chips she can tap to fill the box; 🔀 shows three new ones.
- **Draw it!** is off until there are words.

**While drawing** (usually 5–20 seconds): the box is replaced by a pencil wiggling and
"Drawing your picture…", with Cancel. Updates are held off meanwhile (`holdUpdates`).

**The result**: the drawing large on white paper, and three buttons:
**Trace it!** (keeps it and opens the tracing screen), **Try Again** (same words, a new
drawing), **Change Words** (back to the box). Closing without Trace it keeps nothing.

**Kind messages instead of errors**

| When | She sees |
|---|---|
| iPad offline | "Make a Picture needs the internet. Ask a grown-up to connect the iPad." (Draw it! off) |
| A word on the safety list | "Let's draw something else! How about…" + idea chips |
| Gemini refuses or returns no picture | "I couldn't draw that one. Try different words!" |
| Today's limit reached | "That's all the new pictures for today. Come back tomorrow!" |
| Anything else (relay down, timeout 60 s) | "The drawing didn't work. Please try again." |

## Where kept drawings go

- A new `PictureRecord` with `source: 'made'`, named from her words ("Bunny riding a
  bike"), the words kept in `prompt`. The picture itself is stored like any added picture.
- Gallery: shows under **All** and **Pictures**, with a **MADE** tag (butter yellow)
  instead of PICTURE. Select, Delete and Texta Colour work as for any picture.
- Tracing screen: opens as a picture with Picture Fade at none (it's already a line
  drawing). Texta Colour works on it too.

## Safety and cost (layers)

1. **App**: the words are checked against the kid-safety word list before anything is
   sent (`src/lib/make/safety.ts`, the list Search Online used, trimmed to 80 letters).
2. **Relay** (`worker/`, Cloudflare Worker, free): repeats the word check, accepts only
   requests from the app's address, wraps the words in fixed instructions (child-friendly
   colouring page, black outlines on white, no text), asks Gemini with its strictest
   safety settings, and returns only a picture.
3. **Daily limit**: the app counts pictures per day (default 20) and the relay keeps its
   own count (when its KV store is set up), so a copied address can't run up a bill.
4. **Google**: Gemini's own filters, plus a monthly budget alert/cap on the Google Cloud
   billing account (README step).

## Data changes

- `PictureRecord.source` gains `'made'`; new optional `prompt?: string`. Old records load
  unchanged; no database version change.
- localStorage `trace.made` = `{ day: 'YYYY-MM-DD', count }` for the daily count.

## Pictures already on the iPad

Unchanged. Nothing is migrated.

## Ground rules this changes

"No network calls" becomes "no network calls, except Make a Picture, which talks only to
your own relay, is hidden until set up, and says so kindly when offline". `CLAUDE.md`
updated.

## Checks

- Unit tests (`make.test.ts`, `make-dialog.test.ts`): safety words and ideas, prompt and
  names, the app's relay client (each error, offline, daily limit, not set up), the relay
  (Gemini request shape and key header, model setting, origin, word check, refusal, its
  own limit, preflight), the dialog flow (draw → Trace it!, blocked, refused, offline,
  limit, Cancel), the toolbar button only when set up, and the MADE tag.
- Browser run of the built app with the relay mocked: the whole flow, Try Again after a
  refusal, offline message, the tracing screen and Gallery tile, the toolbar at 1180,
  1024, 820 and 768 px wide (labels wrap onto two lines on an upright iPad), and a build
  without a relay showing no button. No console errors except the deliberate refusal.
- Not tried against the live Gemini API (no key here): the first real picture after
  setup is the final check.
