/**
 * The /progress dashboard's view helpers (CONTRACT §15.15): filter, sort, the
 * names a cell is read out with, the heatmap footprint, and the remembered view.
 * Pure, so every assertion is data in, data out (the two storage helpers take a
 * fake Storage).
 */
import { describe, it, expect } from "vitest";
import {
  ALL_TRACKS,
  DEFAULT_VIEW_PREFS,
  LEVEL_FILTERS,
  LEVEL_LABEL,
  SORT_OPTIONS,
  UI_KEY,
  activityByDomain,
  cellLabel,
  coerceViewPrefs,
  countByLevel,
  filterByLevel,
  filterDomains,
  heatColumns,
  levelOf,
  matchesQuery,
  percentOf,
  pillTone,
  readViewPrefs,
  segmentWidths,
  sortDomains,
  topDue,
  viewDomains,
  writeViewPrefs,
  type DomainRow,
} from "./progress-view";

function row(over: Partial<DomainRow> & Pick<DomainRow, "slug" | "order">): DomainRow {
  return {
    title: over.slug,
    track: "t",
    trackLabel: "Track",
    total: 10,
    mastered: 0,
    familiar: 0,
    attempted: 0,
    none: 10,
    seen: 0,
    correct: 0,
    last: 0,
    ...over,
  };
}

const ROWS: DomainRow[] = [
  row({ slug: "spring-boot", title: "Spring Boot", track: "frameworks", trackLabel: "Frameworks", order: 0, mastered: 2, none: 8, last: 500 }),
  row({ slug: "docker", title: "Docker", track: "platform", trackLabel: "Platform & Ops", order: 1, mastered: 5, none: 5, last: 900 }),
  row({ slug: "kubernetes", title: "Kubernetes", track: "platform", trackLabel: "Platform & Ops", order: 2, familiar: 3, none: 7 }),
  row({ slug: "grpc", title: "gRPC", track: "interfaces", trackLabel: "Interfaces", order: 3, total: 4, mastered: 2, none: 2, last: 100 }),
  row({ slug: "security", title: "Security", track: "assurance", trackLabel: "Assurance", order: 4 }),
];
const slugs = (rs: DomainRow[]) => rs.map((r) => r.slug);

class FakeStorage {
  map = new Map<string, string>();
  throwOnSet = false;
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    if (this.throwOnSet) throw new Error("QuotaExceeded");
    this.map.set(k, v);
  }
}

// --- filter ---------------------------------------------------------------------

describe("matchesQuery / filterDomains", () => {
  it("a blank query matches everything", () => {
    expect(matchesQuery(ROWS[0], "")).toBe(true);
    expect(matchesQuery(ROWS[0], "   ")).toBe(true);
  });

  it("matches title or track label, case-insensitively, every token (AND)", () => {
    expect(matchesQuery(ROWS[0], "SPRING")).toBe(true);
    expect(matchesQuery(ROWS[1], "ops")).toBe(true); // track label
    expect(matchesQuery(ROWS[1], "docker platform")).toBe(true);
    expect(matchesQuery(ROWS[1], "docker kube")).toBe(false);
  });

  it("folds accents", () => {
    expect(matchesQuery({ title: "Résilience", trackLabel: "" }, "resilience")).toBe(true);
  });

  it("filters by track key (or every track) and query, keeping order", () => {
    expect(slugs(filterDomains(ROWS, ALL_TRACKS, ""))).toEqual(slugs(ROWS));
    expect(slugs(filterDomains(ROWS, "platform", ""))).toEqual(["docker", "kubernetes"]);
    expect(slugs(filterDomains(ROWS, "platform", "kube"))).toEqual(["kubernetes"]);
    expect(filterDomains(ROWS, "nope", "")).toEqual([]);
  });
});

// --- sort -------------------------------------------------------------------------

