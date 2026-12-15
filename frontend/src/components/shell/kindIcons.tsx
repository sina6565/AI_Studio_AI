import React from 'react';

/** Small line icons for creation kinds (SVG, so they render the same on every device, unlike emoji). */
const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const KindIcon: React.FC<{ kind: string; className?: string }> = ({ kind, className = 'sx-icon' }) => {
  switch (kind) {
    case 'web':
      return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></svg>;
    case 'game':
      return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" {...p}><rect x="2" y="7" width="20" height="11" rx="5" /><path d="M7 11v3M5.5 12.5h3" /><circle cx="16" cy="11.5" r="0.8" fill="currentColor" /><circle cx="18" cy="13.5" r="0.8" fill="currentColor" /></svg>;
    case 'image':
      return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" {...p}><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" /></svg>;
    case 'audio':
      return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" {...p}><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></svg>;
    case 'video':
      return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" {...p}><rect x="2" y="6" width="14" height="12" rx="3" /><path d="m16 10 6-3v10l-6-3" /></svg>;
    default:
      return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" {...p}><path d="m12 3 2.2 5.4L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.6z" /></svg>;
  }
};

export default KindIcon;
