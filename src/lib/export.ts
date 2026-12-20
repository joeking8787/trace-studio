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
}

/** The bounding box of a `w`×`h` picture turned by `rotate` degrees, plus the margin around it. */
export function turnedBox(w: number, h: number, rotate: number) {
  const rad = (rotate * Math.PI) / 180;
  // Less a hair before rounding up: cos(90°) is 6e-17, not 0, and would add a pixel.
  const bw = Math.ceil(Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)) - 1e-9);
  const bh = Math.ceil(Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad)) - 1e-9);
  const pad = Math.round(Math.max(bw, bh) * 0.06);
  return { rad, w: bw + pad * 2, h: bh + pad * 2 };
}

/** Renders what is being traced (turned and flipped as on screen) to a PNG on white. */
export async function renderOutline(t: TraceState, rec: PictureRecord | undefined): Promise<Outline> {
  const { rotate, flip } = t.place;
  let title = 'Outline';
  let detail = 'PNG image · Black and white';
  let srcW: number;
  let srcH: number;
  let paint: (ctx: CanvasRenderingContext2D) => void;

  if (t.subject.kind === 'stencil') {
    const s = stencilById(t.subject.id);
    if (!s) throw new Error('Missing stencil');
    title = `${s.name} Outline`;
    srcW = srcH = 1200;
    const art = s.src ? await loadImage(s.src) : undefined;
    paint = (ctx) => drawStencil(ctx, s, 1200, stencilStroke(t.darkness) * 1.6, art);
  } else {
    const isTexta = t.subject.kind === 'texta';
    const blob = isTexta ? rec?.texta : rec?.photo;
    if (!rec || !blob) throw new Error('Missing picture');
    const img = await loadImage(blob);
    ({ width: srcW, height: srcH } = img);
    title = isTexta ? `${rec.name} Texta` : rec.name;
    detail = isTexta ? 'PNG image · Texta colours' : 'PNG image · Picture as it is';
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
  return { blob, file: new File([blob], `${base}.png`, { type: 'image/png' }), title, detail };
}
