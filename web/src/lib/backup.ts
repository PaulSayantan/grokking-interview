/**
 * Backup and restore of the learner's progress (spec 2026-12-15 §3.5).
 *
 * All progress lives in one browser's `localStorage`, under the `ip:` namespace
 * (`progress.ts`, `reading.ts`, `stores.ts`, the theme, per-pool practice stats).
 * A backup file is the only way to move it or keep it, so this module is built
 * so that the expensive failures cannot happen silently:
 *  - an export always re-imports (`collectBackup` keeps only keys
 *    `validateBackup` accepts);
 *  - an import never writes a key outside `ip:`, a non-string value, a value
 *    that starts like JSON but is damaged, or more than `BACKUP_MAX_BYTES`;
 *  - `applyBackup` either applies the whole backup or rolls storage back to
 *    exactly what it was, so a full disk mid-restore cannot wipe progress.
 *
 * Pure apart from the `Storage` passed in: no global `localStorage`, no DOM, no
 * fetch. `validateBackup` and `parseBackup` never throw; their errors are short
 * sentences meant to be shown to the learner (as text, never as HTML).
 *
 * File shape (v1):
 *   { "app": "grokking-interview", "v": 1, "exportedAt": "<ISO>",
 *     "data": { "ip:answers:v1": "<raw localStorage string>", … } }
 */
import { localDay } from "./progress";

export const BACKUP_APP = "grokking-interview";
export const BACKUP_VERSION = 1;
export const BACKUP_MAX_BYTES = 5_000_000;
/** The only keys a backup may carry. Every key this app writes matches it. */
export const BACKUP_KEY_PATTERN = /^ip:[A-Za-z0-9:._\/-]{1,200}$/;

/**
 * A file larger than this many characters is refused before `JSON.parse`. Raw
 * values are JSON-escaped inside the file, so a legitimate backup of
 * BACKUP_MAX_BYTES can be larger than that on disk; twice the cap (plus room
 * for the envelope) bounds the escaping without parsing a hostile 1 GB file.
 */
const MAX_FILE_CHARS = 2 * BACKUP_MAX_BYTES + 65_536;

export interface Backup {
  app: typeof BACKUP_APP;
  v: 1;
  exportedAt: string /* ISO */;
  data: Record<string, string> /* raw localStorage strings */;
}

export type ValidateResult = { ok: true; backup: Backup; keys: number } | { ok: false; error: string };

// --- internals -----------------------------------------------------------------

/** Every key in `storage` that starts with "ip:", collected before any mutation. */
function ipKeys(storage: Storage): string[] {
  const out: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null && k.startsWith("ip:")) out.push(k);
  }
  return out;
}

function isPlainObject(x: unknown): x is Record<string, unknown> {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}

/** UTF-8 byte length of `s`, stopping early once it passes `cap`. */
function utf8Bytes(s: string, cap: number = Infinity): number {
  let n = 0;
  for (let i = 0; i < s.length && n <= cap; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        n += 4;
        i += 1;
      } else n += 3;
    } else n += 3; // BMP, or a lone surrogate (encoded as U+FFFD)
  }
  return n;
}

/**
 * A value is accepted if it is valid JSON, or a plain string that does not
 * pretend to be JSON (e.g. `ip:theme` = "dark"). A value whose first non-space
 * character is `{`, `[` or `"` must parse: a truncated or hand-mangled JSON
 * value is a damaged file, and restoring it would only be coerced to defaults.
 */
function jsonOrPlain(v: string): boolean {
  const first = v.trimStart()[0];
  if (first !== "{" && first !== "[" && first !== '"') return true;
  try {
    JSON.parse(v);
    return true;
  } catch {
    return false;
  }
}

/** A key quoted for an error message: JSON-escaped and clipped. */
function quoteKey(k: string): string {
  return JSON.stringify(k.length > 60 ? `${k.slice(0, 57)}...` : k);
}

const fail = (error: string): ValidateResult => ({ ok: false, error });

function validate(input: unknown): ValidateResult {
  if (!isPlainObject(input)) return fail("This file is not a progress backup.");
  if (input.app !== BACKUP_APP) return fail("This file is not a Grokking Interview backup.");
  if (input.v !== BACKUP_VERSION) {
    return fail(
      typeof input.v === "number" && input.v > BACKUP_VERSION
        ? `This backup was made by a newer version of the site (format v${input.v}). Reload the site and try again.`
        : "This backup's format version is not supported.",
    );
  }
  const exportedAt = input.exportedAt;
  if (typeof exportedAt !== "string" || !Number.isFinite(Date.parse(exportedAt))) {
    return fail("This backup has no valid export date.");
  }
  const raw = input.data;
  if (!isPlainObject(raw)) return fail("This backup has no progress data.");
  const keys = Object.keys(raw).sort();
  if (keys.length === 0) return fail("This backup contains no saved progress.");

  const data: Record<string, string> = {};
  let bytes = 0;
  for (const k of keys) {
    if (!BACKUP_KEY_PATTERN.test(k)) return fail(`This backup contains a key this site never writes: ${quoteKey(k)}.`);
    const v = raw[k];
    if (typeof v !== "string") return fail(`The value for ${quoteKey(k)} is not text.`);
    bytes += utf8Bytes(k) + utf8Bytes(v, BACKUP_MAX_BYTES);
    if (bytes > BACKUP_MAX_BYTES) return fail(`This backup is larger than ${BACKUP_MAX_BYTES / 1_000_000} MB.`);
    if (!jsonOrPlain(v)) return fail(`The value for ${quoteKey(k)} is damaged (it starts like JSON but does not parse).`);
    data[k] = v;
  }
  return { ok: true, backup: { app: BACKUP_APP, v: BACKUP_VERSION, exportedAt, data }, keys: keys.length };
}

