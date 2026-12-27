import { envVar } from './runtimeEnv';
import { normalizeUsername } from './usernameRules';

/**
 * THE ALPHA ADOPTS THE USERNAME ITS ACCOUNT ALREADY HOLDS ON PRODUCTION.
 *
 * Sign-in is one shared auth project, so a person has the same user id on both sites, but the
 * username lives in each site's own database. The alpha's database is a branch of production's
 * from 2026-08-10, so anyone who chose a username on production since then has none here, and
 * on a closed alpha site they cannot reach the screen that sets one.
 *
 * ALPHA ONLY. On any other channel the adopter returns before it does anything: no request,
 * no write. Production must never call itself.
 *
 * This is not an admin route and it does not contradict "no admin route sets a username": it
 * carries the person's OWN choice, made by the same account, from one database to the other,
 * and only into a profile that has none. Nothing else is copied (not the display name, role,
 * standing, suspension, ratings or settings).
 *
 * Fire-and-forget by contract: the caller does not await it, and it never throws.
 */

/** the production game server's public API. Overridable with `PROD_API_BASE`, never required. */
export const PROD_API_DEFAULT = 'https://dohun-sim-decode.fly.dev';
export const ADOPT_MEMO_MS = 10 * 60_000;
export const ADOPT_MEMO_MAX = 5000;
export const ADOPT_TIMEOUT_MS = 2000;

export type AdoptResult = 'adopted' | 'unchanged' | 'taken';

export interface AdoptDeps {
  /** this server's channel (`SERVER_CHANNEL`); only 'alpha' does anything */
  channel: string;
  /** production's API origin, no trailing slash */
  base: string;
  fetchFn: typeof fetch;
  now: () => number;
  /** this profile's own username: null when it has none, undefined when there is no row */
  ownUsername: (userId: string) => Promise<string | null | undefined>;
  /** the content check a user-chosen username also passes */
  allowed: (username: string) => Promise<boolean>;
  /** set it only where it is still null; 'taken' on a unique violation */
  adopt: (userId: string, username: string) => Promise<AdoptResult>;
}

export function prodApiBase(raw: string | undefined = envVar('PROD_API_BASE')): string {
  const v = (raw ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\//.test(v) ? v : PROD_API_DEFAULT;
}

/** the answer, or null for anything that is not a well-formed 200 for this user id */
export async function fetchProdUsername(
  base: string,
  userId: string,
  fetchFn: typeof fetch,
  timeoutMs = ADOPT_TIMEOUT_MS,
): Promise<string | null> {
  const res = await fetchFn(`${base}/api/user/${encodeURIComponent(userId)}`, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: 'application/json' },
  });
  if (res.status !== 200) return null;
  const body = (await res.json()) as { userId?: unknown; username?: unknown } | null;
  if (!body || typeof body !== 'object' || body.userId !== userId) return null;
  return normalizeUsername(body.username);
}

/** one attempt per user id per 10 minutes per process, capped in size */
export class AttemptMemo {
  private seen = new Map<string, number>();
  constructor(
    private readonly ttlMs = ADOPT_MEMO_MS,
    private readonly max = ADOPT_MEMO_MAX,
  ) {}
  /** true when this id may be tried now (and records the attempt) */
  take(id: string, now: number): boolean {
    const at = this.seen.get(id);
    if (at !== undefined && now - at < this.ttlMs) return false;
    if (this.seen.size >= this.max) {
      for (const [k, t] of this.seen) if (now - t >= this.ttlMs) this.seen.delete(k);
      while (this.seen.size >= this.max) this.seen.delete(this.seen.keys().next().value as string);
    }
    this.seen.delete(id);
    this.seen.set(id, now);
    return true;
  }
}

export function makeAdopter(deps: AdoptDeps): (userId: string) => Promise<AdoptResult | 'skipped'> {
  const memo = new AttemptMemo();
  return async (userId) => {
    if (deps.channel !== 'alpha') return 'skipped';
    try {
      if (!userId || !memo.take(userId, deps.now())) return 'skipped';
      if ((await deps.ownUsername(userId)) !== null) return 'skipped'; // a row with one, or no row
      const name = await fetchProdUsername(deps.base, userId, deps.fetchFn);
      if (!name || !(await deps.allowed(name))) return 'skipped';
      return await deps.adopt(userId, name);
    } catch {
      return 'skipped';
    }
  };
}
