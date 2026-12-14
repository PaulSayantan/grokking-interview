/**
 * Quick-check attribution: which authored questions belong to one H2 section.
 *
 * The rule must agree with `tallyStops` in manifest.ts (an H3 ref counts toward
 * its owning H2), or the route panel's count and the quick check's question list
 * would disagree for the same section.
 */
import { describe, it, expect } from "vitest";
import { REF_PREFIX, tallyStops } from "./manifest";
import { sectionOwners, questionsForSection } from "./quickcheck";

const h = (depth: number, slug: string) => ({ depth, slug });
const ref = (anchor: string) => REF_PREFIX + anchor;

const HEADINGS = [
  h(1, "title"),
  h(3, "orphan"), // before any H2: owns nothing and is owned by nothing
  h(2, "intro"),
  h(3, "intro-detail"),
  h(2, "scaling"),
  h(3, "vertical"),
  h(4, "vertical-limits"),
  h(3, "horizontal"),
  h(2, "summary"),
];

describe("sectionOwners", () => {
  const owners = sectionOwners(HEADINGS);

  it("an H2 owns itself", () => {
    expect(owners.get("intro")).toBe("intro");
    expect(owners.get("scaling")).toBe("scaling");
    expect(owners.get("summary")).toBe("summary");
  });

  it("H3+ belong to the nearest preceding H2", () => {
    expect(owners.get("intro-detail")).toBe("intro");
    expect(owners.get("vertical")).toBe("scaling");
    expect(owners.get("vertical-limits")).toBe("scaling");
    expect(owners.get("horizontal")).toBe("scaling");
  });

  it("headings before the first H2 (and the H1) own nothing", () => {
    expect(owners.has("orphan")).toBe(false);
    expect(owners.has("title")).toBe(false);
    expect(owners.size).toBe(7);
  });

  it("an empty heading list maps nothing", () => {
    expect(sectionOwners([]).size).toBe(0);
  });
});

describe("questionsForSection", () => {
  const owners = sectionOwners(HEADINGS);
  const pool = [
    { id: "a", ref: ref("scaling") },
    { id: "b", ref: ref("intro") },
    { id: "c", ref: ref("vertical-limits") },
    { id: "d", ref: "scaling" }, // no prefix
    { id: "e", ref: ref("nowhere") }, // unknown anchor
    { id: "f" }, // no ref at all
    { id: "g", ref: ref("horizontal") },
    { id: "h", ref: ref("orphan") }, // anchor exists but owns nothing
    { id: "i", ref: "other.md#scaling" }, // a different file
    { id: "j", ref: ref("vertical") },
  ];
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

  it("collects the H2's own refs and every H3+ under it, in pool order", () => {
    expect(ids(questionsForSection(pool, owners, "scaling"))).toEqual(["a", "c", "g", "j"]);
    expect(ids(questionsForSection(pool, owners, "intro"))).toEqual(["b"]);
  });

  it("excludes refs without the prefix, unknown anchors and orphan headings", () => {
    const all = ["intro", "scaling", "summary"].flatMap((s) =>
      ids(questionsForSection(pool, owners, s)),
    );
    for (const x of ["d", "e", "f", "h", "i"]) expect(all).not.toContain(x);
  });

  it("a section with no questions, or an id that is not an H2, yields []", () => {
    expect(questionsForSection(pool, owners, "summary")).toEqual([]);
    expect(questionsForSection(pool, owners, "vertical")).toEqual([]);
    expect(questionsForSection(pool, owners, "missing")).toEqual([]);
  });

  it("returns the pool's own objects, not copies", () => {
    expect(questionsForSection(pool, owners, "intro")[0]).toBe(pool[1]);
  });

  it("agrees with the manifest's per-stop counts", () => {
    const counts: Record<string, number> = {};
    for (const q of pool) if (q.ref) counts[q.ref] = (counts[q.ref] ?? 0) + 1;
    const manifest = tallyStops(
      HEADINGS.map((x) => ({ ...x, text: x.slug })),
      counts,
    );
    for (const stop of manifest.stops) {
      expect(questionsForSection(pool, owners, stop.slug)).toHaveLength(stop.questionCount);
    }
  });
});
