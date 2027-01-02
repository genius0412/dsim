/**
 * THE LOCAL NAME BLOCKLIST — the matcher, and deliberately NOT the words.
 *
 * ── WHY IT EXISTS ───────────────────────────────────────────────────────────
 * The hosted moderation model (`server/moderation.ts`) classifies by CATEGORY — hate, threats,
 * harassment, sexual content — and it is good at that: measured 2026-09-19 with the production
 * key, it refused every slur and threat it was shown, spaced-out and misspelt ones included. It
 * is not a profanity filter, and it said so with the same key: a bare four-letter obscenity, the
 * slang a teenager would pick for a robot name, and most plain anatomical and sexual words all
 * came back ALLOWED, because a word on its own is neither hateful nor threatening. This sim's
 * public names sit on leaderboards read by school teams, so those words need a second, dumber
 * layer in FRONT of the model: an exact list, matched locally, for free, with no round trip.
 *
 * ── ⚠️ THE LIST IS NOT IN THIS REPOSITORY, AND MUST NEVER BE ────────────────
 * Owner ruling, 2026-09-19: no profanity in the repo, and no published list for somebody to read
 * and route around. The words arrive at RUNTIME, as the `MODERATION_BLOCKLIST` secret; this file
 * is only the machine that reads them. Every check in `scripts/dbtest.ts` runs against a made-up
 * fixture vocabulary for the same reason — do not "improve" a test by pasting a real word in.
 *
 * ── THE LIST'S FORMAT ───────────────────────────────────────────────────────
 * Entries separated by commas and/or newlines; case and surrounding space ignored; `#` starts a
 * comment to the end of the line. Two kinds:
 *
 *   word     a WHOLE-WORD entry. Matches a token of the name, with the common English endings
 *            tolerated (`BLOCK_SUFFIXES`). This is the default because most short obscenities
 *            are also the inside of an innocent word — a place name, a bird, a profession — and
 *            a substring match on them is the classic false positive every such filter ships.
 *   *word    a SUBSTRING entry. Matches anywhere in the name with the separators squeezed out.
 *            Only for a word with no innocent superstring; the star is the author's promise.
 *   -word    an EXCEPTION: a longer innocent word (a given name, a country) that contains a
 *            starred one. It is cut out before the starred entries are looked for, so the rest of
 *            the name is still checked. ⚠️ A server from before 2026-12-24 reads `-word` as an
 *            entry and BLOCKS it: deploy the code first, then set a list that has exceptions.
 *
 * ── WHAT A NAME IS NORMALISED TO BEFORE IT IS COMPARED ──────────────────────
 * Lower case; accents stripped (NFKD); the usual digit-and-symbol substitutions read back as the
 * letters they stand for, but ONLY inside a token that has a letter in it, so a team number is
 * never turned into a word; a STRETCHED name (three or more of one letter in a row) compared
 * with every run squeezed to one, against the entries squeezed the same way (`stretched`); and
 * single letters separated by spaces or punctuation read back together. Each of those
 * is one of the evasions the 2026-09-19 measurement actually saw get through.
 *
 * Added 2026-12-24, after the live names were read against the list: invisible characters are
 * dropped; a word written wholly or partly in Cyrillic or Greek lookalikes is read as Latin; a digit
 * is read in every way people use it (`READINGS`) and also as a separator, because a USERNAME has
 * no other one; a single doubled letter no longer hides a starred entry; and `*` inside a word
 * stands for the letters it covers.
 *
 * DOM-free and Node-free on purpose: `server/moderation.ts` is pulled into the LAN host's browser
 * tab through `server/room.ts`, where there is no list and this is simply never consulted.
 */

/** endings a WHOLE-WORD entry still matches under. Short on purpose: every one added widens every
 * entry, and an ending that turns a blocked word into an innocent one is a false positive for the
 * whole list at once. */
const BLOCK_SUFFIXES = ['', 's', 'es', 'ed', 'er', 'ers', 'ing', 'in', 'y', 'ie', 'z'] as const;

/** the substitutions read back as letters. Digits first, then the symbols people type for them. */
const LEET: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  $: 's',
  '!': 'i',
  '+': 't',
};

/** the same digits read the other ways people use them: 6 and 9 for g, 1 for l */
const READINGS: readonly Readonly<Record<string, string>>[] = [
  LEET,
  { ...LEET, '6': 'g', '9': 'g' },
  { ...LEET, '1': 'l' },
];

/** Cyrillic and Greek letters that LOOK like a Latin one (by shape, not by sound) */
const LOOKALIKES: Readonly<Record<string, string>> = {
  а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', п: 'n', т: 't', у: 'y', х: 'x',
  і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ɡ: 'g', ո: 'n',
  α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x',
};

