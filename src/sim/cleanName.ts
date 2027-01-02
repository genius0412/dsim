/**
 * THE ONE NAME CLEANER: every name a player types (account, guest, watcher, robot, team) goes through
 * here before it is stored or shown, and its length is measured after.
 *
 * Line breaks, tabs and control characters become a space; characters nobody can see, and the ones that
 * change the direction of the text around them, go. What is left must hold at least one visible
 * character, or the answer is '' and the caller refuses it or falls back.
 *
 * Kept, and only where they do something (`KEPT`, in its order): a flag spelled in tag characters
 * (England, Scotland, Wales); a joiner between two emoji, and an emoji's own text or colour selector; a
 * keycap's selector; and a joiner after a letter of a script that is written with them. ⚠️ Not `\p{C}`,
 * which removes those joiners and misses the invisible letters (Hangul filler, blank braille). No
 * lookbehind, and no script newer than Unicode 9: this file is in the client, and an older Safari cannot
 * parse either.
 */
const EMOJI = '(?![0-9#*\\u{1F1E6}-\\u{1F1FF}])\\p{Emoji}';
const JOINED = ['Arabic', 'Syriac', 'Mandaic', 'Nko', 'Adlam', 'Mongolian', 'Phags_Pa', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya',
  'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer', 'Myanmar', 'Balinese', 'Javanese'].map((s) => `\\p{Script_Extensions=${s}}`).join('');
const KEPT = [
  '\\u{1F3F4}[\\u{E0061}-\\u{E007A}]{4,6}\\u{E007F}',
  `${EMOJI}[\\ufe0e\\ufe0f]?\\u200d(?=${EMOJI})`,
  `${EMOJI}[\\ufe0e\\ufe0f]`,
  '[0-9#*][\\ufe0e\\ufe0f](?=\\u20e3)',
  `(?=[\\p{L}\\p{M}])[${JOINED}][\\u200c\\u200d]`,
].join('|');
const HIDDEN = new RegExp(`(${KEPT})|[\\p{Default_Ignorable_Code_Point}\\p{Bidi_Control}\\p{Cs}\\ufff9-\\ufffb]`, 'gu');
const VISIBLE = /[^\p{Default_Ignorable_Code_Point}\p{Z}\p{C}\p{M}]/u;

export function cleanName(raw: string, max = Infinity): string {
  const s = raw
    .replace(/[\p{Cc}\s\u2800]+/gu, ' ')
    .replace(HIDDEN, (_, kept: string | undefined) => kept ?? '')
    .replace(/ {2,}/g, ' ') // (a space each side of a character that went)
    .trim();
  if (!VISIBLE.test(s)) return '';
  // again after a cut, which can leave half a character or a trailing space
  return s.length > max ? cleanName(s.slice(0, max)) : s;
}
