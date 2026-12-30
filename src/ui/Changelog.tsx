import { useEffect, useState } from 'react';
import { loadAnnouncements, type Announcement } from '../net/api';
import { gameServerConfigured } from '../net/env';
import { LINKS } from '../seasons';
import { AnnouncementItem } from './Announcements';
import { LoadFailed } from './LoadFailed';

/**
 * Changelog — every published announcement (patch notes, new seasons, new
 * acts), newest first, on its own page rather than the one-time "What's New"
 * modal (`Announcements.tsx`, which only ever shows the last few UNSEEN ones
 * and then never again). Reached from the footer's "Changes" button, which
 * replaced the bare GitHub link — GitHub is still one click away via the
 * button in the panel header, it's just not the footer's top billing anymore.
 */
export function Changelog() {
  const configured = gameServerConfigured();
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!configured) return;
    let alive = true;
    setFailed(false);
    loadAnnouncements(100)
      .then((a) => alive && setItems(a))
      .catch((e: unknown) => {
        if (!alive) return;
        console.warn('[changes] /api/announcements failed', e);
        setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [configured, retry]);

  return (
    <>
      <h1 className="ds-h1">Changes</h1>

      <section className="ds-panel cl-panel">
        {/* NO PANEL TITLE. The eyebrow says "DSIM · Changes", the h1 says
            "Changes", and "What's changed" said it a third time inside 60px on a
            page holding exactly one panel. The GitHub link is the only thing in
            this header carrying information, so it is the only thing in it —
            `.cl-head` right-aligns the lone action, and `.ds-btn.small` puts it
            on the same scale as every other panel-header slot (the `.ds-home-link`
            pill it used to be is 14px/700 and made this header 20px taller than
            every other panel header in the app). */}
        <div className="ds-panel-h cl-head">
          <a className="ds-btn small" href={LINKS.repo} target="_blank" rel="noreferrer">
            <GitHubGlyph />
            GitHub
          </a>
        </div>
        <div className="ds-panel-body cl-body">
          {/* "No changelog yet" was false here: the changelog exists, this build just can't
              reach it. Say that, and point at where the releases are readable anyway. */}
          {!configured ? (
            <div className="ds-empty">
              <div className="big">Changelog unavailable</div>
              It loads from the game server, which this build isn’t connected to. Release notes
              are also on{' '}
              <a href={`${LINKS.repo}/releases`} target="_blank" rel="noreferrer">
                GitHub
              </a>
              .
            </div>
          ) : failed ? (
            <LoadFailed what="the changes" onRetry={() => setRetry((n) => n + 1)} />
          ) : items === null ? (
            <div className="ds-loading">Loading…</div>
          ) : items.length === 0 ? (
            <div className="ds-empty">
              <div className="big">Nothing published yet</div>
              Patch notes appear here when an update ships.
            </div>
          ) : (
            <div className="cl-list">
              {items.map((a) => (
                <AnnouncementItem key={a.id} a={a} />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function GitHubGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
