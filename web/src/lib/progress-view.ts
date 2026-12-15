/**
 * The /progress dashboard's VIEW helpers (CONTRACT §15.15): how the domain grid and
 * list are filtered and sorted, how a topic cell is named, and the one small view
 * preference the page remembers.
 *
 * PURE except for `readViewPrefs` / `writeViewPrefs`, which take the storage as a
 * parameter (defaulting to `localStorage`) and never throw. No DOM, no clock, no
 * catalog import: the page passes in rows it built from its build-time `data-*`
 * facts, so nothing here pulls `catalog.json` (or `@lib/channels`, which imports it)
 * into the client bundle. The metrics themselves (mastery, accuracy, recency) come
 * from `@lib/progress` and `@lib/insights`; this module only arranges them.
 *
 * The one stored value, `ip:ui:v1`, is a VIEW preference (sort, Grid/List, track
 * tab). It is not learner evidence: nothing here reads or writes the answer store,
 * the streak or the study-aid stores. Other pages may keep their own sub-objects in
 * the same key, so a write only replaces `progress` and keeps everything else.
 *
 * Import from "@lib/progress-view".
 */
import type { MasteryLevel, SubtopicMastery } from "./progress";

// --- domain rows: filter + sort ------------------------------------------------

export type SortKey = "order" | "most" | "least" | "recent" | "az";

/** The sort `<select>`'s options, in menu order. */
export const SORT_OPTIONS: readonly { value: SortKey; label: string }[] = [
  { value: "order", label: "Learning order" },
  { value: "most", label: "Most mastered" },
  { value: "least", label: "Least mastered" },
  { value: "recent", label: "Recently active" },
  { value: "az", label: "A–Z" },
];

export type ViewMode = "grid" | "list";

/** The category tab that shows every track. */
export const ALL_TRACKS = "all";

/** One domain as the grid and the list show it. Every count is a real tally. */
export interface DomainRow {
  slug: string;
  title: string;
  /** Track key (`@lib/channels`), or "" when unmapped. */
  track: string;
  trackLabel: string;
  /** Catalog (learning) order, 0-based. The tie-break of every sort. */
  order: number;
  total: number;
  mastered: number;
  familiar: number;
  attempted: number;
  none: number;
  /** Latest answers over the domain's catalog topics. */
  seen: number;
  correct: number;
  /** epoch ms of the domain's most recent answer; 0 when none. */
  last: number;
}

/** Lower-cased, accent-folded, so "resilience" finds "Résilience". */
function fold(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Every whitespace-separated token of `query` must appear in the domain's title or
 * its track label (AND, substring, case- and accent-insensitive). An empty or
 * blank query matches everything.
 */
export function matchesQuery(row: Pick<DomainRow, "title" | "trackLabel">, query: string): boolean {
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const hay = fold(`${row.title} ${row.trackLabel}`);
  return tokens.every((t) => hay.includes(t));
}

/** The rows in `track` (or every track for `ALL_TRACKS`) that match `query`, order kept. */
export function filterDomains<T extends DomainRow>(rows: readonly T[], track: string, query: string): T[] {
  return rows.filter((r) => (track === ALL_TRACKS || r.track === track) && matchesQuery(r, query));
}

/**
 * Compare two rows' progress exactly (cross-multiplied, never on rounded %):
 * mastered share, then familiar share, then attempted share. Negative when `a`
 * shows LESS progress than `b`. A domain with no topics has no share (0).
 */
function progressCompare(a: DomainRow, b: DomainRow): number {
  for (const k of ["mastered", "familiar", "attempted"] as const) {
    const d = a[k] * b.total - b[k] * a.total;
    if (d !== 0) return d;
  }
  return 0;
}

const SORTERS: Record<SortKey, (a: DomainRow, b: DomainRow) => number> = {
  order: (a, b) => a.order - b.order,
  most: (a, b) => progressCompare(b, a) || a.order - b.order,
  least: (a, b) => progressCompare(a, b) || a.order - b.order,
  // A domain never practised (last 0) sorts after every practised one.
  recent: (a, b) => b.last - a.last || a.order - b.order,
  az: (a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }) || a.order - b.order,
};

/** A sorted COPY. An unknown key sorts in learning order. */
export function sortDomains<T extends DomainRow>(rows: readonly T[], sort: SortKey): T[] {
  const by = SORTERS[sort] ?? SORTERS.order;
  return [...rows].sort(by);
}

/** Filter, then sort: exactly what the grid and the list show. */
export function viewDomains<T extends DomainRow>(
  rows: readonly T[],
  opts: { track: string; query: string; sort: SortKey },
): T[] {
  return sortDomains(filterDomains(rows, opts.track, opts.query), opts.sort);
}

/**
 * Per-domain totals from per-topic activity (`@lib/insights` `topicActivity()`
 * values): answers seen, answered correctly, and the latest answer time.
 */
export function activityByDomain(
  topics: Iterable<{ domain: string; seen: number; correct: number; last: number }>,
): Map<string, { seen: number; correct: number; last: number }> {
  const out = new Map<string, { seen: number; correct: number; last: number }>();
  for (const t of topics) {
    const d = out.get(t.domain) ?? { seen: 0, correct: 0, last: 0 };
    d.seen += t.seen;
    d.correct += t.correct;
    if (t.last > d.last) d.last = t.last;
    out.set(t.domain, d);
  }
  return out;
}

// --- numbers -------------------------------------------------------------------

