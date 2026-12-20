import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { stencilById } from '../data/stencils';
import type { PictureRecord } from '../lib/db';
import type { ShownSketch } from '../lib/export';
import { useBlobUrl, useElementSize, useWakeLock } from '../lib/hooks';
import { alphaToInk, type SketchOptions } from '../lib/sketch';
import type { Mask } from '../lib/outline/pipeline';
import type { PictureType } from '../lib/outline/routes';
import { useLiveOutline } from '../lib/useOutline';
import {
  clampScale, darknessWord, fadeWord, HOME, scaleToSize, sizeToScale, sizeWord, smoothWord, stencilStroke,
  type Placement, type TraceState,
} from '../lib/trace';
import { FadeIcon, FlipIcon, LockIcon, MarkerIcon, PencilIcon, ResetIcon, SizeIcon, Sun, WaveIcon } from './Icons';
import { StencilArt } from './StencilArt';

interface Props {
  trace: TraceState;
  onChange: (t: TraceState) => void;
  record?: PictureRecord;
  locked: boolean;
  onUnlock: () => void;
  /** A sketch was remade with new slider values: keep it (PNG, plus SVG when made). */
  onSketch: (recordId: string, sketch: Blob, params: SketchOptions, svg?: string) => void;
  /** Gives the files of the sketch currently shown (so Save Outline uses the latest one). */
  onShownSketch: (current: () => Promise<ShownSketch | undefined>) => void;
  /** Transform to black sketch: trace this picture as black line art. */
  onBlackSketch: (recordId: string) => void;
  /** Restyle this picture in texta (felt-tip marker) colours. */
  onTexta: (recordId: string) => void;
}

const HINT_KEY = 'trace.hinted';

