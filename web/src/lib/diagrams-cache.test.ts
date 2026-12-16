/**
 * Topic 3 (`caching-and-cdn`) simulations, ladder options and the edge globe
 * (CONTRACT §17).
 *
 * Every number a simulation shows is one of its section's worked examples, so
 * these tests pin the pure sim module to those values: 3.45 ms at a 95% hit
 * ratio, 200 requests during a 200 ms rebuild, 24,000 reads/s split four ways,
 * 33,333 expiries per second with 30 s of jitter, and so on.
 */
import { describe, expect, it, vi } from "vitest";
import remarkMermaid from "../../plugins/rehype-mermaid.mjs";
import { fromMarkdown } from "mdast-util-from-markdown";
import { SPECS } from "../diagrams/registry";
import { renderSpec } from "../diagrams/render/index";
import { hotKeyReadout, jitterBuckets, stampedeReadout } from "../diagrams/render/sim-cache";
import { type DiagramSpec, type EvictionSim, type FlowSpec, type HotKeySim, type LadderSpec, type StampedeSim, validateSpec } from "../diagrams/schema";
import { average, freshness, hotKey, jitterPeak, missesAfterScan, replay, stampede, stampedeDots } from "../diagrams/sim/cache";

const TOPIC = "caching-and-cdn";
const spec = <T extends DiagramSpec>(stem: string): T => {
  const hit = SPECS.find((e) => e.spec.id === `${TOPIC}/${stem}`);
  if (!hit) throw new Error(`no spec ${stem}`);
  return hit.spec as T;
};

describe("hit ratio", () => {
  it("matches the section: 0.95 × 1 + 0.05 × 50 = 3.45 ms, misses are 2.5 ms of it", () => {
    const r = average(0.95, 1, 50);
    expect(r.avg).toBeCloseTo(3.45, 10);
    expect(r.missPart).toBeCloseTo(2.5, 10);
    expect(r.missPart / r.avg).toBeCloseTo(0.725, 3);
  });
  it("a 99% hit ratio brings the average to 1.49 ms", () => {
    expect(average(0.99, 1, 50).avg).toBeCloseTo(1.49, 10);
  });
});

describe("eviction replay", () => {
  const ev = spec<EvictionSim>("new-eviction-playground");
  it("the table's victims are LRU → B, LFU → C, FIFO → A", () => {
    const victim = Object.fromEntries(ev.victims.map((v) => [v.policy, v.victim]));
    expect(victim).toEqual({ lru: "B", lfu: "C", fifo: "A" });
  });
  it("a one-time scan costs LRU and FIFO every hot key, LFU only one", () => {
    expect(missesAfterScan(replay("lru", ev.replay))).toBe(4);
    expect(missesAfterScan(replay("lfu", ev.replay))).toBe(1);
    expect(missesAfterScan(replay("fifo", ev.replay))).toBe(4);
  });
  it("never holds more than its capacity and replays the whole stream", () => {
    const { capacity, hot, rounds, scan, after } = ev.replay;
    for (const p of ["lru", "lfu", "fifo"] as const) {
      const steps = replay(p, ev.replay);
      expect(steps).toHaveLength(hot.length * (rounds + after) + scan);
      for (const s of steps) expect(s.cache.length).toBeLessThanOrEqual(capacity);
      expect(steps.filter((s) => s.phase === "scan").every((s) => !s.hit)).toBe(true);
    }
  });
});

describe("stampede", () => {
  const sp = spec<StampedeSim>("new-stampede");
  const at = (mode: StampedeSim["initial"]) => stampede(sp.rate, sp.rebuildMs, mode, sp.processes);
  it("1,000 reads/s during a 200 ms rebuild: about 200 arrive, all 200 load without protection", () => {
    expect(at("none")).toEqual({ arrivals: 200, loads: 200, exact: true, waiting: 200, reuse: 0 });
  });
  it("single-flight caps loads at one per process (63); a per-key lock at one", () => {
    expect(at("singleflight").loads).toBe(63);
    expect(at("lock")).toMatchObject({ loads: 1, waiting: 200, reuse: 0 });
  });
  it("stale-while-revalidate and early recompute serve everyone from a copy", () => {
    expect(at("swr")).toMatchObject({ loads: 1, waiting: 0, reuse: 200, exact: true });
    expect(at("xfetch")).toMatchObject({ loads: 1, waiting: 0, reuse: 200, exact: false });
    expect(stampedeReadout(sp.rate, sp.rebuildMs, "xfetch", sp.processes).loads).toBe("about 1");
  });
  it("draws at most 400 dots, one kind per dot", () => {
    for (const rate of [100, 1000, 5000]) {
      const r = stampede(rate, 1000, "singleflight", sp.processes);
      const d = stampedeDots(r);
      expect(d.kinds.length).toBeLessThanOrEqual(400);
      expect(d.kinds.length).toBe(Math.ceil(r.arrivals / d.per));
    }
  });
});