describe("sortDomains", () => {
  it("offers the five sorts in menu order", () => {
    expect(SORT_OPTIONS.map((o) => o.label)).toEqual([
      "Learning order",
      "Most mastered",
      "Least mastered",
      "Recently active",
      "A–Z",
    ]);
  });

  it("learning order is catalog order, and returns a copy", () => {
    const shuffled = [ROWS[3], ROWS[0], ROWS[4], ROWS[1], ROWS[2]];
    expect(slugs(sortDomains(shuffled, "order"))).toEqual(slugs(ROWS));
    expect(slugs(shuffled)[0]).toBe("grpc");
  });

  it("most mastered compares the exact share, then familiar share, then order", () => {
    // docker 5/10 = grpc 2/4 = 0.5 (tie → order), spring 2/10, kubernetes 0 + familiar, security 0.
    expect(slugs(sortDomains(ROWS, "most"))).toEqual(["docker", "grpc", "spring-boot", "kubernetes", "security"]);
  });

  it("least mastered is the reverse of the progress order, ties in learning order", () => {
    expect(slugs(sortDomains(ROWS, "least"))).toEqual(["security", "kubernetes", "spring-boot", "docker", "grpc"]);
  });

  it("recently active puts the latest first and never-practised domains last, in order", () => {
    expect(slugs(sortDomains(ROWS, "recent"))).toEqual(["docker", "spring-boot", "grpc", "kubernetes", "security"]);
  });

  it("A–Z ignores case", () => {
    expect(slugs(sortDomains(ROWS, "az"))).toEqual(["docker", "grpc", "kubernetes", "security", "spring-boot"]);
  });

  it("a domain with no topics has no share and does not divide by zero", () => {
    const empty = row({ slug: "empty", order: 9, total: 0, none: 0 });
    expect(slugs(sortDomains([empty, ROWS[0]], "most"))).toEqual(["spring-boot", "empty"]);
  });

  it("an unknown key falls back to learning order", () => {
    expect(slugs(sortDomains([ROWS[2], ROWS[0]], "bogus" as never))).toEqual(["spring-boot", "kubernetes"]);
  });

  it("viewDomains filters then sorts", () => {
    expect(slugs(viewDomains(ROWS, { track: "platform", query: "", sort: "az" }))).toEqual(["docker", "kubernetes"]);
    expect(slugs(viewDomains(ROWS, { track: ALL_TRACKS, query: "o", sort: "recent" }))).toEqual([
      "docker",
      "spring-boot",
      "kubernetes",
    ]);
  });
});

// --- numbers ------------------------------------------------------------------------

describe("activityByDomain", () => {
  it("sums seen and correct and keeps the latest answer per domain", () => {
    const m = activityByDomain([
      { domain: "a", seen: 3, correct: 2, last: 10 },
      { domain: "b", seen: 1, correct: 0, last: 5 },
      { domain: "a", seen: 2, correct: 2, last: 30 },
    ]);
    expect(m.get("a")).toEqual({ seen: 5, correct: 4, last: 30 });
    expect(m.get("b")).toEqual({ seen: 1, correct: 0, last: 5 });
    expect(m.has("c")).toBe(false);
  });
});

describe("percentOf / segmentWidths / pillTone / heatColumns", () => {
  it("percentOf is null with nothing to divide by", () => {
    expect(percentOf(0, 0)).toBeNull();
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(2, 3)).toBe(67);
  });

  it("segment widths are shares of the total, 0% with no topics", () => {
    expect(segmentWidths({ mastered: 1, familiar: 1, attempted: 2, total: 4 })).toEqual({
      mastered: "25%",
      familiar: "25%",
      attempted: "50%",
    });
    expect(segmentWidths({ mastered: 0, familiar: 0, attempted: 0, total: 0 })).toEqual({
      mastered: "0%",
      familiar: "0%",
      attempted: "0%",
    });
  });

  it("pill tone thresholds", () => {
    expect(pillTone(0)).toBe("low");
    expect(pillTone(39)).toBe("low");
    expect(pillTone(40)).toBe("mid");
    expect(pillTone(75)).toBe("high");
  });

  it("one cell per topic in two rows: ceil(n / 2) columns, at least 1", () => {
    expect(heatColumns(16)).toBe(8);
    expect(heatColumns(33)).toBe(17);
    expect(heatColumns(1)).toBe(1);
    expect(heatColumns(0)).toBe(1);
  });
});

describe("topDue", () => {
  const order = new Map([
    ["a/1", 0],
    ["a/2", 1],
    ["b/1", 2],
  ]);

  it("most due first, ties in catalog order, capped", () => {
    expect(topDue({ "b/1": 2, "a/2": 2, "a/1": 1 }, order)).toEqual([
      { key: "a/2", count: 2 },
      { key: "b/1", count: 2 },
      { key: "a/1", count: 1 },
    ]);
    expect(topDue({ "b/1": 2, "a/2": 2, "a/1": 1 }, order, 1)).toEqual([{ key: "a/2", count: 2 }]);
  });

  it("drops topics the catalog does not know", () => {
    expect(topDue({ "a/retired": 9, "a/1": 1 }, order)).toEqual([{ key: "a/1", count: 1 }]);
    expect(topDue({}, order)).toEqual([]);
  });
});

// --- levels -------------------------------------------------------------------------

