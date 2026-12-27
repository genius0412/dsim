import type { HudSnapshot } from '../game';

/**
 * THE RUNNING FOUL TALLY — the fouls THIS alliance has committed, as one chip in each game's
 * `.breakdown-row` (design review C39: 05-11, 22-02, 17-10).
 *
 * ONE SLOT, EVERY GAME. It used to be an `eventlog-pinned` line gated on DECODE, which put it
 * behind the "In-match messages" toggle and gave Chain Reaction (whose G05/G06 engine bills
 * through the same `awardFoul`, so `hud.fouls` is already filled) no tally at all. The
 * breakdown row is the one read-out every game mounts on every pointer, and it is a RESERVED
 * slot (`.breakdown-row`'s min extent), so a chip appearing in it never re-frames the 3D field.
 * BIOBUZZ fills its own row through `scoreBar` and renders this same component there.
 *
 * Absent at zero, like the old line: a standing "FOULS 0" is a chip of noise on a phone. Only
 * the non-zero parts are printed, so the common case ("FOULS 2 MAJ", all of Chain's) stays
 * inside the landscape gutter column's 124px `min-width`.
 *
 * SPOKEN IN WORDS, not colour: "MIN"/"MAJ" is the visible shorthand (and a screen reader says
 * "min" as minutes), so the visible text is `aria-hidden` and `.ds-sr` says it in full. Not a
 * live region of its own — every foul is already announced as it happens by the event log's
 * polite region, which stays mounted whatever the toggle says; a second one would say it twice.
 *
 * THE WORD IS ITS OWN SPAN (`.foul-word`), and the chip says which width it is: `foul-both` with
 * fouls of both kinds, `foul-wide` with ten or more of one. Only a small phone's DECODE row reads
 * them (phone-match.css, "UNDER 740 WIDE"): beside a pace chip it has no room for `FOULS 2 MIN · 1 MAJ`
 * and shows `2 MIN · 1 MAJ`. Everywhere else the chip is drawn as it always was.
 */
export function FoulChip({ hud }: { hud: Pick<HudSnapshot, 'fouls' | 'alliance'> }) {
  const f = hud.fouls[hud.alliance];
  if (f.minor + f.major === 0) return null;
  const parts = [f.minor > 0 ? `${f.minor} MIN` : '', f.major > 0 ? `${f.major} MAJ` : '']
    .filter(Boolean)
    .join(' · ');
  const width = `${f.minor > 0 && f.major > 0 ? ' foul-both' : ''}${f.minor > 9 || f.major > 9 ? ' foul-wide' : ''}`;
  return (
    <span className={`warn${width}`}>
      <span aria-hidden="true">
        <span className="foul-word">FOULS </span>
        {parts}
      </span>
      <span className="ds-sr">
        Fouls committed: {f.minor} minor, {f.major} major.
      </span>
    </span>
  );
}