export interface Blocklist {
  /** whole-word entries */
  words: ReadonlySet<string>;
  /** substring entries (the `*` ones), longest first so the report names the most specific */
  anywhere: readonly string[];
  /** the same two, with every repeated-letter run squeezed to ONE — what a STRETCHED name is
   * compared against (see `squeezed`) */
  wordsSqueezed: ReadonlySet<string>;
  anywhereSqueezed: readonly string[];
  /** the starred entries with no doubled letter of their own: compared against a name with its
   * doubles squeezed, which is safe only for these (see `blocklistHit`) */
  anywhereSingle: readonly string[];
  /** the `-` entries, longest first: cut out before a starred entry is looked for */
  except: readonly string[];
  /** how many entries were read — what the boot log prints INSTEAD of the entries */
  size: number;
}

export const EMPTY_BLOCKLIST: Blocklist = { words: new Set(), anywhere: [], wordsSqueezed: new Set(), anywhereSqueezed: [], anywhereSingle: [], except: [], size: 0 };

const stripAccents = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

/** the name as it LOOKS: no invisible characters (an emoji's joiners and selectors included), and a word whose every letter is Latin or a
 * Latin lookalike read as Latin. A word with any other letter in it is really written in that
 * alphabet and is left alone: reading half of it would invent words nobody typed. */
function asSeen(name: string): string {
  const visible = name.replace(/[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\ufff9-\ufffb]/gu, '');
  return visible
    .split(/(\s+)/)
    .map((w) => {
      const read = [...w].map((ch) => {
        const lat = LOOKALIKES[ch.toLowerCase()];
        return lat === undefined ? ch : ch === ch.toLowerCase() ? lat : lat.toUpperCase();
      });
      return /[^\p{ASCII}]/u.test(stripAccents(read.join('')).replace(/[^\p{L}]/gu, '')) ? w : read.join('');
    })
    .join('');
}

/** letters only, after the substitutions — what an ENTRY is stored as and a token is compared as */
function lettersOf(raw: string, reading: Readonly<Record<string, string>> = LEET): string {
  let out = '';
  for (const ch of stripAccents(raw.toLowerCase())) {
    const c = reading[ch] ?? ch;
    if (c >= 'a' && c <= 'z') out += c;
  }
  return out;
}

/** parse the secret. Anything that does not survive normalisation to at least two letters is
 * dropped rather than kept as an entry that would match half the alphabet. */
export function parseBlocklist(raw: string | undefined | null): Blocklist {
  if (!raw) return EMPTY_BLOCKLIST;
  const words = new Set<string>();
  const anywhere = new Set<string>();
  const except = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const live = line.split('#')[0];
    for (const part of live.split(',')) {
      const entry = part.trim();
      if (!entry) continue;
      const kind = entry[0];
      const w = lettersOf(kind === '*' || kind === '-' ? entry.slice(1) : entry);
      if (w.length < 2) continue;
      (kind === '*' ? anywhere : kind === '-' ? except : words).add(w);
    }
  }
  const size = words.size + anywhere.size;
  if (size === 0) return EMPTY_BLOCKLIST;
  const byLength = (a: string, b: string): number => b.length - a.length;
  return {
    words,
    anywhere: [...anywhere].sort(byLength),
    wordsSqueezed: new Set([...words].map(squeeze)),
    anywhereSqueezed: [...new Set([...anywhere].map(squeeze))].sort(byLength),
    anywhereSingle: [...anywhere].filter((w) => squeeze(w) === w).sort(byLength),
    except: [...except].sort(byLength),
    size,
  };
}

/** every repeated-letter run squeezed to one letter */
const squeeze = (t: string): string => t.replace(/(.)\1+/g, '$1');

/**
 * IS THIS TOKEN STRETCHED — a run of three or more of one letter, which English does not do?
 *
 * A stretched token is compared SQUEEZED against the squeezed entries, because that is the only
 * comparison that survives an entry with a double letter of its own: stretch one vowel of a
 * word spelt with a double consonant and no amount of shortening the vowel brings the consonants
 * back. ⚠️ And ONLY a stretched token is: squeezing everything would make a two-letter word match
 * a three-letter entry that ends in a double, which is a false positive on a very common word.
 */
const stretched = (t: string): boolean => /(.)\1{2,}/.test(t);

