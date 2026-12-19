import { describe, expect, it } from 'vitest';
import { EXPORT_LONG_SIDE, exportSize, orientedSvg } from '../lib/export';
import { svgDocument } from '../lib/outline/vector';

describe('exportSize', () => {
  it('draws vector sketches at least 2400 px on the long side', () => {
    expect(exportSize(1000, 750)).toEqual({ w: 2400, h: 1800 });
    expect(exportSize(600, 1000)).toEqual({ w: 1440, h: 2400 });
    expect(Math.max(...Object.values(exportSize(333, 1000)))).toBeGreaterThanOrEqual(EXPORT_LONG_SIDE);
  });
  it('never shrinks art that is already bigger', () => {
    expect(exportSize(3000, 2000)).toEqual({ w: 3000, h: 2000 });
  });
});

describe('orientedSvg', () => {
  const svg = svgDocument('M10 10L90 10L90 40L10 40Z', 100, 50, { width: 2, ink: 255 });
  const parse = (s: string) => new DOMParser().parseFromString(s, 'image/svg+xml');

  it('keeps the lines and adds white paper with a margin', () => {
    const doc = parse(orientedSvg(svg, 0, false));
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(doc.documentElement.getAttribute('viewBox')).toBe('0 0 112 62');
    expect(doc.getElementsByTagName('rect')[0].getAttribute('fill')).toBe('#FFFFFF');
    expect(doc.getElementsByTagName('path')[0].getAttribute('d')).toBe('M10 10L90 10L90 40L10 40Z');
  });

  it('turns and flips as on screen', () => {
    const out = orientedSvg(svg, 90, true);
    // Turned a quarter: tall instead of wide.
    expect(parse(out).documentElement.getAttribute('viewBox')).toBe('0 0 62 112');
    expect(out).toContain('rotate(90) scale(-1 1)');
  });
});
