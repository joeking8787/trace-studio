import { useEffect, useRef, useState } from 'react';
import { GlobeIcon, MagicIcon, PhotoIcon, PlusIcon } from './Icons';

interface Pick {
  file: File;
  url: string;
  on: boolean;
}

const SKETCH_PREF = 'trace.alsoSketch';

export function SourceTabs({ current, onPhotos, onFiles, onSearch }: {
  current: 'photos' | 'files' | 'search';
  onPhotos: () => void;
  onFiles: () => void;
  onSearch: () => void;
}) {
  return (
    <div role="tablist" aria-label="Where from" className="tabs">
      <button role="tab" className="tab" aria-selected={current === 'photos'} onClick={onPhotos} style={{ height: 42, fontSize: 16 }}>Photos</button>
      <button role="tab" className="tab" aria-selected={current === 'files'} onClick={onFiles} style={{ height: 42, fontSize: 16 }}>Files</button>
      <button role="tab" className="tab" aria-selected={current === 'search'} onClick={onSearch} style={{ height: 42, fontSize: 16, gap: 6 }}>
        <GlobeIcon size={18} />Search Online
      </button>
    </div>
  );
}

/**
 * Pick lots of photos at once. The iPad's own picker opens (Photo Library,
 * Take Photo or Choose File); the picks come back here to review.
 */
export function AddPhotosDialog({ onClose, onAdd, onSearch }: {
  onClose: () => void;
  onAdd: (files: File[], alsoSketch: boolean) => void;
  onSearch: () => void;
}) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const [source, setSource] = useState<'photos' | 'files'>('photos');
  const [alsoSketch, setAlsoSketch] = useState(() => localStorage.getItem(SKETCH_PREF) !== '0');
  const photosInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => picks.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const onFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const added = [...list].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|heic|bmp)$/i.test(f.name))
      .map((file) => ({ file, url: URL.createObjectURL(file), on: true }));
    setPicks((p) => [...p, ...added]);
  };

  const chosen = picks.filter((p) => p.on);
  const order = new Map(chosen.map((p, i) => [p, i + 1]));
  const toggleSketch = () => {
    localStorage.setItem(SKETCH_PREF, alsoSketch ? '0' : '1');
    setAlsoSketch(!alsoSketch);
  };
  const open = (which: 'photos' | 'files') => {
    setSource(which);
    (which === 'photos' ? photosInput : filesInput).current?.click();
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Add Photos" className="dialog">
        <div className="dialog-head">
          <button className="btn btn--ghost" style={{ justifySelf: 'start', color: 'var(--lilac-ink)', fontSize: 18, paddingLeft: 8 }} onClick={onClose}>Cancel</button>
          <div>
            <p className="dialog-title">Add Photos</p>
            <p className="dialog-sub">{chosen.length} picked</p>
          </div>
          <button className="btn btn--rose btn--big" style={{ justifySelf: 'end' }} disabled={!chosen.length}
            onClick={() => onAdd(chosen.map((p) => p.file), alsoSketch)}>
            Add {chosen.length || ''} Photo{chosen.length === 1 ? '' : 's'}
          </button>
        </div>
        <div className="dialog-row">
          <SourceTabs current={source} onPhotos={() => open('photos')} onFiles={() => open('files')} onSearch={onSearch} />
          {picks.length > 0 && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn btn--ghost" onClick={() => open(source)}><PlusIcon size={18} />More</button>
              <button className="btn btn--ghost" onClick={() => setPicks((p) => p.map((x) => ({ ...x, on: true })))}>Pick All</button>
              <button className="btn btn--ghost" onClick={() => setPicks((p) => p.map((x) => ({ ...x, on: false })))}>Clear</button>
            </div>
          )}
        </div>

        {picks.length === 0 ? (
          <div className="empty" style={{ minHeight: 250, background: '#FFFFFF', border: '1.5px dashed #DED3C3', borderRadius: 18 }}>
            <PhotoIcon size={44} color="#3C5566" />
            <p>Choose as many pictures as you like from Photos or Files.</p>
            <button className="btn btn--mist btn--big" onClick={() => open('photos')}>Choose Pictures</button>
          </div>
        ) : (
          <div className="dialog-scroll">
            <div className="pick-grid">
              {picks.map((p, i) => (
                <button key={p.url} className={`pick${p.on ? ' on' : ''}`} aria-pressed={p.on} aria-label={`Picture ${i + 1}`}
                  onClick={() => setPicks((all) => all.map((x) => (x === p ? { ...x, on: !x.on } : x)))}>
                  <img src={p.url} alt="" />
                  <span className="pick-num">{order.get(p) ?? ''}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="option-card">
          <div style={{ flex: 'none', width: 46, height: 46, borderRadius: '50%', background: '#EBD5D6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <MagicIcon size={26} color="#7D3442" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ font: '700 18px var(--f-round)' }}>Also turn them into sketches</p>
            <p style={{ marginTop: 2, fontSize: 15, color: 'var(--ink-soft)' }}>Pictures are always kept just as they are. Switch this on to get black and white line drawings too.</p>
          </div>
          <button role="switch" className="switch" aria-checked={alsoSketch} aria-label="Also turn them into sketches" onClick={toggleSketch}><span /></button>
        </div>

        <input ref={photosInput} type="file" accept="image/*" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
        <input ref={filesInput} type="file" accept="image/*,.heic,.png,.jpg,.jpeg,.webp,.gif" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
      </div>
    </>
  );
}
