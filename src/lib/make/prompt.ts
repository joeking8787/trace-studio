/**
 * The fixed instructions that wrap Evelyn's words before they go to Gemini.
 * Used by the relay (worker/); kept here so it is tested with the app.
 */
export function buildPrompt(words: string): string {
  return [
    "A simple black-and-white line drawing for a young child to trace, like a page from a children's colouring book.",
    `The picture: ${words}.`,
    'Thick, clean, smooth black outlines on a plain white background.',
    'No shading, no grey, no colour, no filled-in areas, no text, no letters, no border or frame.',
    'Cute and friendly, centred, filling most of the page, with only a few small details.',
    'Wholesome and suitable for a five-year-old.',
  ].join(' ');
}

/** A picture's name from her words: "a bunny riding a bike" → "Bunny riding a bike". */
export function titleFrom(words: string): string {
  const t = words.trim().replace(/^(an?|the)\s+/i, '').replace(/[.!?]+$/, '').slice(0, 40).trim();
  return t ? t[0].toUpperCase() + t.slice(1) : 'My Picture';
}
