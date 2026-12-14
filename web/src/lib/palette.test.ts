/**
 * ⌘K palette ranking tests (Task 0.3).
 *
 * The ranking is the part of the palette that fails silently: a wrong tier order
 * still returns results, it just buries the topic the learner typed. These pin
 * the tier order (prefix > word-start > substring > keyword-only), the AND rule
 * across tokens, regex-metacharacter safety, the limit, and the tie-break.
 */
import { describe, it, expect } from "vitest";
import {
  highlightSegments,
  rankItems,
  scoreItem,
  type PaletteItem,
} from "./palette";

const item = (
  id: string,
  title: string,
  extra: Partial<PaletteItem> = {},
): PaletteItem => ({ id, kind: "topic", title, ...extra });

describe("scoreItem", () => {
  it("scores 1 for an empty or whitespace-only query", () => {
    expect(scoreItem(item("a", "Anything"), "")).toBe(1);
    expect(scoreItem(item("a", "Anything"), "   ")).toBe(1);
  });

  it("returns 0 when a token matches nothing", () => {
    expect(scoreItem(item("a", "Caching and CDN"), "kafka")).toBe(0);
  });

  it("orders prefix > word-start > substring > keyword-only", () => {
    const prefix = scoreItem(item("p", "Cache stampede"), "cache");
    const wordStart = scoreItem(item("w", "HTTP cache headers"), "cache");
    const substring = scoreItem(item("s", "Precached assets"), "cache");
    const keyword = scoreItem(
      item("k", "CDN edge", { keywords: "cache" }),
      "cache",
    );
    expect(prefix).toBeGreaterThan(wordStart);
    expect(wordStart).toBeGreaterThan(substring);
    expect(substring).toBeGreaterThan(keyword);
    expect(keyword).toBeGreaterThan(0);
  });

  it("matches the hint as a keyword-only hay field", () => {
    const s = scoreItem(
      item("h", "Caching and CDN", { hint: "System Design · Core Topics" }),
      "core",
    );
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThan(30);
  });

  it("is case-insensitive", () => {
    expect(scoreItem(item("a", "Caching and CDN"), "CDN")).toBeGreaterThan(0);
    expect(scoreItem(item("a", "caching and cdn"), "CACH")).toBeGreaterThan(0);
  });

  it("does not throw on regex metacharacters", () => {
    expect(() => scoreItem(item("a", "C++ memory model"), "c++")).not.toThrow();
    expect(scoreItem(item("a", "C++ memory model"), "c++")).toBeGreaterThan(0);
    for (const q of ["(", ")", "[", "*", "?", "\\", "$", "^", "a.b", "{2}", "|"]) {
      expect(() => scoreItem(item("a", "Anything"), q), q).not.toThrow();
    }
  });
});

describe("rankItems", () => {
  const items: PaletteItem[] = [
    item("1", "Zeta"),
    item("2", "Alpha"),
    item("3", "Mu"),
  ];

  it("returns every item in original order for an empty query", () => {
    expect(rankItems(items, "").map((i) => i.id)).toEqual(["1", "2", "3"]);
  });

  it("sorts by tier: prefix, then word-start, then substring, then keyword", () => {
    const pool = [
      item("kw", "CDN edge", { keywords: "cache" }),
      item("sub", "Precached assets"),
      item("ws", "HTTP cache headers"),
      item("pre", "Cache stampede"),
    ];
    expect(rankItems(pool, "cache").map((i) => i.id)).toEqual([
      "pre",
      "ws",
      "sub",
      "kw",
    ]);
  });

  it("requires every token to match (AND)", () => {
    const pool = [
      item("lb", "Load balancing algorithms"),
      item("ls", "Load shedding"),
    ];
    expect(rankItems(pool, "load bal").map((i) => i.id)).toEqual(["lb"]);
  });

  it("drops non-matching items", () => {
    expect(rankItems(items, "alp").map((i) => i.id)).toEqual(["2"]);
    expect(rankItems(items, "nothing-here")).toEqual([]);
  });

  it("honours limit", () => {
    const many = Array.from({ length: 80 }, (_, i) => item(`t${i}`, `Topic ${i}`));
    expect(rankItems(many, "")).toHaveLength(50);
    expect(rankItems(many, "topic", 5)).toHaveLength(5);
    expect(rankItems(many, "", 3).map((i) => i.id)).toEqual(["t0", "t1", "t2"]);
  });

  it("breaks score ties with the shorter title first", () => {
    const pool = [
      item("long", "Caching Abstraction"),
      item("short", "Caching and CDN"),
    ];
    expect(rankItems(pool, "cach").map((i) => i.id)).toEqual(["short", "long"]);
  });

  it("keeps original order for exact ties (same score, same length)", () => {
    const pool = [item("a", "Cache A"), item("b", "Cache B")];
    expect(rankItems(pool, "cache").map((i) => i.id)).toEqual(["a", "b"]);
  });
});

describe("highlightSegments", () => {
  const join = (segs: { text: string; match: boolean }[]) =>
    segs.map((s) => (s.match ? `[${s.text}]` : s.text)).join("");

  it("returns the whole title unmatched for an empty query", () => {
    expect(highlightSegments("Caching and CDN", "")).toEqual([
      { text: "Caching and CDN", match: false },
    ]);
  });

  it("marks the first occurrence of each token, case-insensitively", () => {
    expect(join(highlightSegments("Caching and CDN", "cach cdn"))).toBe(
      "[Cach]ing and [CDN]",
    );
  });

  it("merges overlapping token ranges", () => {
    expect(join(highlightSegments("Load balancing", "load oad bal"))).toBe(
      "[Load] [bal]ancing",
    );
    expect(join(highlightSegments("Caching", "cach achi"))).toBe("[Cachi]ng");
  });

  it("leaves a title with no hit untouched (keyword-only match)", () => {
    expect(join(highlightSegments("CDN edge", "cache"))).toBe("CDN edge");
  });

  it("treats metacharacters literally", () => {
    expect(join(highlightSegments("C++ memory model", "c++"))).toBe(
      "[C++] memory model",
    );
  });
});
