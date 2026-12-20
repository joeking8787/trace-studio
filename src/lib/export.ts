import { drawStencil } from '../components/StencilArt';
import { stencilById } from '../data/stencils';
import type { PictureRecord } from './db';
import { canvasToBlob, loadImage } from './images';
import { stencilStroke, type TraceState } from './trace';

export interface Outline {
  blob: Blob;
  file: File;
  title: string;
  detail: string;
  /** The same outline as an SVG file, for printing at any size (sketches with vector lines). */
  svgFile?: File;
}

/** The files of the sketch shown on the Stage. */
export interface ShownSketch {
  png: Blob;
  svg?: string;
}

/** Long side (px) of a saved sketch made from vector lines: sharp when printed. */
export const EXPORT_LONG_SIDE = 2400;

/** Size to draw vector art of `w`×`h` at, for saving: at least EXPORT_LONG_SIDE on the long side. */
export function exportSize(w: number, h: number): { w: number; h: number } {
  const k = Math.max(1, EXPORT_LONG_SIDE / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** The bounding box of a `w`×`h` picture turned by `rotate` degrees, plus the margin around it. */
function turnedBox(w: number, h: number, rotate: number) {
  const rad = (rotate * Math.PI) / 180;
  // Less a hair before rounding up: cos(90°) is 6e-17, not 0, and would add a pixel.
  const bw = Math.ceil(Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)) - 1e-9);
  const bh = Math.ceil(Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad)) - 1e-9);
  const pad = Math.round(Math.max(bw, bh) * 0.06);
  return { rad, w: bw + pad * 2, h: bh + pad * 2 };
}

/** An outline SVG turned and flipped as on screen, on white paper with a margin. */
export function orientedSvg(svg: string, rotate: number, flip: boolean): string {
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!m) throw new Error('Not an outline SVG');
  const w = Number(m[1]);
  const h = Number(m[2]);
  const box = turnedBox(w, h, rotate);
  const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const turn = `translate(${box.w / 2} ${box.h / 2}) rotate(${rotate})${flip ? ' scale(-1 1)' : ''} translate(${-w / 2} ${-h / 2})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box.w} ${box.h}" width="${box.w}" height="${box.h}">`
    + `<rect width="${box.w}" height="${box.h}" fill="#FFFFFF"/><g transform="${turn}">${inner}</g></svg>`;
}

/** Renders what is being traced (turned and flipped as on screen) to a PNG on white. */
export async function renderOutline(t: TraceState, rec: PictureRecord | undefined, shown: ShownSketch | undefined): Promise<Outline> {
  const { rotate, flip } = t.place;
  let title = 'Outline';
  let detail = 'PNG image · Black and white';
  let srcW: number;
  let srcH: number;
  let paint: (ctx: CanvasRenderingContext2D) => void;
  let svg: string | undefined;

  if (t.subject.kind === 'stencil') {
    const s = stencilById(t.subject.id);
    if (!s) throw new Error('Missing stencil');
    title = `${s.name} Outline`;
    srcW = srcH = 1200;
    const art = s.src ? await loadImage(s.src) : undefined;
    paint = (ctx) => drawStencil(ctx, s, 1200, stencilStroke(t.darkness) * 1.6, art);
  } else {
    const isSketch = t.subject.kind === 'sketch';
    // A sketch: the vector lines drawn large when there are any, else the stored PNG.
    svg = isSketch ? (shown ? shown.svg : rec?.sketchSvg) : undefined;
    const isTexta = t.subject.kind === 'texta';
    const blob = svg ? new Blob([svg], { type: 'image/svg+xml' })
      : isSketch ? shown?.png ?? rec?.sketch : isTexta ? rec?.texta : rec?.photo;
    if (!rec || !blob) throw new Error('Missing picture');
    const img = await loadImage(blob);
    ({ w: srcW, h: srcH } = svg ? exportSize(img.width, img.height) : { w: img.width, h: img.height });
    title = isSketch ? `${rec.name} Outline` : isTexta ? `${rec.name} Texta` : rec.name;
    if (t.subject.kind === 'photo') detail = 'PNG image · Picture as it is';
    if (isTexta) detail = 'PNG image · Texta colours';
    paint = (ctx) => ctx.drawImage(img, 0, 0, srcW, srcH);
  }

  const box = turnedBox(srcW, srcH, rotate);
  const c = document.createElement('canvas');
  c.width = box.w;
  c.height = box.h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(box.rad);
  if (flip) ctx.scale(-1, 1);
  ctx.translate(-srcW / 2, -srcH / 2);
  paint(ctx);

  const blob = await canvasToBlob(c);
  const base = title.replace(/[^\w -]+/g, '').trim() || 'Outline';
  const svgFile = svg
    ? new File([orientedSvg(svg, rotate, flip)], `${base}.svg`, { type: 'image/svg+xml' })
    : undefined;
  return { blob, file: new File([blob], `${base}.png`, { type: 'image/png' }), title, detail, svgFile };
}