describe("hot key", () => {
  const hk = spec<HotKeySim>("new-hot-key");
  it("one owner is 4,000 reads/s short of its 20,000 capacity", () => {
    expect(hotKey(hk.keyRate, "owner", 1, hk.servers, hk.l1TtlS)).toEqual([24_000]);
    expect(hotKeyReadout(hk, "owner", 1)).toContain("4,000 short");
  });
  it("four copies take about 6,000 reads/s each", () => {
    expect(hotKey(hk.keyRate, "split", 4, hk.servers, hk.l1TtlS)).toEqual([6000, 6000, 6000, 6000]);
    expect(hotKeyReadout(hk, "split", 4)).toContain("within one node's capacity");
    expect(hotKeyReadout(hk, "split", 1)).toContain("still 4,000 over");
  });
  it("a 1 s L1 on 63 servers leaves about 63 reads/s for the shared cache", () => {
    expect(hotKey(hk.keyRate, "l1", hk.copies0, hk.servers, hk.l1TtlS)).toEqual([63]);
  });
});

describe("HTTP freshness", () => {
  it("at age 90 the browser copy (max-age=60) is stale and the shared copy (s-maxage=300) fresh", () => {
    expect(freshness(90, 60, 0)).toBe("stale");
    expect(freshness(90, 300, 0)).toBe("fresh");
  });
  it("stale-while-revalidate adds a grace window after the freshness lifetime", () => {
    expect(freshness(330, 300, 60)).toBe("swr");
    expect(freshness(360, 300, 60)).toBe("stale");
    expect(freshness(330, 300, 0)).toBe("stale");
  });
});

describe("TTL jitter", () => {
  it("a million keys with one TTL expire in the same second", () => {
    expect(jitterPeak(1_000_000, 0)).toBe(1_000_000);
    expect(jitterBuckets(1_000_000, 60, 0, 30, 60).filter(Boolean)).toEqual([1_000_000]);
  });
  it("30 s of jitter spreads them to about 33,333 per second; 20 s to 50,000", () => {
    expect(Math.round(jitterPeak(1_000_000, 30))).toBe(33_333);
    expect(jitterPeak(1_000_000, 20)).toBe(50_000);
  });
  it("every key still expires once, at or below the 60 s limit", () => {
    const b = jitterBuckets(1_000_000, 60, 30, 0, 70);
    expect(b.reduce((s, v) => s + v, 0)).toBeCloseTo(1_000_000, 3);
    expect(b.slice(61).every((v) => v === 0)).toBe(true);
  });
});

describe("latency ladder options", () => {
  const ladder = spec<LadderSpec>("new-latency-ladder");
  it("draws range rows as a faint bar to nsMax, without a human view or budget", () => {
    const html = renderSpec(ladder);
    expect(html).toContain("dg-bar-range");
    expect(html).not.toContain("v-human");
    expect(html).not.toContain("dg-budget");
  });
  it("validation: nsMax above ns, rows within maxNs, a human view needs every row", () => {
    const bad = structuredClone(ladder);
    bad.rows[2].nsMax = bad.rows[2].ns;
    expect(validateSpec(bad, TOPIC, "new-latency-ladder").join("\n")).toMatch(/nsMax must exceed ns/);
    const far = structuredClone(ladder);
    far.maxNs = 1e6;
    expect(validateSpec(far, TOPIC, "new-latency-ladder").join("\n")).toMatch(/runs past maxNs/);
    const half = structuredClone(ladder);
    half.rows[0].human = "1 second";
    expect(validateSpec(half, TOPIC, "new-latency-ladder").join("\n")).toMatch(/human-scale view needs every row/);
  });
});

describe("#### anchors", () => {
  it("places a figure at the end of an h4 section, before the next heading at depth ≤ 4", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const md = [
      "## Telling caches what to keep",
      "### HTTP caching headers",
      "#### Freshness: max-age, s-maxage, and Age",
      "Para one.",
      "#### Storage and revalidation directives",
      "Para two.",
    ].join("\n\n");
    const tree = fromMarkdown(md);
    remarkMermaid()(tree, { path: `/w/src/content/concepts/system-design/${TOPIC}.md` });
    const kids = tree.children as { type: string; value?: string; depth?: number }[];
    const at = kids.findIndex((n) => n.type === "html" && n.value!.includes(`${TOPIC}/new-http-freshness`));
    expect(at).toBeGreaterThan(0);
    expect(kids[at + 1]).toMatchObject({ type: "heading", depth: 4 });
    warn.mockRestore();
  });
});

describe("edge globe (block 18)", () => {
  const flow = spec<FlowSpec>("18-edge-hit-miss");
  it("every mode has legs between real sites, and the parent is marked illustrative", () => {
    const g = flow.view3d!;
    for (const m of flow.modes) {
      expect(g.legs[m.id], m.id).toBeDefined();
      for (const [a, b] of g.legs[m.id]) expect(g.sites[a] && g.sites[b], `${a}→${b}`).toBeTruthy();
    }
    expect(g.sites.parent.illustrative).toBe(true);
    expect(validateSpec(flow, TOPIC, "18-edge-hit-miss")).toEqual([]);
  });
  it("renders a lazy globe behind a 2D/3D toggle", () => {
    const html = renderSpec(flow);
    expect(html).toMatch(/<div class="dg-3d" data-family3d="globe" hidden>/);
    expect(html).toContain('data-view3d="3d"');
  });
});
