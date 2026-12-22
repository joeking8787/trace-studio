import { useEffect, useRef, useState } from 'react';
import { useBlobUrl, useOnline } from '../lib/hooks';
import { DAILY_LIMIT, MakeError, madeToday, makePicture, type MakeErrorKind } from '../lib/make/client';
import { cleanWords, isBlocked, MAX_WORDS, pickIdeas } from '../lib/make/safety';
import { holdUpdates } from '../lib/sw-register';
import { PencilIcon, ResetIcon, WandIcon } from './Icons';

type Phase = 'compose' | 'drawing' | 'result';

/** What she sees when a picture can't be made. */
export const MESSAGES: Record<MakeErrorKind, string> = {
  offline: 'Make a Picture needs the internet. Ask a grown-up to connect the iPad.',
  blocked: "Let's draw something else! How about one of these?",
  refused: "I couldn't draw that one. Try different words!",
  limit: "That's all the new pictures for today. Come back tomorrow!",
  failed: "The drawing didn't work. Please try again.",
};

/**
 * Make a Picture: she says or types what to draw, Gemini (through your relay) draws a
 * colouring-page line drawing, and Trace it! keeps it. Nothing is kept until then.
 */
export function MakePictureDialog({ onClose, onKeep }: {
  onClose: () => void;
  onKeep: (picture: Blob, words: string) => void;
}) {
  const online = useOnline();
  const [words, setWords] = useState('');
  const [ideas, setIdeas] = useState(() => pickIdeas());
  const [phase, setPhase] = useState<Phase>('compose');
  const [picture, setPicture] = useState<Blob | null>(null);
  const [error, setError] = useState<MakeErrorKind | null>(null);
  const [left, setLeft] = useState(() => Math.max(0, DAILY_LIMIT - madeToday()));
  const url = useBlobUrl(picture);
  const job = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Stop a drawing that is still coming when the dialog closes.
  useEffect(() => () => job.current?.abort(), []);

  const clean = cleanWords(words);
  const shownError: MakeErrorKind | null = !online ? 'offline' : left <= 0 ? 'limit' : error;
  const canDraw = !!clean && online && left > 0;

  const draw = async () => {
    if (!canDraw) return;
    if (isBlocked(clean)) {
      setError('blocked');
      setIdeas(pickIdeas());
      return;
    }
    setError(null);
    setPhase('drawing');
    const ctl = new AbortController();
    job.current = ctl;
    const release = holdUpdates();
    try {
      const pic = await makePicture(clean, ctl.signal);
      if (ctl.signal.aborted) return;
      setPicture(pic);
      setPhase('result');
    } catch (e) {
      if (ctl.signal.aborted) return;
      const kind = e instanceof MakeError ? e.kind : 'failed';
      setError(kind);
      if (kind === 'blocked') setIdeas(pickIdeas());
      setPhase('compose');
    } finally {
      release();
      setLeft(Math.max(0, DAILY_LIMIT - madeToday()));
      if (job.current === ctl) job.current = null;
    }
  };

  const cancelDrawing = () => {
    job.current?.abort();
    job.current = null;
    setPhase('compose');
  };

  const changeWords = () => {
    setPicture(null);
    setPhase('compose');
    setTimeout(() => input.current?.focus(), 0);
  };

  const sub = phase === 'drawing' ? 'drawing…'
    : left <= 0 ? 'no more today' : `${left} more today`;

  return (
    <>
      <div className="scrim" onClick={phase === 'drawing' ? undefined : onClose} />
      <div role="dialog" aria-modal="true" aria-label="Make a Picture" className="dialog make">
        <div className="dialog-head">
          <button className="btn btn--ghost" style={{ justifySelf: 'start', color: 'var(--lilac-ink)', fontSize: 18, paddingLeft: 8 }}
            onClick={phase === 'drawing' ? cancelDrawing : onClose}>Cancel</button>
          <div>
            <p className="dialog-title">Make a Picture</p>
            <p className="dialog-sub">{sub}</p>
          </div>
          {phase === 'result' && picture ? (
            <button className="btn btn--rose btn--big" style={{ justifySelf: 'end' }} onClick={() => onKeep(picture, clean)}>
              Trace it!
            </button>
          ) : (
            <button className="btn btn--butter btn--big" style={{ justifySelf: 'end' }} disabled={!canDraw || phase === 'drawing'}
              onClick={draw}>
              <WandIcon size={22} />Draw it!
            </button>
          )}
        </div>

        {phase === 'compose' && (
          <>
            <form className="option-card make-ask" onSubmit={(e) => { e.preventDefault(); draw(); }}>
              <label htmlFor="make-words" className="make-label">What should I draw?</label>
              <input id="make-words" ref={input} className="make-input" value={words} maxLength={MAX_WORDS}
                placeholder={ideas[0]} autoFocus autoComplete="off" autoCorrect="on" spellCheck enterKeyHint="go"
                onChange={(e) => { setWords(e.target.value); setError(null); }} />
              <p className="make-hint">Tap the <b>microphone</b> on the keyboard to say it.</p>
            </form>
            {shownError && <p className="make-message" role="alert">{MESSAGES[shownError]}</p>}
            <div className="dialog-row" style={{ justifyContent: 'flex-start' }}>
              <span className="hand" style={{ fontSize: 22 }}>Ideas:</span>
              <div className="chips">
                {ideas.map((i) => (
                  <button key={i} className="chip c-butter" onClick={() => { setWords(i); setError(null); }}>{i}</button>
                ))}
                <button className="chip" aria-label="More ideas" onClick={() => setIdeas(pickIdeas())}><ResetIcon size={18} /></button>
              </div>
            </div>
          </>
        )}

        {phase === 'drawing' && (
          <div className="make-paper" role="status">
            <span className="make-pencil"><PencilIcon size={56} /></span>
            <p className="make-drawing">Drawing your picture…</p>
            <p className="make-hint">&ldquo;{clean}&rdquo;</p>
          </div>
        )}

        {phase === 'result' && url && (
          <>
            <div className="make-paper make-result">
              <img src={url} alt={`A drawing of ${clean}`} />
            </div>
            <div className="dialog-row" style={{ justifyContent: 'center' }}>
              <button className="btn btn--big" onClick={draw} disabled={!canDraw}><WandIcon size={20} />Try Again</button>
              <button className="btn btn--big" onClick={changeWords}><PencilIcon size={20} />Change Words</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
