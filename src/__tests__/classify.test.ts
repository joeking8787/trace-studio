import { describe, expect, it } from 'vitest';
import { classify, pictureStats } from '../lib/outline/classify';
import { fixtures } from './helpers/png';

describe('picture classifier', () => {
  it('names each fixture picture\'s type (at most one miss)', () => {
    const rows = fixtures().map((f) => ({ name: f.name, want: f.type, got: classify(pictureStats(f.px)), ...pictureStats(f.px) }));
    const misses = rows.filter((r) => r.got !== r.want);
    if (misses.length) console.table(rows.map((r) => ({ ...r, same: r.same.toFixed(2), clear: r.clear.toFixed(2), light: r.light.toFixed(2), dark: r.dark.toFixed(2), mid: r.mid.toFixed(2) })));
    expect(misses.map((m) => m.name)).toEqual([]);
  });
});
