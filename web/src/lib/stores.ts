/**
 * localStorage stores for the Command learner tools: reading prefs, per-section
 * confidence, saved sections, notes, flashcard self-grades and the focus timer.
 *
 * DELIBERATELY SEPARATE FROM `progress.ts`, for the same reason `reading.ts` is.
 * A confidence rating or a flashcard "Got it" is the learner's opinion, not
 * retrieval, so nothing here may feed `computeMastery()`, `nextSchedule()` or
 * `registerPractice()`. This module does not import `progress.ts`, and
 * `stores.test.ts` asserts that.
 *
 * Storage follows the `reading.ts` / `progress.ts` conventions: the `ip:`
 * namespace, a version in the key, JSON values, every accessor SSR-safe (no-op or
 * fallback without `localStorage`) and none ever throws. Whatever is in storage
 * is coerced into a valid shape on read, so corrupt or hand-edited values fall
 * back to defaults instead of wedging a tool.
 *
 *   ip:prefs:v1       { v: 1, textSize: "s"|"m"|"l", zen, routeCollapsed }
 *                     `textSize` is LEGACY: the text size lives in the reader
 *                     store (`ip:reader:v1`, reader.ts), which migrates it once.
 *                     It is still read and coerced here (old values and old
 *                     tabs keep working) but the site no longer writes it.
 *   ip:confidence:v1  { v: 1, t: { "<domain>/<slug>": { ts, d: { [sectionId]: "ready"|"shaky"|"review" } } } }
 *   ip:saved:v1       { v: 1, t: { "<domain>/<slug>": { ts, d: [sectionId, …] } } }
 *   ip:notes:v1       { v: 1, t: { "<domain>/<slug>": { ts, d: "<text>" } } }
 *   ip:flash:v1       { v: 1, q: { [questionId]: { ok, again, last } } }
 *   ip:timer:v1       { v: 1, preset: 45|25, endsAt?, pausedLeft? }
 *
 * The three topic-keyed stores are pruned to the `MAX_TRACKED_TOPICS` most
 * recently touched topics (by `ts`) on every write, exactly like `ip:read:v1`.
 * Emptying a topic (last rating cleared, last star removed, note set to "")
 * deletes its record.
 */
import { MAX_TRACKED_TOPICS } from "./reading";

export type TextSize = "s" | "m" | "l";
export interface Prefs {
  v: 1;
  textSize: TextSize;
  zen: boolean;
  routeCollapsed: boolean;
}
export const PREFS_KEY = "ip:prefs:v1";

export type Confidence = "ready" | "shaky" | "review";
export const CONFIDENCE_KEY = "ip:confidence:v1";

export const SAVED_KEY = "ip:saved:v1";

export const NOTES_KEY = "ip:notes:v1";
export const NOTES_MAX = 20_000;

export const FLASH_KEY = "ip:flash:v1";

export const TIMER_KEY = "ip:timer:v1";
export interface TimerState {
  v: 1;
  preset: 45 | 25;
  /** epoch ms the running timer reaches 0. Present → running. */
  endsAt?: number;
  /** ms left when paused. Present (and no endsAt) → paused. */
  pausedLeft?: number;
}

// --- low-level storage (SSR-safe, never throws) -----------------------------

function canStore(): boolean {
  return typeof window !== "undefined" && !!window.localStorage;
}

function readJSON(key: string): unknown {
  if (!canStore()) return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** true when the value was actually persisted. */
function writeJSON(key: string, value: unknown): boolean {
  if (!canStore()) return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    /* storage full / unavailable — non-fatal, the tool just forgets */
    return false;
  }
}

function isObj(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

function isFiniteNum(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x);
}

// --- topic-keyed stores (confidence, saved, notes) --------------------------

interface TopicStore<T> {
  v: 1;
  t: Record<string, { ts: number; d: T }>;
}

/** Coerce a stored payload into T, or `null` to drop the topic record. */
type Coerce<T> = (raw: unknown) => T | null;

function readTopics<T>(key: string, coerce: Coerce<T>): TopicStore<T> {
  const out: TopicStore<T> = { v: 1, t: {} };
  const raw = readJSON(key);
  if (!isObj(raw) || !isObj(raw.t)) return out;
  for (const k of Object.keys(raw.t)) {
    const rec = raw.t[k];
    if (!isObj(rec)) continue;
    const d = coerce(rec.d);
    if (d === null) continue;
    out.t[k] = { ts: isFiniteNum(rec.ts) ? rec.ts : 0, d };
  }
  return out;
}