describe("levels, the drawer filter and cell names", () => {
  it("names the four levels; a topic without answers is No record, never 'not started'", () => {
    expect(LEVEL_LABEL).toEqual({ mastered: "Mastered", familiar: "Familiar", attempted: "Attempted", none: "No record" });
    expect(LEVEL_FILTERS).toEqual(["all", "mastered", "familiar", "attempted", "none"]);
  });

  it("levelOf reads the entry, and treats a missing, empty or corrupt one as none", () => {
    expect(levelOf(undefined)).toBe("none");
    expect(levelOf({ seen: 0, correct: 0, pct: 0, level: "attempted" })).toBe("none");
    expect(levelOf({ seen: 6, correct: 6, pct: 100, level: "mastered" })).toBe("mastered");
    expect(levelOf({ seen: 2, correct: 1, pct: 50, level: "bogus" as never })).toBe("none");
  });

  it("counts and filters by level", () => {
    const items = [{ level: "mastered" as const }, { level: "none" as const }, { level: "none" as const }];
    expect(countByLevel(items)).toEqual({ all: 3, mastered: 1, familiar: 0, attempted: 0, none: 2 });
    expect(filterByLevel(items, "none")).toHaveLength(2);
    expect(filterByLevel(items, "all")).toHaveLength(3);
    expect(filterByLevel(items, "familiar")).toEqual([]);
  });

  it("a cell's accessible name is '<title>: <level>, <pct>%', with no % for No record", () => {
    expect(cellLabel("Caching", "mastered", 92)).toBe("Caching: Mastered, 92%");
    expect(cellLabel("Caching", "attempted", 0)).toBe("Caching: Attempted, 0%");
    expect(cellLabel("Caching", "none", 0)).toBe("Caching: No record");
  });
});

// --- the remembered view -------------------------------------------------------------

describe("view prefs (ip:ui:v1)", () => {
  const TRACKS = ["design", "platform"];

  it("defaults when nothing is stored, or the value is junk", () => {
    expect(UI_KEY).toBe("ip:ui:v1");
    expect(coerceViewPrefs(null, TRACKS)).toEqual(DEFAULT_VIEW_PREFS);
    expect(coerceViewPrefs("x", TRACKS)).toEqual(DEFAULT_VIEW_PREFS);
    expect(coerceViewPrefs({ progress: [] }, TRACKS)).toEqual(DEFAULT_VIEW_PREFS);
    expect(DEFAULT_VIEW_PREFS).toEqual({ sort: "order", view: "grid", track: "all" });
  });

  it("coerces each field independently; a stale track reads as all", () => {
    expect(coerceViewPrefs({ progress: { sort: "recent", view: "list", track: "platform" } }, TRACKS)).toEqual({
      sort: "recent",
      view: "list",
      track: "platform",
    });
    expect(coerceViewPrefs({ progress: { sort: "nope", view: "table", track: "gone" } }, TRACKS)).toEqual(
      DEFAULT_VIEW_PREFS,
    );
    expect(coerceViewPrefs({ progress: { sort: "az" } }, TRACKS)).toEqual({ ...DEFAULT_VIEW_PREFS, sort: "az" });
  });

  it("round-trips through storage and keeps other pages' fields", () => {
    const s = new FakeStorage();
    s.setItem(UI_KEY, JSON.stringify({ v: 1, catalog: { view: "flat" } }));
    expect(writeViewPrefs({ sort: "least", view: "list", track: "design" }, s)).toBe(true);
    expect(JSON.parse(s.getItem(UI_KEY)!)).toEqual({
      v: 1,
      catalog: { view: "flat" },
      progress: { sort: "least", view: "list", track: "design" },
    });
    expect(readViewPrefs(TRACKS, s)).toEqual({ sort: "least", view: "list", track: "design" });
  });

  it("never throws: unparseable, missing or failing storage", () => {
    const s = new FakeStorage();
    s.setItem(UI_KEY, "{not json");
    expect(readViewPrefs(TRACKS, s)).toEqual(DEFAULT_VIEW_PREFS);
    expect(writeViewPrefs(DEFAULT_VIEW_PREFS, s)).toBe(true); // overwrites the junk
    expect(readViewPrefs(TRACKS, null)).toEqual(DEFAULT_VIEW_PREFS);
    expect(writeViewPrefs(DEFAULT_VIEW_PREFS, null)).toBe(false);
    s.throwOnSet = true;
    expect(writeViewPrefs(DEFAULT_VIEW_PREFS, s)).toBe(false);
  });

  it("touches only its own key", () => {
    const s = new FakeStorage();
    writeViewPrefs({ sort: "az", view: "grid", track: "all" }, s);
    expect([...s.map.keys()]).toEqual([UI_KEY]);
  });
});
