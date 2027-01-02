import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { authClient } from '../lib/authClient';
import {
  describeAuthError,
  isUnverifiedEmail,
  requestEmailVerification,
  requestPasswordReset,
} from '../lib/authFlows';
import { isEmbeddedBrowser } from '../lib/browserEnv';
import { desktop, type DesktopBridge } from '../desktop';
import { SITE_URL } from '../seo';
import { acceptTerms, updateUsername } from '../net/api';
import { TermsAgreement } from './TermsGate';
import { UsernameInput, useUsernameCheck, usernameHintClass } from './UsernameField';
import { CloseGlyph } from './CloseGlyph';
import { useDialog } from './useDialog';
import { pageForSignIn } from './roomLink';
import { useIsPhone } from './device';
import { inDiscordActivity } from '../net/discordActivity';
import { VerifyCodeForm } from './VerifyCodeForm';

/** which form the modal is showing. `verify` follows a sign-up: the code step. */
type AuthMode = 'in' | 'up' | 'forgot' | 'verify';

/** the panel title's element id, so `aria-labelledby` on the dialog can point at it */
const TITLE_ID = 'ds-auth-title';
/** the username hint's id, for the input's `aria-describedby` */
const UNAME_HINT_ID = 'ds-auth-uname-hint';

const TITLES: Record<AuthMode, string> = {
  in: 'Sign in',
  up: 'Create account',
  forgot: 'Reset your password',
  verify: 'Verify your email',
};

/** the line under a phone page's title */
const SUBS: Partial<Record<AuthMode, string>> = {
  in: 'Save your scores, play ranked and add friends.',
  up: 'It’s free. You can play solo without one.',
};

/** a phone asks for one field at a time: only the top of the screen is left above its keyboard */
type Field = 'user' | 'email' | 'pass';
const STEPS: Record<'in' | 'up', Field[]> = { in: ['email', 'pass'], up: ['user', 'email', 'pass'] };
const NEXT: Record<Field, string> = { user: 'Username next.', email: 'Email next.', pass: 'Password next.' };

const GoogleMark = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#ea4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.8-6.8C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285f4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" />
    <path fill="#fbbc05" d="M10.5 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8z" />
    <path fill="#34a853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

/** Sign-in / sign-up modal (email+password and Google), styled to Direction A.
 * Only rendered when auth is enabled, so `authClient` is non-null. */
