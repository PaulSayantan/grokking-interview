/**
 * The honest metrics behind /catalog and /progress (spec §2).
 *
 * Every function here is pure: data in, data out, no storage and no clock. The
 * failures these tests guard against are silent ones — a topic from a stale
 * record inflating coverage, an "Up next" that points at a mastered topic, a
 * weakest-domain verdict drawn from three answers, or a "this week" count that
 * drifts by a millisecond at its edge.
 */
import { describe, it, expect } from "vitest";
import { masteryLevel, type AnswerMap, type SubtopicMastery, type MasteryLevel } from "./progress";
import type { Catalog } from "./types";
import {
  domainBreakdown,
  catalogBreakdown,
  learningOrder,
  topicActivity,
  recentActivity,
  upNext,
  weakestDomain,
  practisedWithin,
  overallAccuracy,
  coverage,
  dueSummary,
  relativeTime,
} from "./insights";

// --- fixtures ---------------------------------------------------------------

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;
const NOW = Date.UTC(2026, 11, 15, 12, 0, 0);

/** 2 authored domains, 3 groups, 6 topics, plus one coming-soon domain. */
const CATALOG: Catalog = {
  domains: [
    {
      slug: "alpha",
      title: "Alpha Domain",
      authored: true,
      subtopicCount: 3,
      questionCount: 23,
      groups: [
        {
          key: "core",
          label: "Core",
          subtopics: [
            { slug: "a1", title: "Alpha One", questionCount: 10, position: 1 },
            { slug: "a2", title: "Alpha Two", questionCount: 8, position: 2 },
          ],
        },
        {
          key: "advanced",
          label: "Advanced",
          subtopics: [{ slug: "a3", title: "Alpha Three", questionCount: 5, position: 1 }],
        },
      ],
    },
    {
      slug: "beta",
      title: "Beta Domain",
      authored: true,
      subtopicCount: 3,
      questionCount: 30,
      groups: [
        {
          key: "all",
          label: "",
          subtopics: [
            { slug: "b1", title: "Beta One", questionCount: 10, position: 1 },
            { slug: "b2", title: "Beta Two", questionCount: 10, position: 2 },
            { slug: "b3", title: "Beta Three", questionCount: 10, position: 3 },
          ],
        },
      ],
    },
    {
      slug: "gamma",
      title: "Gamma Domain",
      authored: false,
      subtopicCount: 0,
      questionCount: 0,
      groups: [],
    },
  ],
};
const [ALPHA, BETA, GAMMA] = CATALOG.domains;

/** `correct` right + `wrong` wrong answers on one topic, all at `ts`. */
function many(domain: string, slug: string, correct: number, wrong: number, ts: number): AnswerMap {
  const out: AnswerMap = {};
  for (let i = 0; i < correct + wrong; i++) {
    out[`${domain}/${slug}@${ts}#${i}`] = { correct: i < correct, domain, topic_slug: slug, ts };
  }
  return out;
}
const merge = (...maps: AnswerMap[]): AnswerMap => Object.assign({}, ...maps);

/** The same aggregation `computeMastery()` does, minus localStorage. */
function masteryFrom(answers: AnswerMap): Record<string, SubtopicMastery> {
  const acc: Record<string, { seen: number; correct: number }> = {};
  for (const r of Object.values(answers)) {
    const a = (acc[`${r.domain}/${r.topic_slug}`] ??= { seen: 0, correct: 0 });
    a.seen += 1;
    if (r.correct) a.correct += 1;
  }
  const out: Record<string, SubtopicMastery> = {};
  for (const [k, { seen, correct }] of Object.entries(acc)) {
    const pct = Math.round((correct / seen) * 100);
    out[k] = { seen, correct, pct, level: masteryLevel(pct, seen) };
  }
  return out;
}

/** A mastery entry at a given level (numbers consistent with the level). */
function at(level: MasteryLevel): SubtopicMastery {
  const shape: Record<MasteryLevel, [number, number]> = {
    none: [0, 0],
    attempted: [4, 1],
    familiar: [4, 3],
    mastered: [10, 9],
  };
  const [seen, correct] = shape[level];
  return { seen, correct, pct: seen ? Math.round((correct / seen) * 100) : 0, level };
}

const ALL_KEYS = ["alpha/a1", "alpha/a2", "alpha/a3", "beta/b1", "beta/b2", "beta/b3"];
const allMastered = () => Object.fromEntries(ALL_KEYS.map((k) => [k, at("mastered")]));