export function Stage({ trace, onChange, record, locked, onUnlock, onSketch, onShownSketch, onBlackSketch, onTexta }: Props) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const { w, h } = useElementSize(el);
  const kind = trace.subject.kind;
  /** A full-colour picture shown as it is: the photo itself, or its texta colouring. */
  const picture = kind === 'photo' || kind === 'texta';
  const stencil = trace.subject.kind === 'stencil' ? stencilById(trace.subject.id) : undefined;

  // ----- live outline: remade when Line Darkness, Smoothness or the picture type change -----
  // The type is guessed from the picture unless the person picked one (kept with the record).
  const [type, setType] = useState<PictureType | undefined>(record?.sketchParams?.type);
  useEffect(() => setType(record?.sketchParams?.type), [record?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = useLiveOutline({
    record, active: kind === 'sketch', locked, onSave: onSketch,
    params: { darkness: trace.darkness, smoothness: trace.smoothness, style: record?.sketchParams?.style ?? 'bold', type },
  });
  const shownType = type ?? live.mask?.type;
  useEffect(() => onShownSketch(live.current), [live.current, onShownSketch]);

  // A photo, or a sketch's stored PNG until the live outline takes over.
  const url = useBlobUrl(kind === 'photo' ? record?.photo : kind === 'texta' ? record?.texta
    : live.mask ? undefined : record?.sketch);
  // Crisp vector lines: the settled live outline, or else the stored SVG.
  const svgText = kind !== 'sketch' ? undefined : live.mask ? live.svg : record?.sketchSvg;
  const svgBlob = useMemo(() => (svgText ? new Blob([svgText], { type: 'image/svg+xml' }) : undefined), [svgText]);
  const svgUrl = useBlobUrl(svgBlob);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);

  const shape = live.mask ? { w: live.mask.width, h: live.mask.height } : natural;

  // ----- size of the drawing on screen -----
  let bw: number;
  let bh: number;
  if (stencil) {
    bw = bh = Math.min(w, h) * (stencil.src ? 0.5 : 0.36);
  } else if (shape) {
    const s = Math.min((w * 0.46) / shape.w, (h * 0.54) / shape.h);
    bw = shape.w * s;
    bh = shape.h * s;
  } else {
    bw = bh = 0;
  }
  const { x, scale, rotate, flip } = trace.place;
  const y = trace.place.y - 20; // middle of the space between toolbar and sliders
  bw *= scale;
  bh *= scale;

  // ----- drag, pinch to resize, twist to turn -----
  const latest = useRef(trace);
  latest.current = trace;
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const last = useRef<{ cx: number; cy: number; d: number; a: number; n: number } | null>(null);
  const [hinted, setHinted] = useState(() => localStorage.getItem(HINT_KEY) === '1');

  const measure = () => {
    const v = [...pts.current.values()];
    if (!v.length) return null;
    if (v.length === 1) return { cx: v[0].x, cy: v[0].y, d: 0, a: 0, n: 1 };
    const [p, q] = v;
    return {
      cx: (p.x + q.x) / 2, cy: (p.y + q.y) / 2,
      d: Math.hypot(q.x - p.x, q.y - p.y),
      a: (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI,
      n: 2,
    };
  };
  const place = (patch: Partial<Placement>) => {
    const t = latest.current;
    onChange({ ...t, place: { ...t.place, ...patch } });
  };

  const gestures = locked ? {} : {
    onPointerDown: (e: React.PointerEvent) => {
      (e.target as Element).setPointerCapture?.(e.pointerId);
      pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      last.current = measure();
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!pts.current.has(e.pointerId)) return;
      pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const m = measure();
      const l = last.current;
      if (!m || !l || m.n !== l.n) {
        last.current = m;
        return;
      }
      const p = latest.current.place;
      const patch: Partial<Placement> = { x: p.x + (m.cx - l.cx), y: p.y + (m.cy - l.cy) };
      if (m.n === 2 && l.d > 0) {
        patch.scale = clampScale(p.scale * (m.d / l.d));
        let da = m.a - l.a;
        if (da > 180) da -= 360;
        if (da < -180) da += 360;
        patch.rotate = p.rotate + da;
        if (!hinted) {
          setHinted(true);
          localStorage.setItem(HINT_KEY, '1');
        }
      }
      last.current = m;
      place(patch);
    },
    onPointerUp: (e: React.PointerEvent) => {
      pts.current.delete(e.pointerId);
      last.current = measure();
    },
    onPointerCancel: (e: React.PointerEvent) => {
      pts.current.delete(e.pointerId);
      last.current = measure();
    },
  };

  const reset = () => onChange({ ...trace, place: { ...HOME }, darkness: 72, smoothness: 45, fade: 30 });
  const ring = Math.max(bw, bh) * 1.47;
  const ready = bw > 0;

  return (
    <div className="stage" ref={setEl} {...gestures} aria-label="Tracing area: drag to move, pinch to resize, twist to turn">
      {ready && (
        <>
          {!picture && !locked && (
            <div aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', width: ring, height: ring,
              transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`, pointerEvents: 'none' }}>
              <div className="ring" style={{ inset: 0, left: 0, top: 0, width: '100%', height: '100%' }} />
              <RingMarks />
              {!hinted && (
                <>
                  <span className="hint" style={{ left: '100%', top: '4%', background: '#F4E6E6', transform: 'rotate(3deg)' }}>Twist to turn</span>
                  <span className="hint" style={{ right: '88%', top: '95%', background: '#ECE9F1', transform: 'rotate(-3deg)' }}>Pinch to resize</span>
                </>
              )}
            </div>
          )}
          <div className="subject" style={{ width: bw, height: bh,
            transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rotate}deg)` }}>
            <div style={{ width: '100%', height: '100%', transform: flip ? 'scaleX(-1)' : undefined,
              opacity: picture ? 1 - trace.fade * 0.0093 : 1 }}>
              {stencil ? (
                <StencilArt s={stencil} size="100%" stroke={stencilStroke(trace.darkness, locked)} />
              ) : svgUrl ? (
                <img src={svgUrl} alt={`${record?.name} outline`} />
              ) : live.mask ? (
                <MaskCanvas mask={live.mask} label={`${record?.name} outline`} />
              ) : url ? (
                <img src={url} alt={kind === 'photo' ? `${record?.name}, shown as it is`
                  : kind === 'texta' ? `${record?.name} in texta colours` : `${record?.name} outline`} />
              ) : null}
            </div>
            {picture && !locked && (
              <>
                <div className="frame-box" aria-hidden="true" />
                {[[-18, -18], [null, -18], [-18, null], [null, null]].map(([l, t], i) => (
                  <span key={i} className="frame-dot" aria-hidden="true"
                    style={{ left: l ?? undefined, right: l === null ? -18 : undefined, top: t ?? undefined, bottom: t === null ? -18 : undefined }} />
                ))}
                <span className="pill-note" style={{ left: 0, bottom: 10, transform: 'none' }}>
                  {kind === 'texta' ? 'Texta colours · made from the photo' : 'Original picture · not changed'}
                </span>
              </>
            )}
          </div>
        </>
      )}
      {/* Measures a picture's real shape once it loads. */}
      {url && kind !== 'stencil' && !natural && (
        <img src={url} alt="" style={{ position: 'absolute', visibility: 'hidden', pointerEvents: 'none' }}
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
      )}

      <Controls trace={trace} onChange={onChange} hidden={locked} onReset={reset}
        type={shownType} onType={setType} onBlackSketch={record ? () => onBlackSketch(record.id) : undefined}
        onTexta={record && kind === 'photo' ? () => onTexta(record.id) : undefined} />
      {locked && <LockLayer onUnlock={onUnlock} />}
    </div>
  );
}

