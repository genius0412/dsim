import type { ReactNode } from 'react';
import { MenuAd } from './AdSlot';

export interface PhoneTab<T extends string = string> {
  id: T;
  label: string;
}

/** A PHONE'S PAGE OPENED FROM AN EMAIL, held either way: Back, then one column (no rail fits upright) */
export function PhoneSimple({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  return (
    <div className="ph-simple ph-menu">
      <button className="ds-btn ph-key" onClick={onBack} aria-label="Back">
        <span aria-hidden="true">←</span>
      </button>
      {children}
    </div>
  );
}

/**
 * A PHONE'S PAGE (owner, approved 2026-12-26: "No more vertical"): held sideways, with Back, the name and the
 * page's sections in a column at the left and the content beside it. The column stays put and the SHELL
 * scrolls (`.ds-app`), so where a navigation lands and Back's offset work as on every other page
 * (`pageScroll.ts`). `foot` is one control at the bottom of the column.
 */
export function PhonePage<T extends string>({
  title,
  onBack,
  tabs,
  on,
  onTab,
  foot,
  className,
  children,
}: {
  title: string;
  onBack: () => void;
  tabs?: readonly PhoneTab<T>[];
  on?: T;
  onTab?: (id: T) => void;
  foot?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`ph-frame${className ? ` ${className}` : ''}`}>
      <div className="ph-rail">
        <div className="ph-rail-head">
          <button className="ds-btn ph-key" onClick={onBack} aria-label="Back">
            <span aria-hidden="true">←</span>
          </button>
          <h1>{title}</h1>
        </div>
        {tabs && (
          <nav className="ph-rail-tabs" aria-label={`${title} sections`}>
            {tabs.map((t) => (
              <button key={t.id} aria-current={t.id === on ? 'page' : undefined} onClick={() => onTab?.(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
        )}
        {foot && <div className="ph-rail-foot">{foot}</div>}
      </div>
      <div className="ph-frame-body ph-menu">
        {children}
        <MenuAd />
      </div>
    </div>
  );
}
