import { useRef, useState } from 'react';
import {
  clearPending, copyText, GEMINI_URL, handoffPrompt, PasteDenied, readClipboardImage, savePending, type Pending,
} from '../lib/make/handoff';
import { cleanWords, isBlocked, MAX_WORDS, pickIdeas } from '../lib/make/safety';
import { CopyIcon, PhotoIcon, ResetIcon, WandIcon } from './Icons';

type Step = 'ask' | 'back';

/** What she sees when something needs another go. */
export const HANDOFF_MESSAGES = {
  blocked: "Let's draw something else! How about one of these?",
  noPicture: "There's no picture to paste yet. In Gemini, press and hold the picture and tap Copy.",
  denied: 'Pasting didn\'t work. In Gemini, press and hold the picture and tap Save to Photos, then tap Choose from Photos here.',
  copyFailed: "The words couldn't be copied. In Gemini, type what you'd like and ask for a colouring page drawing.",
} as const;
type Message = keyof typeof HANDOFF_MESSAGES;

/**
 * Make a Picture with the Gemini app on the iPad: Trace Studio writes and copies the
 * request, opens Gemini, and when she comes back, Paste Picture brings the drawing in.
 */
export function GeminiHandoffDialog({ pending, onClose, onKeep }: {
  /** Set when she's coming back from Gemini: opens at Paste Picture. */
  pending: Pending | null;
  onClose: () => void;
  onKeep: (picture: Blob, words: string) => void;
}) {
  const [step, setStep] = useState<Step>(pending ? 'back' : 'ask');
  const [words, setWords] = useState(pending?.words ?? '');
  const [ideas, setIdeas] = useState(() => pickIdeas());
  const [message, setMessage] = useState<Message | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const photos = useRef<HTMLInputElement>(null);

  const clean = cleanWords(words);

  /** Copies the request and remembers the hand-off. False (and the link does nothing) if the words can't go. */
  const handOff = (e: React.MouseEvent) => {
    if (!clean) {
      e.preventDefault();
      return;
    }
    if (isBlocked(clean)) {
      e.preventDefault();
      setMessage('blocked');
      setIdeas(pickIdeas());
      return;
    }
    // Copy inside the tap, before the iPad switches to Gemini.
    copyText(handoffPrompt(clean)).then((ok) => { if (!ok) setMessage('copyFailed'); });
    savePending(clean);
    setMessage(null);
    setCopied(false);
    setStep('back');
  };

  const copyAgain = async () => {
    const ok = await copyText(handoffPrompt(clean));
    setCopied(ok);
    setMessage(ok ? null : 'copyFailed');
  };

  const keep = (picture: Blob) => {
    clearPending();
    onKeep(picture, clean);
  };

  const paste = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const pic = await readClipboardImage();
      if (pic) keep(pic);
      else setMessage('noPicture');
    } catch (e) {
      setMessage(e instanceof PasteDenied ? 'denied' : 'noPicture');
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    clearPending();
    onClose();
  };

  const geminiLink = (label: string, big: boolean) => (
    <a className={`btn btn--butter${big ? ' btn--big' : ''}${clean ? '' : ' is-off'}`} href={GEMINI_URL} target="_blank"
      rel="noopener noreferrer" aria-disabled={!clean || undefined} onClick={handOff}>
      <WandIcon size={big ? 22 : 18} />{label}
    </a>
  );

  return (
    <>
      <div className="scrim" onClick={cancel} />
      <div role="dialog" aria-modal="true" aria-label="Make a Picture with Gemini" className="dialog make">
        <div className="dialog-head">
          <button className="btn btn--ghost" style={{ justifySelf: 'start', color: 'var(--lilac-ink)', fontSize: 18, paddingLeft: 8 }}
            onClick={cancel}>Cancel</button>
          <div>
            <p className="dialog-title">{step === 'ask' ? 'Make a Picture' : 'Got your picture?'}</p>
            <p className="dialog-sub">{step === 'ask' ? 'Gemini draws it, you trace it' : `“${clean}”`}</p>
          </div>
          <div style={{ justifySelf: 'end' }}>{step === 'ask' && geminiLink('Open Gemini', true)}</div>
        </div>

        {step === 'ask' && (
          <>
            <form className="option-card make-ask" onSubmit={(e) => e.preventDefault()}>
              <label htmlFor="make-words" className="make-label">What should I draw?</label>
              <input id="make-words" className="make-input" value={words} maxLength={MAX_WORDS}
                placeholder={ideas[0]} autoFocus autoComplete="off" autoCorrect="on" spellCheck enterKeyHint="done"
                onChange={(e) => { setWords(e.target.value); setMessage(null); }} />
            </form>
            {message && <p className="make-message" role="alert">{HANDOFF_MESSAGES[message]}</p>}
            <div className="dialog-row" style={{ justifyContent: 'flex-start' }}>
              <span className="hand" style={{ fontSize: 22 }}>Ideas:</span>
              <div className="chips">
                {ideas.map((i) => (
                  <button key={i} className="chip c-butter" onClick={() => { setWords(i); setMessage(null); }}>{i}</button>
                ))}
                <button className="chip" aria-label="More ideas" onClick={() => setIdeas(pickIdeas())}><ResetIcon size={18} /></button>
              </div>
            </div>
            <ol className="make-steps">
              <li>In Gemini, tap the message box and <b>Paste</b>, then send.</li>
              <li>When the picture comes, <b>press and hold</b> it, then tap <b>Copy</b>.</li>
              <li>Come back to Trace Studio and tap <b>Paste Picture</b>.</li>
            </ol>
          </>
        )}

        {step === 'back' && (
          <>
            <div className="make-paper make-back">
              <div className="dialog-row" style={{ justifyContent: 'center' }}>
                <button className="btn btn--rose btn--big make-paste" onClick={paste} disabled={busy}>
                  <CopyIcon size={24} />Paste Picture
                </button>
                <button className="btn btn--mist btn--big" onClick={() => photos.current?.click()} disabled={busy}>
                  <PhotoIcon size={24} />Choose from Photos
                </button>
              </div>
              <p className="make-hint">In Gemini, press and hold the picture and tap <b>Copy</b>, then tap <b>Paste Picture</b>.</p>
            </div>
            {message && <p className="make-message" role="alert">{HANDOFF_MESSAGES[message]}</p>}
            <div className="dialog-row" style={{ justifyContent: 'center' }}>
              <span className="make-hint">Didn&apos;t work?</span>
              {geminiLink('Open Gemini again', false)}
              <button className="btn" onClick={copyAgain}><CopyIcon size={18} />{copied ? 'Copied!' : 'Copy the words again'}</button>
              <button className="btn btn--ghost" onClick={() => { setStep('ask'); setMessage(null); }}>Change Words</button>
            </div>
          </>
        )}

        <input ref={photos} type="file" accept="image/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) keep(f); }} />
      </div>
    </>
  );
}
