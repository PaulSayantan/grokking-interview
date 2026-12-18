/**
 * Topic 6 (`message-queues-and-async`) simulations and the partition-lag 3D
 * markup (CONTRACT §17).
 *
 * Every default reproduces one of the section's worked examples, so these
 * tests pin the pure sim module to those values: 12 partitions over 4 and 5
 * members, +1,200/s lag and a 60 s drain of 72,000; 27 worst-case attempts,
 * 1.75 mean and the 10% budget; the clickstream sizing table; the 12:04:50
 * click and a 30 s watermark; 42 % 8 vs 42 % 16; eager vs cooperative over
 * 48 partitions and the 350 s poll; and Little's Law, M/M/1 and the 120 s drain.
 */
import { describe, expect, it } from "vitest";
import { SPECS } from "../diagrams/registry";
import { renderSpec } from "../diagrams/render/index";
import { capView, groupView, layersView, loadView, rebalanceView, waitView, windowsView } from "../diagrams/render/sim-mq";
import { type DiagramSpec, type GroupSim, type MqCapSim, type RetryAmpSim, type WindowsSim, validateSpec } from "../diagrams/schema";
import {
  ackOutcome,
  amplification,
  assign,
  capacity,
  drain,
  little,
  meanAttempts,
  mm1Wait,
  moved,
  partitionOf,
  perSuffix,
  pollCheck,
  rebalance,
  retryLoad,
  runGroup,
  tumble,
  visibility,
} from "../diagrams/sim/mq";

const TOPIC = "message-queues-and-async";
const spec = <T extends DiagramSpec>(stem: string): T => {
  const hit = SPECS.find((e) => e.spec.id === `${TOPIC}/${stem}`);
  if (!hit) throw new Error(`no spec ${stem}`);
  return hit.spec as T;
};

describe("consumer group", () => {
  it("12 partitions: four members own three each; a fifth gives 3/3/2/2/2; members past 12 sit idle", () => {
    expect(assign(12, 4).map((p) => p.length)).toEqual([3, 3, 3, 3]);
    expect(assign(12, 5).map((p) => p.length)).toEqual([3, 3, 2, 2, 2]);
    expect(assign(12, 16).filter((p) => p.length === 0)).toHaveLength(4);
  });
  it("6,000/s in and 1,200/s per member: four members fall behind by 1,200/s", () => {
    const r = runGroup(12, 4, 6000, 1200, 0, 60);
    expect(r.rate).toBeCloseTo(1200, 6);
    expect(r.total[10]).toBeCloseTo(12000, 6);
  });
  it("six members clear a 72,000 backlog in about a minute", () => {
    const r = runGroup(12, 6, 6000, 1200, 72000, 120);
    expect(r.rate).toBeCloseTo(-1200, 6);
    expect(r.clearAt).toBe(60);
  });
  it("the readouts name the section's numbers", () => {
    const g = spec<GroupSim>("new-group");
    expect(groupView(g, 4, 0, 30).readout).toMatch(/lag grows by about 1,200 records\/s/);
    expect(groupView(g, 5, 0, 30).readout).toMatch(/Members with 3 partitions fall behind while those with 2 keep up/);
    expect(groupView(g, 6, 72000, 0).readout).toMatch(/72,000 queued records clear in about 60 s/);
    expect(groupView(g, 16, 0, 0).readout).toMatch(/4 members sit idle/);
  });
});

describe("retry amplification", () => {
  it("3 × 3 × 3 = 27 attempts at the deepest service", () => {
    expect(amplification(3, 3)).toBe(27);
    expect(layersView(3, 3).readout).toMatch(/3 × 3 × 3 = 27/);
  });
  it("a 50% failure chance with three attempts averages 1.75, 17,500/s at 10,000/s", () => {
    expect(meanAttempts(0.5, 3)).toBeCloseTo(1.75, 9);
    expect(retryLoad(10000, 0.5, 3, null).total).toBeCloseTo(17500, 6);
  });
  it("a 10% budget allows 1,000 retries (11,000/s); 7,000 + 700 fits an 8,000/s downstream", () => {
    expect(retryLoad(10000, 0.5, 3, 0.1).total).toBeCloseTo(11000, 6);
    const r = spec<RetryAmpSim>("new-retryamp");
    expect(loadView(r, 0.5, 10000, true, true).over).toBe(true);
    expect(loadView(r, 0.5, 7000, true, true).over).toBe(false);
  });
});

describe("capacity", () => {
  it("reproduces the clickstream table", () => {
    const c = capacity({ users: 100e6, eventsPerUser: 50, bytes: 500, peak: 3, partitionMBs: 10, days: 7, copies: 3, perConsumer: 8000 });
    expect(c.perDay).toBe(5e9);
    expect(Math.round(c.avg)).toBe(57870);
    expect(Math.round(c.peak / 1000)).toBe(174);
    expect(Math.round(c.avgMBs)).toBe(29);
    expect(Math.round(c.peakMBs)).toBe(87);
    expect(c.partitions).toBe(9);
    expect(c.dayTB).toBeCloseTo(2.5, 9);
    expect(c.retainedTB).toBeCloseTo(52.5, 9);
    expect(Math.round(c.followerMBs)).toBe(174);
    expect(c.consumers).toBe(22);
  });
  it("the spec defaults point at that example", () => {
    const m = spec<MqCapSim>("new-mqcap");
    expect(capView(m, m.i0).readout).toMatch(/about 174,000 events\/s.*22 active consumers.*9 partitions/);
  });
});

