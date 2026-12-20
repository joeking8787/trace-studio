import { afterEach, describe, expect, it } from 'vitest';
import { loadTrace, newTrace, sameSubject, scaleToSize, sizeToScale, storeTrace } from '../lib/trace';

describe('size slider', () => {
  it('60 means fits the page (scale 1) and round-trips', () => {
    expect(sizeToScale(60)).toBe(1);
    for (const v of [0, 25, 60, 90, 100]) expect(scaleToSize(sizeToScale(v))).toBe(v);
  });
});

describe('sameSubject', () => {
  it('compares by kind and id', () => {
    expect(sameSubject({ kind: 'stencil', id: 'cat' }, { kind: 'stencil', id: 'cat' })).toBe(true);
    expect(sameSubject({ kind: 'photo', recordId: 'a' }, { kind: 'texta', recordId: 'a' })).toBe(false);
  });
});

describe('newTrace', () => {
  it('shows a texta colouring unfaded and a photo a little faded', () => {
    expect(newTrace({ kind: 'texta', recordId: 'a' }).fade).toBe(0);
    expect(newTrace({ kind: 'photo', recordId: 'a' }).fade).toBe(30);
    expect(newTrace({ kind: 'stencil', id: 'girl' }).darkness).toBe(72);
  });
});

describe('loadTrace', () => {
  afterEach(() => localStorage.clear());
  it('forgets a black sketch remembered by an older version', () => {
    localStorage.setItem('trace.current', JSON.stringify({ ...newTrace({ kind: 'photo', recordId: 'a' }), subject: { kind: 'sketch', recordId: 'a' } }));
    expect(loadTrace()).toBeNull();
  });
  it('brings back a texta colouring', () => {
    storeTrace(newTrace({ kind: 'texta', recordId: 'a' }));
    expect(loadTrace()?.subject).toEqual({ kind: 'texta', recordId: 'a' });
  });
});
