/** Public usernames: lowercase letters + digits only, 4–20 chars. Kept in sync with the
 * client's validator (src/net/api.ts `USERNAME_RE`) and the DB's unique index. Returns the
 * normalized (trimmed, lowercased) value or null if invalid.
 *
 * ONE validator for every way a username gets written: the claim route in `api.ts` and the
 * alpha's adoption of a production username (`usernameAdopt.ts`) both call this.
 *
 * CLAIM-TIME ONLY. `api.ts` has `lookupUsername` for a name that identifies an EXISTING
 * account. */
export const USERNAME_RE = /^[a-z0-9]{4,20}$/;
export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const u = raw.trim().toLowerCase();
  return USERNAME_RE.test(u) ? u : null;
}
