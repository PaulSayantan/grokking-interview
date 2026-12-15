/**
 * /catalog's filter state (CONTRACT.md §15.14). Pure: no DOM, no storage, no clock.
 *
 *  - THE URL. The command bar's four controls live in the query string,
 *    `?q=&status=&track=&view=`, so a filtered view can be shared and survives a
 *    reload. `parseFilters` reads it field by field and falls back to the default
 *    for any unknown value (a junk link never empties the page); `serializeFilters`
 *    writes only what differs from the defaults, so the clean URL stays `/catalog`.
 *  - THE STATUS. `domainStatus` turns a domain's level counts (`@lib/insights`'
 *    `domainBreakdown`) into one of three states. `no-record` means the store in
 *    THIS browser holds nothing for the domain; it is never called "not started",
 *    because the learner may have practised on another device (§13.2).
 *  - THE SEARCH. `searchDomain` matches a query against a domain's title, blurb,
 *    group labels and topic titles: every term must appear somewhere in the domain,
 *    and a topic is listed when every term appears in its title. Text is folded
 *    (lowercase, no accents, punctuation as spaces) and the longer query words are
 *    lightly stemmed, so "cache" finds "Caching" and "queues" finds "Queue".
 *
 * Import from "@lib/catalog-filters".
 */

export const STATUSES = ["all", "in-progress", "no-record", "mastered"] as const;
export type CatalogStatus = (typeof STATUSES)[number];
/** A domain's own state: the three non-`all` statuses. */
export type DomainStatus = Exclude<CatalogStatus, "all">;

export const VIEWS = ["grouped", "flat"] as const;
export type CatalogView = (typeof VIEWS)[number];

export interface CatalogFilters {
  /** The search box, normalised (trimmed, single-spaced, at most MAX_QUERY chars). */
  q: string;
  status: CatalogStatus;
  /** `all`, or one `@lib/channels` track key. */
  track: string;
  view: CatalogView;
}

export const DEFAULT_FILTERS: Readonly<CatalogFilters> = Object.freeze({
  q: "",
  status: "all",
  track: "all",
  view: "grouped",
});

/** The longest query kept (from the URL or the box). */
export const MAX_QUERY = 80;

/** Trim, collapse runs of whitespace, cap the length. */
export function normalizeQuery(q: string): string {
  return q.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY).trim();
}

const oneOf = <T extends string>(list: readonly T[], v: string | null, fallback: T): T =>
  v !== null && (list as readonly string[]).includes(v) ? (v as T) : fallback;

/** The filters in a query string (`?a=b`, `a=b` or URLSearchParams); unknown values fall back. */
export function parseFilters(
  search: string | URLSearchParams,
  trackKeys: readonly string[],
): CatalogFilters {
  const p = typeof search === "string" ? new URLSearchParams(search) : search;
  return {
    q: normalizeQuery(p.get("q") ?? ""),
    status: oneOf(STATUSES, p.get("status"), DEFAULT_FILTERS.status),
    track: oneOf(["all", ...trackKeys], p.get("track"), DEFAULT_FILTERS.track),
    view: oneOf(VIEWS, p.get("view"), DEFAULT_FILTERS.view),
  };
}

/** `?q=…&status=…&track=…&view=…` with only the non-default fields, or "" for none. */
export function serializeFilters(f: CatalogFilters): string {
  const p = new URLSearchParams();
  const q = normalizeQuery(f.q);
  if (q) p.set("q", q);
  if (f.status !== DEFAULT_FILTERS.status) p.set("status", f.status);
  if (f.track !== DEFAULT_FILTERS.track) p.set("track", f.track);
  if (f.view !== DEFAULT_FILTERS.view) p.set("view", f.view);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function sameFilters(a: CatalogFilters, b: CatalogFilters): boolean {
  return a.q === b.q && a.status === b.status && a.track === b.track && a.view === b.view;
}

// --- status ---------------------------------------------------------------

/** The level counts `@lib/insights`' `domainBreakdown` returns. */
export interface LevelCounts {
  mastered: number;
  familiar: number;
  attempted: number;
  total: number;
}

/** `mastered` when every topic is, `in-progress` when any is touched, else `no-record`. */
export function domainStatus(b: LevelCounts): DomainStatus {
  const touched = b.mastered + b.familiar + b.attempted;
  if (b.total > 0 && b.mastered === b.total) return "mastered";
  return touched > 0 ? "in-progress" : "no-record";
}

export function statusMatches(filter: CatalogStatus, status: DomainStatus): boolean {
  return filter === "all" || filter === status;
}

// --- search ---------------------------------------------------------------

/** Lowercase, accents stripped, every run of non-alphanumerics a single space. */
export function foldText(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Suffixes stripped from query words of 5+ letters, longest first; a stem keeps 4+. */
const SUFFIXES = ["ing", "es", "ed", "s", "e"];

function stem(term: string): string {
  if (term.length < 5) return term;
  for (const suf of SUFFIXES) {
    if (term.endsWith(suf) && term.length - suf.length >= 4) return term.slice(0, -suf.length);
  }
  return term;
}

/** The folded, lightly stemmed words of a query (substring-matched against folded text). */
export function queryTerms(q: string): string[] {
  const f = foldText(q);
  return f ? f.split(" ").map(stem) : [];
}

/** What one domain offers the search: its words, and its topic titles in learning order. */
export interface SearchDoc {
  title: string;
  blurb: string;
  groups: string[];
  topics: string[];
}

export interface SearchResult {
  /** Every term appears somewhere in the domain (always true for an empty query). */
  hit: boolean;
  /** Indices into `doc.topics` whose title holds every term, in order. */
  topics: number[];
}

export function searchDomain(doc: SearchDoc, q: string): SearchResult {
  const terms = queryTerms(q);
  if (!terms.length) return { hit: true, topics: [] };
  const topics = doc.topics.map(foldText);
  const all = [foldText(doc.title), foldText(doc.blurb), ...doc.groups.map(foldText), ...topics].join(" ");
  if (!terms.every((t) => all.includes(t))) return { hit: false, topics: [] };
  const matched: number[] = [];
  topics.forEach((t, i) => {
    if (terms.every((term) => t.includes(term))) matched.push(i);
  });
  return { hit: true, topics: matched };
}
