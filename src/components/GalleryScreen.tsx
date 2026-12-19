import { useMemo, useState } from 'react';
import { CATEGORIES, STENCILS, type Category } from '../data/stencils';
import type { PictureRecord } from '../lib/db';
import { useBlobUrl } from '../lib/hooks';
import type { Subject } from '../lib/trace';
import { sameSubject } from '../lib/trace';
import { Heart, PlusIcon, TrashIcon } from './Icons';
import { StencilArt } from './StencilArt';

const TILTS = [-1, 0.8, -0.5, 1, -0.8];
const TAPES = ['tp', 'tm', 'tl', 'ty'];
const CHIP_COLOR: Record<string, string> = {
  All: '', People: 'c-lilac', Characters: 'c-peach', Animals: 'c-sage', Treats: 'c-mist',
};

const tilt = (i: number) => TILTS[(i + Math.floor(i / 5)) % 5];

function Tape({ i }: { i: number }) {
  return (
    <span className={`tape ${TAPES[i % 4]}`} aria-hidden="true"
      style={{ top: -11, left: 'calc(50% - 30px)', width: 60, transform: `rotate(${tilt(i) * -3}deg)` }} />
  );
}

export type GalleryTab = 'kawaii' | 'mine';

interface Props {
  tab: GalleryTab;
  onTab: (t: GalleryTab) => void;
  pictures: PictureRecord[];
  newCount: number;
  current: Subject | undefined;
  onPick: (s: Subject) => void;
  onAddPhotos: () => void;
  onDelete: (items: { id: string; part: 'photo' | 'sketch' }[]) => void;
}

export function GalleryScreen(p: Props) {
  return (
    <section className="notebook" aria-label={p.tab === 'kawaii' ? 'Kawaii Gallery' : 'My Pictures'}>
      <div className="spiral" aria-hidden="true" />
      {p.tab === 'kawaii' ? <Kawaii {...p} /> : <Mine {...p} />}
    </section>
  );
}

function Tabs({ tab, onTab, newCount }: Pick<Props, 'tab' | 'onTab' | 'newCount'>) {
  return (
    <div role="tablist" aria-label="Drawings" className="tabs">
      <button role="tab" aria-selected={tab === 'kawaii'} className="tab" onClick={() => onTab('kawaii')}>Kawaii Gallery</button>
      <button role="tab" aria-selected={tab === 'mine'} className="tab" onClick={() => onTab('mine')}>
        My Pictures{newCount > 0 && <span className="badge">{newCount} new</span>}
      </button>
    </div>
  );
}

