/**
 * Kid-safety checks for Make a Picture, shared by the app and the relay (worker/).
 *
 * The app refuses words on this list before anything is sent, and the relay repeats
 * the check so it can't be skipped. Gemini's own safety filters come after both.
 */
const BLOCKED = new Set(
  `gun guns pistol rifle shotgun revolver bullet bullets ammo weapon weapons knife knives dagger sword swords axe
  bomb bombs grenade explosion explosive missile war army soldier soldiers kill killing killer murder dead death die dying
  blood bloody gore skull skulls skeleton coffin grave tombstone corpse zombie zombies devil demon satan hell horror scary
  beer wine cocktail liquor vodka whiskey alcohol drunk champagne cigarette cigar smoking vape drug drugs
  syringe pill pills cannabis marijuana weed
  sex sexy nude naked nudity bikini lingerie underwear briefs bra thong breast breasts boob boobs butt
  condom porn erotic
  middle-finger vomit vomiting puke poo poop
  hate racist nazi swastika stupid idiot dumb ugly fight fighting punch
  jail prison handcuffs crime criminal thief casino gambling`.split(/\s+/).filter(Boolean),
);

/** Longest request, in letters. */
export const MAX_WORDS = 80;

/** Lower-case words of any text: "Beer-Mug 2" → ["beer", "mug"]. */
const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter(Boolean);

/** True if the text contains a blocked word or two-word phrase (like "middle finger"). */
export function isBlocked(text: string): boolean {
  const w = words(text);
  return w.some((x, i) => BLOCKED.has(x) || (i > 0 && BLOCKED.has(`${w[i - 1]}-${x}`)));
}

/** Tidies what she typed or said: letters, numbers, spaces and simple punctuation, at most 80 letters. */
export function cleanWords(s: string): string {
  return s.replace(/[^\p{L}\p{N} ,.'!?-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_WORDS).trim();
}

/** Things to draw, for the idea chips. */
export const IDEAS = [
  'a unicorn eating ice cream', 'a cat flying a rocket', 'a dinosaur at the beach', 'a bunny riding a bike',
  'a princess with a puppy', 'a mermaid and a turtle', 'a teddy bear having a picnic', 'an owl reading a book',
  'a fairy house in a mushroom', 'a giraffe wearing a hat', 'a dragon blowing bubbles', 'a girl with a kite',
  'a panda on a skateboard', 'a cupcake with sprinkles', 'a castle on a cloud', 'a koala in a tree',
  'a puppy in a bath', 'a butterfly garden', 'a penguin building a snowman', 'an elephant with balloons',
  'a ballerina bear', 'a hot air balloon', 'a frog on a lily pad', 'a kitten in a teacup',
];

/** Three different ideas, picked with `rand` (Math.random by default). */
export function pickIdeas(rand: () => number = Math.random, n = 3): string[] {
  const pool = [...IDEAS];
  const out: string[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}