/** Keep only the `max` most-recently-touched topics. */
function pruneTopics<T>(store: TopicStore<T>, max = MAX_TRACKED_TOPICS): TopicStore<T> {
  const keys = Object.keys(store.t);
  if (keys.length <= max) return store;
  keys.sort((a, b) => store.t[b].ts - store.t[a].ts);
  const kept: TopicStore<T>["t"] = {};
  for (const k of keys.slice(0, max)) kept[k] = store.t[k];
  return { ...store, t: kept };
}

/**
 * Read-modify-write one topic's payload. `update` returns the new payload, or
 * `null` to delete the record. Touching a topic refreshes its `ts`, which is what
 * makes the prune LRU-correct. Returns whether the write was persisted.
 */
function updateTopic<T>(
  key: string,
  coerce: Coerce<T>,
  topicKey: string,
  update: (prev: T | undefined) => T | null,
): boolean {
  const store = readTopics(key, coerce);
  const next = update(store.t[topicKey]?.d);
  if (next === null) delete store.t[topicKey];
  else store.t[topicKey] = { ts: Date.now(), d: next };
  return writeJSON(key, pruneTopics(store));
}

// --- prefs -----------------------------------------------------------------

function isTextSize(x: unknown): x is TextSize {
  return x === "s" || x === "m" || x === "l";
}

function defaultPrefs(): Prefs {
  return { v: 1, textSize: "m", zen: false, routeCollapsed: false };
}

export function readPrefs(): Prefs {
  const out = defaultPrefs();
  const raw = readJSON(PREFS_KEY);
  if (!isObj(raw)) return out;
  if (isTextSize(raw.textSize)) out.textSize = raw.textSize;
  if (typeof raw.zen === "boolean") out.zen = raw.zen;
  if (typeof raw.routeCollapsed === "boolean") out.routeCollapsed = raw.routeCollapsed;
  return out;
}

/** Merge a partial into the stored prefs; invalid fields are ignored. Returns the result. */
export function writePrefs(p: Partial<Omit<Prefs, "v">>): Prefs {
  const next = readPrefs();
  if (isTextSize(p.textSize)) next.textSize = p.textSize;
  if (typeof p.zen === "boolean") next.zen = p.zen;
  if (typeof p.routeCollapsed === "boolean") next.routeCollapsed = p.routeCollapsed;
  writeJSON(PREFS_KEY, next);
  return next;
}

// --- confidence ------------------------------------------------------------

function isConfidence(x: unknown): x is Confidence {
  return x === "ready" || x === "shaky" || x === "review";
}

const coerceConfidence: Coerce<Record<string, Confidence>> = (raw) => {
  if (!isObj(raw)) return null;
  const out: Record<string, Confidence> = {};
  for (const k of Object.keys(raw)) {
    const c = raw[k];
    if (isConfidence(c)) out[k] = c;
  }
  return Object.keys(out).length ? out : null;
};

export function readConfidence(topicKey: string): Record<string, Confidence> {
  const rec = readTopics(CONFIDENCE_KEY, coerceConfidence).t[topicKey];
  return rec ? { ...rec.d } : {};
}

/** Rate one section; `null` clears the rating. */
export function setConfidence(topicKey: string, sectionId: string, c: Confidence | null): void {
  if (c !== null && !isConfidence(c)) return;
  updateTopic(CONFIDENCE_KEY, coerceConfidence, topicKey, (prev) => {
    const next = { ...(prev ?? {}) };
    if (c === null) delete next[sectionId];
    else next[sectionId] = c;
    return Object.keys(next).length ? next : null;
  });
}

/** Sections rated "ready" for one topic. */
export function readyCount(topicKey: string): number {
  return Object.values(readConfidence(topicKey)).filter((c) => c === "ready").length;
}

// --- saved -----------------------------------------------------------------

const coerceSaved: Coerce<string[]> = (raw) => {
  if (!Array.isArray(raw)) return null;
  const ids = [...new Set(raw.filter((x): x is string => typeof x === "string"))];
  return ids.length ? ids : null;
};

export function readSaved(topicKey: string): string[] {
  const rec = readTopics(SAVED_KEY, coerceSaved).t[topicKey];
  return rec ? [...rec.d] : [];
}

/** Star or unstar one section. Returns the state actually stored afterwards. */
export function toggleSaved(topicKey: string, sectionId: string): boolean {
  const was = readSaved(topicKey).includes(sectionId);
  const ok = updateTopic(SAVED_KEY, coerceSaved, topicKey, (prev) => {
    const ids = prev ?? [];
    const next = was ? ids.filter((id) => id !== sectionId) : [...ids, sectionId];
    return next.length ? next : null;
  });
  // If nothing was persisted (no storage, quota), the honest state is unchanged.
  return ok ? !was : was;
}

