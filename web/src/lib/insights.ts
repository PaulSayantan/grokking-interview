/**
 * The honest metrics behind /catalog and /progress (spec 2026-12-15 §2).
 *
 * PURE. Data in, data out: no `localStorage`, no `fetch`, no DOM and no clock.
 * Anything time-dependent takes `now` as a parameter. Callers read the inputs
 * themselves (`readAnswers()`, `computeMastery()`, `catalog`) and pass them in,
 * so every number on the page is reproducible in a test.
 *
 * The honesty rules (CONTRACT §13.2, §15), as they apply here:
 *  - Every figure derives from the latest answer per question (`ip:answers:v1`),
 *    mastery from `computeMastery()`, the catalog, and `now`. Nothing is invented,
 *    extrapolated or smoothed.
 *  - Answer records keep only the LAST answer time, so nothing here pretends to
 *    know history it cannot see: there is no "velocity", no week-over-week delta
 *    and no per-day streak calendar.
 *  - "Catalog topics" means the subtopics of AUTHORED domains. A record whose
 *    `<domain>/<topic_slug>` is not one of them (a retired or renamed topic, a
 *    hand-edited key) never inflates coverage, recency, Up next or the weakest
 *    domain. The three functions that take no catalog (`practisedWithin`,
 *    `overallAccuracy`, `dueSummary`) count every well-formed record, exactly as
 *    the existing `dueIds()` review pool does, so a "due" count always matches
 *    the pool the learner is sent to.
 *  - A malformed record (null, or without string `domain` / `topic_slug`) is
 *    skipped, never thrown on. Only `correct === true` counts as correct.
 */
import { srsOf } from "./progress";
import type { AnswerMap, AnswerRecord, MasteryLevel, SubtopicMastery } from "./progress";
import type { Catalog, CatalogDomain } from "./types";

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;

/** Default answers a domain needs before it can be called the weakest. */
export const WEAK_DOMAIN_MIN_SEEN = 10;
/** Answers a topic needs before it can be named as a domain's weakest topic. */
export const WEAK_TOPIC_MIN_SEEN = 3;

// --- shared internals --------------------------------------------------------

const LEVELS: readonly MasteryLevel[] = ["none", "attempted", "familiar", "mastered"];

function levelOf(mastery: Record<string, SubtopicMastery>, key: string): MasteryLevel {
  const level = mastery?.[key]?.level;
  return level && LEVELS.includes(level) ? level : "none";
}

function percent(correct: number, seen: number): number {
  return seen > 0 ? Math.round((correct / seen) * 100) : 0;
}

function isRecord(r: unknown): r is AnswerRecord {
  if (!r || typeof r !== "object") return false;
  const o = r as Record<string, unknown>;
  return typeof o.domain === "string" && typeof o.topic_slug === "string";
}

/** Well-formed records only; a non-object map reads as empty. */
function records(answers: AnswerMap): AnswerRecord[] {
  if (!answers || typeof answers !== "object") return [];
  return Object.values(answers).filter(isRecord);
}

/** The record's answer time, or null when it has no usable one. */
function tsOf(r: AnswerRecord): number | null {
  return typeof r.ts === "number" && Number.isFinite(r.ts) ? r.ts : null;
}

function authoredDomains(catalog: Catalog): CatalogDomain[] {
  return Array.isArray(catalog?.domains) ? catalog.domains.filter((d) => d && d.authored) : [];
}

interface IndexedTopic {
  domain: CatalogDomain;
  slug: string;
  title: string;
  /** Global catalog position: authored domains in order, then learning order. */
  order: number;
}

/** Every catalog topic keyed "<domain>/<slug>", in catalog learning order. */
function topicIndex(catalog: Catalog): Map<string, IndexedTopic> {
  const idx = new Map<string, IndexedTopic>();
  let order = 0;
  for (const d of authoredDomains(catalog)) {
    for (const t of learningOrder(d)) {
      const key = `${d.slug}/${t.slug}`;
      if (!idx.has(key)) idx.set(key, { domain: d, slug: t.slug, title: t.title, order: order++ });
    }
  }
  return idx;
}

