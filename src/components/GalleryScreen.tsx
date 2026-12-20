import { useMemo, useState } from 'react';
import { CATEGORIES, STENCILS, type Category, type Stencil } from '../data/stencils';
import type { PictureRecord } from '../lib/db';
import { useBlobUrl } from '../lib/hooks';
import type { Subject } from '../lib/trace';
import { sameSubject } from '../lib/trace';
import { Heart, PencilIcon, PlusIcon, TrashIcon } from './Icons';
import { StencilArt } from './StencilArt';

const TILTS = [-1, 0.8, -0.5, 1, -0.8];
const TAPES = ['tp', 'tm', 'tl', 'ty'];
const CHIP_COLOR: Record<string, string> = {
  People: 'c-lilac', Girls: 'c-lilac', Characters: 'c-peach', Animals: 'c-sage', Treats: 'c-mist',
};

const TAG = {
  photo: { cls: 'pic', label: 'PICTURE' },
  texta: { cls: 'tx', label: 'TEXTA' },
  sketch: { cls: 'sk', label: 'SKETCH' },
} as const;

const tilt = (i: number) => TILTS[(i + Math.floor(i / 5)) % 5];

function Tape({ i }: { i: number }) {
  return (
    <span className={`tape ${TAPES[i % 4]}`} aria-hidden="true"
      style={{ top: -11, left: 'calc(50% - 30px)', width: 60, transform: `rotate(${tilt(i) * -3}deg)` }} />
  );
}

/** What the one gallery shows: everything, the pictures added on this iPad, their sketches, or a kind of drawing. */
export type GalleryFilter = 'All' | 'Pictures' | 'Sketches' | Category;
const FILTERS: GalleryFilter[] = ['All', 'Pictures', 'Sketches', ...CATEGORIES];

/** One tile: a drawing from the app's library, or a picture or sketch added on this iPad. */
type Item =
  | { key: string; kind: 'stencil'; s: Stencil }
  | { key: string; kind: 'photo' | 'sketch' | 'texta'; rec: PictureRecord };

/** What can be deleted from a picture: all of it, or only something made from it. */
export type PicturePart = 'photo' | 'sketch' | 'texta';

const subjectOf = (it: Item): Subject => (it.kind === 'stencil'
  ? { kind: 'stencil', id: it.s.id } : { kind: it.kind, recordId: it.rec.id });

interface Props {
  filter: GalleryFilter;
  onFilter: (f: GalleryFilter) => void;
  pictures: PictureRecord[];
  newCount: number;
  current: Subject | undefined;
  onPick: (s: Subject) => void;
  onAddPhotos: () => void;
  onDelete: (items: { id: string; part: PicturePart }[]) => void;
  /** Turns these pictures into black sketches (auto-traced to smooth vector lines). */
  onBlackSketch: (ids: string[]) => void;
}