// --- breakdowns ----------------------------------------------------------------

describe("domainBreakdown", () => {
  it("counts every topic as none when nothing is mastered", () => {
    expect(domainBreakdown(ALPHA, {})).toEqual({ mastered: 0, familiar: 0, attempted: 0, none: 3, total: 3 });
  });

  it("counts each level and ignores mastery keys for other domains or unknown topics", () => {
    const mastery = {
      "alpha/a1": at("mastered"),
      "alpha/a2": at("familiar"),
      "alpha/zz": at("mastered"), // not in the catalog
      "beta/b1": at("attempted"), // another domain
    };
    expect(domainBreakdown(ALPHA, mastery)).toEqual({ mastered: 1, familiar: 1, attempted: 0, none: 1, total: 3 });
  });

  it("is all zeros for a coming-soon domain", () => {
    expect(domainBreakdown(GAMMA, allMastered())).toEqual({ mastered: 0, familiar: 0, attempted: 0, none: 0, total: 0 });
  });
});

describe("catalogBreakdown", () => {
  it("sums every authored domain", () => {
    const mastery = { "alpha/a1": at("mastered"), "beta/b2": at("attempted"), "beta/b3": at("familiar") };
    expect(catalogBreakdown(CATALOG, mastery)).toEqual({ mastered: 1, familiar: 1, attempted: 1, none: 3, total: 6 });
  });

  it("is all zeros for an empty catalog", () => {
    expect(catalogBreakdown({ domains: [] }, {})).toEqual({ mastered: 0, familiar: 0, attempted: 0, none: 0, total: 0 });
  });
});

// --- learning order ------------------------------------------------------------

describe("learningOrder", () => {
  it("walks groups in catalog order and numbers topics 1-based across groups", () => {
    expect(learningOrder(ALPHA)).toEqual([
      { slug: "a1", title: "Alpha One", groupKey: "core", groupLabel: "Core", questionCount: 10, index: 1 },
      { slug: "a2", title: "Alpha Two", groupKey: "core", groupLabel: "Core", questionCount: 8, index: 2 },
      { slug: "a3", title: "Alpha Three", groupKey: "advanced", groupLabel: "Advanced", questionCount: 5, index: 3 },
    ]);
  });

  it("keeps subtopic ARRAY order, not the position field", () => {
    const d = {
      ...BETA,
      groups: [
        {
          key: "all",
          label: "",
          subtopics: [
            { slug: "x", title: "X", questionCount: 1, position: 2 },
            { slug: "y", title: "Y", questionCount: 1, position: 1 },
          ],
        },
      ],
    };
    expect(learningOrder(d).map((t) => t.slug)).toEqual(["x", "y"]);
  });

  it("is empty for a coming-soon domain", () => {
    expect(learningOrder(GAMMA)).toEqual([]);
  });
});

// --- activity --------------------------------------------------------------------

describe("topicActivity", () => {
  it("is empty with no answers", () => {
    expect(topicActivity({}, CATALOG).size).toBe(0);
  });

  it("aggregates seen, correct and the latest ts per topic", () => {
    const answers = merge(many("alpha", "a1", 2, 1, NOW - 3 * HOUR), many("alpha", "a1", 1, 0, NOW - HOUR));
    const act = topicActivity(answers, CATALOG);
    expect(act.size).toBe(1);
    expect(act.get("alpha/a1")).toEqual({ key: "alpha/a1", domain: "alpha", slug: "a1", last: NOW - HOUR, seen: 4, correct: 3 });
  });

  it("ignores records for topics, domains or coming-soon domains not in the catalog", () => {
    const answers = merge(
      many("alpha", "a1", 1, 0, NOW),
      many("alpha", "retired", 5, 0, NOW),
      many("delta", "a1", 5, 0, NOW),
      many("gamma", "g1", 5, 0, NOW),
    );
    expect([...topicActivity(answers, CATALOG).keys()]).toEqual(["alpha/a1"]);
  });

  it("skips malformed records instead of throwing", () => {
    const answers = {
      ...many("beta", "b1", 1, 0, NOW),
      junk: null,
      half: { correct: true, domain: "beta" },
    } as unknown as AnswerMap;
    const act = topicActivity(answers, CATALOG);
    expect(act.get("beta/b1")?.seen).toBe(1);
    expect(act.size).toBe(1);
  });

  it("lists practised topics in catalog learning order, whatever the record order", () => {
    const answers = merge(many("beta", "b2", 1, 0, NOW), many("alpha", "a3", 1, 0, NOW), many("alpha", "a1", 1, 0, NOW));
    expect([...topicActivity(answers, CATALOG).keys()]).toEqual(["alpha/a1", "alpha/a3", "beta/b2"]);
  });
});

