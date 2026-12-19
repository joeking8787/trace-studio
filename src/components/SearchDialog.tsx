import { useState } from 'react';
import { useOnline } from '../lib/hooks';
import { CheckIcon, LockIcon, PlusIcon, SearchIcon, WifiOffIcon } from './Icons';
import { SourceTabs } from './AddPhotosDialog';

/**
 * Picture search through Openverse (openly licensed images, mature results
 * filtered out). Free, no account or API key. Only works while online.
 */
export interface WebPicture {
  id: string;
  title: string;
  thumb: string;
  credit: string;
}

type Kind = 'Line drawings' | 'Coloring pages' | 'Photos' | 'Any';
const KINDS: Kind[] = ['Line drawings', 'Coloring pages', 'Photos', 'Any'];

async function search(q: string, kind: Kind): Promise<WebPicture[]> {
  const params = new URLSearchParams({ page_size: '12', mature: 'false' });
  let query = q.trim();
  if (kind === 'Line drawings') query += ' line drawing';
  if (kind === 'Coloring pages') query += ' coloring page';
  if (kind === 'Photos') params.set('category', 'photograph');
  if (kind === 'Line drawings' || kind === 'Coloring pages') params.set('category', 'illustration');
  params.set('q', query);
  const res = await fetch(`https://api.openverse.org/v1/images/?${params}`);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const json = (await res.json()) as { results: { id: string; title?: string; thumbnail: string; creator?: string; license?: string; license_version?: string }[] };
  return json.results.map((r) => ({
    id: r.id,
    title: (r.title || 'Picture').slice(0, 40),
    thumb: r.thumbnail,
    credit: `${r.title || 'Picture'}${r.creator ? ` by ${r.creator}` : ''} · CC ${(r.license ?? '').toUpperCase()} ${r.license_version ?? ''}`.trim(),
  }));
}

/** Downloads a search result as a Blob (full size through the Openverse proxy, else the thumbnail). */
export async function downloadPicture(p: WebPicture): Promise<Blob> {
  for (const u of [`${p.thumb}?full_size=true&compressed=true`, p.thumb]) {
    try {
      const r = await fetch(u);
      if (r.ok) return await r.blob();
    } catch {
      /* try the next one */
    }
  }
  throw new Error('Could not download that picture');
}

export function SearchDialog({ onClose, onPhotos, onSave, onTraceNow }: {
  onClose: () => void;
  onPhotos: () => void;
  onSave: (pics: WebPicture[]) => void;
  onTraceNow: (pic: WebPicture) => void;
}) {
  const online = useOnline();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind>('Line drawings');
  const [results, setResults] = useState<WebPicture[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Map<string, WebPicture>>(new Map());

  const run = async (k = kind) => {
    if (!q.trim()) return;
    setLoading(true);
    setError('');
    try {
      setResults(await search(q, k));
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
                <button key={k} className={`chip${kind === k ? ' on' : ''}`} aria-pressed={kind === k} style={{ fontSize: 15, boxShadow: 'none' }}
                  onClick={() => { setKind(k); if (results) run(k); }}>{k}</button>
              ))}
            </div>
            <div className="dialog-scroll" style={{ minHeight: 140 }}>
              {error && <p style={{ color: 'var(--rose-text)', fontWeight: 700 }}>{error}. Try again in a moment.</p>}
              {results && results.length === 0 && !error && <p style={{ color: 'var(--ink-soft)' }}>Nothing found. Try other words.</p>}
              {!results && !error && <p className="hand" style={{ textAlign: 'center', marginTop: 40 }}>Type what you'd like to draw, then tap Search</p>}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
                {results?.map((r) => {
                  const on = saved.has(r.id);
                  return (
                    <div key={r.id} style={{ position: 'relative', height: 118, borderRadius: 12, overflow: 'hidden', background: '#FFFFFF',
                      border: on ? '2.5px solid var(--rose-deep)' : '1px solid rgba(47,43,54,.18)' }}>
                      <button onClick={() => onTraceNow(r)} aria-label={`Trace ${r.title} now`}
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
              <span>Openly licensed pictures from Openverse</span>
              <span>Tap + to save a picture, or tap the picture to trace it now</span>
            </p>
          </>
        )}
      </div>
    </>
  );
}
