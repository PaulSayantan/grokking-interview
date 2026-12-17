/**
 * Topic 5 (`cap-theorem-and-consistency`) simulations and globes (CONTRACT §17).
 *
 * Every default reproduces one of the section's worked examples, so these
 * tests pin the pure sim module to those values: the majority table (3→2/1,
 * 4→3/1, 5→3/2, 6→4/2), G-Counter [5,3] = 8 and idempotent redelivery, 10 − 8
 * − 8 = −6 seats, the cart siblings and the ordered pair, LOCAL_QUORUM in
 * us-east versus eu-west, the new-old inversion and its repair, and a Merkle
 * descent of 7 comparisons for one differing leaf of 8.
 */
import { describe, expect, it } from "vitest";
import { SPECS } from "../diagrams/registry";
import { renderSpec } from "../diagrams/render/index";
import { clView, likesView, majorityCaption, majorityView, merkleView, seatsView, vclockCaption } from "../diagrams/render/sim-consistency";
import { type ClSim, type CounterSim, type DiagramSpec, type FlowSpec, type MajoritySim, type MerkleSim, type SessionSim, type VClockSim, validateSpec } from "../diagrams/schema";
import {
  compareVectors,
  hash4,
  inversion,
  majority,
  merkleDiff,
  merkleTrees,
  mergeMax,
  minimalSets,
  overlap,
  type Replica,
  satisfies,
  seats,
  split,
  sum,
  tolerated,
} from "../diagrams/sim/consistency";

const TOPIC = "cap-theorem-and-consistency";
const spec = <T extends DiagramSpec>(stem: string): T => {
  const hit = SPECS.find((e) => e.spec.id === `${TOPIC}/${stem}`);
  if (!hit) throw new Error(`no spec ${stem}`);
  return hit.spec as T;
};
const TWO_DC: Replica[] = [
  { id: "US1", dc: "us-east" },
  { id: "US2", dc: "us-east" },
  { id: "US3", dc: "us-east" },
  { id: "EU1", dc: "eu-west" },
  { id: "EU2", dc: "eu-west" },
  { id: "EU3", dc: "eu-west" },
];
const ONE_DC: Replica[] = [
  { id: "R1", dc: "dc1" },
  { id: "R2", dc: "dc1" },
  { id: "R3", dc: "dc1" },
];

describe("majority", () => {
  it("matches the section's table: 3→2/1, 4→3/1, 5→3/2, 6→4/2", () => {
    expect([3, 4, 5, 6].map((n) => [majority(n), tolerated(n)])).toEqual([
      [2, 1],
      [3, 1],
      [3, 2],
      [4, 2],
    ]);
  });
  it("a four-node cluster split two and two has no majority; five can progress with three", () => {
    expect(split(4, 2)).toEqual({ a: false, b: false, need: 3 });
    expect(split(5, 3)).toEqual({ a: true, b: false, need: 3 });
    expect(majorityView(4, 2).readout).toMatch(/neither side reaches 3/);
  });
  it("presets caption either side of their split", () => {
    const m = spec<MajoritySim>("new-majority");
    expect(majorityCaption(m, 5, 2)).toBe(majorityCaption(m, 5, 3));
    expect(majorityCaption(m, 4, 2)).toBe("A four-node cluster split two and two has no majority.");
    expect(majorityCaption(m, 7, 3)).toMatch(/fewer replicas than a majority/);
  });
});