describe("recentActivity", () => {
  it("is empty with no answers", () => {
    expect(recentActivity({}, CATALOG)).toEqual([]);
  });

  it("orders most recent first with titles and rounded accuracy", () => {
    const answers = merge(many("alpha", "a1", 2, 1, NOW - DAY), many("beta", "b2", 1, 0, NOW - HOUR));
    expect(recentActivity(answers, CATALOG)).toEqual([
      { key: "beta/b2", domain: "beta", slug: "b2", last: NOW - HOUR, seen: 1, correct: 1, title: "Beta Two", domainTitle: "Beta Domain", pct: 100 },
      { key: "alpha/a1", domain: "alpha", slug: "a1", last: NOW - DAY, seen: 3, correct: 2, title: "Alpha One", domainTitle: "Alpha Domain", pct: 67 },
    ]);
  });

  it("breaks ties on last by key", () => {
    const answers = merge(many("beta", "b1", 1, 0, NOW), many("alpha", "a2", 1, 0, NOW), many("alpha", "a1", 1, 0, NOW));
    expect(recentActivity(answers, CATALOG).map((a) => a.key)).toEqual(["alpha/a1", "alpha/a2", "beta/b1"]);
  });

  it("caps at 5 by default and honours a custom limit", () => {
    const answers = merge(...ALL_KEYS.map((k, i) => many(k.split("/")[0], k.split("/")[1], 1, 0, NOW - i * MIN)));
    expect(recentActivity(answers, CATALOG)).toHaveLength(5);
    expect(recentActivity(answers, CATALOG, 2).map((a) => a.key)).toEqual(["alpha/a1", "alpha/a2"]);
    expect(recentActivity(answers, CATALOG, 0)).toEqual([]);
  });

  it("leaves out records for topics not in the catalog", () => {
    expect(recentActivity(many("alpha", "retired", 1, 0, NOW), CATALOG)).toEqual([]);
  });
});

// --- up next -------------------------------------------------------------------

describe("upNext", () => {
  it("is null for an empty catalog, or one with no authored topics", () => {
    expect(upNext({}, { domains: [] }, {})).toBeNull();
    expect(upNext({}, { domains: [GAMMA] }, {})).toBeNull();
  });

  it("start: with no answers, the first topic of the first authored domain", () => {
    const u = upNext({}, CATALOG, {});
    expect(u).toMatchObject({ kind: "start", domain: "alpha", slug: "a1", title: "Alpha One", domainTitle: "Alpha Domain" });
    expect(u!.reason).toMatch(/Alpha Domain/);
  });

  it("start: records only for unknown topics count as no answers", () => {
    const answers = many("alpha", "retired", 3, 0, NOW);
    expect(upNext(answers, CATALOG, masteryFrom(answers))?.kind).toBe("start");
  });

  it("continue: the most recently practised topic not yet mastered", () => {
    const answers = merge(many("alpha", "a1", 3, 2, NOW - DAY), many("beta", "b2", 6, 4, NOW - 2 * HOUR));
    const u = upNext(answers, CATALOG, masteryFrom(answers));
    expect(u).toMatchObject({ kind: "continue", domain: "beta", slug: "b2", title: "Beta Two", domainTitle: "Beta Domain" });
    expect(u!.reason).toContain("60% accuracy");
  });

  it("continue: skips a mastered latest topic for an earlier unmastered one", () => {
    const answers = merge(
      many("alpha", "a1", 2, 2, NOW - 3 * DAY), // attempted, oldest
      many("beta", "b1", 1, 1, NOW - DAY), // attempted, middle
      many("alpha", "a2", 9, 1, NOW - HOUR), // mastered, most recent
    );
    const u = upNext(answers, CATALOG, masteryFrom(answers));
    expect(u).toMatchObject({ kind: "continue", domain: "beta", slug: "b1" });
    expect(u!.reason).toContain("50% accuracy");
  });

  it("next: when every practised topic is mastered, the first unmastered topic of the latest domain", () => {
    const answers = merge(many("alpha", "a1", 10, 0, NOW - DAY), many("beta", "b1", 9, 1, NOW - HOUR));
    const u = upNext(answers, CATALOG, masteryFrom(answers));
    expect(u).toMatchObject({ kind: "next", domain: "beta", slug: "b2", title: "Beta Two", domainTitle: "Beta Domain" });
    expect(u!.reason).toMatch(/Beta Domain/);
  });

  it("next: uses learning order inside the domain, crossing groups", () => {
    const answers = merge(many("alpha", "a1", 5, 0, NOW - DAY), many("alpha", "a2", 5, 0, NOW - HOUR));
    expect(upNext(answers, CATALOG, masteryFrom(answers))).toMatchObject({ kind: "next", domain: "alpha", slug: "a3" });
  });

  it("next: falls back to the first unmastered topic in catalog order when the latest domain is done", () => {
    const mastery = {
      "alpha/a1": at("mastered"),
      "beta/b1": at("mastered"),
      "beta/b2": at("mastered"),
      "beta/b3": at("mastered"),
    };
    const answers = merge(many("alpha", "a1", 1, 0, NOW - DAY), many("beta", "b3", 1, 0, NOW - HOUR));
    const u = upNext(answers, CATALOG, mastery);
    expect(u).toMatchObject({ kind: "next", domain: "alpha", slug: "a2", domainTitle: "Alpha Domain" });
    expect(u!.reason).toMatch(/Beta Domain/);
  });

  it("done: only when every catalog topic is mastered, pointing at the first topic", () => {
    const answers = many("beta", "b3", 1, 0, NOW);
    const u = upNext(answers, CATALOG, allMastered());
    expect(u).toMatchObject({ kind: "done", domain: "alpha", slug: "a1", title: "Alpha One" });
    expect(u!.reason).toMatch(/mastered/i);
  });

  it("is not done while one topic is unmastered", () => {
    const mastery = { ...allMastered(), "beta/b3": at("familiar") };
    expect(upNext(many("alpha", "a1", 1, 0, NOW), CATALOG, mastery)).toMatchObject({ kind: "next", domain: "beta", slug: "b3" });
  });
});