function Kawaii(p: Props) {
  const [cat, setCat] = useState<'All' | Category>('All');
  const list = cat === 'All' ? STENCILS : STENCILS.filter((s) => s.category === cat);
  return (
    <>
      <div className="notebook-head">
        <Tabs {...p} />
        <div className="chips" role="group" aria-label="Show">
          {CATEGORIES.map((c) => (
            <button key={c} className={`chip ${CHIP_COLOR[c]}${cat === c ? ' on' : ''}`} aria-pressed={cat === c} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="notebook-scroll">
        <div className="grid">
          {list.map((s, i) => {
            const picked = sameSubject(p.current, { kind: 'stencil', id: s.id });
            return (
              <button key={s.id} className={`tile${picked ? ' picked' : ''}`} style={{ transform: `rotate(${tilt(i)}deg)` }}
                onClick={() => p.onPick({ kind: 'stencil', id: s.id })} aria-label={`Trace ${s.name}`}>
                <Tape i={i} />
                {picked && <span className="tile-heart"><Heart /></span>}
                <StencilArt s={s} label={false} />
                <span className="tile-name">{s.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

type Item = { key: string; rec: PictureRecord; part: 'photo' | 'sketch' };

function Mine(p: Props) {
  const [filter, setFilter] = useState<'All' | 'Pictures' | 'Sketches'>('All');
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());

  const items = useMemo(() => {
    const out: Item[] = [];
    for (const rec of p.pictures) {
      if (filter !== 'Sketches') out.push({ key: `${rec.id}:photo`, rec, part: 'photo' });
      if (filter !== 'Pictures' && rec.sketch) out.push({ key: `${rec.id}:sketch`, rec, part: 'sketch' });
    }
    return out;
  }, [p.pictures, filter]);

  const toggle = (k: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  });

  const del = () => {
    const chosen = items.filter((i) => sel.has(i.key));
    if (!chosen.length) return;
    const msg = chosen.some((c) => c.part === 'photo')
      ? `Delete ${chosen.length} item${chosen.length > 1 ? 's' : ''}? Deleting a picture also deletes its sketch.`
      : `Delete ${chosen.length} sketch${chosen.length > 1 ? 'es' : ''}?`;
    if (!window.confirm(msg)) return;
    p.onDelete(chosen.map((c) => ({ id: c.rec.id, part: c.part })));
    setSel(new Set());
    setSelecting(false);
  };

  return (
    <>
      <div className="notebook-head">
        <Tabs {...p} />
        <div className="chips">
          {selecting ? (
            <>
              <button className="btn btn--rose" onClick={del} disabled={!sel.size}><TrashIcon size={20} />Delete{sel.size ? ` (${sel.size})` : ''}</button>
              <button className="btn" onClick={() => { setSelecting(false); setSel(new Set()); }}>Done</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => setSelecting(true)} disabled={!p.pictures.length}>Select</button>
              <button className="btn btn--mist" onClick={p.onAddPhotos}><PlusIcon size={20} />Add Photos</button>
            </>
          )}
        </div>
      </div>
      <div className="notebook-head" style={{ minHeight: 0 }}>
        <div className="chips" role="group" aria-label="Show">
          {(['All', 'Pictures', 'Sketches'] as const).map((f) => (
            <button key={f} className={`chip${filter === f ? ' on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)} style={{ fontSize: 15 }}>
              {f}
            </button>
          ))}
        </div>
        <p className="hand" style={{ margin: 0 }}>Kept safe on this iPad</p>
      </div>
      {items.length === 0 ? (
        <div className="empty">
          <p className="h2" style={{ fontSize: 26 }}>No pictures yet</p>
          <p>Tap <b>Add Photos</b> to bring in pictures from the iPad, or <b>Take Toy Photo</b> to make a stencil of a toy.</p>
        </div>
      ) : (
        <div className="notebook-scroll">
          <div className="grid">
            {items.map((it, i) => (
              <MineTile key={it.key} item={it} i={i}
                picked={sameSubject(p.current, it.part === 'photo'
                  ? { kind: 'photo', recordId: it.rec.id } : { kind: 'sketch', recordId: it.rec.id })}
                selecting={selecting} selected={sel.has(it.key)}
                onClick={() => (selecting ? toggle(it.key)
                  : p.onPick(it.part === 'photo' ? { kind: 'photo', recordId: it.rec.id } : { kind: 'sketch', recordId: it.rec.id }))} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function MineTile({ item, i, picked, selecting, selected, onClick }: {
  item: Item; i: number; picked: boolean; selecting: boolean; selected: boolean; onClick: () => void;
}) {
  const isPhoto = item.part === 'photo';
  const url = useBlobUrl(isPhoto ? item.rec.photo : item.rec.sketch);
  return (
    <button className={`tile${picked && !selecting ? ' picked' : ''}${selected ? ' selected' : ''}`}
      style={{ transform: `rotate(${tilt(i)}deg)` }} onClick={onClick}
      aria-label={`${selecting ? 'Select' : 'Trace'} ${item.rec.name} ${isPhoto ? 'picture' : 'sketch'}`}
      aria-pressed={selecting ? selected : undefined}>
      <Tape i={i} />
      <span className={`tile-tag ${isPhoto ? 'pic' : 'sk'}`} style={{ zIndex: 1 }}>{isPhoto ? 'PICTURE' : 'SKETCH'}</span>
      {isPhoto
        ? <div className="tile-photo">{url && <img src={url} alt="" />}</div>
        : <div className="tile-sketch">{url && <img src={url} alt="" />}</div>}
      <span className="tile-name">{item.rec.name}</span>
    </button>
  );
}