// --- API ---------------------------------------------------------------------------

/**
 * Every localStorage key starting with "ip:" (sorted), raw string values. now
 * injectable for tests.
 *
 * An `ip:` key that `validateBackup` would refuse (it fails
 * `BACKUP_KEY_PATTERN`; this app never writes one) is left out, so an export
 * always re-imports instead of producing a file that is rejected whole. Read
 * only: it never writes or removes anything. An empty storage yields a backup
 * with empty `data`, which `validateBackup` refuses to import (see there).
 */
export function collectBackup(storage: Storage, now: Date = new Date()): Backup {
  const data: Record<string, string> = {};
  for (const k of ipKeys(storage).filter((k) => BACKUP_KEY_PATTERN.test(k)).sort()) {
    const v = storage.getItem(k);
    if (v !== null) data[k] = v;
  }
  return { app: BACKUP_APP, v: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

/**
 * Validates shape, app, version, key pattern /^ip:[A-Za-z0-9:._\/-]{1,200}$/,
 * string values, total size <= BACKUP_MAX_BYTES, and that each value is valid
 * JSON or a plain string. Never throws.
 *
 * - `v` must be the number 1 (a newer version gets its own message).
 * - `exportedAt` must be a string `Date.parse` accepts.
 * - `data` must be a non-empty plain object. An EMPTY backup is refused: it
 *   restores nothing, and in replace mode it would silently wipe progress.
 * - Size is the UTF-8 byte total of every key plus every value.
 * - "Plain string" means a value whose first non-space character is not `{`,
 *   `[` or `"`; one that is must parse as JSON (see `jsonOrPlain`).
 * - Unknown top-level fields are ignored. On success `backup` is a fresh,
 *   normalised copy (keys sorted), never the caller's object.
 */
export function validateBackup(input: unknown): ValidateResult {
  try {
    return validate(input);
  } catch {
    return fail("This file could not be read as a backup.");
  }
}

/**
 * Parse a file's text then validate; never throws. A leading byte-order mark is
 * ignored; a file over ~2x BACKUP_MAX_BYTES is refused without being parsed.
 */
export function parseBackup(text: string): ValidateResult {
  if (typeof text !== "string") return fail("The file is empty, or not valid JSON.");
  if (text.length > MAX_FILE_CHARS) return fail("The file is too large to be a progress backup.");
  if (text.trim() === "") return fail("The file is empty, or not valid JSON.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return fail("The file is not valid JSON.");
  }
  return validateBackup(parsed);
}

/**
 * replace: remove existing ip:* keys first, then write all; merge: write over
 * existing. Returns counts. Never touches non-ip: keys.
 *
 * - `mode` defaults to "replace" (a restore reproduces the backup exactly).
 *   Any other string throws before storage is touched.
 * - `written` is the number of keys written. `removed` is the number of `ip:`
 *   keys that existed before and are GONE after (keys the backup re-writes are
 *   not counted as removed); always 0 for merge.
 * - Only keys matching `BACKUP_KEY_PATTERN` are written, even if `backup` was
 *   built by hand rather than by `validateBackup`, so a non-`ip:` key can never
 *   be written or removed. Pass a validated backup all the same.
 * - All or nothing: every `ip:` value is snapshotted first. If a write throws
 *   (quota exceeded, storage disabled), storage is restored from the snapshot and
 *   an Error is thrown whose message says whether the restore succeeded.
 */
export function applyBackup(
  backup: Backup,
  storage: Storage,
  mode: "replace" | "merge" = "replace",
): { written: number; removed: number } {
  if (mode !== "replace" && mode !== "merge") throw new TypeError(`Unknown backup mode: ${String(mode)}`);
  const entries = Object.entries(backup?.data ?? {}).filter(
    ([k, v]) => BACKUP_KEY_PATTERN.test(k) && typeof v === "string",
  );
  const incoming = new Set(entries.map(([k]) => k));

  const snapshot = new Map<string, string>();
  for (const k of ipKeys(storage)) {
    const v = storage.getItem(k);
    if (v !== null) snapshot.set(k, v);
  }

  let written = 0;
  try {
    if (mode === "replace") for (const k of snapshot.keys()) storage.removeItem(k);
    for (const [k, v] of entries) {
      storage.setItem(k, v);
      written += 1;
    }
  } catch (cause) {
    let restored = true;
    try {
      for (const k of ipKeys(storage)) storage.removeItem(k);
      for (const [k, v] of snapshot) storage.setItem(k, v);
    } catch {
      restored = false;
    }
    throw new Error(
      restored
        ? "Could not restore the backup: browser storage is full or unavailable. Your previous progress was put back."
        : "Could not restore the backup: browser storage is full or unavailable, and your previous progress may be incomplete.",
      { cause },
    );
  }

  const removed = mode === "replace" ? [...snapshot.keys()].filter((k) => !incoming.has(k)).length : 0;
  return { written, removed };
}

/** "grokking-interview-progress-YYYY-MM-DD.json", by the learner's LOCAL calendar day. */
export function backupFilename(now: Date = new Date()): string {
  return `grokking-interview-progress-${localDay(now)}.json`;
}
