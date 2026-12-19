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

/** Renders what is being traced (turned and flipped as on screen) to a PNG on white. */
export async function renderOutline(t: TraceState, rec: PictureRecord | undefined, sketch: Blob | undefined): Promise<Outline> {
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
    paint = (ctx) => drawStencil(ctx, s, 1200, stencilStroke(t.darkness) * 1.6);
  } else {
    const blob = t.subject.kind === 'sketch' ? sketch ?? rec?.sketch : rec?.photo;
    if (!rec || !blob) throw new Error('Missing picture');
    const img = await loadImage(blob);
    srcW = img.width;
    srcH = img.height;
    title = t.subject.kind === 'sketch' ? `${rec.name} Outline` : rec.name;
    if (t.subject.kind === 'photo') detail = 'PNG image · Picture as it is';
    paint = (ctx) => ctx.drawImage(img, 0, 0);
  }

  const rad = (rotate * Math.PI) / 180;
  const w = Math.ceil(Math.abs(srcW * Math.cos(rad)) + Math.abs(srcH * Math.sin(rad)));
  const h = Math.ceil(Math.abs(srcW * Math.sin(rad)) + Math.abs(srcH * Math.cos(rad)));
  const pad = Math.round(Math.max(w, h) * 0.06);
  const c = document.createElement('canvas');
  c.width = w + pad * 2;
  c.height = h + pad * 2;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(rad);
  if (flip) ctx.scale(-1, 1);
  ctx.translate(-srcW / 2, -srcH / 2);
  paint(ctx);

  const blob = await canvasToBlob(c);
  const fileName = `${title.replace(/[^\w -]+/g, '').trim() || 'Outline'}.png`;
  return { blob, file: new File([blob], fileName, { type: 'image/png' }), title, detail };
}
