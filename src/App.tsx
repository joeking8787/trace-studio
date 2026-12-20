import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddPhotosDialog } from './components/AddPhotosDialog';
import { BatchScreen } from './components/BatchScreen';
import { GalleryScreen, type GalleryFilter, type PicturePart } from './components/GalleryScreen';
import { SavePopover } from './components/SavePopover';
import { SearchDialog } from './components/SearchDialog';
import { downloadPicture, type WebPicture } from './lib/search';
import { Stage } from './components/Stage';
import { Toolbar, type ToolId } from './components/Toolbar';
import { stencilById } from './data/stencils';
import { deletePicture, getPicture, listPictures, newId, nextName, putPicture, type PictureRecord } from './lib/db';
import { renderOutline, type ShownSketch } from './lib/export';
import { makeSketch, makeTexta, normalizePhoto } from './lib/images';
import { DEFAULT_SKETCH, type SketchOptions } from './lib/sketch';
import { loadTrace, newTrace, sameSubject, storeTrace, type Subject, type TraceState } from './lib/trace';

type View = 'gallery' | 'stage' | 'batch';
type Dialog = null | 'add' | 'search' | 'save';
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
  const [seenAt, setSeenAt] = useState(() => Number(localStorage.getItem(SEEN_KEY) ?? '0'));
  const saveBtn = useRef<HTMLButtonElement>(null);
  const toyInput = useRef<HTMLInputElement>(null);
  const shownSketch = useRef<() => Promise<ShownSketch | undefined>>();

  const refresh = useCallback(async () => {
    setPictures(await listPictures());
    setLoaded(true);
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);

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
      : !record || (s.kind === 'sketch' && !record.sketch) || (s.kind === 'texta' && !record.texta);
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
    const saved = s.kind === 'sketch' ? pictures.find((p) => p.id === s.recordId)?.sketchParams : undefined;
    setTrace(trace && sameSubject(trace.subject, s) ? trace : newTrace(s, saved));
    setView('stage');
  };

  /** Shows the gallery with `f` picked. Looking at the added pictures marks them as seen. */
  const changeFilter = (f: GalleryFilter) => {
    if (f === 'Pictures' || f === 'Sketches') localStorage.setItem(SEEN_KEY, String(Date.now()));
    else setSeenAt(Number(localStorage.getItem(SEEN_KEY) ?? '0'));
    setFilter(f);
  };
  const showMine = (f: GalleryFilter = 'Pictures') => {
    changeFilter(f);
    setView('gallery');
  };

  /** Transform to black sketch: auto-traces stored pictures into black line art (PNG + SVG). */
  const blackSketch = (ids: string[]) => {
    setDialog(null);
    setBatch(ids);
    setView('batch');
  };

  /** The picture on the Stage as a black sketch: made now if it has none yet, then traced. */
  const blackSketchShown = (recordId: string) => {
    const rec = pictures.find((p) => p.id === recordId);
    if (!rec) return;
    run('Making a black sketch…', async () => {
      if (!rec.sketch) {
        const made = await makeSketch(rec.photo, DEFAULT_SKETCH, rec.id);
        await putPicture({ ...rec, ...made, sketchParams: DEFAULT_SKETCH });
        await refresh();
      }
      pick({ kind: 'sketch', recordId });
    });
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
    // The toy photo becomes a texta-colour drawing (bright marker colours, black outlines),
    // and a black sketch is made too, for tracing lines only.
    run('Colouring it in with textas…', async () => {
      const photo = await normalizePhoto(file);
      const id = newId();
      const texta = await makeTexta(photo);
      const { sketch, sketchSvg } = await makeSketch(photo, DEFAULT_SKETCH, id);
      const rec: PictureRecord = {
        id, name: nextName('Toy Photo'), createdAt: Date.now(), source: 'toy', photo, texta, sketch, sketchSvg, sketchParams: DEFAULT_SKETCH,
      };
      await putPicture(rec);
      await refresh();
      setTrace(newTrace({ kind: 'texta', recordId: rec.id }));
      setDialog(null);
      setView('stage');
    });
  };

  const addFiles = (files: File[], alsoSketch: boolean) => {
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
      if (alsoSketch) {
        setBatch(ids);
        setView('batch');
      } else {
        showMine();
      }
    });
  };

  const saveWeb = async (pic: WebPicture, at = Date.now()) => {
    const photo = await normalizePhoto(await downloadPicture(pic));
    const rec: PictureRecord = { id: newId(), name: pic.title, createdAt: at, source: 'online', photo, credit: pic.credit };
    await putPicture(rec);
    return rec;
  };

  const sketchTimer = useRef<ReturnType<typeof setTimeout>>();
  const onSketch = useCallback((recordId: string, sketch: Blob, sketchParams: SketchOptions, sketchSvg?: string) => {
    clearTimeout(sketchTimer.current);
    sketchTimer.current = setTimeout(async () => {
      const rec = pictures.find((p) => p.id === recordId);
      if (!rec) return;
      const next = { ...rec, sketch, sketchSvg, sketchParams };
      await putPicture(next);
      setPictures((list) => list.map((p) => (p.id === recordId ? next : p)));
    }, 400);
  }, [pictures]);
  const onShownSketch = useCallback((current: () => Promise<ShownSketch | undefined>) => {
    shownSketch.current = current;
  }, []);

  const makeOutline = useCallback(async () => renderOutline(trace!, record, await shownSketch.current?.()),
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
          await putPicture(it.part === 'texta' ? { ...cur, texta: undefined }
            : { ...cur, sketch: undefined, sketchSvg: undefined, sketchParams: undefined });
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
    : dialog ? 'add'
      : view === 'gallery' ? 'gallery'
        : view === 'batch' ? 'add'
          : record?.source === 'toy' ? 'toy' : null;

  return (
    <div className="app">
      {view === 'stage' && trace && (
        <Stage key={JSON.stringify(trace.subject)} trace={trace} onChange={setTrace} record={record}
          locked={locked} onUnlock={() => setLocked(false)} onSketch={onSketch} onShownSketch={onShownSketch}
          onBlackSketch={blackSketchShown} onTexta={textaShown} />
      )}
      {view === 'gallery' && (
        <GalleryScreen filter={filter} onFilter={changeFilter} pictures={pictures} newCount={newCount} current={trace?.subject}
          onPick={pick} onAddPhotos={() => setDialog('add')} onDelete={onDelete} onBlackSketch={blackSketch} />
      )}
      {view === 'batch' && batch && (
        <BatchScreen key={batch.join()} ids={batch} onSaved={refresh} onFinish={() => showMine('Sketches')} />
      )}

      <Toolbar ref={saveBtn} active={active} hidden={locked} canTrace={!!trace} onTool={onTool} />

      {dialog === 'add' && (
        <AddPhotosDialog onClose={() => setDialog(null)} onAdd={addFiles} onSearch={() => setDialog('search')} />
      )}
      {dialog === 'search' && (
        <SearchDialog onClose={() => setDialog(null)} onPhotos={() => setDialog('add')}
          onSave={(pics) => run(`Saving ${pics.length} picture${pics.length === 1 ? '' : 's'}…`, async () => {
            const now = Date.now();
            for (let i = 0; i < pics.length; i++) await saveWeb(pics[i], now + i);
            await refresh();
            setDialog(null);
            showMine();
          })}
          onTraceNow={(pic) => run('Getting the picture…', async () => {
            const rec = await saveWeb(pic);
            await refresh();
            setTrace(newTrace({ kind: 'photo', recordId: rec.id }));
            setDialog(null);
            setView('stage');
          })} />
      )}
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
