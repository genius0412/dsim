import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { COPY } from './copy';
import { filterParts, moveActive, partsWindow, scrollToRow, type PartEntry, type PartState } from './partsModel';

/** one row of the list, px: fixed, so the window drawn is a division (`partsWindow`) */
const ROW_H = 28;

/**
 * THE PARTS LIST (`partsModel.ts`): a filter and a listbox of every part by name, with its state for what is being
 * picked. Enter in the filter moves to the list; Space or Enter there (or a click) on a part does what a click on it
 * in the view does (`onPick`); the active one is tinted in the view (`onFocus`). Only the rows in view are drawn, and
 * `partsWindow`'s rows either side. Escape closes it (`onClose`), and the caller puts focus back on what opened it.
 */
export function PartsList({
  entries,
  stateOf,
  onPick,
  onFocus,
  onClose,
  label,
}: {
  entries: readonly PartEntry[];
  stateOf: (body: number) => PartState;
  onPick: (body: number) => void;
  onFocus: (body: number | null) => void;
  onClose: () => void;
  /** what the list picks for (the row's name): its accessible name */
  label: string;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const shown = useMemo(() => filterParts(entries, query), [entries, query]);
  const [active, setActive] = useState(0);
  const [top, setTop] = useState(0);
  const [viewH, setViewH] = useState(ROW_H * 8);
  const box = useRef<HTMLDivElement>(null);
  const at = Math.min(active, Math.max(0, shown.length - 1));
  const cur = shown[at];
  useEffect(() => {
    onFocus(cur ? cur.body : null);
  }, [cur?.body]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onFocus(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  // opened, the whole list is scrolled into view (the filter alone is, by its focus)
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setViewH(el.clientHeight || ROW_H * 8);
  }, [shown.length]);
  /** row `i` active and scrolled into view */
  const go = (i: number): void => {
    setActive(i);
    const el = box.current;
    if (!el) return;
    const t = scrollToRow(i, el.scrollTop, el.clientHeight || viewH, ROW_H);
    if (t !== el.scrollTop) el.scrollTop = t;
    setTop(el.scrollTop);
  };
  const keys = (e: KeyboardEvent<HTMLElement>, fromFilter: boolean): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    const to = moveActive(at, e.key, shown.length, Math.max(1, Math.floor(viewH / ROW_H) - 1));
    // in the filter, Home and End move the caret
    if (to !== null && !(fromFilter && (e.key === 'Home' || e.key === 'End'))) {
      e.preventDefault();
      go(to);
      return;
    }
    // Enter in the filter goes to the list and picks nothing: a part is picked where the list has focus
    if (fromFilter && e.key === 'Enter') {
      e.preventDefault();
      box.current?.focus();
      return;
    }
    if (cur && !fromFilter && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onPick(cur.body);
    }
  };
  const win = partsWindow(top, viewH, ROW_H, shown.length);
  const optId = (body: number): string => `${id}-p${body}`;
  return (
    <div className="ds-import-parts" onKeyDown={(e) => e.key === 'Escape' && keys(e, false)}>
      <label className="ds-field">
        <span className="cap">{COPY.partsFind}</span>
        <input
          className="ds-input"
          type="search"
          value={query}
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls={`${id}-list`}
          aria-activedescendant={cur ? optId(cur.body) : undefined}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            if (box.current) box.current.scrollTop = 0;
            setTop(0);
          }}
          onKeyDown={(e) => keys(e, true)}
        />
      </label>
      <p className="ds-import-parts-n" aria-live="polite">
        {shown.length ? COPY.partsCount(shown.length, entries.length) : COPY.partsNone}
      </p>
      <div
        ref={box}
        id={`${id}-list`}
        className="ds-import-parts-list"
        role="listbox"
        aria-label={label}
        aria-multiselectable
        tabIndex={0}
        aria-activedescendant={cur ? optId(cur.body) : undefined}
        onScroll={(e) => setTop(e.currentTarget.scrollTop)}
        onKeyDown={(e) => keys(e, false)}
      >
        <div className="ds-import-parts-run" style={{ height: shown.length * ROW_H }}>
          {shown.slice(win.from, win.to).map((p, k) => {
            const i = win.from + k;
            const st = stateOf(p.body);
            return (
              <div
                key={p.body}
                id={optId(p.body)}
                role="option"
                aria-selected={st === 'in'}
                aria-setsize={shown.length}
                aria-posinset={i + 1}
                className={`ds-import-parts-opt${i === at ? ' on' : ''}`}
                style={{ top: i * ROW_H }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  go(i);
                  onPick(p.body);
                }}
              >
                <span className="nm" dir="auto">{p.name}</span>
                <span className={`st ${st}`}>{COPY.partsRowState[st]}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
