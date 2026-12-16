/**
 * Topic 4 (`databases-sql-nosql-sharding-replication`) simulations and the
 * range-consensus globe (CONTRACT §17).
 *
 * Every default reproduces one of the section's worked examples, so these
 * tests pin the pure sim module to those values: W + R > N with N = 3,
 * 24,000 / 32 = 750 increments per key, 3–4 B+tree levels for hundreds of
 * millions of rows, 16 KB / 200 B ≈ 80×, 101 queries ≈ 202 ms, 100 M feed
 * writes, and the 100–110 ms TrueTime interval.
 */
import { describe, expect, it } from "vitest";
import { SPECS } from "../diagrams/registry";
import { renderSpec } from "../diagrams/render/index";
import { pageFormula, quorumView, replagLanes, writeShardReadout } from "../diagrams/render/sim-db";
import { type DiagramSpec, type FlowSpec, type IsolationSim, type QuorumSim, type ReplagSim, type WriteShardSim, validateSpec } from "../diagrams/schema";
import { btreeLevels, commitWaitUntil, feedWrites, nPlusOne, pageAmp, quorum, trueTime, writeShard } from "../diagrams/sim/db";

const TOPIC = "databases-sql-nosql-sharding-replication";
const spec = <T extends DiagramSpec>(stem: string): T => {
  const hit = SPECS.find((e) => e.spec.id === `${TOPIC}/${stem}`);
  if (!hit) throw new Error(`no spec ${stem}`);
  return hit.spec as T;
};
const R3 = ["A", "B", "C"];

describe("quorum", () => {
  it("N = 3, W = 2, R = 2: A and B acknowledge, B and C are read, B overlaps", () => {
    expect(quorum(R3, "D", 2, 2, false)).toEqual({ write: ["A", "B"], read: ["B", "C"], both: ["B"], rule: true });
  });
  it("W + R not greater than N can miss the write: W = 1 reads B and C past A", () => {
    expect(quorum(R3, "D", 1, 2, false).both).toEqual([]);
    expect(quorum(R3, "D", 2, 1, false).both).toEqual([]);
    expect(quorum(R3, "D", 3, 1, false).both).toEqual(["C"]);
  });
  it("a sloppy write on substitute D does not intersect a read of B and C", () => {
    expect(quorum(R3, "D", 2, 2, true)).toMatchObject({ write: ["A", "D"], both: [] });
  });
  it("the readout names the overlapping replica and the version", () => {
    const q = spec<QuorumSim>("new-quorum");
    expect(quorumView(q, 2, 2, false).result).toBe("Read B and C: B holds V2 paid, so the read can expose it with version comparison.");
    expect(quorumView(q, 1, 2, false).ruleText).toBe("W + R = 3, not > N = 3");
  });
});

describe("isolation levels", () => {
  const iso = spec<IsolationSim>("new-isolation");
  const cell = (level: string, anomaly: string) => {
    const l = iso.levels.find((x) => x.id === level)!;
    return { text: l.cells[iso.anomalies.findIndex((a) => a.id === anomaly)], verdict: l.verdicts[iso.anomalies.findIndex((a) => a.id === anomaly)] };
  };
  it("quotes the section's table cells", () => {
    expect(cell("rc", "lost")).toEqual({ text: "Possible with unsafe read-modify-write", verdict: "allowed" });
    expect(cell("si", "skew")).toEqual({ text: "Possible", verdict: "allowed" });
    expect(cell("rr", "phantom").text).toBe("Engine-dependent; the standard permits phantoms");
  });
  it("Serializable prevents every anomaly; Read Committed prevents only dirty reads", () => {
    expect(iso.levels.find((l) => l.id === "ser")!.verdicts.every((v) => v === "prevented")).toBe(true);
    expect(iso.levels.find((l) => l.id === "rc")!.verdicts).toEqual(["prevented", "allowed", "allowed", "allowed", "allowed"]);
  });
  it("the lost update sequence keeps the section's numbers", () => {
    expect(iso.anomalies.find((a) => a.id === "lost")!.steps.join(" ")).toContain("₹120 rather than ₹130");
  });
});

describe("write sharding", () => {
  const ws = spec<WriteShardSim>("new-write-sharding");
  it("24,000 / 32 = 750 per key, below the 1,000-unit limit", () => {
    expect(writeShard(ws.rate, ws.limit, 32)).toEqual({ per: 750, status: "ok", minKeys: 24 });
    expect(writeShardReadout(ws, 32)).toContain("24,000 / 32 = 750 increments/s per key");
  });
  it("24 keys is the no-headroom lower bound; fewer are over the limit", () => {
    expect(writeShard(ws.rate, ws.limit, 24).status).toBe("edge");
    expect(writeShard(ws.rate, ws.limit, 23).status).toBe("over");
  });
});

