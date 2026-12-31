import { dbEnabled, q } from './db/pool';
import {
  addActivity,
  countPlay,
  currentSeasonNumber,
  ensureProfile,
  ensureSeason,
  isNewWorldRecord,
  personalBest,
  profileNames,
  recentStandingCount,
  recordRank,
  saveReplay,
  submitRecord,
  type PlayMode,
  type PlaySource,
} from './db/repo';
import { eloMode } from './eloMode';
import { RED_CARD_MULT } from '../src/standing';
import { chargeStanding, creditCleanMatch } from './standing';
import { persistVersusMatch } from './ranked';
import { competitionCallFailed, competitionMatchPlayed } from './competitions';
// scrubSpecNames used to live HERE. It moved to `./moderation` when `saveReplay` started
// scrubbing too: repo.ts is the one funnel all three replay writers share, and persist.ts
// imports repo.ts, so repo.ts importing it back from here would be a cycle.
import { scrubSpecNames } from './moderation';
import { announce } from './communityEvents';
import type { GameId } from '../src/games/types';
import { recordScore } from '../src/sim/replay';
import { setupsHaveImported } from '../src/net/imported';
import { setupsHaveSandbox } from '../src/net/sandbox';
import { isUnrankedSpec } from '../src/net/unranked';
import { simModuleFor } from '../src/games/sim';
import { serverPhysics } from '../src/games/types';
import type { BehaviourReport, DodgeReport, MatchOutcome, PersistOutcome } from './room';
import { type DodgeVerdict } from '../src/dodge';
import { WINDOW_HOURS } from '../src/standing';
import * as C from '../src/config';

/** which `play_counts` row a finished server match lands in (migration 0050) */
export function playSourceOf(o: MatchOutcome): [PlaySource, PlayMode] {
  if (o.config.kind === 'record') return ['record', o.config.record === 'duo' ? 'duo' : 'solo'];
  const mode = o.mode ?? eloMode(o.participants.length);
  if (o.ranked) return ['ranked', mode];
  return [o.discord ? 'discord' : 'custom', mode];
}

/**
 * Persist a finished match (off the hot path — called at phase 'post'). The
 * SERVER is the only trusted writer; scores come from the authoritative sim.
 * Requires ≥1 AUTHED participant (else the run is anonymous and dropped). Never
 * throws into the caller. No-ops when the DB is disabled.
 *
 * - RECORD room → leaderboard row (solo = 1 player, duo = primary + partner).
 * - VERSUS room → ranked ELO + match history.
 * Both save the recorded replay first. It is re-simulatable but NOT public: a versus replay
 * is watchable by the people in it (and by staff) unless every one of them has opted in, while
 * a record run's stays public as the board's proof. See `replayAccess` (migration 0038).
 *
 * A COMPETITION MATCH (0059) is archived exactly like a custom game (history + replay, nobody
 * rated) and its result is ALSO the competition's. That write is in a `finally`, so no early
 * return or failure on the archive path can leave a competition match waiting on a result that
 * was decided; it gets whatever the archive managed to write (the match row and the replay).
 */
export async function persistMatch(o: MatchOutcome): Promise<PersistOutcome> {
  if (!o.competition) return archiveMatch(o, {});
  const ids: ArchivedIds = {};
  try {
    return await archiveMatch(o, ids);
  } finally {
    // what the room measured and carded rides along: the competition's ranking points read them
    await competitionMatchPlayed(o.competition, o.result, ids, { facts: o.rankFacts, cards: o.cards });
  }
}

/** what the archive wrote, for the competition's result row */
interface ArchivedIds {
  matchId?: string;
  replayId?: string;
}

