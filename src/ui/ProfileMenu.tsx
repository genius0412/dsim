import { useEffect, useId, useRef, useState } from 'react';
import { authClient } from '../lib/authClient';
import { multiServer } from '../net/env';
import { AuthPanel } from './AuthPanel';
import { ServerMenu } from './ServerMenu';
import { WRAPPED_YEAR } from '../wrapped';

/** first two characters of a display name, uppercased — the avatar glyph when
 * there's nothing better (a real photo) to show. */
function initialsOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.slice(0, 2).toUpperCase() : '?';
}

/**
 * Top-bar profile control. Replaces the old always-visible region `<Select>` +
 * name chip + sign-out button with ONE avatar (initials, like every other chat/
 * game client) that opens a popover holding everything account-shaped: who you
 * are, the server region picker (+ on-demand ping), and sign out. Only mounted
 * when auth is enabled, so `authClient` is non-null (keeps the `useSession` hook
 * call unconditional).
 *
 * `handle` is the app's own mutable display name (see the old AccountButton doc)
 * — it must win over `user.name`, which never updates after sign-up.
 *
 * A DISCLOSURE, not an ARIA menu: the popover holds a listbox, a note and plain
 * buttons, which `role="menu"` cannot contain (it owes `menuitem`s and arrow keys).
 * The trigger carries `aria-expanded`/`aria-controls`; opening moves focus to the
 * first control, Escape closes and hands focus back to the trigger.
 */
export function ProfileMenu({
  handle,
  preferredServerId,
  onChangeServer,
  onAccount,
  onAppearance,
  wrapped,
}: {
  handle?: string | null;
  preferredServerId: string;
  onChangeServer: (id: string) => void;
  /** navigate to the Account page (sign-in, email, password, privacy, deletion) */
  onAccount: () => void;
  /** navigate to the Appearance page (name, title, badges, rewards) — the identity row */
  onAppearance?: () => void;
  /** the year card's row: inside its window, or `preview` for an admin before it; `unseen` lights the
   *  dot here and on the avatar. Shown only signed in. */
  wrapped?: { entry: 'open' | 'preview'; unseen: boolean; onOpen: () => void };
}) {
  const client = authClient!;
  const session = client.useSession();
  const [open, setOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const popId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      btnRef.current?.focus();
    };
    popRef.current?.querySelector<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')?.focus();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  if (session.isPending) return <span className="ds-chip">…</span>;

  const user = session.data?.user;
  // `undefined` handle means the fetch is still in flight — never flash the raw
  // auth name (see AccountButton's original note on this exact bug).
  const label = user ? (handle === undefined ? undefined : handle ?? user.name ?? user.email ?? 'Player') : null;
  const initials = label ? initialsOf(label) : null;
  const showDot = !!user && !!wrapped?.unseen;

  return (
    <div className="ds-profile-root" ref={rootRef}>
      <button
        ref={btnRef}
        className="ds-avatar-btn"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        aria-label={user ? `Account: ${label ?? '…'}${showDot ? `, your ${WRAPPED_YEAR} is ready` : ''}` : 'Sign in'}
        title={user ? label ?? 'Account' : 'Sign in'}
      >
        <span className="ds-avatar">{initials ?? '?'}</span>
        {showDot && <span className="ds-wr-dot corner" aria-hidden="true" />}
      </button>
      {open && (
        <div className="ds-profile-pop" id={popId} ref={popRef}>
          {user ? (
            <button
              className="ds-profile-id"
              onClick={() => {
                setOpen(false);
                (onAppearance ?? onAccount)();
              }}
            >
              <span className="ds-avatar md">{initials}</span>
              <span className="ds-profile-who">
                <span className="ds-profile-name">{label === undefined ? '…' : label}</span>
                <span className="ds-profile-sub">{onAppearance ? 'Profile and badges' : 'Account settings'}</span>
              </span>
            </button>
          ) : (
            <div className="ds-profile-guest">
              <p className="ds-hint">Sign in to save records and rank up.</p>
            </div>
          )}

          {multiServer() && (
            <div className="ds-profile-section">
              <span className="ds-profile-label">Server &amp; ping</span>
              <ServerMenu value={preferredServerId} onChange={onChangeServer} />
            </div>
          )}

          {/* DSIM WRAPPED, in its window: a row of its own, the actions row already holds two */}
          {user && wrapped && (
            <button
              className="ds-btn ghost ds-wr-item"
              onClick={() => {
                setOpen(false);
                wrapped.onOpen();
              }}
            >
              Your {WRAPPED_YEAR} on DSIM
              {wrapped.entry === 'preview' && <span className="ds-wr-tag">Preview</span>}
              {wrapped.unseen && <span className="ds-wr-dot" role="img" aria-label="New" />}
            </button>
          )}

          <div className="ds-profile-actions">
            {user ? (
              <>
                {/* the ACCOUNT page, now that the identity row above opens Appearance */}
                {onAppearance && (
                  <button
                    className="ds-btn ghost"
                    onClick={() => {
                      setOpen(false);
                      onAccount();
                    }}
                  >
                    Account settings
                  </button>
                )}
                <button
                  className="ds-btn ghost"
                  onClick={() => {
                    setOpen(false);
                    void client.signOut();
                  }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <button
                className="ds-btn primary"
                onClick={() => {
                  setOpen(false);
                  setAuthOpen(true);
                }}
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      )}
      {authOpen && <AuthPanel onClose={() => setAuthOpen(false)} />}
    </div>
  );
}
