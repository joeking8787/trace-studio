import { describe, expect, it } from 'vitest';
import { turnedBox } from '../lib/export';

describe('turnedBox', () => {
  it('adds a white margin around an unturned picture', () => {
    expect(turnedBox(100, 50, 0)).toMatchObject({ w: 112, h: 62 });
  });
  it('is tall instead of wide when turned a quarter', () => {
    const b = turnedBox(100, 50, 90);
    expect(b.h).toBeGreaterThan(b.w);
    expect(b).toMatchObject({ w: 62, h: 112 });
  });
  it('grows to hold a picture turned at an angle', () => {
    const b = turnedBox(100, 100, 45);
    expect(b.w).toBeGreaterThan(141);
  });
});