// --- weakest domain ------------------------------------------------------------

describe("weakestDomain", () => {
  it("is null with no answers", () => {
    expect(weakestDomain({}, CATALOG)).toBeNull();
  });

  it("needs 10 answers in a domain by default: 9 is not enough, 10 is", () => {
    expect(weakestDomain(many("alpha", "a1", 4, 5, NOW), CATALOG)).toBeNull();
    expect(weakestDomain(many("alpha", "a1", 4, 6, NOW), CATALOG)).toMatchObject({ domain: "alpha", seen: 10, pct: 40 });
  });

  it("honours a custom minSeen", () => {
    expect(weakestDomain(many("alpha", "a1", 1, 2, NOW), CATALOG, 3)).toMatchObject({ domain: "alpha", seen: 3 });
    expect(weakestDomain(many("alpha", "a1", 1, 2, NOW), CATALOG, 4)).toBeNull();
  });

  it("picks the lowest accuracy and reports the domain title", () => {
    const answers = merge(many("alpha", "a1", 8, 2, NOW), many("beta", "b1", 3, 7, NOW));
    expect(weakestDomain(answers, CATALOG)).toMatchObject({ domain: "beta", title: "Beta Domain", seen: 10, pct: 30 });
  });

  it("does not count answers for unknown topics toward the threshold", () => {
    const answers = merge(many("alpha", "a1", 2, 3, NOW), many("alpha", "retired", 0, 10, NOW));
    expect(weakestDomain(answers, CATALOG)).toBeNull();
  });

  it("ties on accuracy go to the domain with more answers", () => {
    const answers = merge(many("alpha", "a1", 5, 5, NOW), many("beta", "b1", 10, 10, NOW));
    expect(weakestDomain(answers, CATALOG)?.domain).toBe("beta");
  });

  it("full ties go to catalog order", () => {
    const answers = merge(many("beta", "b1", 5, 5, NOW), many("alpha", "a1", 5, 5, NOW));
    expect(weakestDomain(answers, CATALOG)?.domain).toBe("alpha");
  });

  it("names the domain's weakest topic among those with at least 3 answers", () => {
    const answers = merge(
      many("alpha", "a1", 4, 1, NOW), // 80%, 5 answers
      many("alpha", "a2", 1, 2, NOW), // 33%, 3 answers
      many("alpha", "a3", 0, 2, NOW), // 0%, but only 2 answers: too few to name
    );
    const w = weakestDomain(answers, CATALOG);
    expect(w).toMatchObject({ domain: "alpha", seen: 10, pct: 50 });
    expect(w!.topic).toEqual({ slug: "a2", title: "Alpha Two", seen: 3, pct: 33 });
  });

  it("topic ties: more answers, then learning order", () => {
    const answers = merge(many("beta", "b1", 2, 2, NOW), many("beta", "b2", 3, 3, NOW));
    expect(weakestDomain(answers, CATALOG)?.topic?.slug).toBe("b2");
    const even = merge(many("beta", "b3", 3, 3, NOW), many("beta", "b2", 3, 3, NOW));
    expect(weakestDomain(even, CATALOG)?.topic?.slug).toBe("b2");
  });

  it("topic is null when no topic has 3 answers", () => {
    // beta: 3 topics x 2 answers = 6 (qualifies at minSeen 6); alpha: 4 (does not).
    const thin = merge(
      ...["b1", "b2", "b3"].map((s) => many("beta", s, 1, 1, NOW)),
      ...["a1", "a2"].map((s) => many("alpha", s, 0, 2, NOW)),
    );
    expect(weakestDomain(thin, CATALOG, 6)).toEqual({ domain: "beta", title: "Beta Domain", seen: 6, pct: 50, topic: null });
  });
});