/** The one gallery: the app's drawings and everything added on this iPad, together. */
export function GalleryScreen(p: Props) {
  const { filter, pictures } = p;
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());

  const items = useMemo(() => {
    const out: Item[] = [];
    const mine = filter === 'All' || filter === 'Pictures' || filter === 'Sketches';
    if (mine) {
      for (const rec of pictures) {
        if (filter !== 'Sketches') out.push({ key: `${rec.id}:photo`, kind: 'photo', rec });
        if (filter !== 'Pictures' && rec.texta) out.push({ key: `${rec.id}:texta`, kind: 'texta', rec });
        if (filter !== 'Pictures' && rec.sketch) out.push({ key: `${rec.id}:sketch`, kind: 'sketch', rec });
      }
    }
    if (filter === 'All' || !mine) {
      for (const s of STENCILS) if (filter === 'All' || s.category === filter) out.push({ key: `stencil:${s.id}`, kind: 'stencil', s });
    }
    return out;
  }, [pictures, filter]);

  const chosen = items.filter((i) => sel.has(i.key)) as Extract<Item, { rec: PictureRecord }>[];
  const photoIds = chosen.filter((c) => c.kind === 'photo').map((c) => c.rec.id);
  const selectable = items.filter((i) => i.kind !== 'stencil');

  const toggle = (k: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  });
  const stopSelecting = () => {
    setSelecting(false);
    setSel(new Set());
  };

  const del = () => {
    if (!chosen.length) return;
    const msg = chosen.some((c) => c.kind === 'photo')
      ? `Delete ${chosen.length} item${chosen.length > 1 ? 's' : ''}? Deleting a picture also deletes what was made from it.`
      : `Delete ${chosen.length} drawing${chosen.length > 1 ? 's' : ''}?`;
    if (!window.confirm(msg)) return;
    p.onDelete(chosen.map((c) => ({ id: c.rec.id, part: c.kind })));
    stopSelecting();
  };

  const blackSketch = () => {
    if (!photoIds.length) return;
    const redo = chosen.filter((c) => c.kind === 'photo' && c.rec.sketch).length;
    if (redo && !window.confirm(`${redo === 1 ? 'One picture already has' : `${redo} pictures already have`} a sketch. Make ${redo === 1 ? 'it' : 'them'} again?`)) return;
    p.onBlackSketch(photoIds);
    stopSelecting();
  };

  return (
    <section className="notebook" aria-label="Gallery">
      <div className="spiral" aria-hidden="true" />
      <div className="notebook-head">
        <h2 className="h2">Gallery</h2>
        <div className="chips">
          {selecting ? (
            <>
              <button className="btn" onClick={() => setSel(new Set(selectable.map((i) => i.key)))} disabled={!selectable.length}>Select All</button>
              <button className="btn btn--sage" onClick={blackSketch} disabled={!photoIds.length}
                title="Trace the chosen pictures into black line sketches">
                <PencilIcon size={20} />Black Sketch{photoIds.length ? ` (${photoIds.length})` : ''}
              </button>
              <button className="btn btn--rose" onClick={del} disabled={!sel.size}><TrashIcon size={20} />Delete{sel.size ? ` (${sel.size})` : ''}</button>
              <button className="btn" onClick={stopSelecting}>Done</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => setSelecting(true)} disabled={!pictures.length}>Select</button>
              <button className="btn btn--mist" onClick={p.onAddPhotos}><PlusIcon size={20} />Add Photos</button>
            </>
          )}
        </div>
      </div>
      <div className="notebook-head" style={{ minHeight: 0 }}>
        <div className="chips" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f} className={`chip ${CHIP_COLOR[f] ?? ''}${filter === f ? ' on' : ''}`} aria-pressed={filter === f}
              onClick={() => p.onFilter(f)}>
              {f}{f === 'Pictures' && p.newCount > 0 && filter !== 'Pictures' && filter !== 'Sketches' && <span className="badge">{p.newCount} new</span>}
            </button>
          ))}
        </div>
        {selecting
          ? <p className="hand" style={{ margin: 0 }}>Tap your pictures to choose them</p>
          : <p className="hand" style={{ margin: 0 }}>Kept safe on this iPad</p>}
      </div>
      {items.length === 0 ? (
        <div className="empty">
          <p className="h2" style={{ fontSize: 26 }}>{filter === 'Sketches' ? 'No sketches yet' : 'No pictures yet'}</p>
          {filter === 'Sketches'
            ? <p>Tap <b>Select</b>, choose some pictures and tap <b>Black Sketch</b> to turn them into line drawings.</p>
            : <p>Tap <b>Add Photos</b> to bring in pictures from the iPad, or <b>Take Toy Photo</b> to make a stencil of a toy.</p>}
        </div>
      ) : (
        <div className="notebook-scroll">
          <div className="grid">
            {items.map((it, i) => (
              <Tile key={it.key} item={it} i={i} picked={!selecting && sameSubject(p.current, subjectOf(it))}
                selecting={selecting} selected={sel.has(it.key)}
                onClick={() => (selecting ? it.kind !== 'stencil' && toggle(it.key) : p.onPick(subjectOf(it)))} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Tile({ item, i, picked, selecting, selected, onClick }: {
  item: Item; i: number; picked: boolean; selecting: boolean; selected: boolean; onClick: () => void;
}) {
  const rec = item.kind === 'stencil' ? undefined : item.rec;
  const url = useBlobUrl(item.kind === 'photo' ? rec?.photo : item.kind === 'texta' ? rec?.texta : rec?.sketch);
  const name = item.kind === 'stencil' ? item.s.name : item.rec.name;
  const what = item.kind === 'stencil' ? '' : item.kind === 'photo' ? ' picture' : item.kind === 'texta' ? ' texta colouring' : ' sketch';
  const locked = selecting && item.kind === 'stencil';
  return (
    <button className={`tile${picked ? ' picked' : ''}${selected ? ' selected' : ''}`}
      style={{ transform: `rotate(${tilt(i)}deg)`, opacity: locked ? 0.45 : undefined }} onClick={onClick}
      disabled={locked} aria-label={`${selecting ? 'Select' : 'Trace'} ${name}${what}`}
      aria-pressed={selecting && !locked ? selected : undefined}>
      <Tape i={i} />
      {picked && <span className="tile-heart"><Heart /></span>}
      {item.kind === 'stencil' ? (
        <StencilArt s={item.s} label={false} size={item.s.src ? 118 : 96} />
      ) : (
        <>
          <span className={`tile-tag ${TAG[item.kind].cls}`} style={{ zIndex: 1 }}>{TAG[item.kind].label}</span>
          <div className={item.kind === 'sketch' ? 'tile-sketch' : 'tile-photo'}>{url && <img src={url} alt="" />}</div>
        </>
      )}
      <span className="tile-name">{name}</span>
    </button>
  );
}
