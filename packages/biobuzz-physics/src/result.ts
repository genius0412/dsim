import type { ErrorCode, Result } from './types';

/** An error with a code, thrown inside the package and turned into a `Result` at its edge. */
export class Refusal extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export function failure<T>(e: unknown, fallback: ErrorCode = 'internal'): Result<T> {
  if (e instanceof Refusal) return { ok: false, error: { code: e.code, message: e.message } };
  let message = 'Unknown error.';
  try {
    message = e instanceof Error ? e.message : String(e);
  } catch {
    /* a value that cannot be printed */
  }
  return { ok: false, error: { code: fallback, message } };
}

/**
 * JSON text from a caller's string or object, at most `max` UTF-16 units. An object goes through
 * `JSON.stringify`, so a cycle, a throwing getter or a huge tree is a refusal and not a crash.
 */
export function jsonText(raw: unknown, what: string, max: number): string {
  let text: string | undefined;
  if (typeof raw === 'string') text = raw;
  else if (raw && typeof raw === 'object') {
    try {
      text = JSON.stringify(raw);
    } catch {
      throw new Refusal('bad-input', `The ${what} is not plain JSON.`);
    }
  }
  if (typeof text !== 'string' || text.length === 0) throw new Refusal('bad-input', `The ${what} must be JSON text or an object.`);
  if (text.length > max) throw new Refusal('too-large', `The ${what} is over the ${Math.round(max / 1024)} KB limit.`);
  return text;
}

/** `jsonText`, parsed: a fresh plain object that shares nothing with the caller's */
export function jsonObject(raw: unknown, what: string, max: number): Record<string, unknown> {
  let v: unknown;
  try {
    v = JSON.parse(jsonText(raw, what, max));
  } catch (e) {
    if (e instanceof Refusal) throw e;
    throw new Refusal('bad-input', `The ${what} is not valid JSON.`);
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Refusal('bad-input', `The ${what} is not an object.`);
  return v as Record<string, unknown>;
}
