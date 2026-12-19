import { describe, expect, it } from 'vitest';
import { sameSubject, scaleToSize, sizeToScale } from '../lib/trace';

describe('size slider', () => {
  it('60 means fits the page (scale 1) and round-trips', () => {
    expect(sizeToScale(60)).toBe(1);
    for (const v of [0, 25, 60, 90, 100]) expect(scaleToSize(sizeToScale(v))).toBe(v);
  });
});

describe('sameSubject', () => {
  it('compares by kind and id', () => {
    expect(sameSubject({ kind: 'stencil', id: 'cat' }, { kind: 'stencil', id: 'cat' })).toBe(true);
    expect(sameSubject({ kind: 'photo', recordId: 'a' }, { kind: 'sketch', recordId: 'a' })).toBe(false);
  });
});