/**
 * The tokens a name offers up for a WHOLE-WORD comparison.
 *
 * Split twice — once on everything that is not a letter or digit, once treating the substitution
 * SYMBOLS as part of the word — because `!` and `$` are both punctuation and letters, and only
 * the name's author knows which. A token with no letter in it (a team number) is dropped BEFORE
 * the digits are read back, which is the whole of why "Team 16236" is not five letters.
 * A lower-to-UPPER case change inside a word is a boundary too (measured 2026-09-19: the first
 * real list missed a CamelCase name and nothing else).
 */
function tokensOf(name: string): string[] {
  // a CamelCase join is a word boundary its author typed: "ZorpSquad" is "Zorp" and "Squad". Split
  // BEFORE the case is thrown away, which is the only moment the boundary exists.
  const base = stripAccents(name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());
  const out = new Set<string>();
  for (const splitter of [/[^a-z0-9]+/, /[^a-z0-9@$!+]+/]) {
    const parts = base.split(splitter).filter(Boolean);
    // single characters in a row read back together: "b a d" is "bad"
    const joined: string[] = [];
    let run = '';
    for (const p of parts) {
      if (p.length === 1) {
        run += p;
        continue;
      }
      if (run) joined.push(run);
      run = '';
      joined.push(p);
    }
    if (run) joined.push(run);
    for (const p of joined) {
      if (!/[a-z]/.test(p)) continue; // all digits/symbols: a number, not a word
      for (const reading of READINGS) {
        const w = lettersOf(p, reading);
        if (w.length >= 2) out.add(w);
      }
      // ...and a digit as a SEPARATOR: a username has no other one ("zorp12808", "12808zorp").
      // Three letters at least, so the pieces of an ordinary tag are not read as words.
      if (/\d/.test(p)) for (const run of p.split(/[^a-z]+/)) if (run.length >= 3) out.add(run);
    }
  }
  return [...out];
}

/** a word with `*` typed over some of its letters, against the entries it could be */
function maskedHit(list: Blocklist, name: string): boolean {
  for (const part of name.toLowerCase().split(/[^a-z*]+/)) {
    if (!/[a-z]\*+[a-z]/.test(part) || part.replace(/\*/g, '').length < 2) continue;
    const rx = new RegExp(`^${part.replace(/^\*+|\*+$/g, '').replace(/\*+/g, (m) => `[a-z]{${m.length}}`)}$`);
    for (const w of list.words) if (rx.test(w)) return true;
    for (const w of list.anywhere) if (rx.test(w)) return true;
  }
  return false;
}

/** does `name` hit the list? Pure; the caller decides what a hit means. */
export function blocklistHit(list: Blocklist, raw: string): boolean {
  if (list.size === 0 || !raw) return false;
  // FOUR DIGITS IN A ROW ARE A TEAM NUMBER, wherever they sit: read as letters, the number on the
  // end of a username finished a word its owner never typed (measured on a live account).
  const name = asSeen(raw).replace(/\d{4,}/g, ' ');
  if (maskedHit(list, name)) return true;
  const wordHit = (t: string, words: ReadonlySet<string>): boolean => {
    for (const suffix of BLOCK_SUFFIXES) {
      if (suffix && !t.endsWith(suffix)) continue;
      const stem = suffix ? t.slice(0, t.length - suffix.length) : t;
      if (stem.length >= 2 && words.has(stem)) return true;
    }
    return false;
  };
  if (list.words.size > 0) {
    for (const t of tokensOf(name)) {
      if (wordHit(t, list.words)) return true;
      if (stretched(t) && wordHit(squeeze(t), list.wordsSqueezed)) return true;
    }
  }
  if (list.anywhere.length > 0) {
    // squeezed from the WORD tokens only — a bare number contributes nothing, or "Team 455" reads
    // back as three letters on the end of "team" and a starred entry finds a word nobody typed
    const joined = stripAccents(name.toLowerCase())
      .split(/[^a-z0-9@$!+]+/)
      .filter((p) => /[a-z]/.test(p))
      .join('');
    for (const reading of READINGS) {
      // an exception is cut to a space, so the letters either side of it never join into a word
      let whole = lettersOf(joined, reading);
      for (const w of list.except) whole = whole.replaceAll(w, ' ');
      for (const w of list.anywhere) if (whole.includes(w)) return true;
      const sq = squeeze(whole);
      // ONE DOUBLED LETTER is ordinary English, so only an entry with no double of its own is
      // compared here: squeezing an entry too would turn it into a shorter, commoner word.
      if (sq !== whole) for (const w of list.anywhereSingle) if (sq.includes(w)) return true;
      if (stretched(whole)) for (const w of list.anywhereSqueezed) if (sq.includes(w)) return true;
    }
  }
  return false;
}
