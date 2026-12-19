export type Category = 'People' | 'Girls' | 'Characters' | 'Animals' | 'Treats';

export interface Stencil {
  id: string;
  name: string;
  category: Category;
  /** Outline path, drawn in a 100 × 100 box. Unset for a picture drawing (see `src`). */
  d?: string;
  /** Where the face (two eyes and a smile) sits in that box. */
  fx?: number;
  fy?: number;
  /**
   * A picture drawing instead of a path: a square PNG of black ink on a transparent
   * background, kept in `public/library/` (precached, so it works offline).
   */
  src?: string;
}

const rows: [string, Category, string, number, number][] = [
  ['Girl', 'People', 'M26 48 Q26 24 50 24 Q74 24 74 48 Q74 70 50 72 Q26 70 26 48Z M35 25 A10 10 0 1 0 26 35 M65 25 A10 10 0 1 1 74 35 M28 42 Q40 30 50 37 Q60 30 72 42 M36 72 L30 93 L70 93 L64 72', 50, 53],
  ['Boy', 'People', 'M26 40 Q28 16 50 16 Q72 16 74 40 L92 43 M27 40 Q27 74 50 74 Q73 74 73 40 M38 74 Q30 80 30 94 L70 94 Q70 80 62 74', 50, 54],
  ['Ballerina', 'People', 'M32 32 A18 18 0 1 1 68 32 A18 18 0 1 1 32 32Z M44 15 A6 6 0 1 1 56 15 M44 50 L42 62 M56 50 L58 62 M28 64 Q40 56 50 62 Q60 56 72 64 Q60 72 50 68 Q40 72 28 64Z M44 70 L42 94 M56 70 L58 94', 50, 34],
  ['Astronaut', 'People', 'M22 46 A28 28 0 1 1 78 46 A28 28 0 1 1 22 46Z M32 46 Q32 30 50 30 Q68 30 68 46 Q68 62 50 62 Q32 62 32 46Z M50 18 L50 9 M47 6 A3 3 0 1 1 53 6 A3 3 0 1 1 47 6 M34 72 L30 94 L70 94 L66 72', 50, 46],
  ['Princess', 'People', 'M27 52 Q27 30 50 30 Q73 30 73 52 Q73 74 50 76 Q27 74 27 52Z M34 32 L36 14 L44 24 L50 10 L56 24 L64 14 L66 32 M27 52 Q21 74 26 92 M73 52 Q79 74 74 92', 50, 56],
  ['Sleepy Moon', 'Characters', 'M20 58 A30 30 0 1 1 80 58 A30 30 0 1 1 20 58Z M24 44 Q38 14 74 28 L86 18 M83 11 A4 4 0 1 1 83 19 A4 4 0 1 1 83 11 M32 72 h0.1 M70 70 h0.1', 50, 60],
  ['Leaf Frog', 'Characters', 'M22 62 Q22 42 50 42 Q78 42 78 62 Q78 84 50 84 Q22 84 22 62Z M28 47 A10 10 0 1 1 46 43 M54 43 A10 10 0 1 1 72 47 M40 28 Q50 10 68 18 Q60 34 40 28Z M45 27 L62 19', 50, 64],
  ['Hamster', 'Animals', 'M20 62 Q20 34 50 34 Q80 34 80 62 Q80 86 50 86 Q20 86 20 62Z M27 41 A7 7 0 1 1 38 34 M62 34 A7 7 0 1 1 73 41 M44 76 Q50 70 56 76 Q56 84 50 84 Q44 84 44 76Z', 50, 58],
  ['Flower Lamb', 'Characters', 'M30 40 Q30 26 44 28 Q50 18 58 26 Q72 24 72 40 Q82 48 74 58 Q76 74 60 74 Q50 82 40 74 Q24 74 26 58 Q18 48 30 40Z M26 50 L14 55 M74 50 L86 55 M66 22 A5 5 0 1 1 76 22 A5 5 0 1 1 66 22 M71 10 L71 14 M60 22 L64 22 M78 22 L82 22', 50, 54],
  ['Berry Bear', 'Characters', 'M24 60 Q24 38 50 38 Q76 38 76 60 Q76 84 50 84 Q24 84 24 60Z M28 42 Q26 14 50 14 Q74 14 72 42 Q50 34 28 42Z M44 14 L50 5 L56 14 M40 26 h0.1 M50 22 h0.1 M60 26 h0.1', 50, 62],
  ['Star Friend', 'Characters', 'M50 8 L61 36 L91 37 L67 55 L76 85 L50 68 L24 85 L33 55 L9 37 L39 36Z', 50, 50],
  ['Axolotl', 'Animals', 'M26 50 Q26 28 50 28 Q74 28 74 50 Q74 72 50 72 Q26 72 26 50Z M26 40 L12 32 M26 48 L9 48 M26 56 L12 64 M74 40 L88 32 M74 48 L91 48 M74 56 L88 64 M38 72 Q40 88 50 90 Q60 88 62 72', 50, 52],
  ['Bunny', 'Animals', 'M38 40 Q28 6 40 8 Q48 10 46 38 M62 40 Q72 6 60 8 Q52 10 54 38 M24 62 Q24 38 50 38 Q76 38 76 62 Q76 84 50 84 Q24 84 24 62Z', 50, 62],
  ['Cat', 'Animals', 'M22 44 L25 16 L41 31 Q50 28 59 31 L75 16 L78 44 Q82 76 50 80 Q18 76 22 44Z M14 56 L4 54 M14 63 L4 65 M86 56 L96 54 M86 63 L96 65', 50, 54],
  ['Boba Tea', 'Treats', 'M28 30 L72 30 L66 88 Q50 92 34 88Z M22 30 L78 30 M56 30 L64 6 M39 80 h0.1 M50 82 h0.1 M61 80 h0.1', 50, 54],
];

const slug = (name: string) => name.toLowerCase().replace(/\s+/g, '-');

/** Picture drawings, split out of one sheet by `scripts/split-sprites.py`. */
const GIRLS = [
  'Jumping Joy', 'Beret Girl', 'Twirl Dancer', 'Book Reader',
  'School Day', 'Bubble Gum', 'Sun Hat', 'Cozy Sweater',
  'Super Girl', 'Skateboarder', 'Butterfly Friend', 'Happy Overalls',
  'Roller Skater', 'Teddy Hug', 'Confetti Party', 'Rainy Day',
];

export const STENCILS: Stencil[] = [
  ...rows.map(([name, category, d, fx, fy]): Stencil => ({ id: slug(name), name, category, d, fx, fy })),
  // A relative URL, so it works wherever the app is hosted (see `base` in vite.config.ts).
  ...GIRLS.map((name): Stencil => ({ id: slug(name), name, category: 'Girls', src: `library/${slug(name)}.png` })),
];

export const CATEGORIES: Category[] = ['People', 'Girls', 'Characters', 'Animals', 'Treats'];

export function stencilById(id: string): Stencil | undefined {
  return STENCILS.find((s) => s.id === id);
}