/** Black lines from an outline mask, drawn straight onto a canvas. */
function MaskCanvas({ mask, label }: { mask: Mask; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    c.width = mask.width;
    c.height = mask.height;
    ctx.putImageData(new ImageData(alphaToInk(mask.alpha), mask.width, mask.height), 0, 0);
  }, [mask]);
  return <canvas ref={ref} role="img" aria-label={label} />;
}

/** The turn arrow and resize handles around a stencil (from the design). */
function RingMarks() {
  return (
    <svg style={{ position: 'absolute', inset: 0 }} width="100%" height="100%" viewBox="0 0 440 440" fill="none" stroke="#A9606B"
      strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M330 40 A220 220 0 0 1 400 110" />
      <path d="M386 92 L402 114 L376 116" />
      <circle cx="78" cy="362" r="16" fill="#E2DDEA" stroke="#2F2B36" strokeWidth="3" />
      <circle cx="362" cy="362" r="16" fill="#E2DDEA" stroke="#2F2B36" strokeWidth="3" />
      <path d="M58 382 L36 404 M36 386 L36 404 L54 404" stroke="#7D7196" />
      <path d="M382 382 L404 404 M404 386 L404 404 L386 404" stroke="#7D7196" />
    </svg>
  );
}

function Slider({ id, label, icon, word, wordColor, color, value, onChange }: {
  id: string; label: string; icon: ReactNode; word: string; wordColor: string; color: string;
  value: number; onChange: (v: number) => void;
}) {
  return (
    <div className="slider">
      <label htmlFor={id}>
        <span>{icon}{label}</span>
        <span className="word" style={{ color: wordColor }}>{word}</span>
      </label>
      <input id={id} className="kr" type="range" min={0} max={100} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerDown={(e) => e.stopPropagation()}
        style={{ '--c': color, '--p': `${value}%` } as CSSProperties} />
    </div>
  );
}

const TYPES: { type: PictureType; label: string }[] = [
  { type: 'line', label: 'Drawing' },
  { type: 'flat', label: 'Cartoon' },
  { type: 'photo', label: 'Photo' },
];

