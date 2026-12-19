/**
 * Kid-safety word checks, shared by the app and the search proxy.
 *
 * Used three ways: a search for one of these words is refused before any
 * network call; any result whose name, title or tags contain one is dropped;
 * and the proxy repeats both checks so they can't be skipped.
 */
const BLOCKED = new Set(
  `gun guns pistol rifle shotgun revolver bullet bullets ammo weapon weapons knife knives dagger sword swords axe
  bomb bombs grenade explosion explosive missile war army soldier tank kill killing killer murder dead death die dying
  blood bloody gore skull skulls skeleton coffin grave tombstone corpse zombie zombies devil demon satan hell horror scary
  beer wine cocktail liquor vodka whiskey alcohol drunk sake champagne tumbler cigarette cigar smoking smoke vape drug drugs
  syringe needle pill pills cannabis marijuana weed
  sex sexy nude naked nudity bikini lingerie underwear briefs bra thong kiss kissing lips breast breasts boob boobs butt
  eggplant condom porn erotic hot-tub
  middle-finger finger-middle vomit vomiting puke poo poop pile-of-poo toilet
  hate racist nazi swastika stupid idiot dumb ugly fight fighting punch boxing
  jail prison handcuffs police-gun crime criminal thief
  casino gambling slot money dollar banknote`.split(/\s+/).filter(Boolean),
);

/** Lower-case words of any text: "Beer-Mug 2" → ["beer", "mug"]. */
const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter(Boolean);

/** True if the text contains a blocked word or two-word phrase (like "middle finger"). */
export function isBlocked(text: string): boolean {
  const w = words(text);
  return w.some((x, i) => BLOCKED.has(x) || (i > 0 && BLOCKED.has(`${w[i - 1]}-${x}`)));
}

/** Trims a typed search to letters, spaces and dashes, at most 40 characters. */
export function cleanQuery(q: string): string {
  return q.toLowerCase().replace(/[^a-z \-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}

/** Kid words mapped to the words the picture sources use. */
const SYNONYMS: Record<string, string> = {
  kitty: 'cat', kitten: 'cat', puppy: 'dog', doggy: 'dog', bunny: 'rabbit', dino: 'dinosaur', dinosaurs: 'dinosaur',
  cupcake: 'cake', unicorns: 'unicorn', teddy: 'teddy bear', bear: 'bear', choo: 'train', plane: 'airplane',
  aeroplane: 'airplane', ufo: 'flying saucer', boat: 'sailboat', bike: 'bicycle', sweets: 'candy', lolly: 'lollipop',
  bug: 'ladybug', fishy: 'fish', birdie: 'bird', horsey: 'horse', piggy: 'pig', moo: 'cow', smiley: 'smiley face',
};

/** The query to send to sources, with a kid word swapped for its usual name. */
export function expand(q: string): string {
  return SYNONYMS[q] ?? q;
}
