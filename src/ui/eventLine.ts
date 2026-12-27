/**
 * HOW LONG AN EVENT LINE STAYS UP (`.eventlog-line`, the toasts in `HudSnapshot.toasts`).
 *
 * Every line had 2 s and a half-second fade, whatever it said. "AUTO" is read in that; "MAJOR FOUL - RED +20
 * (G402 taking a SCORING ELEMENT from the opponent’s half in AUTO)" is fifteen words, and it is the only
 * place a driver is told what the 20 points were for. A new player on a phone got the foul, looked up
 * from the robot, and the line was gone.
 *
 * So a line stays for as long as it takes to read: three words a second, the tutorial's own figure
 * (`coachS`), and never less than it had. Then the same fade.
 *
 * LINES TAKE TURNS (`eventLineUntil`). Two written together take the sum of their times to read, so one
 * written while another is up gets a turn of its own after it. On a phone that is also when it is first
 * seen: a line with no room in the strip is not shown until the ones before it have gone (phone.css).
 * So they also LEAVE IN THE ORDER THEY WERE WRITTEN: one taken away before the line ahead of it could go
 * while it was still waiting, and nobody saw it.
 *
 * ONE NUMBER, TWO READERS, which is why it is here and DOM-free: `GameController` drops the toast at its
 * `until`, and `GameView` hands the stylesheet the same line's time before the fade as `--log-read`, the
 * delay before `log-out` starts. Two numbers would let the fade start after the line was removed.
 */

/** how fast a line is read */
export const READ_WORDS_PER_S = 3;
/** what every line had, and the short ones still have */
export const EVENT_LINE_MIN_MS = 2000;
/** the fade at the end: `log-out` in `styles.css`, which the TUTORIAL lane holds to this */
export const EVENT_LINE_FADE_MS = 500;

/** the words somebody reads: the dash in "MAJOR FOUL - RED" is not one */
export const eventLineWords = (text: string): number => text.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;

/** ms a line stands at full strength, before it starts to fade */
export const eventLineReadMs = (text: string): number =>
  Math.max(EVENT_LINE_MIN_MS, Math.ceil((eventLineWords(text) * 1000) / READ_WORDS_PER_S));

/** ms from the event to the line being taken away */
export const eventLineLifeMs = (text: string): number => eventLineReadMs(text) + EVENT_LINE_FADE_MS;

/** the turn of a line that waited for the one before it: its words, and a second at least */
export const EVENT_LINE_TURN_MS = 1000;
/** ...and the longest it waits for that turn. With a foul a second (a rough 2v2 writes 160 lines) the turns
 *  would otherwise run a minute behind the match, and the last lines stay up long after it went quiet */
export const EVENT_LINE_WAIT_MS = 6000;

/** ...but a line whose wait was cut short still follows the line ahead of it, by a turn's least, until it is
 *  this old. One limit for every line whatever its length, so the order holds past it too: four lines in a
 *  second on a 568 phone lost the fourth unseen, and a lesson's 140px lane the third and the fourth */
export const EVENT_LINE_LAST_MS = 12000;

/**
 * WHEN A LINE WRITTEN AT `at` IS TAKEN AWAY, the fade included. `before` is when the line before it is
 * (0 or the past: there is none up). Its own life from when it was written, or its turn after that line,
 * and never before that line has gone.
 */
export const eventLineUntil = (text: string, at: number, before = 0): number =>
  Math.max(
    at + eventLineLifeMs(text),
    Math.min(before, at + EVENT_LINE_WAIT_MS) + Math.max(EVENT_LINE_TURN_MS, Math.ceil((eventLineWords(text) * 1000) / READ_WORDS_PER_S)) + EVENT_LINE_FADE_MS,
    Math.min(before + EVENT_LINE_TURN_MS + EVENT_LINE_FADE_MS, Math.max(before, at + EVENT_LINE_LAST_MS)),
  );
