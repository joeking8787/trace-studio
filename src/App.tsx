import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddPhotosDialog } from './components/AddPhotosDialog';
import { BatchScreen } from './components/BatchScreen';
import { GeminiHandoffDialog } from './components/GeminiHandoffDialog';
import { MakePictureDialog } from './components/MakePictureDialog';
import { GalleryScreen, type GalleryFilter, type PicturePart } from './components/GalleryScreen';
import { SavePopover } from './components/SavePopover';
import { Stage } from './components/Stage';
import { Toolbar, type ToolId } from './components/Toolbar';
import { stencilById } from './data/stencils';
import { deletePicture, getPicture, listPictures, newId, nextName, putPicture, type PictureRecord } from './lib/db';
import { renderOutline } from './lib/export';
import { makeTexta, normalizePhoto } from './lib/images';
import { relayUrl } from './lib/make/client';
import { loadPending, type Pending } from './lib/make/handoff';
import { titleFrom } from './lib/make/prompt';
import { loadTrace, newTrace, sameSubject, storeTrace, type Subject, type TraceState } from './lib/trace';

type View = 'gallery' | 'stage' | 'batch';
type Dialog = null | 'add' | 'make' | 'save';
/**
 * Make a Picture: the built-in version when the app was built with a picture relay,
 * otherwise the hand-off to the Gemini app on the iPad.
 */
const HAS_RELAY = !!relayUrl();
const SEEN_KEY = 'trace.seenAt';

