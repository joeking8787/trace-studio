import type { Stencil } from '../data/stencils';

/** One gallery stencil: fine black outline plus a little face. */
export function StencilArt({ s, size = 96, stroke = 4.5, label = true }: {
  s: Stencil;
  size?: number | string;
  stroke?: number;
  label?: boolean;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" stroke="#111111" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round"
      {...(label ? { role: 'img', 'aria-label': `${s.name} stencil` } : { 'aria-hidden': true })}>
      <path d={s.d} />
      <g transform={`translate(${s.fx} ${s.fy})`}>
        <circle cx={-9} cy={0} r={3.4 * (stroke / 4.5) ** 0.5} fill="#111111" stroke="none" />
        <circle cx={9} cy={0} r={3.4 * (stroke / 4.5) ** 0.5} fill="#111111" stroke="none" />
        <path d="M-4 5 Q0 9 4 5" strokeWidth={stroke * 0.78} />
      </g>
    </svg>
  );
}

/** Draws a stencil onto a canvas (for saving as a PNG). */
export function drawStencil(ctx: CanvasRenderingContext2D, s: Stencil, px: number, stroke: number) {
  const k = px / 100;
  ctx.save();
  ctx.scale(k, k);
  ctx.strokeStyle = '#111111';
  ctx.fillStyle = '#111111';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke;
  ctx.stroke(new Path2D(s.d));
  ctx.translate(s.fx, s.fy);
  for (const cx of [-9, 9]) {
    ctx.beginPath();
    ctx.arc(cx, 0, 3.4 * (stroke / 4.5) ** 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = stroke * 0.78;
  ctx.stroke(new Path2D('M-4 5 Q0 9 4 5'));
  ctx.restore();
}
