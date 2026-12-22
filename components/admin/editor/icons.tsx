import type { ReactNode } from "react";

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const IconUndo = () => <Svg><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Svg>;
export const IconRedo = () => <Svg><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></Svg>;
export const IconAlignLeft = () => <Svg><path d="M3 6h18M3 12h12M3 18h16" /></Svg>;
export const IconAlignCenter = () => <Svg><path d="M3 6h18M7 12h10M5 18h14" /></Svg>;
export const IconAlignRight = () => <Svg><path d="M3 6h18M9 12h12M5 18h16" /></Svg>;
export const IconAlignJustify = () => <Svg><path d="M3 6h18M3 12h18M3 18h18" /></Svg>;
export const IconBullets = () => <Svg><path d="M10 6h11M10 12h11M10 18h11" /><path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth="3" /></Svg>;
export const IconNumbers = () => <Svg><path d="M11 6h10M11 12h10M11 18h10" /><path d="M4 5.5 5.5 5v4M4 9h3M4 14.5c.5-.8 2.5-.8 2.5.5 0 1-2.5 1.8-2.5 3h3" strokeWidth="1.4" /></Svg>;
export const IconLink = () => <Svg><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></Svg>;
export const IconIndent = () => <Svg><path d="M3 6h18M11 12h10M3 18h18" /><path d="m3 9 3 3-3 3" /></Svg>;
export const IconOutdent = () => <Svg><path d="M3 6h18M11 12h10M3 18h18" /><path d="m6 9-3 3 3 3" /></Svg>;
export const IconLineSpacing = () => <Svg><path d="M21 6H11M21 12H11M21 18H11M6 4v16M3 7l3-3 3 3M3 17l3 3 3-3" /></Svg>;
export const IconHighlight = () => <Svg><path d="m9 11-6 6v3h9l3-3" /><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></Svg>;
export const IconChevron = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6" /></svg>;
export const IconCheck = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m5 12 5 5 9-10" /></svg>;
export const IconSettings = () => <Svg><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></Svg>;
export const IconBack = () => <Svg><path d="m15 18-6-6 6-6" /></Svg>;
export const IconClose = () => <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>;
export const IconPhoto = () => <Svg><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m21 16-5-5-9 9" /></Svg>;
export const IconVideo = () => <Svg><rect x="3" y="5" width="13" height="14" rx="2" /><path d="m16 10 5-3v10l-5-3" /></Svg>;