describe("event-time windows", () => {
  it("a 30 s watermark publishes 12:00–12:05 when the 12:05:30 click arrives, with the 12:04:50 click counted", () => {
    const w = spec<WindowsSim>("new-windows");
    const r = tumble(w.clicks, w.size, 30);
    expect(r.publishedAt).toBe(331);
    expect(r.counted).toEqual(["A", "B", "E"]);
    expect(r.marks.find((m) => m.id === "F")?.watermark).toBe(300);
  });
  it("with no delay the 12:04:50 click arrives late; with 60 s the window stays open", () => {
    const w = spec<WindowsSim>("new-windows");
    expect(tumble(w.clicks, w.size, 0).late).toEqual(["E"]);
    expect(windowsView(w, 0).status).toBe("late");
    expect(windowsView(w, 60).status).toBe("pending");
  });
});

describe("ack, visibility and partitions", () => {
  it("acknowledge first loses the job; commit first repeats it; a stable ID applies it once", () => {
    expect(ackOutcome("ack-first", "between")).toMatchObject({ invoices: 0, guarantee: "at-most-once" });
    expect(ackOutcome("commit-first", "between")).toMatchObject({ invoices: 2, guarantee: "at-least-once" });
    expect(ackOutcome("idempotent", "between")).toMatchObject({ invoices: 1, guarantee: "effectively-once" });
  });
  it("a 45 s job outlives the 30 s default visibility timeout unless it extends it", () => {
    expect(visibility(45, 30, false)).toEqual({ overlap: true, secondAt: 30 });
    expect(visibility(45, 30, true).overlap).toBe(false);
  });
  it("42 % 8 = 2 but 42 % 16 = 10; doubling partitions moves half the keys; 8 salts give 1,000/s", () => {
    expect([partitionOf(42, 8), partitionOf(42, 16)]).toEqual([2, 10]);
    expect(moved(8, 16)).toBe(0.5);
    expect(perSuffix(8000, 8)).toBe(1000);
  });
});

describe("rebalance and queueing", () => {
  it("one of six members leaves 48 partitions: eager revokes 48, cooperative moves 8 to 2 × 9 + 3 × 10", () => {
    expect(rebalance(48, 6, "eager").revoked).toBe(48);
    const c = rebalance(48, 6, "cooperative");
    expect([c.revoked, c.moved]).toEqual([8, 8]);
    expect(c.after.map((p) => p.length).sort()).toEqual([10, 10, 10, 9, 9].sort());
    expect(rebalanceView(48, 6, "cooperative").readout).toMatch(/2 × 9 \+ 3 × 10/);
    expect(rebalance(48, 6, "static-dead").idle).toBe(8);
  });
  it("500 records × 0.7 s = 350 s exceeds the 5-minute poll interval; 300 records = 210 s", () => {
    expect(pollCheck(500, 700, 300)).toEqual({ seconds: 350, over: true });
    expect(pollCheck(300, 700, 300)).toEqual({ seconds: 210, over: false });
  });
  it("L = 2,000 × 0.25 = 500; M/M/1 waits 10 ms at 50% and 190 ms at 95%; 60,000 drains in 120 s", () => {
    expect(little(2000, 0.25)).toBe(500);
    expect(mm1Wait(0.5, 100) * 1000).toBeCloseTo(10, 9);
    expect(mm1Wait(0.95, 100) * 1000).toBeCloseTo(190, 6);
    expect(drain(60000, 2500, 2000)).toBe(120);
    expect(drain(60000, 2000, 2000)).toBeNull();
  });
});

describe("rendering and validation", () => {
  const stems = ["group", "retryamp", "mqcap", "windows", "ack", "remap", "rebalance", "queue"];
  it.each(stems)("new-%s renders its sim with a text version", (stem) => {
    const s = spec(`new-${stem}`);
    const html = renderSpec(s);
    expect(html).toContain(`data-sim="`);
    expect(html).toContain('class="dg-text"');
    expect(validateSpec(s, TOPIC, `new-${stem}`)).toEqual([]);
  });
  it("the consumer-group sim carries the lag 3D host and the 3D head tag", () => {
    const html = renderSpec(spec("new-group"));
    expect(html).toContain('data-family3d="lag"');
    expect(html).toContain('class="dg-3d-tag"');
    expect(html).toContain('data-view3d="3d"');
  });
  it("compares the M/M/1 wait with 50% only away from 50%", () => {
    expect(waitView(0.5, 100).readout).toMatch(/10 ms mean wait in line\.$/);
    expect(waitView(0.95, 100).readout).toContain("190 ms mean wait in line, 19 times the wait at 50%.");
    expect(waitView(0.2, 100).readout).toContain("less than the 10 ms at 50%.");
  });
  it("keeps Greek symbols lowercase inside uppercase labels", () => {
    const html = renderSpec(spec("new-queue"));
    for (const c of ["λ", "ρ", "μ"]) expect(html).toContain(`<span class="dg-sym-lc">${c}</span>`);
  });
  it("rejects bad inputs", () => {
    const g = structuredClone(spec<GroupSim>("new-group"));
    g.presets[0].members = 99;
    expect(validateSpec(g, TOPIC, "new-group").join("\n")).toMatch(/out of range/);
    const w = structuredClone(spec<WindowsSim>("new-windows"));
    w.clicks[0].arrival = w.clicks[0].event - 1;
    expect(validateSpec(w, TOPIC, "new-windows").join("\n")).toMatch(/arrives before it happens/);
  });
});
