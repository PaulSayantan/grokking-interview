/**
 * /catalog's filter state (CONTRACT.md §15.14): the URL it lives in
 * (`?q=&status=&track=&view=`), the domain status each filter reads, and the
 * search that matches domain titles, blurbs, group labels and topic titles.
 *
 * The URL is user input (a shared link, a hand-edited address), so every parse
 * path is exercised with junk: unknown values fall back to the defaults, never
 * to an empty page.
 */
import { describe, it, expect } from "vitest";
import {
  DEFAULT_FILTERS,
  MAX_QUERY,
  STATUSES,
  VIEWS,
  parseFilters,
  serializeFilters,
  sameFilters,
  normalizeQuery,
  queryTerms,
  foldText,
  domainStatus,
  statusMatches,
  searchDomain,
  type CatalogFilters,
} from "./catalog-filters";

const TRACK_KEYS = ["design", "frameworks", "platform"] as const;
const parse = (s: string) => parseFilters(s, TRACK_KEYS);

describe("parseFilters", () => {
  it("an empty query string is the defaults", () => {
    expect(parse("")).toEqual(DEFAULT_FILTERS);
    expect(parse("?")).toEqual(DEFAULT_FILTERS);
    expect(DEFAULT_FILTERS).toEqual({ q: "", status: "all", track: "all", view: "grouped" });
  });

  it("reads every field, with or without the leading ?", () => {
    const want: CatalogFilters = { q: "cache", status: "in-progress", track: "design", view: "flat" };
    expect(parse("?q=cache&status=in-progress&track=design&view=flat")).toEqual(want);
    expect(parse("q=cache&status=in-progress&track=design&view=flat")).toEqual(want);
    expect(parseFilters(new URLSearchParams("q=cache&status=in-progress&track=design&view=flat"), TRACK_KEYS)).toEqual(want);
  });

  it("falls back per field on unknown values (a junk link never empties the page)", () => {
    expect(parse("?status=started&track=nope&view=grid")).toEqual(DEFAULT_FILTERS);
    expect(parse("?status=MASTERED")).toMatchObject({ status: "all" });
    expect(parse("?track=__proto__")).toMatchObject({ track: "all" });
    expect(parse("?status=mastered&track=nope")).toMatchObject({ status: "mastered", track: "all" });
  });

  it("decodes, trims, collapses and caps the query", () => {
    expect(parse("?q=%20%20event%20%20%20sourcing%20").q).toBe("event sourcing");
    expect(parse("?q=http%2F2+%26+tls").q).toBe("http/2 & tls");
    expect(parse(`?q=${"x".repeat(500)}`).q).toHaveLength(MAX_QUERY);
  });

  it("uses the first value when a key repeats", () => {
    expect(parse("?view=flat&view=grouped")).toMatchObject({ view: "flat" });
  });

  it("ignores unrelated parameters", () => {
    expect(parse("?utm_source=x&q=k8s")).toEqual({ ...DEFAULT_FILTERS, q: "k8s" });
  });
});

describe("serializeFilters", () => {
  it("is empty for the defaults, so the clean URL stays clean", () => {
    expect(serializeFilters(DEFAULT_FILTERS)).toBe("");
  });

  it("writes only what differs from the defaults, in a stable order", () => {
    expect(serializeFilters({ ...DEFAULT_FILTERS, view: "flat" })).toBe("?view=flat");
    expect(serializeFilters({ q: "cache", status: "mastered", track: "design", view: "flat" })).toBe(
      "?q=cache&status=mastered&track=design&view=flat",
    );
  });

  it("normalises the query it writes (a blank query is no query)", () => {
    expect(serializeFilters({ ...DEFAULT_FILTERS, q: "   " })).toBe("");
    expect(serializeFilters({ ...DEFAULT_FILTERS, q: "  rate   limiter " })).toBe("?q=rate+limiter");
  });

  it("round-trips through parseFilters for every status, view and track", () => {
    for (const status of STATUSES) {
      for (const view of VIEWS) {
        for (const track of ["all", ...TRACK_KEYS]) {
          const f: CatalogFilters = { q: "a&b=c / d?", status, track, view };
          expect(parse(serializeFilters(f))).toEqual(f);
        }
      }
    }
  });
});

