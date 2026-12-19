import { useEffect, useState } from 'react';
import type { Outline } from '../lib/export';
import { useBlobUrl } from '../lib/hooks';
import { CloseIcon, CopyIcon, PrintIcon, SaveIcon } from './Icons';

/**
 * "Save Outline": Save Image opens the iPad share sheet, where Save Image
 * puts it in Photos (AirDrop, Messages and Mail are there too). Sketches with vector lines
 * can also be saved as SVG, which prints sharp at any size.
 */
export function SavePopover({ anchor, make, onClose, onPrint }: {
  anchor: DOMRect | null;
  make: () => Promise<Outline>;
  onClose: () => void;
  onPrint: (url: string) => void;
}) {
  const [outline, setOutline] = useState<Outline | null>(null);
  const [note, setNote] = useState('');
  const url = useBlobUrl(outline?.blob);

  // Made as soon as the popover opens, so the share sheet can open on the first tap.
  useEffect(() => {
    let cancelled = false;
    make().then((o) => !cancelled && setOutline(o)).catch(() => !cancelled && setNote('Could not make the outline.'));
    return () => {
      cancelled = true;
    };
  }, [make]);

  const save = async (file: File | undefined) => {
    if (!outline || !file) return;
    const data = { files: [file], title: outline.title };
    if (navigator.canShare?.(data)) {
      try {
        await navigator.share(data);
        onClose();
      } catch (e) {
        if ((e as DOMException).name !== 'AbortError') setNote('Sharing did not work. Try again.');
      }
      return;
    }
    // Fallback (desktop browsers): download the file.
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setNote('Saved to Downloads.');
  };

  const copy = async () => {
    if (!outline) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': outline.blob })]);
      setNote('Copied! Paste it anywhere.');
    } catch {
      setNote('Copy is not available here.');
    }
  };

  const width = 380;
  const left = anchor ? Math.min(Math.max(12, anchor.left + anchor.width / 2 - width / 2), window.innerWidth - width - 12) : 12;
  const top = anchor ? anchor.bottom + 20 : 100;
  const arrowLeft = anchor ? anchor.left + anchor.width / 2 - left - 11 : width / 2;

  return (
    <>
      <div className="scrim" style={{ background: 'transparent' }} onClick={onClose} />
      <div role="dialog" aria-label="Save Outline" className="popover" style={{ left, top, width }}>
        <div className="popover-arrow" style={{ left: arrowLeft }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ flex: 'none', width: 84, height: 84, border: '1px solid #E4E1EC', borderRadius: 14, background: '#FFFFFF',
            display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {url ? <img src={url} alt="Outline preview" style={{ maxWidth: '100%', maxHeight: '100%' }} /> : <span className="hand" style={{ fontSize: 18 }}>…</span>}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: '0 0 4px', font: '800 18px var(--f-body)', color: '#1E1B2E' }}>{outline?.title ?? 'Making outline…'}</p>
            <p style={{ margin: 0, font: '700 14px var(--f-body)', color: '#6B6680' }}>{outline?.detail ?? ' '}</p>
          </div>
          <button aria-label="Close" onClick={onClose} style={{ flex: 'none', width: 44, height: 44, border: 0, borderRadius: '50%', background: '#F1F0F5',
            display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CloseIcon size={18} color="#6B6680" />
          </button>
        </div>
        <div style={{ height: 1, background: '#EEECF3' }} />
        <div className="action-list">
          <button onClick={() => save(outline?.file)} disabled={!outline}>Save Image<SaveIcon size={24} /></button>
          {outline?.svgFile && (
            <button onClick={() => save(outline.svgFile)}>Save as SVG<SaveIcon size={22} color="#6B6680" /></button>
          )}
          <button onClick={copy} disabled={!outline}>Copy<CopyIcon size={22} color="#6B6680" /></button>
          <button onClick={() => url && onPrint(url)} disabled={!outline}>Print<PrintIcon size={22} color="#6B6680" /></button>
        </div>
        {note && <p role="status" style={{ margin: 0, textAlign: 'center', font: '600 22px var(--f-hand)', color: 'var(--sage-ink)' }}>{note}</p>}
      </div>
    </>
  );
}
