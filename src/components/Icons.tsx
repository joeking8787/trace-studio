import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 26, children, ...rest }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const GalleryIcon = (p: P) => (
  <Svg {...p}><rect x="3" y="3" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="2" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" /></Svg>
);
export const CameraIcon = (p: P) => (
  <Svg {...p}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></Svg>
);
export const PhotoIcon = (p: P) => (
  <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></Svg>
);
export const SaveIcon = (p: P) => (
  <Svg {...p}><path d="M12 3v11M7 9.5l5 5 5-5M4 17v3h16v-3" /></Svg>
);
export const LockIcon = (p: P) => (
  <Svg {...p}><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></Svg>
);
export const PencilIcon = (p: P) => (
  <Svg {...p}><path d="M4 20l4-1 11-11-3-3L5 16z" /></Svg>
);
/** A felt-tip marker (texta) with its cap off. */
export const MarkerIcon = (p: P) => (
  <Svg {...p}><path d="M14.5 4.5l5 5-8.5 8.5-5-5z" /><path d="M6 13l-2 5 2 2 5-2" /><path d="M17 2l5 5" /></Svg>
);
export const WaveIcon = (p: P) => (
  <Svg {...p}><path d="M3 14c3-6 6 6 9 0s6 6 9 0" /></Svg>
);
export const FlipIcon = (p: P) => (
  <Svg {...p}><path d="M12 3v18M9 7L3 17h6zM15 7l6 10h-6z" /></Svg>
);
export const ResetIcon = (p: P) => (
  <Svg {...p}><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5" /></Svg>
);
export const FadeIcon = (p: P) => (
  <Svg strokeWidth={2.2} {...p}><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" /></Svg>
);
export const SizeIcon = (p: P) => (
  <Svg strokeWidth={2.2} {...p}><path d="M4 14v6h6M20 10V4h-6M4 20l7-7M20 4l-7 7" /></Svg>
);
export const PlusIcon = (p: P) => (
  <Svg strokeWidth={2.6} {...p}><path d="M12 5v14M5 12h14" /></Svg>
);
export const CheckIcon = (p: P) => (
  <Svg strokeWidth={2.4} {...p}><path d="M5 12l5 5 9-10" /></Svg>
);
export const CloseIcon = (p: P) => (
  <Svg strokeWidth={3} {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>
);
export const GlobeIcon = (p: P) => (
  <Svg strokeWidth={2.2} {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></Svg>
);
export const SearchIcon = (p: P) => (
  <Svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></Svg>
);
export const CopyIcon = (p: P) => (
  <Svg strokeWidth={2.2} {...p}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></Svg>
);
export const PrintIcon = (p: P) => (
  <Svg strokeWidth={2.2} {...p}><path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z" /></Svg>
);
export const ShareIcon = (p: P) => (
  <Svg strokeWidth={2.2} {...p}><path d="M12 3v12M7.5 7.5L12 3l4.5 4.5M5 11v9h14v-9" /></Svg>
);
export const MagicIcon = (p: P) => (
  <Svg strokeWidth={2.2} {...p}><path d="M4 20l4-1 10-10-3-3L5 16z" /><path d="M17 3l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" /></Svg>
);
export const TrashIcon = (p: P) => (
  <Svg strokeWidth={2.2} {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg>
);
export const WifiOffIcon = (p: P) => (
  <Svg strokeWidth={2.2} {...p}><path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M19 13a10 10 0 0 0-2.4-1.7M2 9.5a15 15 0 0 1 5-3M22 9.5A15 15 0 0 0 11 5.1" /><circle cx="12" cy="20" r="1" fill="currentColor" /></Svg>
);

export const Heart = ({ size = 18, fill = '#FFFFFF', stroke }: { size?: number; fill?: string; stroke?: string }) => (
  <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true">
    <path d="M17 30 C4 21 2 12 8 7 C12 4 16 6 17 9 C18 6 22 4 26 7 C32 12 30 21 17 30Z" fill={fill}
      stroke={stroke} strokeWidth={stroke ? 2 : 0} />
  </svg>
);

export const Sun = () => (
  <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="4.4" fill="#E3B75E" stroke="#2F2B36" strokeWidth="1.6" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"
      stroke="#B8862E" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);