function Controls({ trace, onChange, hidden, onReset, type, onType, onBlackSketch, onTexta }: {
  trace: TraceState; onChange: (t: TraceState) => void; hidden: boolean; onReset: () => void;
  /** The picture type the outline is made for (guessed until picked). */
  type?: PictureType; onType: (t: PictureType) => void;
  /** Shown for a picture: turns it into a black sketch. */
  onBlackSketch?: () => void;
  /** Shown for a photo: restyles it in texta colours. */
  onTexta?: () => void;
}) {
  const kind = trace.subject.kind;
  const picture = kind === 'photo' || kind === 'texta';
  const set = (patch: Partial<TraceState>) => onChange({ ...trace, ...patch });
  return (
    <div className={`controls${hidden ? ' hidden' : ''}`} onPointerDown={(e) => e.stopPropagation()} aria-hidden={hidden || undefined}>
      {picture ? (
        <>
          <Slider id="fade" label="Picture Fade" icon={<FadeIcon size={24} color="#9C4A5A" />} word={fadeWord(trace.fade)}
            wordColor="#8E3E4C" color="#D9A0A8" value={trace.fade} onChange={(fade) => set({ fade })} />
          <Slider id="size" label="Size" icon={<SizeIcon size={24} color="#3F5E45" />} word={sizeWord(trace.place.scale)}
            wordColor="#3F5E45" color="#B7C8AF" value={scaleToSize(trace.place.scale)}
            onChange={(v) => set({ place: { ...trace.place, scale: sizeToScale(v) } })} />
        </>
      ) : (
        <>
          <Slider id="dark" label="Line Darkness" icon={<PencilIcon size={24} color="#9C4A5A" />} word={darknessWord(trace.darkness)}
            wordColor="#8E3E4C" color="#D9A0A8" value={trace.darkness} onChange={(darkness) => set({ darkness })} />
          {kind === 'sketch' && (
            <Slider id="smooth" label="Smoothness" icon={<WaveIcon size={24} color="#3F5E45" />} word={smoothWord(trace.smoothness)}
              wordColor="#3F5E45" color="#B7C8AF" value={trace.smoothness} onChange={(smoothness) => set({ smoothness })} />
          )}
          {kind === 'sketch' && (
            <div className="picture-type">
              <span id="ptype">Picture</span>
              <div className="chips" role="group" aria-labelledby="ptype">
                {TYPES.map((t) => (
                  <button key={t.type} className={`chip${type === t.type ? ' on' : ''}`} aria-pressed={type === t.type}
                    onClick={() => onType(t.type)} tabIndex={hidden ? -1 : 0}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {picture && onTexta && (
        <button className="square square--rose" onClick={onTexta} tabIndex={hidden ? -1 : 0}
          title="Colour this picture in with bright textas and black outlines">
          <MarkerIcon size={28} />Texta Colour
        </button>
      )}
      {picture && onBlackSketch && (
        <button className="square square--sage" onClick={onBlackSketch} tabIndex={hidden ? -1 : 0}
          title="Trace this picture into black lines">
          <PencilIcon size={28} />Black Sketch
        </button>
      )}
      <button className="square square--mist" onClick={() => set({ place: { ...trace.place, flip: !trace.place.flip } })}
        aria-pressed={trace.place.flip} tabIndex={hidden ? -1 : 0}>
        <FlipIcon size={28} />Flip
      </button>
      <button className="square square--peach" onClick={onReset} tabIndex={hidden ? -1 : 0}>
        <ResetIcon size={28} />Reset
      </button>
    </div>
  );
}

const HOLD_MS = 2000;

/** Lock mode: nothing can move the drawing; hold the corner button 2 s to unlock. */
function LockLayer({ onUnlock }: { onUnlock: () => void }) {
  useWakeLock(true);
  const [toast, setToast] = useState(true);
  const [held, setHeld] = useState(0);
  const raf = useRef(0);
  const start = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setToast(false), 2000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const begin = () => {
    if (start.current) return;
    start.current = performance.now();
    const tick = (now: number) => {
      const v = Math.min(1, (now - start.current) / HOLD_MS);
      setHeld(v);
      if (v >= 1) {
        start.current = 0;
        onUnlock();
      } else {
        raf.current = requestAnimationFrame(tick);
      }
    };
    raf.current = requestAnimationFrame(tick);
  };
  const end = () => {
    cancelAnimationFrame(raf.current);
    start.current = 0;
    setHeld(0);
  };
  const block = (e: React.SyntheticEvent) => e.preventDefault();

  return (
    <>
      <div className="lock-shield" onPointerDown={block} onTouchStart={block} onContextMenu={block} aria-hidden="true" />
      <div className="unlock">
        <button className="unlock-btn" aria-label="Hold for 2 seconds to unlock"
          onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); begin(); }}
          onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
          onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && begin()}
          onKeyUp={end} onContextMenu={block}>
          <svg style={{ position: 'absolute', inset: 2 }} width="60" height="60" viewBox="0 0 60 60" fill="none" strokeWidth="5" aria-hidden="true">
            <circle cx="30" cy="30" r="25" stroke="#EFECF3" />
            <circle cx="30" cy="30" r="25" stroke="#D9AEB2" strokeLinecap="round" strokeDasharray="157"
              strokeDashoffset={157 * (1 - held)} transform="rotate(-90 30 30)" opacity={held > 0 ? 1 : 0} />
          </svg>
          <LockIcon size={26} color="#8A85A0" />
        </button>
        <span className="unlock-label">Hold 2s to Unlock</span>
      </div>
      {toast && (
        <div className="toast" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <div style={{ flex: 'none', width: 66, height: 66, border: 'var(--line)', borderRadius: '50%', background: '#FFFFFF',
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Sun /></div>
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, font: "600 28px/1.15 var(--f-serif)" }}>Screen Locked!</p>
              <p style={{ margin: '2px 0 0', font: '700 18px/1.4 var(--f-body)', color: '#4A3F5C' }}>Turn iPad brightness all the way up to trace!</p>
            </div>
          </div>
          <div className="toast-bar"><div /></div>
        </div>
      )}
    </>
  );
}
