import { useId, useState, type ReactNode } from 'react';

/**
 * A PHONE'S HISTORY LIST (owner, approved 2026-12-25): one match or run a row, nothing scrolled sideways.
 * What does not fit on the row (who played, the rating change) opens under it on a tap.
 */
export function PhoneRow({
  word,
  tone,
  title,
  sub,
  value,
  actions,
  children,
}: {
  /** Win, Loss or Run, at the left; left out where every row would say the same */
  word?: string;
  tone?: 'win' | 'loss';
  title: ReactNode;
  sub: ReactNode;
  value: ReactNode;
  actions?: ReactNode;
  /** opened by a tap on the row */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const cells = (
    <>
      {word && <span className={`ph-row-word${tone ? ` ${tone}` : ''}`}>{word}</span>}
      <span className="ph-row-what">
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      <span className="ph-row-value">{value}</span>
    </>
  );
  return (
    <li>
      <div className="ph-row">
        {children ? (
          <button className="ph-row-main" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
            {cells}
          </button>
        ) : (
          <div className="ph-row-main">{cells}</div>
        )}
        <span className="ph-row-acts">{actions}</span>
      </div>
      {open && (
        <div id={id} className="ph-row-more">
          {children}
        </div>
      )}
    </li>
  );
}

export function PhoneRows({ busy, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <ul className="ph-rows" data-list-rows aria-busy={busy}>
      {children}
    </ul>
  );
}
