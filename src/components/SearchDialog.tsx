import { useState } from 'react';
import { useOnline } from '../lib/hooks';
import { searchAll, SOURCES, type SourceId, type WebPicture } from '../lib/search';
import { CheckIcon, LockIcon, PlusIcon, SearchIcon, WifiOffIcon } from './Icons';
import { SourceTabs } from './AddPhotosDialog';

/**
 * Picture search across several free sources at once (see src/lib/search):
 * cute drawings and emoji from Iconify, doodles from Quick, Draw!, and, when
 * the search proxy is set up, clip art and photos from Pixabay. Every search
 * and result passes the kid-safety word check. Only works while online.
 */
type Kind = 'all' | SourceId;
const KINDS: { id: Kind; label: string }[] = [{ id: 'all', label: 'Everything' }, ...SOURCES.map((s) => ({ id: s.id, label: s.label }))];
const SOURCE_LABEL = Object.fromEntries(SOURCES.map((s) => [s.id, s.label])) as Record<SourceId, string>;

export function SearchDialog({ onClose, onPhotos, onSave, onTraceNow }: {
  onClose: () => void;
  onPhotos: () => void;
  onSave: (pics: WebPicture[]) => void;
  onTraceNow: (pic: WebPicture) => void;
}) {
  const online = useOnline();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [results, setResults] = useState<WebPicture[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState<Map<string, WebPicture>>(new Map());

  const run = async (k = kind) => {
    if (!q.trim()) return;
    setLoading(true);
    setError('');
    setNote('');
    try {
      const out = await searchAll(q, k === 'all' ? 'all' : [k]);
      if (out.blocked) {
        setResults([]);
        setNote("Let's look for something else! Try an animal, a food or a toy.");
        return;
      }
      if (out.failed.length && !out.results.length) throw new Error('Search is not answering');
      if (out.failed.length) setNote(`Some pictures couldn't load (${out.failed.map((f) => SOURCE_LABEL[f]).join(', ')}).`);
      setResults(out.results);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  };
  const toggle = (p: WebPicture) => setSaved((m) => {
    const n = new Map(m);
    if (n.has(p.id)) n.delete(p.id);
    else n.set(p.id, p);
    return n;
  });

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Search Online" className="dialog" style={{ gap: 14 }}>
        <div className="dialog-head">
          <button className="btn btn--ghost" style={{ justifySelf: 'start', color: 'var(--lilac-ink)', fontSize: 18, paddingLeft: 8 }} onClick={onClose}>Cancel</button>
          <div>
            <p className="dialog-title">Add Photos</p>
            <p className="dialog-sub">{saved.size} saved</p>
          </div>
          <button className="btn btn--rose btn--big" style={{ justifySelf: 'end' }} disabled={!saved.size} onClick={() => onSave([...saved.values()])}>
            Add {saved.size || ''} to My Pictures
          </button>
        </div>
        <div className="dialog-row">
          <SourceTabs current="search" onPhotos={onPhotos} onFiles={onPhotos} onSearch={() => {}} />
          <div style={{ display: 'flex', gap: 8 }}>
            {online ? (
              <span className="status-pill" style={{ background: 'var(--sage)', color: 'var(--sage-ink)' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--sage-ink)' }} />Online
              </span>
            ) : (
              <span className="status-pill" style={{ background: 'var(--oat)', color: 'var(--ink-soft)' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--ink-soft)' }} />Offline
              </span>
            )}
            <span className="status-pill" style={{ background: 'var(--lilac)', color: 'var(--lilac-ink)' }}><LockIcon size={14} strokeWidth={2.6} />Safe results only</span>
          </div>
        </div>

        {!online ? (
          <div className="empty" style={{ minHeight: 300, background: '#FFFFFF', border: '1.5px dashed #DED3C3', borderRadius: 18 }}>
            <WifiOffIcon size={44} color="#5E5868" />
            <p className="h2" style={{ fontSize: 24 }}>No internet right now</p>
            <p>Search Online works when the iPad is connected. Everything else in Trace Studio works without internet, even on a plane!</p>
          </div>
        ) : (
          <>
            <form style={{ display: 'flex', gap: 10 }} onSubmit={(e) => { e.preventDefault(); run(); }}>
              <label htmlFor="q" style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, height: 54, padding: '0 16px', border: 'var(--line)', borderRadius: 16, background: '#FFFFFF' }}>
                <SearchIcon size={24} color="#5E5868" />
                <span className="sr-only">Search for pictures</span>
                <input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="cute animals"
                  enterKeyHint="search" autoComplete="off"
                  style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', font: '700 19px var(--f-round)', userSelect: 'text', WebkitUserSelect: 'text' }} />
              </label>
              <button className="btn btn--mist" style={{ height: 54, padding: '0 24px', fontSize: 18 }} disabled={loading || !q.trim()}>
                {loading ? 'Looking…' : 'Search'}
              </button>
            </form>
            <div className="chips">
              <span className="hand" style={{ fontSize: 22, marginRight: 4 }}>Show me:</span>
              {KINDS.map((k) => (
                <button key={k.id} className={`chip${kind === k.id ? ' on' : ''}`} aria-pressed={kind === k.id} style={{ fontSize: 15, boxShadow: 'none' }}
                  onClick={() => { setKind(k.id); if (results) run(k.id); }}>{k.label}</button>
              ))}
            </div>
            <div className="dialog-scroll" style={{ minHeight: 140 }}>
              {error && <p style={{ color: 'var(--rose-text)', fontWeight: 700 }}>{error}. Try again in a moment.</p>}
              {note && <p style={{ color: 'var(--ink-soft)', fontWeight: 700 }}>{note}</p>}
              {results && results.length === 0 && !error && !note && <p style={{ color: 'var(--ink-soft)' }}>Nothing found. Try other words.</p>}
              {!results && !error && <p className="hand" style={{ textAlign: 'center', marginTop: 40 }}>Type what you'd like to draw, then tap Search</p>}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
                {results?.map((r) => {
                  const on = saved.has(r.id);
                  return (
                    <div key={r.id} style={{ position: 'relative', height: 118, borderRadius: 12, overflow: 'hidden', background: '#FFFFFF',
                      border: on ? '2.5px solid var(--rose-deep)' : '1px solid rgba(47,43,54,.18)' }}>
                      <button onClick={() => onTraceNow(r)} aria-label={`Trace ${r.title} now`} title={r.credit}
                        style={{ width: '100%', height: '100%', padding: 0, border: 0, background: 'transparent' }}>
                        <img src={r.thumb} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                      </button>
                      <button aria-label={on ? `Saved: ${r.title}` : `Save ${r.title}`} aria-pressed={on} onClick={() => toggle(r)}
                        style={{ position: 'absolute', right: 6, bottom: 6, width: 44, height: 44, padding: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: on ? 'var(--rose-deep)' : '#FFFFFF', border: on ? '1.5px solid #FFFFFF' : 'var(--line)' }}>
                        {on ? <CheckIcon size={20} color="#FFFFFF" strokeWidth={3} /> : <PlusIcon size={20} />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
            <p style={{ margin: 0, display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, color: 'var(--ink-soft)' }}>
              <span>Free pictures from Iconify, Quick, Draw!{SOURCES.some((x) => x.id === 'photos') ? ' and Pixabay' : ''}</span>
              <span>Tap + to save a picture, or tap the picture to trace it now</span>
            </p>
          </>
        )}
      </div>
    </>
  );
}
