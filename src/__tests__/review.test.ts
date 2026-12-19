/**
 * Writes a contact sheet of every fixture: original, the old algorithm, the new one in each
 * style, and the bold outline as SVG with a 4x close-up next to the PNG's. Run with `npm run contact-sheet`, then open dist-review/contact.html.
 * Skipped in normal test runs.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { lineWidth, outline, prepare } from '../lib/outline/routes';
import { centreToSvg } from '../lib/outline/vector';
import { sketchAlpha } from '../lib/sketch';
import { encodePng, fixtures, inkOnWhite } from './helpers/png';

const run = process.env.REVIEW ? describe : describe.skip;

run('contact sheet', () => {
  it('writes dist-review/contact.html', () => {
    const dir = join(process.cwd(), 'dist-review');
    mkdirSync(dir, { recursive: true });
    const img = (b: Buffer) => `<img src="data:image/png;base64,${b.toString('base64')}">`;
    const svgSrc = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    /** The middle of a picture at 4x. */
    const zoom = (src: string) => `<div class="zoom"><img src="${src}"></div>`;
    const rows: string[] = [];
    for (const f of fixtures()) {
      const { width: w, height: h } = f.px;
      const prep = prepare(f.px);
      const t0 = performance.now();
      const fine = outline(f.px, { darkness: 72, smoothness: 45, style: 'fine' }, prep);
      const ms = performance.now() - t0;
      const bold = outline(f.px, { darkness: 72, smoothness: 45, style: 'bold' }, prep);
      const light = outline(f.px, { darkness: 25, smoothness: 45, style: 'fine' }, prep);
      const smooth = outline(f.px, { darkness: 72, smoothness: 90, style: 'fine' }, prep);
      const old = sketchAlpha(f.px, { darkness: 72, smoothness: 45, style: 'bold' });
      rows.push(`<tr><th>${f.name}<br><small>auto: ${fine.type} · ${ms.toFixed(0)} ms</small></th>`
        + [encodePng(f.px), encodePng(inkOnWhite(old, w, h)), encodePng(inkOnWhite(bold.alpha, w, h)),
          encodePng(inkOnWhite(fine.alpha, w, h)), encodePng(inkOnWhite(light.alpha, w, h)), encodePng(inkOnWhite(smooth.alpha, w, h))]
          .map((b) => `<td>${img(b)}</td>`).join('')
        + (() => {
          const svg = svgSrc(centreToSvg(bold.centre, w, h, { width: lineWidth(prep, 'bold'), ink: 255 }));
          const png = `data:image/png;base64,${encodePng(inkOnWhite(bold.alpha, w, h)).toString('base64')}`;
          return `<td><img src="${svg}"></td><td>${zoom(png)}</td><td>${zoom(svg)}</td>`;
        })() + '</tr>');
    }
    writeFileSync(join(dir, 'contact.html'), `<!doctype html><meta charset="utf-8"><title>Outline contact sheet</title>
<style>body{font:13px system-ui;margin:16px}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px;vertical-align:top;text-align:left}
td{background:repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0/16px 16px}img{width:220px;height:220px;object-fit:contain;display:block}
.zoom{width:220px;height:220px;overflow:hidden;position:relative;background:#fff}.zoom img{position:absolute;width:880px;height:880px;left:-330px;top:-330px}</style>
<table><tr><th>Picture</th><th>Original</th><th>Old (bold)</th><th>New bold</th><th>New fine</th><th>New fine, Line Darkness 25</th><th>New fine, Smoothness 90</th><th>New bold as SVG</th><th>PNG, middle at 4x</th><th>SVG, middle at 4x</th></tr>${rows.join('')}</table>`);
  });
});