async function archiveMatch(o: MatchOutcome, archived: ArchivedIds): Promise<PersistOutcome> {
  const authed = o.participants.filter((p) => p.userId);
  const label = o.config.kind === 'record' ? `record/${o.config.record ?? 'solo'}` : 'versus';
  console.log(
    `[persist] match end: ${label} participants=${o.participants.length} authed=${authed.length} dbEnabled=${dbEnabled}`,
  );
  // UNSCORED games never touch ELO/records/history (a 0-0 result would pollute the
  // boards). Both DECODE and Chain Reaction are scored; the boards/periods are keyed
  // PER GAME (`o.game`), so each game's ranked/records stay fully separate.
  const game = o.game ?? 'decode';
  if (!simModuleFor(game).scored) {
    console.log(`[persist] SKIP — unscored game (${game})`);
    return {};
  }
  /**
   * A RECORD NEVER HOLDS AN IMPORTED ROBOT (docs/area/netcode.md, IMPORTED ROBOTS). A record room
   * refuses one at the door and `Room.beginMatch` strips it, so this cannot fire in a coherent
   * deploy; it is the writer's own check, before a replay row or a board row exists, and
   * `submitRecord` refuses the same case at the table. Ranked cannot reach here with one either
   * (the queue, the staged join and the re-pick all refuse), and a custom room is allowed to keep
   * its match, replay stamped format 3.
   */
  if (
    o.config.kind === 'record' &&
    (setupsHaveImported(o.replay.setups) || setupsHaveSandbox(o.replay.setups) || o.participants.some((p) => isUnrankedSpec(p.spec)))
  ) {
    console.warn('[persist] SKIP record — an imported or sandbox robot cannot set a record');
    return {};
  }
  if (!dbEnabled) {
    console.log('[persist] SKIP — DATABASE_URL unset (no DB)');
    return {};
  }
  // THE HOMEPAGE COUNTER, before the anonymous drop below: a match nobody signed in to is
  // still a game played, and a Discord room is always one (an embed is signed out).
  // Fire-and-forget — a counter must never hold up the ELO / record reveal.
  const [source, mode] = playSourceOf(o);
  void countPlay(game, source, mode).catch((e: unknown) => console.error('[persist] play count failed:', e));
  if (authed.length === 0) {
    console.log('[persist] SKIP — no authed participants (run is anonymous, dropped)');
    return {};
  }
  try {
    // Season = the DB-controlled current season (>= the replay's balance version),
    // so an admin-started season stamps new results without a redeploy. Records +
    // matches key off it, per-game, each game opening in the act its own module names
    // (`initialAct`: DECODE 0/beta, Chain Reaction 1). The
    // replay row is ALSO stamped with the season (its `balance_version` column, for
    // purge-by-season) but keeps its real sim-code version in `sim_version` — the
    // playback gate compares CODE-vs-CODE, so a season bump must NOT make the replay
    // read as "recorded on an older version". Hence we do NOT overwrite
    // o.replay.balanceVersion here; saveReplay takes the season (and game) separately.
    const bv = await currentSeasonNumber(o.replay.balanceVersion, game);
    await ensureSeason(bv, game, simModuleFor(game).initialAct);
    // `fresh`: past the memo. A deleted account that is still signed in has no row, and a stale
    // memo here turned that into an FK violation in the middle of everybody's result.
    for (const p of authed) await ensureProfile(p.userId!, p.handle ?? 'Player', true);
    /** run a save, and again when it lost an account to a deletion that finished under it (23503) or was
     *  the one ended because it and another write waited for each other (40P01). Each player can leave
     *  once and cost it both: one player leaving must not cost the others their result. Every save here
     *  is one transaction or one statement, so one that failed wrote nothing. */
    const onProfiles = async <T>(save: () => Promise<T>, tries = authed.length * 2): Promise<T> => {
      try {
        return await save();
      } catch (e) {
        if (!['23503', '40P01'].includes((e as { code?: string }).code ?? '') || tries < 1) throw e;
        for (const p of authed) await ensureProfile(p.userId!, p.handle ?? 'Player', true);
        return onProfiles(save, tries - 1);
      }
    };
    const replayId = await saveReplay(o.replay, bv, game);
    archived.replayId = replayId;

    /**
     * PLAYTIME + GAMES PLAYED, credited to everyone who was in it.
     *
     * Measured from the REPLAY's tick count, which is the authoritative length of the match
     * the server just ran — not a wall clock, and not anything the client said. A match that
     * ended early (an abandon, a cancelled room) credits the time it actually lasted.
     *
     * Counted for EVERY kind of match, record runs included: they are as much "playing the
     * game" as a ranked match, and a playtime that ignored score attack would read as broken
     * to the players who mostly do that. Departed players are in `authed` too — they played
     * the part they were there for.
     */
    if (!o.bots) {
      // ...except a room a bot was seated in: its match and replay are kept, but a match
      // against bots is not playtime (see the bot-seat block in room.ts)
      await onProfiles(() => addActivity(
        authed.map((p) => p.userId!),
        o.replay.ticks * C.SIM_DT,
        game,
      )).catch((e: unknown) => console.error('[persist] activity write failed:', e));
    }

    if (o.config.kind === 'record') {
      /**
       * THE RECORD BOARD IS ONE SOLVE (owner ruling, 2026-09-18). A record room of a game that
       * can step 3D IS 3D (`Room.physics`), so this cannot fire in a coherent deploy — it
       * fires when one process is mid-upgrade and another is not, which is precisely the case
       * that would otherwise put an unbeatable 2D row on a 3D board.
       *
       * Read off the REPLAY, never off anything a client said — `o.replay.physics` is stamped
       * by the recorder the authoritative room owns. `submitRecord` refuses the same case at
       * the table; this is the same rule said early, so the ordinary path logs a sentence
       * instead of throwing through the whole write.
       *
       * The replay is already saved above and the activity already credited: the match was
       * played and is watchable, it just does not reach the board.
       */
      const wantPhysics = serverPhysics(simModuleFor(game));
      if ((o.replay.physics ?? '2d') !== wantPhysics) {
        console.warn(
          `[persist] SKIP record — ${game} boards run on ${wantPhysics} physics, this run is ` +
            `${o.replay.physics ?? '2d'} (stale process mid-deploy?)`,
        );
        return {};
      }
      const primary = authed[0];
      const partner = authed[1];
      const mode = o.config.record ?? 'solo';
      // RECORD boards ARE split by drivetrain. A duo whose two robots ran DIFFERENT
      // drivetrains keys the 'overall' bucket (cross-drivetrain board only); solo
      // runs and shared-drivetrain duos key their real drivetrain. Uses ALL
      // participants (incl. an unauthed partner) so the mix is judged on the robots
      // that actually played. (Ranked ELO, by contrast, is no longer split.)
      const drivetrains = new Set(o.participants.map((p) => p.drivetrain));
      const drivetrain = drivetrains.size > 1 ? 'overall' : primary.drivetrain;
      // NET score: the alliance's earned total minus the penalty points it handed
      // the (empty) opposing alliance — i.e. the fouls the player(s) committed.
      const score = recordScore(o.result, primary.alliance);
      // AN AUTO-ONLY RUN (0063), read off the REPLAY the room recorded and never off the settings.
      // Its score IS its AUTO points, it posts only to the Auto board, and it is neither a PB nor
      // a rank on the full-run boards, so it skips both reads below.
      const runLength = o.replay.runLength === 'auto' ? 'auto' : undefined;
      const prevBest = runLength ? null : await personalBest(primary.userId!, mode, drivetrain, bv, game, partner?.userId);
      // moderate the robot/team names before they land on the public leaderboard card
      const primarySpec = await scrubSpecNames(primary.spec);
      const partnerSpec = partner?.spec ? await scrubSpecNames(partner.spec) : undefined;
      const id = await onProfiles(() => submitRecord({
        userId: primary.userId!,
        partnerId: partner?.userId,
        mode,
        drivetrain,
        score,
        balanceVersion: bv,
        replayId,
        game,
        // WHICH SOLVE produced this score (0039), taken off the replay the room recorded so
        // the row and its own log can never disagree. Every record room is `'3d'` for a game
        // that offers it, which is the point: a board fed by two different solves is two
        // boards, and this is what lets one be told from the other without a season reset.
        physics: o.replay.physics,
        // the points of each period, for the Auto and TeleOp boards (0062); absent ⇒ off them
        autoScore: o.split?.[primary.alliance].auto ?? (runLength ? score : undefined),
        teleopScore: o.split?.[primary.alliance].teleop,
        runLength,
        // each driver brings their OWN robot and drives it their own way; a duo stores both
        // builds and both drivers' assists (partner absent ⇒ solo run)
        config: { spec: primarySpec, assists: primary.assists, partnerSpec, partnerAssists: partner?.assists },
      }));
      if (runLength) {
        console.log(`[persist] WROTE auto-only record ${id}: user=${primary.userId} score=${score} dt=${drivetrain} season=${bv}`);
        return {};
      }
      const { rank, total } = await recordRank(primary.userId!, mode, drivetrain, bv, game, partner?.userId);
      const info = {
        mode,
        drivetrain,
        score,
        rank,
        total,
        isPB: prevBest === null || score > prevBest,
        // `rank` is the driver's BEST run's, so the holder of No. 1 has it after any run at all
        isWR: rank === 1 && (prevBest === null || score > prevBest),
      };
      console.log(
        `[persist] WROTE record ${id}: user=${primary.userId} score=${score} dt=${drivetrain} rank=${rank}/${total} pb=${info.isPB} wr=${info.isWR} season=${bv}`,
      );
      // A NEW WORLD RECORD IS EVERYONE'S NEWS (`server/communityEvents.ts`). Only a run that is already
      // No.1 of its own bucket and a new best for its entry can be one, so an ordinary run costs
      // no extra read; fire-and-forget, so the result below is never held up by it.
      if (info.isWR && info.isPB) {
        void announceWorldRecord({ recordId: id, mode, score, bv, game, userId: primary.userId!, partnerId: partner?.userId ?? null });
      }
      return { record: info };
    } else {
      const ids: { matchId?: string } = {};
      const elo = await onProfiles(() => persistVersusMatch(authed, o, bv, replayId, o.ranked, game, ids));
      /* ORPHAN SWEEP — the same one `saveLanRun` does when it loses its race, for the same
       * reason: a `replays` row has no back-reference, so one nothing points at is invisible
       * to `deleteAccount` and to both prunes and is freed only by a season purge.
       * `persistVersusMatch` early-returns WITHOUT calling `saveMatch` for a RANKED room
       * where either alliance has no authed player, and the replay was already written above.
       * A one-sided CUSTOM room (vs a guest, alone, vs bots) does write its match row, so its
       * players can find it in their history and watch it back.
       * ⚠️ The test is `ids.matchId`, NOT `elo.length`: an UNRANKED custom room moves no ELO
       * and returns [], but it DOES write its match row, and deleting that match's replay
       * would take the Watch button off a real custom game. */
      archived.matchId = ids.matchId;
      if (!ids.matchId) {
        await q(`delete from replays where id = $1`, [replayId]);
        archived.replayId = undefined;
      }
      // say which of the two things actually happened — the old line printed "WROTE versus
      // match" on the exact path that writes no match row and then deletes the replay again,
      // which is the one case an operator reading this log is trying to find
      console.log(
        ids.matchId
          ? `[persist] WROTE versus match (ranked=${o.ranked}) — ${elo.length} ratings updated` +
              (elo.length === 0 && o.ranked ? ' (not a two-sided match)' : '')
          : `[persist] NO versus match row (one-sided ranked room) — replay discarded, playtime still credited`,
      );
      return { elo, matchId: ids.matchId };
    }
  } catch (e) {
    // ⚠️ A THROW ANYWHERE AFTER `saveReplay` LEAKS ITS ROW. The replay is written early (the
    // match row references it), so every later failure — `persistVersusMatch`, the record
    // write, a pool timeout — leaves a `replays` row nothing points at, invisible to
    // `deleteAccount` and to both prunes and freed only by a season purge. The one-sided-room
    // sweep above closes the COMMON member of that class (it happens on every guest game, not
    // on an outage); this one is left open deliberately rather than swept here, because a
    // `delete` issued from the handler for a DB that is already failing is as likely to throw
    // as to help, and losing a replay whose match row DID get written would be the worse bug.
    console.error('[persist] FAILED writing to DB:', e);
  }
  return {};
}