// --- this week -----------------------------------------------------------------

describe("practisedWithin", () => {
  it("is zero with no answers", () => {
    expect(practisedWithin({}, NOW)).toEqual({ questions: 0, topics: 0 });
  });

  it("includes both edges of [now - 7d, now] and nothing outside", () => {
    const answers = merge(
      many("alpha", "a1", 1, 0, NOW - 7 * DAY), // exactly on the lower edge: in
      many("alpha", "a2", 1, 0, NOW - 7 * DAY - 1), // 1 ms too old: out
      many("beta", "b1", 1, 0, NOW), // exactly now: in
      many("beta", "b2", 1, 0, NOW + 1), // future (clock skew): out
    );
    expect(practisedWithin(answers, NOW)).toEqual({ questions: 2, topics: 2 });
  });

  it("counts distinct questions and distinct topics", () => {
    const answers = merge(many("alpha", "a1", 3, 2, NOW - HOUR), many("beta", "b1", 1, 0, NOW - DAY));
    expect(practisedWithin(answers, NOW)).toEqual({ questions: 6, topics: 2 });
  });

  it("honours a custom window", () => {
    const answers = merge(many("alpha", "a1", 1, 0, NOW - DAY), many("alpha", "a2", 1, 0, NOW - 2 * DAY));
    expect(practisedWithin(answers, NOW, 1)).toEqual({ questions: 1, topics: 1 });
    expect(practisedWithin(answers, NOW, 30)).toEqual({ questions: 2, topics: 2 });
  });

  it("skips records with no usable timestamp", () => {
    const answers = { x: { correct: true, domain: "alpha", topic_slug: "a1" } } as unknown as AnswerMap;
    expect(practisedWithin(answers, NOW)).toEqual({ questions: 0, topics: 0 });
  });
});

// --- accuracy + coverage --------------------------------------------------------

describe("overallAccuracy", () => {
  it("is null with no answers", () => {
    expect(overallAccuracy({})).toBeNull();
  });

  it("is correct / seen over every record, rounded", () => {
    expect(overallAccuracy(many("alpha", "a1", 2, 1, NOW))).toEqual({ seen: 3, correct: 2, pct: 67 });
  });

  it("counts records whatever their topic (it takes no catalog)", () => {
    const answers = merge(many("alpha", "a1", 1, 0, NOW), many("alpha", "retired", 0, 1, NOW));
    expect(overallAccuracy(answers)).toEqual({ seen: 2, correct: 1, pct: 50 });
  });
});

describe("coverage", () => {
  it("is 0 of all catalog topics with no answers", () => {
    expect(coverage({}, CATALOG)).toEqual({ touched: 0, total: 6 });
  });

  it("counts catalog topics with at least one answer, once each", () => {
    const answers = merge(many("alpha", "a1", 3, 3, NOW), many("beta", "b3", 0, 1, NOW), many("alpha", "retired", 1, 0, NOW));
    expect(coverage(answers, CATALOG)).toEqual({ touched: 2, total: 6 });
  });
});

// --- due ------------------------------------------------------------------------

