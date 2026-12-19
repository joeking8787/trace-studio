import { useId } from 'react';
import type { Stencil } from '../data/stencils';

/** Size of the square picture drawings in `public/library/`, in px. */
export const ART_SIZE = 600;

/**
 * How a picture drawing follows Line Darkness: its lines grow by `grow` px (of ART_SIZE)
 * and soft grey ink is made `boost` times stronger. A path stencil's default stroke
 * (darkness 72) keeps the drawing much as it was drawn.
 */
export function artInk(stroke: number) {
  return { grow: Math.max(0, (stroke - 2.4) * 0.9), boost: Math.max(1, stroke / 2) };
}

/** One gallery stencil: a fine black outline plus a little face, or a picture drawing. */
export function StencilArt({ s, size = 96, stroke = 4.5, label = true }: {
  s: Stencil;
  size?: number | string;
  stroke?: number;
  label?: boolean;
}) {
  const filterId = `ink${useId().replace(/:/g, '')}`;
  const a11y = label ? { role: 'img', 'aria-label': `${s.name} stencil` } : { 'aria-hidden': true };
  if (s.src) {
    const { grow, boost } = artInk(stroke);
    return (
      <svg width={size} height={size} viewBox={`0 0 ${ART_SIZE} ${ART_SIZE}`} {...a11y}>
        <filter id={filterId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          {grow > 0 && <feMorphology operator="dilate" radius={grow} />}
          <feComponentTransfer>
            <feFuncA type="linear" slope={boost} />
          </feComponentTransfer>
        </filter>
        <image href={s.src} width={ART_SIZE} height={ART_SIZE} filter={`url(#${filterId})`} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" stroke="#111111" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" {...a11y}>
      <path d={s.d} />
      {s.fx !== undefined && s.fy !== undefined && (
        <g transform={`translate(${s.fx} ${s.fy})`}>
          <circle cx={-9} cy={0} r={3.4 * (stroke / 4.5) ** 0.5} fill="#111111" stroke="none" />
          <circle cx={9} cy={0} r={3.4 * (stroke / 4.5) ** 0.5} fill="#111111" stroke="none" />
          <path d="M-4 5 Q0 9 4 5" strokeWidth={stroke * 0.78} />
        </g>
      )}
    </svg>
  );
}

/**
 * Draws a stencil onto a canvas `px` wide (for saving as a PNG). A picture drawing needs
 * its image, already loaded, as `art`.
 */
export function drawStencil(ctx: CanvasRenderingContext2D, s: Stencil, px: number, stroke: number, art?: CanvasImageSource) {
  if (s.src) {
    if (!art) throw new Error('Missing drawing');
    drawArt(ctx, art, px, stroke);
    return;
  }
  const k = px / 100;
  ctx.save();
  ctx.scale(k, k);
  ctx.strokeStyle = '#111111';
  ctx.fillStyle = '#111111';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke;
  ctx.stroke(new Path2D(s.d));
  if (s.fx !== undefined && s.fy !== undefined) {
    ctx.translate(s.fx, s.fy);
    for (const cx of [-9, 9]) {
      ctx.beginPath();
      ctx.arc(cx, 0, 3.4 * (stroke / 4.5) ** 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = stroke * 0.78;
    ctx.stroke(new Path2D('M-4 5 Q0 9 4 5'));
  }
  ctx.restore();
}

/**
 * A picture drawing, darkened as on screen. Canvas filters are missing on older iPads,
 * so lines grow by stamping the picture around a small circle, and grey ink darkens by
 * drawing it again on top.
 */
function drawArt(ctx: CanvasRenderingContext2D, art: CanvasImageSource, px: number, stroke: number) {
  const { grow, boost } = artInk(stroke);
  const r = (grow * px) / ART_SIZE;
  const layer = document.createElement('canvas');
  layer.width = layer.height = px;
  const l = layer.getContext('2d')!;
  const steps = r > 0 ? 12 : 0;
  l.drawImage(art, 0, 0, px, px);
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    l.drawImage(art, Math.cos(a) * r, Math.sin(a) * r, px, px);
  }
  ctx.save();
  for (let n = 0; n < Math.round(boost); n++) ctx.drawImage(layer, 0, 0);
  ctx.restore();
}