/**
 * Announce a record run to everyone online when it is a new No.1 on the game's OVERALL board,
 * strictly (a tie shares the place and is not a new record). Never throws: the run is already
 * written and the player already has their result.
 */
export async function announceWorldRecord(r: {
  recordId: string;
  mode: 'solo' | 'duo';
  score: number;
  bv: number;
  game: GameId;
  userId: string;
  partnerId: string | null;
}): Promise<boolean> {
  try {
    if (!(await isNewWorldRecord({ recordId: r.recordId, mode: r.mode, score: r.score, balanceVersion: r.bv, game: r.game }))) return false;
    const names = await profileNames([r.userId, ...(r.partnerId ? [r.partnerId] : [])]);
    const nameOf = (id: string | null): string | null => {
      const n = id ? names.get(id) : undefined;
      return n ? (n.username ?? n.handle) : null;
    };
    await announce({
      kind: 'record',
      game: r.game,
      userId: r.userId,
      partnerId: r.partnerId,
      name: nameOf(r.userId),
      partner: nameOf(r.partnerId),
      mode: r.mode,
      score: r.score,
    });
    return true;
  } catch (e) {
    console.error('[community] world record check failed:', e);
    return false;
  }
}

/**
 * Charge a cancelled ranked pairing to whoever caused it.
 *
 * Runs OFF the cancel path (the room fires and forgets), so a slow or failing database can
 * never delay tearing the room down or stop the innocent players from requeueing. A failed
 * write means a dodge goes uncharged, which is the right way to fail: the alternative is a
 * player stuck staring at a dead room while a transaction retries.
 *
 * The escalation is counted PER PLAYER over a rolling window, and the count is read fresh
 * for each culprit rather than shared — two people dodging the same match are not each
 * other's repeat offence.
 */
