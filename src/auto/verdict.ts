/**
 * CAN THIS AUTO PLAY? ONE VERDICT (docs/area/autos.md). DOM-free, no Zenith import (the finding type
 * is structural), so the panel, the room picker, the controller and the server all read the same words.
 *
 * An auto CANNOT PLAY when its load throws or Zenith has a finding of severity `error` for it on this
 * robot build and alliance. Warnings (and the names DSIM does not run, which `load.ts` already lists
 * apart) still play. "Drive it here" and Simulate in DSIM are not play and keep working on any auto.
 *
 * The verdict depends on the build and the alliance, so it is never stored: whoever asks computes it.
 */
export interface AutoVerdict {
  ok: boolean;
  /** the first error in a few words, with ` · N more` for the rest: "Leaves the field (south wall)"; '' when ok */
  label: string;
  /** the label as a player reads it beside a control (the label itself); '' when ok */
  reason: string;
  /** the first error as Zenith wrote it, for a tooltip; '' when ok */
  full: string;
}

export const AUTO_OK: AutoVerdict = { ok: true, label: '', reason: '', full: '' };

interface FindingLike {
  severity: string;
  code?: string;
  message: string;
}

/** a finding as a few plain words, by its code; any other code gives its first clause */
function wordsFor(f: FindingLike): string {
  const m = f.message;
  switch (f.code) {
    case 'PERIMETER': {
      const wall = /past the (\w+) wall/.exec(m)?.[1];
      return wall ? `Leaves the field (${wall} wall)` : 'Leaves the field';
    }
    case 'STRUCTURE': {
      const what = /drives into (?:the )?(?:foot of )?([\w-]+)/.exec(m)?.[1];
      return what ? `Hits ${what.replace(/([a-z])(\d)/gi, '$1 $2')}` : 'Hits a structure';
    }
    case 'START_ILLEGAL':
      return 'Illegal start';
    case 'KEEPOUT':
      return 'Enters a keep out zone';
    case 'OPPONENT_SIDE':
      return 'Crosses to the other side';
    default: {
      const first = m.split(/[.,;:(]/)[0].trim();
      return first.length > 44 ? `${first.slice(0, 43).trimEnd()}…` : first || 'Has an error';
    }
  }
}

/** the verdict of a loaded auto's findings: the errors among them */
export function verdictFromFindings(findings: readonly FindingLike[]): AutoVerdict {
  const errors = findings.filter((f) => f.severity === 'error');
  if (errors.length === 0) return AUTO_OK;
  const label = `${wordsFor(errors[0])}${errors.length > 1 ? ` · ${errors.length - 1} more` : ''}`;
  return { ok: false, label, reason: label, full: errors[0].message };
}

/** the verdict of an auto that would not load: `message` is the sentence the loader gave */
export function verdictFromLoadError(message: string): AutoVerdict {
  return { ok: false, label: 'Can’t load', reason: 'Can’t load', full: message };
}

/**
 * THE ONE SEAM FOR "THIS AUTO CANNOT BE PICKED" (the room's picker): why, or null. Reads verdicts computed for
 * the seat's own build and side; an entry with none yet is not disabled.
 */
export const disabledReason = (entry: { id: string }, verdicts: Readonly<Record<string, AutoVerdict | undefined>>): string | null => {
  const v = verdicts[entry.id];
  return v && !v.ok ? v.reason : null;
};
