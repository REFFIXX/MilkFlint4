// Drawings of the two kinds of USB disk, and of a USB port. The disks look the
// same in every theme, so their colours are fixed.
import type { ReactElement } from 'react';

export function DiskArt({ ssd, className }: { ssd: boolean; className?: string }): ReactElement {
  return ssd ? (
    <svg viewBox="0 0 104 66" aria-hidden="true" className={className}>
      <rect x="16" y="8" width="72" height="50" rx="9" fill="#2d2a2e" />
      <path d="M16 40h72v9a9 9 0 0 1-9 9H25a9 9 0 0 1-9-9z" fill="#201d21" />
      <rect x="24" y="16" width="26" height="4" rx="2" fill="#8d8691" />
      <circle cx="78" cy="49" r="3" fill="#a9dc76" />
      <path d="M16 17a9 9 0 0 1 9-9h54" fill="none" stroke="#6d6671" strokeWidth="2" />
    </svg>
  ) : (
    <svg viewBox="0 0 104 66" aria-hidden="true" className={className}>
      <rect x="10" y="4" width="84" height="58" rx="6" fill="#4b4650" />
      <path d="M10 46h84v10a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6z" fill="#37333b" />
      <path d="M20 14h28M20 21h18" stroke="#a7a0ab" strokeWidth="4" strokeLinecap="round" />
      <path d="M58 4 94 30" stroke="#5e5864" strokeWidth="2" />
      <circle cx="84" cy="54" r="3" fill="#a9dc76" />
    </svg>
  );
}

export function UsbPortArt({ className }: { className?: string }): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 21V4M9 7l3-3 3 3M12 17l-5-3v-3M12 15l5-3V9" />
    </svg>
  );
}
