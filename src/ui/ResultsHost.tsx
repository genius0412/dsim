import { useEffect, useState } from 'react';
import type { ResultsProps } from './Results';
import { loadResults, resultsModule } from './resultsLoader';
import { OverlayDialog } from './OverlayDialog';

/**
 * WHAT OF THE RESULTS IS IN THE MAIN BUNDLE: a line while the field settles, then the results screen
 * itself (`Results.tsx`), which has had the whole match to load.
 *
 * The field coming to rest IS the screen until the score is final (it can take `MATCH_SETTLE_MAX_S`), with
 * the HUD and its MENU live over it. If the screen never came, the score is said here with the ways on.
 */
export function ResultsHost(props: ResultsProps) {
  const [mod, setMod] = useState(resultsModule);
  const [failed, setFailed] = useState(false);
  const due = props.final || props.lost;
  useEffect(() => {
    if (!due || mod || failed) return;
    let live = true;
    void loadResults().then(() => {
      if (!live) return;
      const m = resultsModule();
      setMod(m);
      setFailed(!m);
    });
    return () => {
      live = false;
    };
  }, [due, mod, failed]);
  if (due && mod) return <mod.Results {...props} />;
  if (due && failed) {
    const { hud } = props;
    const red = hud.alliance === 'red' ? hud.score.total : hud.oppTotal;
    const blue = hud.alliance === 'red' ? hud.oppTotal : hud.score.total;
    // a run with nobody opposing is one net score, as the results say it
    const single = props.recordRun || (props.canRematch && !props.setups?.some((s) => !s.passive && s.alliance !== hud.alliance));
    const score = single ? `Final score: ${Math.max(0, hud.score.total - hud.oppScore.foulPoints)}.` : `Final score: red ${red}, blue ${blue}.`;
    return (
      <OverlayDialog title="The results did not load">
        <p className="overlay-sub">{props.final ? score : 'Check your connection.'}</p>
        <div className="overlay-buttons">
          <button className="secondary" onClick={props.onExit}>
            MENU
          </button>
          <button className="primary" onClick={() => setFailed(false)}>
            TRY AGAIN
          </button>
        </div>
      </OverlayDialog>
    );
  }
  return (
    <p className="results-settling" role="status">
      {due ? 'Loading results' : 'Field settling'}
    </p>
  );
}