/** Rounded percentage, or null when there is nothing to divide by. */
export function percentOf(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** CSS widths for a mastered / familiar / attempted stacked bar ("0%" with no topics). */
export function segmentWidths(c: {
  mastered: number;
  familiar: number;
  attempted: number;
  total: number;
}): Record<"mastered" | "familiar" | "attempted", string> {
  const w = (n: number) => (c.total > 0 ? `${(n / c.total) * 100}%` : "0%");
  return { mastered: w(c.mastered), familiar: w(c.familiar), attempted: w(c.attempted) };
}

/** The mastery pill's tone from the share of topics mastered. */
export function pillTone(masteredPct: number): "high" | "mid" | "low" {
  if (masteredPct >= 75) return "high";
  if (masteredPct >= 40) return "mid";
  return "low";
}

/**
 * Columns for a domain's heatmap: one cell per topic in a fixed TWO-ROW footprint,
 * so every card's map is the same height whatever its topic count (the prototype's
 * 24-cell bucketing was lossy; this is not).
 */
export function heatColumns(topicCount: number): number {
  return Math.max(1, Math.ceil(Math.max(0, topicCount) / 2));
}

/**
 * The topics with the most due questions, most first, ties in catalog order.
 * `byTopic` is `dueSummary().byTopic`; `order` maps every CATALOG topic key to its
 * position, so a due record for a retired topic is never listed.
 */
export function topDue(
  byTopic: Record<string, number>,
  order: ReadonlyMap<string, number>,
  limit = 3,
): { key: string; count: number }[] {
  return Object.entries(byTopic)
    .filter(([key, n]) => order.has(key) && n > 0)
    .sort((a, b) => b[1] - a[1] || order.get(a[0])! - order.get(b[0])!)
    .slice(0, Math.max(0, limit))
    .map(([key, count]) => ({ key, count }));
}

// --- mastery levels: names and the drawer's filter -----------------------------

/** §13.2 vocabulary: a level from the store, or `No record`. Never "not started". */
export const LEVEL_LABEL: Record<MasteryLevel, string> = {
  mastered: "Mastered",
  familiar: "Familiar",
  attempted: "Attempted",
  none: "No record",
};

export type LevelFilter = "all" | MasteryLevel;

/** The drawer's filter chips, in display order. */
export const LEVEL_FILTERS: readonly LevelFilter[] = ["all", "mastered", "familiar", "attempted", "none"];

const LEVELS: readonly MasteryLevel[] = ["none", "attempted", "familiar", "mastered"];

/** A topic's level: its mastery entry's, or `none` with no answers (or a corrupt entry). */
export function levelOf(m: SubtopicMastery | undefined): MasteryLevel {
  return m && m.seen > 0 && LEVELS.includes(m.level) ? m.level : "none";
}

/** How many items sit at each level, plus `all`. */
export function countByLevel(items: readonly { level: MasteryLevel }[]): Record<LevelFilter, number> {
  const out: Record<LevelFilter, number> = { all: 0, mastered: 0, familiar: 0, attempted: 0, none: 0 };
  for (const it of items) {
    out.all += 1;
    out[it.level] += 1;
  }
  return out;
}

/** The items at one level (`all` keeps every item), order kept. */
export function filterByLevel<T extends { level: MasteryLevel }>(items: readonly T[], f: LevelFilter): T[] {
  return f === "all" ? [...items] : items.filter((it) => it.level === f);
}

/**
 * A topic cell's accessible name: `"<title>: Mastered, 92%"`, or
 * `"<title>: No record"` (no percentage: nothing was answered).
 */
export function cellLabel(title: string, level: MasteryLevel, pct: number): string {
  return level === "none" ? `${title}: ${LEVEL_LABEL.none}` : `${title}: ${LEVEL_LABEL[level]}, ${pct}%`;
}

// --- the remembered view: ip:ui:v1 ------------------------------------------------

export const UI_KEY = "ip:ui:v1";

export interface ProgressViewPrefs {
  sort: SortKey;
  view: ViewMode;
  track: string;
}

export const DEFAULT_VIEW_PREFS: Readonly<ProgressViewPrefs> = { sort: "order", view: "grid", track: ALL_TRACKS };

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function isObj(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

const SORT_KEYS = new Set<string>(SORT_OPTIONS.map((o) => o.value));

/**
 * The `progress` sub-object of a stored `ip:ui:v1` value, coerced: each field that
 * is missing or unknown falls back to its default independently. `tracks` lists
 * the track keys the page offers (a stale key reads as `all`).
 */
export function coerceViewPrefs(raw: unknown, tracks: readonly string[]): ProgressViewPrefs {
  const p = isObj(raw) && isObj(raw.progress) ? raw.progress : {};
  const sort = typeof p.sort === "string" && SORT_KEYS.has(p.sort) ? (p.sort as SortKey) : DEFAULT_VIEW_PREFS.sort;
  const view = p.view === "list" || p.view === "grid" ? p.view : DEFAULT_VIEW_PREFS.view;
  const track =
    typeof p.track === "string" && (p.track === ALL_TRACKS || tracks.includes(p.track))
      ? p.track
      : DEFAULT_VIEW_PREFS.track;
  return { sort, view, track };
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null; // a sandboxed frame can throw on access
  }
}

function readRaw(storage: StorageLike | null): unknown {
  if (!storage) return null;
  try {
    const s = storage.getItem(UI_KEY);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

/** The remembered view, or the defaults. Never throws. */
export function readViewPrefs(
  tracks: readonly string[],
  storage: StorageLike | null = defaultStorage(),
): ProgressViewPrefs {
  return coerceViewPrefs(readRaw(storage), tracks);
}

/**
 * Remember the view. Replaces only `progress` inside `ip:ui:v1` and keeps any
 * other top-level field. Returns whether it was persisted; never throws.
 */
export function writeViewPrefs(p: ProgressViewPrefs, storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  const prev = readRaw(storage);
  const next = { ...(isObj(prev) ? prev : {}), v: 1, progress: { sort: p.sort, view: p.view, track: p.track } };
  try {
    storage.setItem(UI_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
