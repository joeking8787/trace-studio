import { describe, expect, it } from 'vitest';
import { fixture, fixtures } from './helpers/png';

describe('fixture pictures', () => {
  it('all decode', () => {
    const all = fixtures();
    expect(all.length).toBe(14);
    for (const f of all) expect(f.px.data.length).toBe(f.px.width * f.px.height * 4);
  });
  it('decode correctly: the doodle has white paper and black lines, the emoji is see-through at the corner', () => {
    const d = fixture('line-doodle-cat').px;
    expect([...d.data.slice(0, 4)]).toEqual([255, 255, 255, 255]);
    let dark = 0;
    for (let i = 0; i < d.data.length; i += 4) if (d.data[i] < 40) dark++;
    expect(dark).toBeGreaterThan(1000);
    expect(fixture('flat-noto-dog-face').px.data[3]).toBe(0);
  });
});