describe("counters", () => {
  it("G-Counter: [5,0] and [0,3] merge to [5,3] and display 8", () => {
    expect(mergeMax([5, 0], [0, 3])).toEqual([5, 3]);
    expect(sum(mergeMax([5, 0], [0, 3]))).toBe(8);
  });
  it("redelivering A's [5,0] keeps [5,3]", () => {
    expect(mergeMax(mergeMax([5, 0], [0, 3]), [5, 0])).toEqual([5, 3]);
    expect(likesView(["A", "B"], 5, 3, "repeat").readout).toMatch(/stays \[A=5, B=3\], still 8/);
  });
  it("one number per region keeps 5 and discards 3 likes", () => {
    expect(likesView(["A", "B"], 5, 3, "naive").readout).toMatch(/max\(5, 3\) = 5\. The merge has discarded 3 likes\./);
  });
  it("PN-Counter: 10 seats with 8 sold in each region merges to −6; escrow never goes below zero", () => {
    expect(seats(10, 8, 8).left).toBe(-6);
    expect(seats(10, 8, 8, 5)).toEqual({ left: 0, soldA: 5, soldB: 5 });
    const g = spec<CounterSim>("new-gcounter");
    expect(seatsView(g, 8, 8, "none").readout).toMatch(/10 − 8 − 8 = -6/);
    expect(seatsView(g, 8, 8, "escrow").readout).toMatch(/A sells 5 and refuses 3; B sells 5 and refuses 3\. 0 seats left\./);
  });
});

describe("vector clocks", () => {
  it("[A:1, B:0] and [A:0, B:1] are concurrent; [A:2, B:1] dominates [A:1, B:1]", () => {
    expect(compareVectors([1, 0], [0, 1])).toBe("concurrent");
    expect(compareVectors([2, 1], [1, 1])).toBe("dominates");
    expect(compareVectors([1, 1], [2, 1])).toBe("dominated");
    expect(compareVectors([1, 1], [1, 1])).toBe("equal");
  });
  it("captions use the preset's own text, otherwise the relation's", () => {
    const v = spec<VClockSim>("new-vclock");
    expect(vclockCaption(v, [1, 0], [0, 1])).toBe(v.presets[0].caption);
    expect(vclockCaption(v, [3, 0], [0, 3])).toBe(v.captions.concurrent);
  });
});

describe("consistency levels", () => {
  it("LOCAL_QUORUM counts 2 of 3 local replicas; QUORUM 4 of 6; EACH_QUORUM 2 in each", () => {
    expect(minimalSets(TWO_DC, "LOCAL_QUORUM", "us-east")[0].map((r) => r.id)).toEqual(["US1", "US2"]);
    expect(minimalSets(TWO_DC, "QUORUM", "us-east")[0]).toHaveLength(4);
    expect(minimalSets(TWO_DC, "EACH_QUORUM", "us-east")[0]).toHaveLength(4);
    expect(satisfies(TWO_DC.slice(3, 5), TWO_DC, "LOCAL_QUORUM", "us-east")).toBe(false);
  });
  it("LOCAL_QUORUM write in us-east and LOCAL_QUORUM read in eu-west can be disjoint", () => {
    const o = overlap(TWO_DC, "LOCAL_QUORUM", "us-east", "LOCAL_QUORUM", "eu-west");
    expect(o.guaranteed).toBe(false);
    expect(o.write.every((r) => r.dc === "us-east") && o.read.every((r) => r.dc === "eu-west")).toBe(true);
  });
  it("RF 3: QUORUM/QUORUM always overlaps; ONE/ONE can hit different replicas", () => {
    expect(overlap(ONE_DC, "QUORUM", "dc1", "QUORUM", "dc1").guaranteed).toBe(true);
    expect(overlap(ONE_DC, "ONE", "dc1", "ONE", "dc1").guaranteed).toBe(false);
  });
  it("EACH_QUORUM write meets a LOCAL_QUORUM read in eu-west; QUORUM write can still miss it", () => {
    expect(overlap(TWO_DC, "EACH_QUORUM", "us-east", "LOCAL_QUORUM", "eu-west").guaranteed).toBe(true);
    expect(overlap(TWO_DC, "QUORUM", "us-east", "LOCAL_QUORUM", "eu-west").guaranteed).toBe(false);
  });
  it("the default view reproduces the section's example", () => {
    const c = spec<ClSim>("new-cl");
    const t = c.topologies.find((x) => x.id === c.topology0)!;
    expect(clView(t, c.write0, c.read0, "eu-west").readout).toBe(
      "A write at LOCAL_QUORUM in us-east can return after US1 and US2 acknowledge, and a read at LOCAL_QUORUM in eu-west can be answered by EU1 and EU2: no replica in common, so the read can return an older value.",
    );
  });
});