/** Most recent first; equal times by key, so the order never depends on record order. */
function byRecency(a: TopicActivity, b: TopicActivity): number {
  return b.last - a.last || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

/**
 * Weakest-first order: lower accuracy (compared EXACTLY as correct/seen by
 * cross-multiplication, not by the rounded display pct), then more answers
 * (more evidence of the weakness), then earlier catalog order.
 */
function byWeakness(
  a: { seen: number; correct: number; order: number },
  b: { seen: number; correct: number; order: number },
): number {
  return a.correct * b.seen - b.correct * a.seen || b.seen - a.seen || a.order - b.order;
}

// --- breakdowns -----------------------------------------------------------------

export interface LevelCounts {
  mastered: number;
  familiar: number;
  attempted: number;
  none: number;
  total: number;
}

const zeroCounts = (): LevelCounts => ({ mastered: 0, familiar: 0, attempted: 0, none: 0, total: 0 });

/**
 * Count a domain's topics by mastery level (topics absent from `mastery` count
 * as none). Mastery keys for other domains or for topics this domain does not
 * list are ignored. A coming-soon domain has no topics, so it is all zeros.
 */
export function domainBreakdown(
  domain: CatalogDomain,
  mastery: Record<string, SubtopicMastery>,
): LevelCounts {
  const out = zeroCounts();
  for (const t of learningOrder(domain)) {
    out[levelOf(mastery, `${domain.slug}/${t.slug}`)] += 1;
    out.total += 1;
  }
  return out;
}

/** Sum of domainBreakdown over every authored domain. */
export function catalogBreakdown(
  catalog: Catalog,
  mastery: Record<string, SubtopicMastery>,
): LevelCounts {
  const out = zeroCounts();
  for (const d of authoredDomains(catalog)) {
    const c = domainBreakdown(d, mastery);
    out.mastered += c.mastered;
    out.familiar += c.familiar;
    out.attempted += c.attempted;
    out.none += c.none;
    out.total += c.total;
  }
  return out;
}

/**
 * Learning-order list of a domain's topics: groups in catalog order, subtopics
 * in ARRAY order (catalog.json already stores them in README order; the
 * `position` field is not consulted). `index` is 1-based across the whole
 * domain, crossing group boundaries.
 */
export function learningOrder(domain: CatalogDomain): {
  slug: string;
  title: string;
  groupKey: string;
  groupLabel: string;
  questionCount: number;
  index: number /* 1-based */;
}[] {
  const out: ReturnType<typeof learningOrder> = [];
  let index = 0;
  for (const g of domain?.groups ?? []) {
    for (const s of g?.subtopics ?? []) {
      out.push({
        slug: s.slug,
        title: s.title,
        groupKey: g.key,
        groupLabel: g.label,
        questionCount: s.questionCount,
        index: ++index,
      });
    }
  }
  return out;
}

// --- activity ----------------------------------------------------------------------

export interface TopicActivity {
  key: string /* "<domain>/<slug>" */;
  domain: string;
  slug: string;
  last: number;
  seen: number;
  correct: number;
}

/**
 * Per-topic aggregate of the latest answers: last = max ts. Records whose topic
 * is not in the catalog are ignored. The map iterates in catalog learning order
 * (not record order), so callers get a stable order; sort by `last` for recency.
 * A topic whose records all lack a usable `ts` still counts, with `last` 0.
 */
export function topicActivity(answers: AnswerMap, catalog: Catalog): Map<string, TopicActivity> {
  const idx = topicIndex(catalog);
  const acc = new Map<string, TopicActivity>();
  for (const r of records(answers)) {
    const key = `${r.domain}/${r.topic_slug}`;
    if (!idx.has(key)) continue;
    let a = acc.get(key);
    if (!a) {
      a = { key, domain: r.domain, slug: r.topic_slug, last: 0, seen: 0, correct: 0 };
      acc.set(key, a);
    }
    a.seen += 1;
    if (r.correct === true) a.correct += 1;
    const ts = tsOf(r);
    if (ts !== null && ts > a.last) a.last = ts;
  }
  return new Map([...acc].sort((x, y) => idx.get(x[0])!.order - idx.get(y[0])!.order));
}

export interface ActivityItem extends TopicActivity {
  title: string;
  domainTitle: string;
  pct: number;
}

/**
 * Most recent first; ties broken by key. `pct` is rounded correct/seen.
 * A `limit` of 0 (or less) returns []; NaN falls back to the default 5.
 */
export function recentActivity(answers: AnswerMap, catalog: Catalog, limit: number = 5): ActivityItem[] {
  const n = Number.isNaN(limit) ? 5 : Math.max(0, Math.floor(limit));
  const idx = topicIndex(catalog);
  return [...topicActivity(answers, catalog).values()]
    .sort(byRecency)
    .slice(0, n)
    .map((a) => {
      const t = idx.get(a.key)!;
      return { ...a, title: t.title, domainTitle: t.domain.title, pct: percent(a.correct, a.seen) };
    });
}

// --- up next ------------------------------------------------------------------------

export interface UpNext {
  kind: "continue" | "next" | "start" | "done";
  domain: string;
  slug: string;
  title: string;
  domainTitle: string;
  reason: string;
}

/**
 * Spec §2 Up next. "done" only when every topic in the catalog is mastered
 * (returns the first topic, reason says so). Returns null only for an empty
 * catalog (no authored topics).
 *
 * Order of rules:
 *  1. every catalog topic mastered → "done", the catalog's first topic;
 *  2. no catalog answers at all (records for unknown topics do not count) →
 *     "start", the first topic of the first authored domain;
 *  3. practised topics by `last` desc: the first one not mastered → "continue".
 *     If the latest topic is mastered, an earlier unmastered one still wins;
 *  4. every practised topic mastered → "next": the first unmastered topic, in
 *     learning order, of the most recently practised domain; failing that the
 *     first unmastered topic in catalog order.
 *
 * "Mastered" is `mastery[key].level === "mastered"` (a missing key is "none").
 *
 * The reason carries NO relative time ("2h ago"): this function takes no `now`,
 * and a pure function cannot read the clock. A caller that wants one can append
 * `relativeTime(topicActivity(answers, catalog).get(\`${u.domain}/${u.slug}\`)!.last, now)`.
 */
export function upNext(
  answers: AnswerMap,
  catalog: Catalog,
  mastery: Record<string, SubtopicMastery>,
): UpNext | null {
  const idx = topicIndex(catalog);
  if (idx.size === 0) return null;
  const ordered = [...idx];
  const mastered = (key: string) => levelOf(mastery, key) === "mastered";
  const pick = (kind: UpNext["kind"], key: string, reason: string): UpNext => {
    const t = idx.get(key)!;
    return { kind, domain: t.domain.slug, slug: t.slug, title: t.title, domainTitle: t.domain.title, reason };
  };
  const [firstKey, first] = ordered[0];

  if (ordered.every(([key]) => mastered(key))) {
    return pick("done", firstKey, "Every topic is mastered · review from the first topic");
  }

  const recent = [...topicActivity(answers, catalog).values()].sort(byRecency);
  if (recent.length === 0) {
    return pick("start", firstKey, `Start with the first topic of ${first.domain.title}`);
  }

  const i = recent.findIndex((a) => !mastered(a.key));
  if (i >= 0) {
    const a = recent[i];
    const lead = i === 0 ? "Your most recent topic" : "Your most recent unmastered topic";
    const answersWord = a.seen === 1 ? "answer" : "answers";
    return pick("continue", a.key, `${lead} · ${percent(a.correct, a.seen)}% accuracy on ${a.seen} ${answersWord}`);
  }

  const domain = idx.get(recent[0].key)!.domain;
  const inDomain = ordered.find(([key, t]) => t.domain.slug === domain.slug && !mastered(key));
  if (inDomain) {
    return pick("next", inDomain[0], `Everything you have practised is mastered · next in ${domain.title}`);
  }
  // Rule 1 already returned if nothing were left, so this always finds one.
  const anywhere = ordered.find(([key]) => !mastered(key))!;
  return pick("next", anywhere[0], `${domain.title} is fully mastered · next unmastered topic in the catalog`);
}

// --- weakest domain ---------------------------------------------------------------

export interface WeakSpot {
  domain: string;
  title: string;
  seen: number;
  pct: number;
  topic: { slug: string; title: string; seen: number; pct: number } | null;
}

/**
 * Lowest accuracy among domains with >= minSeen answers (default 10); topic =
 * that domain's lowest-pct topic with >= 3 answers. Ties: fewer pct, then more
 * seen, then catalog order. null when none qualifies.
 *
 * Only catalog-topic answers count toward a domain's `seen`. Accuracy is
 * compared exactly (correct/seen), so two domains that both DISPLAY 50% are
 * still ordered by their true accuracy before the tie-breaks apply. A `minSeen`
 * below 1 is treated as 1 (a domain with no answers has no accuracy); NaN falls
 * back to 10. The verdict is relative: with one qualifying domain, it is the
 * "weakest" whatever its accuracy, so callers should print the pct beside it.
 */
export function weakestDomain(
  answers: AnswerMap,
  catalog: Catalog,
  minSeen: number = WEAK_DOMAIN_MIN_SEEN,
): WeakSpot | null {
  const floor = Number.isNaN(minSeen) ? WEAK_DOMAIN_MIN_SEEN : Math.max(1, minSeen);
  const idx = topicIndex(catalog);
  type Topic = TopicActivity & { order: number; title: string };
  const domains = new Map<string, { slug: string; title: string; seen: number; correct: number; order: number; topics: Topic[] }>();
  for (const a of topicActivity(answers, catalog).values()) {
    const t = idx.get(a.key)!;
    let d = domains.get(t.domain.slug);
    if (!d) {
      d = { slug: t.domain.slug, title: t.domain.title, seen: 0, correct: 0, order: t.order, topics: [] };
      domains.set(t.domain.slug, d);
    }
    d.seen += a.seen;
    d.correct += a.correct;
    d.topics.push({ ...a, order: t.order, title: t.title });
  }

  const weakest = [...domains.values()].filter((d) => d.seen >= floor).sort(byWeakness)[0];
  if (!weakest) return null;
  const topic = weakest.topics.filter((t) => t.seen >= WEAK_TOPIC_MIN_SEEN).sort(byWeakness)[0];
  return {
    domain: weakest.slug,
    title: weakest.title,
    seen: weakest.seen,
    pct: percent(weakest.correct, weakest.seen),
    topic: topic ? { slug: topic.slug, title: topic.title, seen: topic.seen, pct: percent(topic.correct, topic.seen) } : null,
  };
}

// --- this week, accuracy, coverage, due -------------------------------------------

/**
 * Distinct questions and topics whose LAST answer is within
 * [now - days*86400000, now]. Default days 7. Both edges are inclusive; a
 * future `ts` (clock skew) is outside the window, and a record with no usable
 * `ts` is skipped. Counts every well-formed record (no catalog filter). A
 * negative `days` is treated as 0; NaN falls back to 7; a non-finite `now`
 * yields zeros. "Practised this week", never "velocity": the last answer time
 * is all a record keeps.
 */
export function practisedWithin(
  answers: AnswerMap,
  now: number,
  days: number = 7,
): { questions: number; topics: number } {
  if (!Number.isFinite(now)) return { questions: 0, topics: 0 };
  const span = Number.isNaN(days) ? 7 : Math.max(0, days);
  const from = now - span * DAY;
  let questions = 0;
  const topics = new Set<string>();
  for (const r of records(answers)) {
    const ts = tsOf(r);
    if (ts === null || ts < from || ts > now) continue;
    questions += 1;
    topics.add(`${r.domain}/${r.topic_slug}`);
  }
  return { questions, topics: topics.size };
}

/** Overall accuracy over all records; null when there are none. `pct` is rounded. */
export function overallAccuracy(answers: AnswerMap): { seen: number; correct: number; pct: number } | null {
  const all = records(answers);
  if (all.length === 0) return null;
  const correct = all.filter((r) => r.correct === true).length;
  return { seen: all.length, correct, pct: percent(correct, all.length) };
}

/** Topics with >= 1 answer (catalog topics only) and the catalog total. */
export function coverage(answers: AnswerMap, catalog: Catalog): { touched: number; total: number } {
  return { touched: topicActivity(answers, catalog).size, total: topicIndex(catalog).size };
}

/**
 * Questions due (record.due <= now) per domain and per topic key.
 *
 * `due` is read through `srsOf()`, so a pre-SRS record with no `due` is due from
 * its `ts`, exactly as `dueIds()` treats it: the total here always equals the
 * size of the review pool the "Review due" link opens. Every well-formed record
 * counts (no catalog filter, matching `dueIds()`). Keys with nothing due are
 * absent. A non-finite `now` yields zeros.
 */
export function dueSummary(
  answers: AnswerMap,
  now: number,
): { total: number; byDomain: Record<string, number>; byTopic: Record<string, number> } {
  const out = { total: 0, byDomain: {} as Record<string, number>, byTopic: {} as Record<string, number> };
  if (!Number.isFinite(now)) return out;
  for (const r of records(answers)) {
    const { due } = srsOf(r);
    if (!(typeof due === "number" && due <= now)) continue;
    const key = `${r.domain}/${r.topic_slug}`;
    out.total += 1;
    out.byDomain[r.domain] = (out.byDomain[r.domain] ?? 0) + 1;
    out.byTopic[key] = (out.byTopic[key] ?? 0) + 1;
  }
  return out;
}

// --- relative time ----------------------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * "just now" (<1 min), "5m ago", "3h ago", "yesterday" (24–48h), "4d ago" (<14d),
 * "3w ago" (<8w), else "Mon D" (e.g. "Oct 3"); future ts → "just now".
 *
 * Each unit floors and each boundary belongs to the larger unit (60s is "1m ago",
 * 24h is "yesterday", 48h is "2d ago", 14d is "2w ago", 8w is a date).
 * "yesterday" is elapsed time (24–48h), not the calendar day. The date is the
 * LEARNER'S local calendar date (like `localDay()`), in fixed English month
 * abbreviations so it never depends on the runtime locale, and it gains the
 * year ("Oct 3, 2025") when that differs from `now`'s, since a bare "Oct 3"
 * from last year would read as this year. A non-finite or non-positive `ts`
 * (no real answer time) or a non-finite `now` → "unknown".
 */
export function relativeTime(ts: number, now: number): string {
  if (!Number.isFinite(ts) || ts <= 0 || !Number.isFinite(now)) return "unknown";
  const diff = now - ts;
  if (diff < MIN) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MIN)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  if (diff < 2 * DAY) return "yesterday";
  if (diff < 14 * DAY) return `${Math.floor(diff / DAY)}d ago`;
  if (diff < 8 * WEEK) return `${Math.floor(diff / WEEK)}w ago`;
  const d = new Date(ts);
  const label = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${d.getFullYear()}`;
}
