/**
 * THE ONE NAME CLEANER: every name a player types (account, guest, watcher, robot, team) goes through
 * here before it is stored or shown, and its length is measured after.
 *
 * Line breaks, tabs and control characters become a space; characters nobody can see, and the ones that
 * change the direction of the text around them, go. What is left must hold at least one visible
 * character, or the answer is '' and the caller refuses it or falls back.
 *
 * Kept: the joiners an emoji family, Persian and Hindi are spelled with, the emoji variation selector,
 * and a flag spelled in tag characters (England, Scotland, Wales). ⚠️ Not `\p{C}`, which removes those
 * joiners and misses the invisible letters (Hangul filler, blank braille). No lookbehind: this file is
 * in the client, and an older Safari cannot parse one.
 */
const HIDDEN = /\u{1F3F4}[\u{E0061}-\u{E007A}]{4,6}\u{E007F}|(?![\u200c\u200d\ufe0f])[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\p{Cs}]/gu;
const VISIBLE = /[^\p{Default_Ignorable_Code_Point}\p{Z}\p{C}\p{M}]/u;

export function cleanName(raw: string, max = Infinity): string {
  const s = raw
    .replace(/[\p{Cc}\s\u2800]+/gu, ' ')
    .replace(HIDDEN, (m) => (m.length > 2 ? m : ''))
    .trim();
  if (!VISIBLE.test(s)) return '';
  // again after a cut, which can leave half a character or a trailing space
  return s.length > max ? cleanName(s.slice(0, max)) : s;
}