export async function persistDodges(d: DodgeReport): Promise<DodgeVerdict[]> {
  // A COMPETITION CALL that never became a match charges nobody's standing: it is the
  // competition's to decide (a forfeit, or back on the schedule). No verdict goes back to the
  // room either, so nobody reads "nothing was charged to you" about a penalty that never existed.
  if (d.competition) {
    await competitionCallFailed(d.competition, d.culprits);
    return [];
  }
  if (!dbEnabled || !d.culprits.length) return [];
  try {
    const verdicts: DodgeVerdict[] = [];
    // de-duplicate: one player can be named by two rules at once (absent AND unready), and
    // one abandoned match must never be billed twice
    const seen = new Set<string>();
    for (const c of d.culprits) {
      if (seen.has(c.userId)) continue;
      seen.add(c.userId);
      // STANDING, not rating: a dodge says nothing about how well someone drives (see
      // src/dodge.ts). Rating only enters this at the bottom of the standing ladder, and
      // `chargeStanding` is what decides that — not this call site.
      const standing = await chargeStanding(c.userId, 'dodge', {
        game: d.game,
        mode: d.mode,
        roomCode: d.roomCode,
      });
      const count = await recentStandingCount(c.userId, 'dodge', WINDOW_HOURS.dodge);
      verdicts.push({ userId: c.userId, kind: c.kind, standing, count });
    }
    // the INNOCENT get a verdict too, with nothing charged — "this wasn't billed to you" is
    // the difference between a system that reads as fair and one that reads as arbitrary
    for (const userId of d.rosterUserIds) {
      if (seen.has(userId)) continue;
      verdicts.push({ userId, kind: null, standing: null, count: 0 });
    }
    return verdicts;
  } catch (e) {
    console.error('[dodge] FAILED charging standing:', e);
    return [];
  }
}

