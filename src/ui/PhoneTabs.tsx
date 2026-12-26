import type { ReactNode } from 'react';
import type { ShellNav } from './AppShell';

const TABS: readonly { id: ShellNav; label: string; icon: ReactNode }[] = [
  { id: 'home', label: 'Home', icon: <path d="M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5" /> },
  {
    id: 'configure',
    label: 'Configure',
    icon: (
      <>
        <path d="M3 7h9M18 7h3M3 17h3M12 17h9" />
        <circle cx="15" cy="7" r="3" />
        <circle cx="9" cy="17" r="3" />
      </>
    ),
  },
  { id: 'records', label: 'Records', icon: <path d="M8 21h8M12 16v5M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v2a4 4 0 0 0 4 4M17 5h4v2a4 4 0 0 1-4 4" /> },
  {
    id: 'profile',
    label: 'Profile',
    icon: (
      <>
        <circle cx="12" cy="8" r="4.5" />
        <path d="M3.5 21a8.5 8.5 0 0 1 17 0" />
      </>
    ),
  },
];

/** A PHONE'S BOTTOM BAR (owner, approved 2026-12-25). Play is not in it: it is Home's own big button. */
export function PhoneTabs({ on, onNav }: { on: ShellNav; onNav: (n: ShellNav) => void }) {
  return (
    <nav className="ph-tabs" aria-label="Sections">
      {TABS.map((t) => (
        <button key={t.id} className="ph-tab" aria-current={t.id === on ? 'page' : undefined} onClick={() => onNav(t.id)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {t.icon}
          </svg>
          {t.label}
        </button>
      ))}
    </nav>
  );
}
