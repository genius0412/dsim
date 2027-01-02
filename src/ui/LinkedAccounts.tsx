import { useEffect, useState } from 'react';
import { authClient } from '../lib/authClient';
import { replaceRoute } from './pageScroll';
import { loadRewards } from './rewardsStore';
import { StarReward } from './StarReward';
import { fetchLinks, finishLink, startLink, takeLinkReturn, unlinkProvider, type LinkProvider } from '../net/api';

const LABEL: Record<LinkProvider, string> = { github: 'GitHub', discord: 'Discord' };
const WHY: Record<LinkProvider, string> = {
  github: 'Star the repo for the Stargazer badge and a star decal for your robot.',
  discord: 'Boost the Discord server and you get supporter perks while the boost is up.',
};

/**
 * LINKED ACCOUNTS — connect GitHub or Discord, or disconnect one.
 *
 * ⚠️ THE BUTTON DOES NOT LINK ANYTHING. It asks the server for an authorize URL and sends
 * the browser there. The browser comes back to this page, which asks the server to finish; the
 * server does the code exchange and learns the account id FROM THE PROVIDER
 * (`server/oauthLink.ts`). A client that could name its own GitHub id could claim a star somebody
 * else gave, which is the same impersonation primitive the staff role is server-authored to avoid.
 *
 * A provider the server has no credentials for is not rendered at all, rather than shown
 * disabled: until the owner creates the OAuth app there is nothing a person could do with
 * the row, and a permanently greyed control reads as a bug in the page.
 */
export function LinkedAccounts() {
  const [state, setState] = useState<{ linked: LinkProvider[]; available: LinkProvider[] } | null>(null);
  const [busy, setBusy] = useState<LinkProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** GitHub was connected on this page load: `StarReward` says what is left to do */
  const [justLinked, setJustLinked] = useState(false);
  const userId = authClient!.useSession().data?.user?.id ?? null;

  const load = (): void => {
    fetchLinks()
      .then(setState)
      .catch(() => setState({ linked: [], available: [] }));
  };
  useEffect(() => {
    if (userId) load();
    else setState(null);
  }, [userId]);
  // the star reward is granted as the link finishes, after the claim dialog's own read of this page load
  useEffect(() => {
    if (justLinked && userId) void loadRewards(userId);
  }, [justLinked, userId]);

  // back from the provider: finish the link signed in, and say what happened, once.
  useEffect(() => {
    const back = takeLinkReturn();
    if (back) {
      setBusy(back.provider);
      finishLink(back)
        .then(() => {
          setJustLinked(back.provider === 'github');
          load();
        })
        .catch((e: unknown) => {
          // a request that never got an answer has no sentence of its own
          setError(e instanceof TypeError || !(e instanceof Error) ? 'Couldn’t finish linking. Try again.' : e.message);
        })
        .finally(() => setBusy(null));
    }
    // ?link=error|ok|taken|closed: the callback had nothing to finish, or an older server linked it itself
    const p = new URLSearchParams(window.location.search).get('link');
    if (!p) return;
    if (p === 'ok') setJustLinked(true);
    else if (p === 'taken') setError('That account is already linked to another DSIM profile.');
    else if (p === 'error') setError('Couldn’t finish linking. Try again.');
    else if (p === 'closed') setError('Couldn’t link that account. DSIM is closed right now, so try again when it reopens.');
    // strip it so a reload does not repeat the message (the same history entry: its scroll key stays)
    replaceRoute(window.location.pathname + window.location.hash);
  }, []);

  const available = state?.available ?? [];
  if (available.length === 0 && !error) return null;

  const connect = (p: LinkProvider): void => {
    setBusy(p);
    setError(null);
    startLink(p)
      .then((r) => {
        window.location.href = r.url;
      })
      .catch(() => {
        setBusy(null);
        setError('Couldn’t start linking. Check your connection and try again.');
      });
  };

  const disconnect = (p: LinkProvider): void => {
    setBusy(p);
    setError(null);
    unlinkProvider(p)
      .then(() => {
        setBusy(null);
        load();
      })
      .catch(() => {
        setBusy(null);
        setError('Couldn’t disconnect that account.');
      });
  };

  return (
    <div className="ds-panel">
      <div className="ds-panel-h">
        <h2 className="ds-panel-title">Linked accounts</h2>
      </div>
      <div className="ds-panel-body stack">
        <p className="ds-hint">
          Linking stores the account’s id and nothing else.
        </p>
        {justLinked && <StarReward />}
        {/* ONE ROW PER PROVIDER (ui-standard §6 Row): name and hint left, then the state
            as a chip — "Connected" used to be implied only by the button reading Disconnect —
            then the action on the right. */}
        {available.map((p) => {
          const on = !!state?.linked.includes(p);
          return (
            <div className="ds-linked" key={p}>
              <div className="ds-linked-text">
                <span className="ds-linked-name">{LABEL[p]}</span>
                {/* ⚠️ Disconnecting GitHub takes BOTH ids the star granted — otherwise the
                    reward outlives the proof, and unlink-keep-relink is a farm. Said in the
                    row, beside the button it qualifies, and only while that button would do
                    it; it names both because a person who reads "the badge" will not expect
                    to lose the decal. */}
                <span className="ds-hint">
                  {on && p === 'github'
                    ? 'Disconnecting GitHub also removes the badge and the decal you earned for starring.'
                    : WHY[p]}
                </span>
              </div>
              {on && <span className="ds-chip on">Connected</span>}
              <button
                className={`ds-btn ${on ? 'ghost' : ''} small${busy === p ? ' busy' : ''}`}
                disabled={busy === p}
                aria-busy={busy === p}
                onClick={() => (on ? disconnect(p) : connect(p))}
              >
                {on ? 'Disconnect' : `Connect ${LABEL[p]}`}
              </button>
            </div>
          );
        })}
        {error && <p className="ds-hint warn" role="alert">{error}</p>}
      </div>
    </div>
  );
}