describe("new-old inversion", () => {
  it("without repair X returns v1 and Y then returns v0: not linearizable", () => {
    const r = inversion(false);
    expect(r.steps[3]).toEqual({ replicas: ["v1", "v0", "v0"], x: "v1", y: "v0" });
    expect(r.linearizable).toBe(false);
  });
  it("writing v1 back to a quorum before returning lets Y see v1", () => {
    const r = inversion(true);
    expect(r.steps[2].replicas).toEqual(["v1", "v1", "v0"]);
    expect(r.steps[3].y).toBe("v1");
    expect(r.linearizable).toBe(true);
  });
});

describe("Merkle repair", () => {
  it("equal trees stop at the root", () => {
    expect(merkleDiff(8, [])).toEqual({ compared: [1], differing: [], repair: [] });
  });
  it.each([0, 1, 2, 3, 4, 5, 6, 7])("one differing leaf (%i) takes 7 comparisons and repairs only that range", (i) => {
    const d = merkleDiff(8, [i]);
    expect(d.compared).toHaveLength(7);
    expect(d.repair).toEqual([i]);
  });
  it("every leaf differing looks at all 15 nodes", () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7];
    expect(merkleDiff(8, all).compared).toHaveLength(15);
    expect(merkleDiff(8, all).repair).toEqual(all);
  });
  it("hashes are stable 4-hex digests and every differing range changes its ancestors", () => {
    expect(hash4("range-0-v1")).toMatch(/^[0-9a-f]{4}$/);
    const { a, b } = merkleTrees(8, [5]);
    for (const i of [13, 6, 3, 1]) expect(a[i]).not.toBe(b[i]);
    expect(merkleView(8, [5]).readout).toBe("Compared 7 of 15 hashes. Repair range 6; every other range is skipped.");
    expect(spec<MerkleSim>("new-merkle").diff0).toEqual([5]);
  });
});

describe("rendering and validation", () => {
  const stems = ["majority", "gcounter", "vclock", "cl", "inversion", "merkle", "session"];
  it.each(stems)("new-%s renders its sim with a text version", (stem) => {
    const s = spec(`new-${stem}`);
    const html = renderSpec(s);
    expect(html).toContain('data-sim="');
    expect(html).toContain('class="dg-text"');
    expect(validateSpec(s, TOPIC, `new-${stem}`)).toEqual([]);
  });
  it("rejects bad inputs", () => {
    const m = structuredClone(spec<MajoritySim>("new-majority"));
    m.presets[0].side = m.presets[0].n;
    expect(validateSpec(m, TOPIC, "new-majority").join("\n")).toMatch(/out of range/);
    const mk = structuredClone(spec<MerkleSim>("new-merkle"));
    mk.leaves = 6;
    expect(validateSpec(mk, TOPIC, "new-merkle").join("\n")).toMatch(/power of two/);
    const ss = structuredClone(spec<SessionSim>("new-session"));
    ss.guarantees[0].routes[0].target = "nowhere";
    expect(validateSpec(ss, TOPIC, "new-session").join("\n")).toMatch(/unknown replica/);
  });
  it.each(["01-cap-partition", "13-local-quorum"])("%s's globe has legs or failing legs for every mode", (stem) => {
    const flow = spec<FlowSpec>(stem);
    const g = flow.view3d!;
    for (const m of flow.modes) expect((g.legs[m.id]?.length ?? 0) + (g.failing?.[m.id]?.length ?? 0), m.id).toBeGreaterThan(0);
    expect(validateSpec(flow, TOPIC, stem)).toEqual([]);
  });
});
