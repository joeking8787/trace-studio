import { useEffect, useRef, useState } from 'react';
import { getPicture, putPicture, type PictureRecord } from '../lib/db';
import { useBlobUrl } from '../lib/hooks';
import { makeSketch, nextFrame } from '../lib/images';
import { DEFAULT_SKETCH, type LineStyle } from '../lib/sketch';
import { CheckIcon } from './Icons';

type JobState = 'waiting' | 'working' | 'done' | 'stopped';
interface Job { rec: PictureRecord; state: JobState }

const STYLES: { id: LineStyle; label: string }[] = [
  { id: 'bold', label: 'Bold' },
  { id: 'fine', label: 'Fine' },
  { id: 'soft', label: 'Soft' },
];

/** Transform to black sketch: auto-traces each chosen picture into black lines, one after another. */
export function BatchScreen({ ids, onSaved, onFinish }: {
  ids: string[];
  onSaved: () => void;
  onFinish: () => void;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [style, setStyle] = useState<LineStyle>('bold');
  const [running, setRunning] = useState(true);
  const styleRef = useRef(style);
  styleRef.current = style;
  const stop = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const recs = (await Promise.all(ids.map(getPicture))).filter(Boolean) as PictureRecord[];
      if (!alive) return;
      const list: Job[] = recs.map((rec) => ({ rec, state: 'waiting' }));
      setJobs(list);
      for (let i = 0; i < list.length; i++) {
        if (!alive || stop.current) break;
        setJobs((j) => j.map((x, k) => (k === i ? { ...x, state: 'working' } : x)));
        await nextFrame();
        const sketchParams = { ...DEFAULT_SKETCH, style: styleRef.current };
        const made = await makeSketch(list[i].rec.photo, sketchParams, list[i].rec.id);
        const rec = { ...list[i].rec, ...made, sketchParams };
        await putPicture(rec); // kept as soon as it's ready
        if (!alive) return;
        onSaved();
        setJobs((j) => j.map((x, k) => (k === i ? { rec, state: 'done' } : x)));
      }
      if (!alive) return;
      setJobs((j) => j.map((x) => (x.state === 'done' ? x : { ...x, state: 'stopped' })));
      setRunning(false);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const done = jobs.filter((j) => j.state === 'done').length;
  const total = jobs.length || ids.length;

  return (
    <section className="notebook" aria-label="Making your sketches" style={{ gap: 14 }}>
      <div className="spiral" aria-hidden="true" />
      <div className="notebook-head" style={{ minHeight: 44 }}>
        <h2 className="h2">{running ? 'Making black sketches' : 'Your sketches are ready'}</h2>
        <div className="chips">
          <span className="hand">Lines:</span>
          {STYLES.map((s) => (
            <button key={s.id} className={`chip${style === s.id ? ' on' : ''}`} aria-pressed={style === s.id} onClick={() => setStyle(s.id)} disabled={!running}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div className="progress" role="progressbar" aria-label="Sketches made" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total}>
          <div style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
        <span style={{ flex: 'none', font: '700 17px var(--f-round)' }}>{done} of {total} done</span>
      </div>
      <div className="notebook-scroll" style={{ paddingTop: 4 }}>
        <div className="job-grid">
          {jobs.map((j) => <JobCard key={j.rec.id} job={j} />)}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, color: 'var(--ink-soft)' }}>
          <CheckIcon size={22} color="#3F5E45" strokeWidth={2.2} />Each sketch is kept in the Gallery as soon as it's ready.
        </p>
        {running ? (
          <button className="btn" style={{ height: 48, padding: '0 24px', fontSize: 17 }} onClick={() => { stop.current = true; }}>Stop</button>
        ) : (
          <button className="btn btn--sage" style={{ height: 48, padding: '0 24px', fontSize: 17 }} onClick={onFinish}>See Sketches</button>
        )}
      </div>
    </section>
  );
}

const CHIP: Record<JobState, [string, string]> = {
  done: ['Done', 'state-done'],
  working: ['Drawing…', 'state-working'],
  waiting: ['Waiting', 'state-waiting'],
  stopped: ['Picture only', 'state-waiting'],
};

function JobCard({ job }: { job: Job }) {
  const url = useBlobUrl(job.state === 'done' ? job.rec.sketch : job.rec.photo);
  return (
    <div className="job">
      <div className={`job-area ${job.state}`}>
        {url && <img src={url} alt={job.state === 'done' ? `${job.rec.name} sketch` : `Photo ${job.rec.name}`} />}
        {job.state === 'working' && <div className="job-veil" aria-hidden="true" />}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ font: '700 16px var(--f-round)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{job.rec.name}</span>
        <span className={`state-chip ${CHIP[job.state][1]}`}>{CHIP[job.state][0]}</span>
      </div>
    </div>
  );
}