// --- notes -----------------------------------------------------------------

const coerceNote: Coerce<string> = (raw) =>
  typeof raw === "string" && raw !== "" ? raw.slice(0, NOTES_MAX) : null;

export function readNote(topicKey: string): string {
  return readTopics(NOTES_KEY, coerceNote).t[topicKey]?.d ?? "";
}

/** Save a topic's note, truncated to NOTES_MAX. `""` deletes it. */
export function writeNote(topicKey: string, text: string): void {
  const next = typeof text === "string" ? text.slice(0, NOTES_MAX) : "";
  updateTopic(NOTES_KEY, coerceNote, topicKey, () => (next === "" ? null : next));
}

// --- enumerating the topic-keyed stores ------------------------------------

/** A topic-keyed store, by the name a caller uses for it. */
export type TopicStoreName = "confidence" | "saved" | "notes";

/** One topic a topic-keyed store holds: its `<domain>/<slug>` key and when it was touched. */
export interface StoredTopic {
  key: string;
  /** epoch ms of the record's last write; 0 when the stored `ts` is missing or corrupt. */
  ts: number;
}

/**
 * The topics one of the three topic-keyed stores holds, most recently touched
 * first (ties keep the stored order). Only records whose payload survives the
 * store's own coercion are listed, so every key here reads back non-empty through
 * `readConfidence` / `readSaved` / `readNote`. The caller reads each payload
 * through those accessors; this only enumerates. Never throws; `[]` without
 * storage.
 */
export function listTopics(store: TopicStoreName): StoredTopic[] {
  const t =
    store === "confidence"
      ? readTopics(CONFIDENCE_KEY, coerceConfidence).t
      : store === "saved"
        ? readTopics(SAVED_KEY, coerceSaved).t
        : readTopics(NOTES_KEY, coerceNote).t;
  return Object.keys(t)
    .map((key) => ({ key, ts: t[key].ts }))
    .sort((a, b) => b.ts - a.ts);
}

// --- flashcards ------------------------------------------------------------

type FlashRecord = { ok: number; again: number; last: number };

function count(x: unknown): number {
  return isFiniteNum(x) && x > 0 ? Math.floor(x) : 0;
}

export function readFlash(): Record<string, FlashRecord> {
  const out: Record<string, FlashRecord> = {};
  const raw = readJSON(FLASH_KEY);
  if (!isObj(raw) || !isObj(raw.q)) return out;
  for (const id of Object.keys(raw.q)) {
    const r = raw.q[id];
    if (!isObj(r)) continue;
    out[id] = { ok: count(r.ok), again: count(r.again), last: isFiniteNum(r.last) ? r.last : 0 };
  }
  return out;
}

/** One self-graded flashcard: "Got it" (`ok`) or "Again". */
export function recordFlash(questionId: string, ok: boolean, now: number = Date.now()): void {
  if (!canStore()) return;
  const q = readFlash();
  const prev = q[questionId] ?? { ok: 0, again: 0, last: 0 };
  q[questionId] = {
    ok: prev.ok + (ok ? 1 : 0),
    again: prev.again + (ok ? 0 : 1),
    last: now,
  };
  writeJSON(FLASH_KEY, { v: 1, q });
}

// --- timer -----------------------------------------------------------------

/** Coerce anything into a valid state. Running (`endsAt`) wins over paused. */
function normalizeTimer(raw: unknown): TimerState {
  const out: TimerState = { v: 1, preset: 45 };
  if (!isObj(raw)) return out;
  if (raw.preset === 25) out.preset = 25;
  if (isFiniteNum(raw.endsAt)) out.endsAt = raw.endsAt;
  else if (isFiniteNum(raw.pausedLeft) && raw.pausedLeft >= 0) out.pausedLeft = raw.pausedLeft;
  return out;
}

export function readTimer(): TimerState {
  return normalizeTimer(readJSON(TIMER_KEY));
}

export function writeTimer(s: TimerState): void {
  writeJSON(TIMER_KEY, normalizeTimer(s));
}

/** ms left (≥ 0): running → endsAt − now; paused → pausedLeft; idle → preset minutes. */
export function timerRemaining(s: TimerState, now: number): number {
  if (isFiniteNum(s.endsAt)) return Math.max(0, s.endsAt - now);
  if (isFiniteNum(s.pausedLeft)) return Math.max(0, s.pausedLeft);
  return (s.preset === 25 ? 25 : 45) * 60_000;
}