describe("sameFilters", () => {
  it("compares all four fields", () => {
    expect(sameFilters(DEFAULT_FILTERS, { ...DEFAULT_FILTERS })).toBe(true);
    expect(sameFilters(DEFAULT_FILTERS, { ...DEFAULT_FILTERS, q: "x" })).toBe(false);
    expect(sameFilters(DEFAULT_FILTERS, { ...DEFAULT_FILTERS, view: "flat" })).toBe(false);
  });
});

describe("normalizeQuery, foldText and queryTerms", () => {
  it("normalizeQuery trims, collapses whitespace and caps the length", () => {
    expect(normalizeQuery("  a \t b\n")).toBe("a b");
    expect(normalizeQuery("y".repeat(200))).toHaveLength(MAX_QUERY);
  });

  it("foldText lowercases, strips accents and turns punctuation into spaces", () => {
    expect(foldText("Café — HTTP/2 & gRPC")).toBe("cafe http 2 grpc");
    expect(foldText("CI/CD")).toBe("ci cd");
  });

  it("queryTerms folds the query and lightly stems the longer words", () => {
    expect(queryTerms("Cache")).toEqual(["cach"]);
    expect(queryTerms("queues sharding")).toEqual(["queu", "shard"]);
    expect(queryTerms("rest api")).toEqual(["rest", "api"]); // short words are left alone
    expect(queryTerms("   ")).toEqual([]);
    expect(queryTerms("ci/cd")).toEqual(["ci", "cd"]);
  });
});

describe("domainStatus and statusMatches", () => {
  const b = (mastered: number, familiar: number, attempted: number, total: number) => ({
    mastered,
    familiar,
    attempted,
    none: total - mastered - familiar - attempted,
    total,
  });

  it("no-record when no topic has a record (never 'not started': the store is per browser)", () => {
    expect(domainStatus(b(0, 0, 0, 16))).toBe("no-record");
  });

  it("in-progress when any topic is touched and not all are mastered", () => {
    expect(domainStatus(b(0, 0, 1, 16))).toBe("in-progress");
    expect(domainStatus(b(15, 1, 0, 16))).toBe("in-progress");
  });

  it("mastered only when every topic is", () => {
    expect(domainStatus(b(16, 0, 0, 16))).toBe("mastered");
  });

  it("an empty domain has no record", () => {
    expect(domainStatus(b(0, 0, 0, 0))).toBe("no-record");
  });

  it("statusMatches: all lets everything through; the rest match exactly", () => {
    for (const s of ["in-progress", "no-record", "mastered"] as const) {
      expect(statusMatches("all", s)).toBe(true);
      expect(statusMatches(s, s)).toBe(true);
    }
    expect(statusMatches("mastered", "in-progress")).toBe(false);
    expect(statusMatches("no-record", "mastered")).toBe(false);
  });
});

describe("searchDomain", () => {
  const doc = {
    title: "System Design",
    blurb: "Scaling, caching, consistency and messaging.",
    groups: ["Core Topics", "AWS System Design"],
    topics: ["Caching and CDN", "Rate Limiting", "Distributed Cache Design", "Message Queues", "Event Sourcing"],
  };

  it("an empty query matches everything and lists no topics", () => {
    expect(searchDomain(doc, "")).toEqual({ hit: true, topics: [] });
  });

  it("matches topic titles and returns their indices in order", () => {
    expect(searchDomain(doc, "cache")).toEqual({ hit: true, topics: [0, 2] });
    expect(searchDomain(doc, "QUEUE")).toEqual({ hit: true, topics: [3] });
  });

  it("matches the title, blurb and group labels without claiming a topic", () => {
    expect(searchDomain(doc, "system design")).toEqual({ hit: true, topics: [] });
    expect(searchDomain(doc, "consistency")).toEqual({ hit: true, topics: [] });
    expect(searchDomain(doc, "aws")).toEqual({ hit: true, topics: [] });
  });

  it("needs every term somewhere in the domain, and every term in a topic to list it", () => {
    expect(searchDomain(doc, "event sourcing")).toEqual({ hit: true, topics: [4] });
    expect(searchDomain(doc, "cache aws")).toEqual({ hit: true, topics: [] });
    expect(searchDomain(doc, "cache kubernetes")).toEqual({ hit: false, topics: [] });
  });

  it("a miss is a miss", () => {
    expect(searchDomain(doc, "zookeeper")).toEqual({ hit: false, topics: [] });
  });
});
