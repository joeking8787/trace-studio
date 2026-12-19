import { describe, expect, it } from 'vitest';
import { newTrace, sameSubject, scaleToSize, sizeToScale } from '../lib/trace';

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

describe('newTrace', () => {
  it('starts sliders from the picture\'s saved sketch settings', () => {
    const t = newTrace({ kind: 'sketch', recordId: 'a' }, { darkness: 30, smoothness: 80, style: 'fine' });
    expect([t.darkness, t.smoothness]).toEqual([30, 80]);
  });
  it('uses the defaults without them', () => {
    const t = newTrace({ kind: 'sketch', recordId: 'a' });
    expect([t.darkness, t.smoothness]).toEqual([72, 45]);
  });
});