describe("dueSummary", () => {
  it("is empty with no answers", () => {
    expect(dueSummary({}, NOW)).toEqual({ total: 0, byDomain: {}, byTopic: {} });
  });

  it("counts due <= now (the edge included) per domain and per topic", () => {
    const answers: AnswerMap = {
      q1: { correct: true, domain: "alpha", topic_slug: "a1", ts: NOW - 3 * DAY, due: NOW - DAY },
      q2: { correct: false, domain: "alpha", topic_slug: "a1", ts: NOW - 3 * DAY, due: NOW },
      q3: { correct: true, domain: "alpha", topic_slug: "a2", ts: NOW - 3 * DAY, due: NOW + 1 },
      q4: { correct: true, domain: "beta", topic_slug: "b1", ts: NOW - 9 * DAY, due: NOW - 2 * DAY },
    };
    expect(dueSummary(answers, NOW)).toEqual({
      total: 3,
      byDomain: { alpha: 2, beta: 1 },
      byTopic: { "alpha/a1": 2, "beta/b1": 1 },
    });
  });

  it("treats a pre-SRS record (no due) as due from its ts, like dueIds()", () => {
    const answers: AnswerMap = {
      old: { correct: true, domain: "beta", topic_slug: "b2", ts: NOW - DAY },
      fresh: { correct: true, domain: "beta", topic_slug: "b2", ts: NOW + DAY },
    };
    expect(dueSummary(answers, NOW)).toEqual({ total: 1, byDomain: { beta: 1 }, byTopic: { "beta/b2": 1 } });
  });
});

// --- relative time ------------------------------------------------------------------

describe("relativeTime", () => {
  it("under a minute, and anything in the future, is 'just now'", () => {
    expect(relativeTime(NOW, NOW)).toBe("just now");
    expect(relativeTime(NOW - (MIN - 1), NOW)).toBe("just now");
    expect(relativeTime(NOW + 5 * HOUR, NOW)).toBe("just now");
  });

  it("minutes from 1m to 59m", () => {
    expect(relativeTime(NOW - MIN, NOW)).toBe("1m ago");
    expect(relativeTime(NOW - 5 * MIN, NOW)).toBe("5m ago");
    expect(relativeTime(NOW - (HOUR - 1), NOW)).toBe("59m ago");
  });

  it("hours from 1h to 23h", () => {
    expect(relativeTime(NOW - HOUR, NOW)).toBe("1h ago");
    expect(relativeTime(NOW - 3 * HOUR, NOW)).toBe("3h ago");
    expect(relativeTime(NOW - (DAY - 1), NOW)).toBe("23h ago");
  });

  it("'yesterday' for 24h up to (not including) 48h", () => {
    expect(relativeTime(NOW - DAY, NOW)).toBe("yesterday");
    expect(relativeTime(NOW - (2 * DAY - 1), NOW)).toBe("yesterday");
  });

  it("days from 2d to 13d", () => {
    expect(relativeTime(NOW - 2 * DAY, NOW)).toBe("2d ago");
    expect(relativeTime(NOW - 4 * DAY, NOW)).toBe("4d ago");
    expect(relativeTime(NOW - (14 * DAY - 1), NOW)).toBe("13d ago");
  });

  it("weeks from 2w to 7w", () => {
    expect(relativeTime(NOW - 14 * DAY, NOW)).toBe("2w ago");
    expect(relativeTime(NOW - 3 * WEEK, NOW)).toBe("3w ago");
    expect(relativeTime(NOW - (8 * WEEK - 1), NOW)).toBe("7w ago");
  });

  it("8 weeks or more prints the local calendar date", () => {
    const now = new Date(2026, 11, 15, 12, 0).getTime();
    expect(relativeTime(new Date(2026, 9, 3, 12, 0).getTime(), now)).toBe("Oct 3");
    expect(relativeTime(now - 8 * WEEK, now)).toBe("Oct 20");
  });

  it("adds the year when the date is in another calendar year", () => {
    const now = new Date(2027, 0, 20, 12, 0).getTime();
    expect(relativeTime(new Date(2026, 9, 3, 12, 0).getTime(), now)).toBe("Oct 3, 2026");
  });

  it("says 'unknown' for a missing or nonsensical timestamp", () => {
    expect(relativeTime(0, NOW)).toBe("unknown");
    expect(relativeTime(Number.NaN, NOW)).toBe("unknown");
  });
});
