import { describe, expect, it } from 'vitest';
import { hasTransparency } from '../lib/images';
import { fixture } from './helpers/png';

describe('hasTransparency', () => {
  it('is false for opaque pixels and nearly-opaque edges', () => {
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 9, 9, 9, 251]))).toBe(false);
  });
  it('is true when any pixel is see-through', () => {
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 9, 9, 9, 120]))).toBe(true);
  });
  it('spots the clear background of an icon but not a photo', () => {
    expect(hasTransparency(fixture('flat-noto-house').px.data)).toBe(true);
    expect(hasTransparency(fixture('photo-cat').px.data)).toBe(false);
  });
});