export default function App() {
  const [view, setView] = useState<View>('gallery');
  const [filter, setFilter] = useState<GalleryFilter>('All');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [locked, setLocked] = useState(false);
  const [trace, setTraceState] = useState<TraceState | null>(loadTrace);
  const [pictures, setPictures] = useState<PictureRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [batch, setBatch] = useState<string[] | null>(null);
  const [busy, setBusy] = useState('');
  const [printUrl, setPrintUrl] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<Pending | null>(null);
  const [seenAt, setSeenAt] = useState(() => Number(localStorage.getItem(SEEN_KEY) ?? '0'));
  const saveBtn = useRef<HTMLButtonElement>(null);
  const toyInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setPictures(await listPictures());
    setLoaded(true);
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Coming back from Gemini (or the iPad reopening the app): straight to Paste Picture.
  useEffect(() => {
    if (HAS_RELAY) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      const p = loadPending();
      if (!p) return;
      setHandoff(p);
      setLocked(false);
      setDialog('make');
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  const setTrace = useCallback((t: TraceState | null) => {
    setTraceState(t);
    storeTrace(t);
  }, []);

  const record = useMemo(() => {
    const s = trace?.subject;
    return s && s.kind !== 'stencil' ? pictures.find((p) => p.id === s.recordId) : undefined;
  }, [trace?.subject, pictures]);

  // Drop a remembered drawing whose picture was deleted.
  useEffect(() => {
    if (!loaded || !trace) return;
    const s = trace.subject;
    const gone = s.kind === 'stencil' ? !stencilById(s.id)
      : !record || (s.kind === 'texta' && !record.texta);
    if (gone) {
      setTrace(null);
      setLocked(false);
      setView((v) => (v === 'stage' ? 'gallery' : v));
    }
  }, [loaded, trace, record, setTrace]);

  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(label);
    try {
      await job();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy('');
    }
  };

  const pick = (s: Subject) => {
    setTrace(trace && sameSubject(trace.subject, s) ? trace : newTrace(s));
    setView('stage');
  };

  /** Shows the gallery with `f` picked. Looking at the added pictures marks them as seen. */
  const changeFilter = (f: GalleryFilter) => {
    if (f === 'Pictures' || f === 'Texta') localStorage.setItem(SEEN_KEY, String(Date.now()));
    else setSeenAt(Number(localStorage.getItem(SEEN_KEY) ?? '0'));
    setFilter(f);
  };
  const showMine = (f: GalleryFilter = 'Pictures') => {
    changeFilter(f);
    setView('gallery');
  };

  /** Texta Colour for stored pictures: each chosen picture is coloured in, one after another. */
  const textaBatch = (ids: string[]) => {
    setDialog(null);
    setBatch(ids);
    setView('batch');
  };

  /** The picture on the Stage in texta colours: made now if it has none yet, then shown. */
  const textaShown = (recordId: string) => {
    const rec = pictures.find((p) => p.id === recordId);
    if (!rec) return;
    run('Colouring it in with textas…', async () => {
      if (!rec.texta) {
        await putPicture({ ...rec, texta: await makeTexta(rec.photo) });
        await refresh();
      }
      setTrace(newTrace({ kind: 'texta', recordId }));
      setView('stage');
    });
  };

  const onTool = (t: ToolId) => {
    if (t === 'gallery') {
      setDialog(null);
      setView('gallery');
    } else if (t === 'toy') {
      toyInput.current?.click();
    } else if (t === 'add') {
      setDialog('add');
    } else if (t === 'make') {
      setHandoff(loadPending());
      setDialog('make');
    } else if (t === 'save') {
      setDialog('save');
    } else if (t === 'lock' && trace) {
      setDialog(null);
      setView('stage');
      setLocked(true);
    }
  };

  const onToyPhoto = (file: File | undefined) => {
    if (!file) return;
    // The toy photo becomes a texta-colour drawing (bright marker colours, black outlines).
    run('Colouring it in with textas…', async () => {
      const photo = await normalizePhoto(file);
      const texta = await makeTexta(photo);
      const rec: PictureRecord = { id: newId(), name: nextName('Toy Photo'), createdAt: Date.now(), source: 'toy', photo, texta };
      await putPicture(rec);
      await refresh();
      setTrace(newTrace({ kind: 'texta', recordId: rec.id }));
      setDialog(null);
      setView('stage');
    });
  };

  const addFiles = (files: File[], alsoTexta: boolean) => {
    run(`Adding ${files.length} picture${files.length === 1 ? '' : 's'}…`, async () => {
      const ids: string[] = [];
      for (const f of files) {
        const photo = await normalizePhoto(f);
        const rec: PictureRecord = { id: newId(), name: nextName(), createdAt: Date.now() + ids.length, source: 'photos', photo };
        await putPicture(rec);
        ids.push(rec.id);
      }
      await refresh();
      setDialog(null);
      if (alsoTexta) {
        setBatch(ids);
        setView('batch');
      } else {
        showMine();
      }
    });
  };

  /** Keeps a Make a Picture drawing and opens it on the tracing screen, unfaded. */
  const keepMade = (picture: Blob, words: string) => {
    run('Keeping your picture…', async () => {
      const photo = await normalizePhoto(picture);
      const rec: PictureRecord = { id: newId(), name: titleFrom(words), createdAt: Date.now(), source: 'made', photo, prompt: words };
      await putPicture(rec);
      await refresh();
      setTrace({ ...newTrace({ kind: 'photo', recordId: rec.id }), fade: 0 });
      setDialog(null);
      setView('stage');
    });
  };

  const makeOutline = useCallback(async () => renderOutline(trace!, record),
    // Made once per opening of the popover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dialog === 'save']);

  const onDelete = (items: { id: string; part: PicturePart }[]) => {
    run('Deleting…', async () => {
      for (const it of items) {
        if (it.part === 'photo') await deletePicture(it.id);
        else {
          const rec = pictures.find((p) => p.id === it.id);
          if (!rec || items.some((x) => x.id === it.id && x.part === 'photo')) continue;
          // Several parts of one picture may go at once: start from what is stored now.
          const cur = (await getPicture(it.id)) ?? rec;
          await putPicture({ ...cur, texta: undefined });
        }
      }
      await refresh();
    });
  };

  useEffect(() => {
    if (!printUrl) return;
    const done = () => setPrintUrl(null);
    window.addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 300);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printUrl]);

  const newCount = pictures.filter((p) => p.createdAt > seenAt).length;
  const active: ToolId | null = dialog === 'save' ? 'save'
    : dialog === 'make' ? 'make'
    : dialog ? 'add'
      : view === 'gallery' ? 'gallery'
        : view === 'batch' ? 'add'
          : record?.source === 'toy' ? 'toy'
            : record?.source === 'made' ? 'make' : null;

  return (
    <div className="app">
      {view === 'stage' && trace && (
        <Stage key={JSON.stringify(trace.subject)} trace={trace} onChange={setTrace} record={record}
          locked={locked} onUnlock={() => setLocked(false)} onTexta={textaShown} />
      )}
      {view === 'gallery' && (
        <GalleryScreen filter={filter} onFilter={changeFilter} pictures={pictures} newCount={newCount} current={trace?.subject}
          onPick={pick} onAddPhotos={() => setDialog('add')} onDelete={onDelete} onTexta={textaBatch} />
      )}
      {view === 'batch' && batch && (
        <BatchScreen key={batch.join()} ids={batch} onSaved={refresh} onFinish={() => showMine('Texta')} />
      )}

      <Toolbar ref={saveBtn} active={active} hidden={locked} canTrace={!!trace} onTool={onTool} />

      {dialog === 'add' && (
        <AddPhotosDialog onClose={() => setDialog(null)} onAdd={addFiles} />
      )}
      {dialog === 'make' && (HAS_RELAY
        ? <MakePictureDialog onClose={() => setDialog(null)} onKeep={keepMade} />
        : <GeminiHandoffDialog key={handoff?.at ?? 'new'} pending={handoff}
            onClose={() => { setHandoff(null); setDialog(null); }} onKeep={(p, w) => { setHandoff(null); keepMade(p, w); }} />)}
      {dialog === 'save' && trace && (
        <SavePopover anchor={saveBtn.current?.getBoundingClientRect() ?? null} make={makeOutline}
          onClose={() => setDialog(null)} onPrint={setPrintUrl} />
      )}

      <input ref={toyInput} type="file" accept="image/*" capture="environment" hidden
        onChange={(e) => { onToyPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      {busy && <div className="busy" role="status">{busy}</div>}
      {printUrl && <div className="print-only"><img src={printUrl} alt="Outline to print" /></div>}
    </div>
  );
}