export function AuthPanel({ onClose }: { onClose: () => void }) {
  const client = authClient!;
  /** a phone gets a page of its own (owner, approved 2026-12-25), over whatever opened it */
  const phone = useIsPhone() && !inDiscordActivity();
  const [mode, setMode] = useState<AuthMode>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** a sign-in was refused for an unverified address: the code step says so, then signs in */
  const [unverified, setUnverified] = useState(false);
  const [copied, setCopied] = useState(false);
  /** the reset email has been asked for — the neutral confirmation replaces the form */
  const [resetSent, setResetSent] = useState(false);
  /** the required Terms + Privacy box on the sign-up form */
  const [agreed, setAgreed] = useState(false);
  const uname = useUsernameCheck(username);
  /** which of `STEPS` a phone is on; -1 is the first page, where Google needs no typing */
  const [step, setStep] = useState(-1);
  const steps = mode === 'up' ? STEPS.up : STEPS.in;
  const field: Field | undefined = phone && (mode === 'in' || mode === 'up') ? steps[step] : undefined;
  // In-app webviews (LinkedIn/Instagram/… browsers) get Google's
  // `disallowed_useragent` 403 — steer them to a real browser instead.
  const embedded = useMemo(() => isEmbeddedBrowser(), []);
  // Esc closes, same as the ✕ — this modal is dismissible (unlike the blocking gates), so
  // the keyboard needs the exit the mouse already has. `useDialog` also traps Tab and hands
  // focus back to the "Sign in" button that opened it.
  /* A BACKDROP CLICK CLOSES ONLY AN UNTOUCHED FORM. On a phone the 380px card leaves a lot
     of scrim, and a stray tap there used to throw away a half-typed sign-up. The ✕ and Esc
     are deliberate, so they still close whatever is typed. */
  const touched = !!(email || password || username || agreed);
  const dialogRef = useDialog(onClose, !touched);
  /* THE FIRST FIELD TAKES FOCUS on open AND on every switch of form: the button that switched
     it has just unmounted, which would drop focus to <body>, outside the Tab trap. The panel
     itself (tabIndex -1) is the fallback for the reset-sent sentence, which has no field. */
  useEffect(() => {
    const el = dialogRef.current;
    // a phone's pages with fields are reached by a tap, and hold the one field the keyboard is for
    const input = el?.querySelector<HTMLElement>(phone ? '.ph-auth-field:not(.ph-off) input' : 'input');
    (input ?? el)?.focus();
  }, [mode, resetSent, dialogRef, phone, step]);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Couldn’t copy. Long-press the address bar to copy this link.');
    }
  };

  /** switch form without carrying the previous one's error over */
  const go = (m: AuthMode): void => {
    setMode(m);
    setError('');
    setResetSent(false);
    setUnverified(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // Next, and Enter, on a phone's step before the last: nothing is sent yet
    if (phone && step < steps.length - 1) {
      if (field !== 'user' || uname.ok) {
        setStep(step + 1);
        setError('');
      }
      return;
    }
    if (mode === 'up' && !uname.ok) return; // username must be valid + free
    /**
     * THE BOX IS REQUIRED, AND THE BUTTON STAYS LIVE.
     *
     * A disabled submit would leave somebody pressing a dead button with nothing
     * saying why, and the native `required` attribute answers with a browser tooltip
     * in the browser’s own words rather than ours. So the form submits, and this
     * says what is missing.
     */
    if (mode === 'up' && !agreed) {
      setError(
        'Accept the Terms of Use and Privacy Policy to create an account.',
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (mode === 'up') {
        // ONE NAME ON SIGN-UP (design review 08-10). A "Display name" field above the username
        // asked for a name twice without saying why, took any length, and fell back to the
        // email ADDRESS, which then showed on the leaderboard. The username (already 4–20 and
        // moderated) seeds the display name; Appearance changes it.
        await client.signUp.email({ email, password, name: uname.normalized });
        // claim the chosen username on our own profile (server verifies the fresh
        // JWT). If it doesn't land here — e.g. the token isn't ready yet — the
        // blocking UsernameGate will prompt for it on the next load.
        try {
          await updateUsername(uname.normalized);
        } catch {
          /* gate is the fallback */
        }
        /**
         * ASK FOR THE VERIFICATION EMAIL, and do not let it decide whether the
         * sign-up succeeded. The account exists either way; a mail service having a
         * bad minute must not strand somebody on a form whose submit already worked.
         * The banner on the Profile page can resend, so the recoverable path exists
         * whatever happens here.
         *
         * ⚠️ IT DOES NOTHING UNTIL THE NEON AUTH PROJECT HAS A SENDER CONFIGURED —
         * that is an owner dashboard action (docs/deploy.md §4). The call is harmless
         * before then; it just has nothing to send with.
         */
        void requestEmailVerification(email);
        /**
         * RECORD THE ACCEPTANCE the box above just made. Same shape as the username
         * write beside it, and the same fallback: if the token is not ready yet, or
         * this server predates the route, `TermsGate` asks on the next load. What it
         * must not do is fail the sign-up — the account exists and the box was ticked.
         */
        try {
          await acceptTerms();
        } catch {
          /* TermsGate is the fallback */
        }
        // THE CODE STEP, in this dialog rather than somewhere the player has to find: the
        // email carries a code, and this is the moment they have it open. "Later" closes,
        // and the Profile banner takes the same code.
        setMode('verify');
        return;
      } else {
        await client.signIn.email({ email, password });
      }
      onClose();
    } catch (err) {
      // one code per refused Sign in press; the auth server rate-limits, and its answer is shown
      if (mode === 'in' && isUnverifiedEmail(err)) {
        const sent = await requestEmailVerification(email);
        setUnverified(true);
        setMode('verify');
        setError(sent.ok ? '' : `Your email isn’t verified yet. ${sent.message}`);
        return;
      }
      // ⚠️ NOT `err.message`. The SDK's own wording reached this form unedited — a dropped
      // connection printed "Failed to fetch" under a sign-in button. `describeAuthError`
      // answers the app's sentence for the failures it can name and hands back the one
      // below, which names the ACTION, for anything it cannot.
      setError(
        describeAuthError(
          err,
          mode === 'up'
            ? // an address that already has an account lands here too (`describeAuthError` will
              // not name it), so the next step covers it without confirming it
              'Couldn’t create the account. If this email already has one, sign in instead.'
            : 'Couldn’t sign in. Check your email and password, then try again.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  /** the code was taken: a refused sign-in carries on with the password still in hand */
  const verified = async (): Promise<void> => {
    if (unverified) {
      try {
        await client.signIn.email({ email, password });
      } catch (err) {
        go('in');
        setError(describeAuthError(err, 'Your email is verified. Sign in again.'));
        return;
      }
    }
    onClose();
  };

  const codeSent = unverified
    ? `Your email isn’t verified yet. We sent a new code to ${email.trim()}.`
    : `We sent a code to ${email.trim()}.`;

  /**
   * "I forgot my password". Its own handler because it is the one submit here
   * that must NOT distinguish a real account from an unknown address: it shows
   * the same sentence either way, and `requestPasswordReset` answers `ok` either
   * way (see its note — an unauthenticated form that says "no such account" is an
   * enumeration oracle). Only a malformed address or an unreachable auth server
   * produces an error, and neither reveals anything.
   */
  const sendReset = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const r = await requestPasswordReset(email);
    setBusy(false);
    if (r.ok) setResetSent(true);
    else setError(r.message);
  };

  const google = async () => {
    setError('');
    const bridge = desktop();
    if (bridge?.oauth) {
      await googleInPopup(bridge.oauth);
      return;
    }
    try {
      await client.signIn.social({ provider: 'google', callbackURL: pageForSignIn() });
    } catch (err) {
      // same reason as `submit` — the raw SDK message is not this app's voice
      setError(describeAuthError(err, 'Couldn’t start Google sign-in. Try again in a moment.'));
    }
  };

  /**
   * THE DESKTOP APP SIGNS IN WITH GOOGLE IN A POP-UP WINDOW (owner, 2026-09-24: the Google screen
   * took over the app window). Neon Auth hands back the provider URL instead of redirecting
   * (`disableRedirect`), the shell opens it in a child window that shares this app's cookies
   * (`dsim:oauth`), and the verifier it returns is exchanged for the session by the same page
   * load a web redirect ends in. The callback is on the SITE even in the bundled offline copy,
   * whose `file://` address is not a URL Neon Auth will send anyone back to; the shell closes the
   * pop-up before that page ever loads.
   */
  const googleInPopup = async (
    oauth: NonNullable<DesktopBridge['oauth']>,
  ): Promise<void> => {
    const base = window.location.protocol === 'file:' ? SITE_URL : window.location.origin;
    const callbackURL = `${base}/?dsim_oauth=1`;
    try {
      const r = (await client.signIn.social({ provider: 'google', callbackURL, disableRedirect: true })) as
        | { data?: { url?: string }; url?: string }
        | undefined;
      const url = r?.data?.url ?? r?.url;
      if (!url) throw new Error('no provider url');
      const got = await oauth(url, callbackURL);
      if (got.cancelled) return; // they closed the window: nothing to say
      if (!got.verifier) {
        setError('Google sign-in didn’t finish. Try again.');
        return;
      }
      const back = new URL(pageForSignIn());
      back.searchParams.set('neon_auth_session_verifier', got.verifier);
      window.location.href = back.toString();
    } catch (err) {
      setError(describeAuthError(err, 'Couldn’t start Google sign-in. Try again in a moment.'));
    }
  };

  const googleWay: ReactNode = embedded ? (
    <div className="ds-form-hint">
      Google sign-in doesn’t work in this app’s in-app browser. Open this page in
      Safari or Chrome to continue with Google, or use email {phone ? 'below' : 'above'}.
      <button
        type="button"
        className="ds-btn ds-form-alt"
        onClick={copyLink}
      >
        {copied ? 'Link copied. Paste it in your browser' : 'Copy link'}
      </button>
    </div>
  ) : (
    <button className="ds-btn ds-form-alt" onClick={google}>{phone && <GoogleMark />}Continue with Google</button>
  );
  const switcher = (
    <div className="ds-form-switch">
      {mode === 'in' ? (
        <>New here? <button className="ds-btn ghost" onClick={() => go('up')}>Create an account</button></>
      ) : (
        <>Have an account? <button className="ds-btn ghost" onClick={() => go('in')}>Sign in</button></>
      )}
    </div>
  );
  const body = (
    <>
      {mode === 'verify' ? (
        <>
          <p className={`ds-hint${error ? ' err' : ''}`} role={error ? 'alert' : undefined}>
            {error || `${codeSent} ${unverified ? 'Enter it here to sign in.' : 'Enter it here, or later from your Profile page.'}`}
          </p>
          <VerifyCodeForm email={email} onVerified={() => void verified()} id="ds-auth-code" />
          <div className="ds-form-switch">
            <button className="ds-btn ghost" onClick={onClose}>Later</button>
          </div>
        </>
      ) : mode === 'forgot' ? (
        <>
          {resetSent ? (
            <p className="ds-hint">
              If an account exists for {email.trim()}, a reset link is on its way. It works once
              and expires an hour after it is sent.
            </p>
          ) : (
            <form className="ds-form" onSubmit={sendReset}>
              <label>
                <span>Email</span>
                <input
                  className="ds-input"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {/* the reserved status line (ui-standard §1.4): a failed attempt does not grow the form */}
              <div className={`ds-form-hint${error ? ' err' : ''}`} role="alert">{error}</div>
              <button className="ds-btn primary" type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Send reset link'}
              </button>
            </form>
          )}
          <div className="ds-form-switch">
            <button className="ds-btn ghost" onClick={() => go('in')}>Back to sign in</button>
          </div>
        </>
      ) : (
        <>
          <form className="ds-form" onSubmit={submit}>
            {mode === 'up' && (
              <>
                {/* the hint sits OUTSIDE the label, as on the username gate: inside, its
                    text would be read into the input's name as well as its description */}
                <label>
                  <span>Username</span>
                  <UsernameInput
                    value={username}
                    onChange={setUsername}
                    hintId={UNAME_HINT_ID}
                    status={uname.status}
                  />
                </label>
                <span
                  className={`ds-form-hint ${usernameHintClass(uname.status)}`}
                  id={UNAME_HINT_ID}
                  aria-live="polite"
                >
                  {uname.message}
                </span>
              </>
            )}
            <label>
              <span>Email</span>
              <input className="ds-input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label>
              <span>Password</span>
              <input
                className="ds-input"
                type="password"
                required
                autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {/* Sign-in only. On the sign-up form there is no password to have
                forgotten, and offering one there is how people end up resetting
                an account they have not made yet. */}
            {mode === 'in' && (
              <div className="ds-form-aside">
                <button type="button" className="ds-linkbtn" onClick={() => go('forgot')}>
                  Forgot password?
                </button>
              </div>
            )}
            {/* REQUIRED. The same sentence the blocking gate shows, from the same
                component, so the two places that ask cannot ask different things.
                `aria-required` rather than `required`: the refusal is ours, above. */}
            {mode === 'up' && (
              <label className="ds-checkline">
                <input
                  type="checkbox"
                  checked={agreed}
                  aria-required="true"
                  aria-invalid={!agreed && !!error}
                  onChange={(e) => {
                    setAgreed(e.target.checked);
                    if (e.target.checked) setError('');
                  }}
                />
                <span>
                  <TermsAgreement />
                </span>
              </label>
            )}
            <div className={`ds-form-hint${error ? ' err' : ''}`} role="alert">{error}</div>
            <button
              className="ds-btn primary"
              type="submit"
              disabled={busy || (mode === 'up' && !uname.ok)}
            >
              {busy
                ? mode === 'in' ? 'Signing in…' : 'Creating account…'
                : mode === 'in' ? 'Sign in' : 'Create account'}
            </button>
          </form>
          {googleWay}
          {switcher}
        </>
      )}
    </>
  );

  /** ONE ROW ABOVE THE KEYBOARD: Back and what this is, then the field with Next beside it */
  function phonePage(): ReactNode {
    const signing = mode === 'in' || mode === 'up';
    const back = (): void => {
      setError('');
      if (mode === 'forgot') go('in');
      else if (signing && step >= 0) setStep(step - 1);
      else if (mode === 'up') go('in');
      else onClose();
    };
    const line = field
      ? field === 'user' && uname.message
        ? uname.message
        : `Step ${step + 1} of ${steps.length}.${steps[step + 1] ? ` ${NEXT[steps[step + 1]]}` : ''}`
      : mode === 'verify'
        ? codeSent
        : mode === 'forgot'
          ? 'We’ll email you a link.'
          : SUBS[mode];
    /* every field stays in the one form, so a password manager sees the whole sign-in */
    const slot = (f: Field) => ({ className: `ph-auth-field${field === f ? '' : ' ph-off'}`, 'aria-hidden': field !== f });
    return (
      <div ref={dialogRef} className="ph-auth" role="dialog" aria-modal="true" aria-labelledby={TITLE_ID} tabIndex={-1}>
        <div className="ph-auth-top">
          <button className="ds-btn ph-key" onClick={back} aria-label="Back">
            <span aria-hidden="true">←</span>
          </button>
          <div className="ph-auth-head">
            <h2 id={TITLE_ID}>{mode === 'up' ? 'Create an account' : field ? 'Sign in with email' : TITLES[mode]}</h2>
            <p id={UNAME_HINT_ID} className={error ? 'err' : field === 'user' ? usernameHintClass(uname.status) : undefined} role={error ? 'alert' : 'status'}>
              {error || line}
            </p>
          </div>
          {mode === 'verify' ? (
            <button className="ds-btn" onClick={onClose}>Later</button>
          ) : field === 'pass' && mode === 'up' ? (
            <label className="ds-checkline">
              <input
                type="checkbox"
                checked={agreed}
                aria-required="true"
                aria-invalid={!agreed && !!error}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  if (e.target.checked) setError('');
                }}
              />
              <span>
                <TermsAgreement />
              </span>
            </label>
          ) : field === 'pass' ? (
            <button type="button" className="ds-btn" onClick={() => go('forgot')}>Forgot password?</button>
          ) : field && !embedded ? (
            <button type="button" className="ds-btn" onClick={google}>Use Google instead</button>
          ) : null}
        </div>
        {mode === 'verify' ? (
          <div className="ph-auth-field">
            <VerifyCodeForm email={email} onVerified={() => void verified()} id="ds-auth-code" />
          </div>
        ) : mode === 'forgot' ? (
          resetSent ? (
            <p className="ds-hint">
              If an account exists for {email.trim()}, a reset link is on its way. It works once and expires an hour after
              it is sent.
            </p>
          ) : (
            <form className="ph-auth-row" onSubmit={sendReset}>
              <label className="ph-auth-field">
                <span className="ds-sr">Email</span>
                <input className="ds-input" type="email" required autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <button className="ds-btn primary" type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Send link'}
              </button>
            </form>
          )
        ) : (
          <>
            {!field && (
              <div className="ph-auth-ways">
                {googleWay}
                <p className="ph-auth-or">or</p>
                <button className="ds-btn" onClick={() => { setError(''); setStep(0); }}>
                  Use email
                </button>
              </div>
            )}
            {/* in the page from the start, so a password manager can fill it before "Use email" */}
            <form className={`ph-auth-row${field ? '' : ' ph-off'}`} onSubmit={submit} aria-hidden={!field}>
              {mode === 'up' && (
                <div {...slot('user')}>
                  <UsernameInput value={username} onChange={setUsername} hintId={UNAME_HINT_ID} status={uname.status} placeholder="Username" />
                </div>
              )}
              <label {...slot('email')}>
                <span className="ds-sr">Email</span>
                <input
                  className="ds-input"
                  type="email"
                  required={field === 'email'}
                  tabIndex={field === 'email' ? 0 : -1}
                  autoComplete={mode === 'up' ? 'email' : 'username'}
                  enterKeyHint="next"
                  placeholder="Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label {...slot('pass')}>
                <span className="ds-sr">Password</span>
                <input
                  className="ds-input"
                  type="password"
                  required={field === 'pass'}
                  tabIndex={field === 'pass' ? 0 : -1}
                  autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
                  enterKeyHint="go"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button className="ds-btn primary" type="submit" disabled={busy || (field === 'user' && !uname.ok)}>
                {step < steps.length - 1
                  ? 'Next'
                  : busy
                    ? mode === 'in' ? 'Signing in…' : 'Creating…'
                    : mode === 'in' ? 'Sign in' : 'Create account'}
              </button>
            </form>
            {!field && (
              <button
                className="ds-btn ph-auth-other"
                onClick={() => {
                  setStep(-1);
                  go(mode === 'in' ? 'up' : 'in');
                }}
              >
                {mode === 'in' ? 'Create an account' : 'I already have an account'}
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  if (phone) return createPortal(phonePage(), document.body);

  return (
    <div className="ds-modal-backdrop">
      {/* the DIALOG is the panel, not the backdrop: the backdrop is the click-away scrim and
          naming it the dialog would put everything behind it inside the modal boundary. */}
      <div
        ref={dialogRef}
        className="ds-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ds-modal-h">
          <h2 className="ds-dialog-title" id={TITLE_ID}>{TITLES[mode]}</h2>
          <button className="ds-btn ghost small" onClick={onClose} aria-label="Close"><CloseGlyph /></button>
        </div>
        {body}
      </div>
    </div>
  );
}