/**
 * Charge (and credit) what a finished ranked match showed about its players.
 *
 * Fire-and-forget, like the dodge path: standing is bookkeeping ABOUT a match, and a slow
 * write must never hold up the results screen or the room teardown.
 *
 * The CLEAN CREDIT is the other half of the design and is easy to forget — a system that
 * only ever subtracts is one nobody can climb out of, so finishing a match you played is
 * how the debt actually comes off.
 */
export async function persistBehaviour(b: BehaviourReport): Promise<void> {
  if (!dbEnabled) return;
  try {
    for (const o of b.offenders) {
      await chargeStanding(o.userId, o.kind, { game: b.game, mode: b.mode, roomCode: b.roomCode });
    }
    /**
     * A CARD IS A BEHAVIOUR FINDING WITH EVIDENCE ATTACHED, so it is charged like one.
     *
     * The referee in the sim issues it for a rule broken hard enough to be sanctioned —
     * excessive over-possession, or a second offence escalating to red — and it is already in
     * the match record, on the results screen and in the replay. A yellow costs 5 and a RED
     * three times that (15), because it is the second card and it voids the alliance's score.
     */
    for (const c of b.carded ?? []) {
      await chargeStanding(c.userId, 'card', {
        game: b.game,
        mode: b.mode,
        roomCode: b.roomCode,
        severity: c.colour === 'red' ? RED_CARD_MULT : undefined,
      });
    }
    // ...and a carded driver did NOT play it clean, whatever else the participation test
    // said about them: crediting the heal beside the charge would hand part of it straight
    // back on the same match.
    const cardedIds = new Set((b.carded ?? []).map((c) => c.userId));
    await creditCleanMatch(b.cleanUserIds.filter((id) => !cardedIds.has(id)));
  } catch (e) {
    console.error('[standing] FAILED recording match behaviour:', e);
  }
}
