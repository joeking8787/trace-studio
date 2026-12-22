# Spec: Make a Picture with the Gemini app (hand-off)

Date: 2026-12-22 · Status: built · Works alongside: [Make a Picture (relay)](2026-12-22-make-a-picture-design.md)

## Goal

Evelyn (8) can get a Gemini drawing to trace **using the Gemini app already on her iPad**,
with no API key, relay or per-picture cost. Trace Studio writes the request for her, opens
Gemini, and takes the picture back in.

Non-goals: controlling the Gemini app, reading her Photos automatically.

Anti-goals: a confusing round trip she can't finish; losing her place when she comes back.

## When it's used

The **Make a Picture** toolbar button is now always shown:

- App built **without** a relay (today): the hand-off described here.
- App built **with** a relay (`VITE_PICTURE_RELAY`): the built-in Make a Picture, unchanged.

## What she sees

**Step 1: what to draw** (dialog "Make a Picture", "Gemini draws it, you trace it")

```
 Cancel             Make a Picture              [ Open Gemini ✨ ]
 ┌───────────────────────────────────────────────────────────┐
 │ What should I draw?                                        │
 │ [ a bunny riding a bike                               ]    │
 └───────────────────────────────────────────────────────────┘
  Ideas: (…) (…) (…) 🔀
  ① In Gemini, tap the message box and Paste, then send.
  ② When the picture comes, press and hold it, then tap Copy.
  ③ Come back to Trace Studio and tap Paste Picture.
```

**Open Gemini** (a real link to `https://gemini.google.com/app`, new window) first copies
the full request, e.g. *"Create an image: a simple black-and-white line drawing … The
picture: a bunny riding a bike. …"* (the same colouring-page instructions as the relay
uses). The words are checked against the kid-safety list first; blocked words get "Let's
draw something else!" and nothing opens.

**Step 2: bring it back.** When she returns to Trace Studio (the app becomes visible
again, or is reopened, within 30 minutes), the dialog reopens here by itself:

```
 Cancel             Got your picture?                     
        "a bunny riding a bike"
   [ 📋 Paste Picture ]        [ 🖼 Choose from Photos ]
   Didn't work? [Open Gemini again]  [Copy the words again]
```

- **Paste Picture** reads the copied picture (iPadOS shows its own small "Paste" bubble
  to tap). No picture copied: "There's no picture to paste yet. In Gemini, press and hold
  the picture and tap Copy." Paste not allowed: same message plus the Photos tip.
- **Choose from Photos**: for when she tapped Save instead of Copy (newest photo first).
- The picture is kept as a **MADE** drawing named from her words, and opens on the tracing
  screen unfaded, exactly as the relay version does.
- Cancel forgets the hand-off.

## Data

- Same record shape as the relay version: `source: 'made'`, `prompt`.
- localStorage `trace.handoff` = `{ words, at }` while she's away; cleared on keep or
  Cancel, ignored after 30 minutes.

## Ground rules this changes

"Nothing that can lead out of the app" gets one exception: Open Gemini, which the user
asked for. Guided Access (README tip) blocks app switching, so it must be off to use it.

## Known limits (to check on the iPad)

- Whether the link opens the Gemini **app** or the Gemini website: that's up to iPadOS
  and the Gemini app. The website works too (she's signed in the same way).
- Gemini can't take the request pre-filled from a link, so she pastes it.
- Pasting a picture needs iPadOS's paste permission bubble; Photos is the fallback.
