import { forwardRef } from 'react';
import { CameraIcon, GalleryIcon, LockIcon, PhotoIcon, SaveIcon, WandIcon } from './Icons';

export type ToolId = 'gallery' | 'toy' | 'add' | 'make' | 'save' | 'lock';

interface Props {
  active: ToolId | null;
  hidden: boolean;
  canTrace: boolean;
  /** Shows Make a Picture (only when the app was built with a picture relay). */
  canMake?: boolean;
  onTool: (t: ToolId) => void;
}

/** The big rounded toolbar along the top of every screen. */
export const Toolbar = forwardRef<HTMLButtonElement, Props>(function Toolbar({ active, hidden, canTrace, canMake, onTool }, saveRef) {
  const cls = (id: ToolId) => `tool tool--${id}${active === id ? ' on' : ''}`;
  return (
    <nav className={`toolbar${canMake ? ' six' : ''}${hidden ? ' hidden' : ''}`} aria-label="Tools" aria-hidden={hidden || undefined}>
      <button className={cls('gallery')} onClick={() => onTool('gallery')} tabIndex={hidden ? -1 : 0}>
        <GalleryIcon /><span>Gallery</span>
      </button>
      <button className={cls('toy')} onClick={() => onTool('toy')} tabIndex={hidden ? -1 : 0}>
        <CameraIcon /><span>Take Toy Photo</span>
      </button>
      <button className={cls('add')} onClick={() => onTool('add')} tabIndex={hidden ? -1 : 0}>
        <PhotoIcon /><span>Add Photos</span>
      </button>
      {canMake && (
        <button className={cls('make')} onClick={() => onTool('make')} tabIndex={hidden ? -1 : 0}>
          <WandIcon /><span>Make a Picture</span>
        </button>
      )}
      <button ref={saveRef} className={cls('save')} onClick={() => onTool('save')} disabled={!canTrace} tabIndex={hidden ? -1 : 0}>
        <SaveIcon /><span>Save Outline</span>
      </button>
      <button className={cls('lock')} onClick={() => onTool('lock')} disabled={!canTrace} tabIndex={hidden ? -1 : 0}>
        <LockIcon /><span>Lock Screen</span>
      </button>
    </nav>
  );
});