describe("B+tree depth", () => {
  it("hundreds of millions of rows stay about 3–4 levels deep at high fan-out", () => {
    expect(btreeLevels(3e8, 500)).toEqual([1, 3, 1200, 600000]);
    expect(btreeLevels(3e8, 1000)).toHaveLength(3);
    expect(btreeLevels(3e8, 100)).toHaveLength(5);
  });
  it("always ends in one root page", () => {
    for (const rows of [1, 99, 1e3, 1e9]) expect(btreeLevels(rows, 500)[0]).toBe(1);
  });
});

describe("page-write amplification", () => {
  const pw = { pageBytes: 16000, pageLabel: "16 KB" };
  it("16 KB / 200-byte change ≈ 80×; 16 KB / 4 KB change = 4×", () => {
    expect(pageAmp(16000, 200)).toBe(80);
    expect(pageAmp(16000, 4000)).toBe(4);
    expect(pageFormula(pw, 200)).toBe("16 KB page / 200-byte change ≈ 80×");
    expect(pageFormula(pw, 4000)).toBe("16 KB page / 4 KB change ≈ 4×");
  });
});

describe("N+1 round trips", () => {
  it("100 orders at 2 ms: 101 calls ≈ 202 ms against 2 calls ≈ 4 ms", () => {
    expect(nPlusOne(100, 2)).toEqual({ perOrder: { calls: 101, ms: 202 }, batched: { calls: 2, ms: 4 } });
  });
});

describe("replication acknowledgement", () => {
  const rl = spec<ReplagSim>("new-replication-ack");
  it("async leaves C at P16, so a read from C returns created", () => {
    const html = replagLanes(rl, "async", "read");
    expect(html).toMatch(/data-id="C"[\s\S]*?P16[\s\S]*?read returns created/);
  });
  it("only the leader fails in the failure scenario", () => {
    expect(replagLanes(rl, "one", "fail").match(/is-down/g)).toHaveLength(1);
  });
});

describe("feed fan-out and TrueTime", () => {
  it("100 M followers: 100 M feed writes pushed, one stored copy pulled", () => {
    expect(feedWrites(1e8, "push")).toBe(1e8);
    expect(feedWrites(1e8, "pull")).toBe(1);
  });
  it("a 105 ± 5 ms reading means 100–110 ms; timestamp 110 is safe only past a 115 ms reading", () => {
    expect(trueTime(105, 5, 110)).toEqual({ earliest: 100, latest: 110, safe: false });
    expect(trueTime(115, 5, 110).safe).toBe(false);
    expect(commitWaitUntil(105, 5, 110, 0.5)).toBe(115.5);
  });
});

describe("rendering and validation", () => {
  const stems = ["quorum", "isolation", "write-sharding", "btree-depth", "page-write", "n-plus-one", "replication-ack", "feed-fanout", "truetime"];
  it.each(stems)("new-%s renders its sim with a text version", (stem) => {
    const s = spec(`new-${stem}`);
    const html = renderSpec(s);
    expect(html).toContain('data-sim="');
    expect(html).toContain('class="dg-text"');
    expect(validateSpec(s, TOPIC, `new-${stem}`)).toEqual([]);
  });
  it("rejects W outside 1..N and keys outside the slider", () => {
    const q = structuredClone(spec<QuorumSim>("new-quorum"));
    q.w0 = 4;
    expect(validateSpec(q, TOPIC, "new-quorum").join("\n")).toMatch(/W and R must be within 1..N/);
    const ws = structuredClone(spec<WriteShardSim>("new-write-sharding"));
    ws.keys0 = 99;
    expect(validateSpec(ws, TOPIC, "new-write-sharding").join("\n")).toMatch(/bad write-shard inputs/);
  });
  it("block 24's globe has legs or failing legs for every mode", () => {
    const flow = spec<FlowSpec>("24-consensus-range");
    const g = flow.view3d!;
    for (const m of flow.modes) expect((g.legs[m.id]?.length ?? 0) + (g.failing?.[m.id]?.length ?? 0), m.id).toBeGreaterThan(0);
    expect(Object.values(g.sites).every((s) => s.illustrative)).toBe(true);
    expect(validateSpec(flow, TOPIC, "24-consensus-range")).toEqual([]);
  });
});
