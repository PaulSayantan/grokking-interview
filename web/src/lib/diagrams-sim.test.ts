/**
 * Topic 2 simulations and the 3D layer (CONTRACT §17).
 *
 * Every number a simulation shows is one of its section's worked examples, so
 * these tests pin the pure sim modules to those values (Amdahl 15.4 at N=63,
 * 3 of 14 ring keys move, 16 of 20 keys move under hash % N, 10 of 31 Maglev
 * slots change, 62 + 1 servers for 80k QPS, ...). The WebGL views have no
 * unit tests of their own: their geometry is the pure `geo` module tested
 * here, and their markup contract (2D/3D buttons, hidden host, scene JSON) is
 * pinned on the rendered figures.
 */
import { describe, expect, it } from "vitest";
import { SPECS } from "../diagrams/registry";
import { renderSpec } from "../diagrams/render/index";
import { type DiagramSpec, type FlowSpec, type MaglevSim, type RingSim, validateSpec } from "../diagrams/schema";
import { BACKENDS, TICKS, simulate } from "../diagrams/sim/arena";
import { concurrency, servers } from "../diagrams/sim/capacity";
import { arcPoints, framingPolar, ll } from "../diagrams/sim/geo";
import { changedSlots, maglevTable } from "../diagrams/sim/maglev";
import { admitted, backlog, burst } from "../diagrams/sim/overload";
import { moduloMoved, moved, owner, vnodes } from "../diagrams/sim/ring";
import { capacity, firstReaching, uslPeak } from "../diagrams/sim/scaling";

const TOPIC = "scalability-and-load-balancing";
const spec = <T extends DiagramSpec>(stem: string): T => {
  const hit = SPECS.find((e) => e.spec.id === `${TOPIC}/${stem}`);
  if (!hit) throw new Error(`no spec ${stem}`);
  return hit.spec as T;
};
const radius = (p: number[]) => Math.hypot(p[0], p[1], p[2]);

describe("scaling laws", () => {
  const amdahl = { kind: "amdahl", s: 0.05 } as const;
  it("matches the section's Amdahl figures for a 5% serial fraction", () => {
    expect(capacity(amdahl, 40)).toBeCloseTo(13.6, 1);
    expect(capacity(amdahl, 63)).toBeCloseTo(15.4, 1);
    expect(capacity(amdahl, 400)).toBeCloseTo(19.1, 1);
    expect(firstReaching(amdahl, 61.5, 400)).toBeNull(); // the ceiling is 20
  });
  it("finds the USL peak at sqrt((1 - α) / β)", () => {
    expect(uslPeak({ kind: "usl", alpha: 0.01, beta: 0.00001 })).toBeCloseTo(314.6, 1);
    expect(uslPeak({ kind: "usl", alpha: 0.005, beta: 0.000001 })).toBeCloseTo(997.5, 1);
    expect(uslPeak(amdahl)).toBeNull();
  });
  it("linear scaling needs 62 servers for 61.5 server-equivalents", () => {
    expect(firstReaching({ kind: "linear" }, 61.5, 400)).toBe(62);
  });
});

describe("balancer arena", () => {
  const last = (alg: Parameters<typeof simulate>[0]) => simulate(alg).at(-1)!;
  it("is deterministic and runs the full 6 seconds", () => {
    expect(simulate("p2c")).toEqual(simulate("p2c"));
    expect(simulate("rr")).toHaveLength(TICKS);
  });
  it("round robin stacks every long request on A", () => {
    expect(last("rr").long).toEqual([15, 0, 0, 0]);
    expect(last("rr").sent).toEqual([30, 30, 30, 30]);
  });
  it("least connections spreads the long requests", () => {
    expect(last("lc").long).toEqual([4, 4, 4, 3]);
  });
  it("every algorithm places all 120 requests and all 15 long ones", () => {
    for (const alg of ["rr", "wrr", "lc", "p2c"] as const) {
      const f = last(alg);
      expect(f.sent.reduce((a, b) => a + b)).toBe(120);
      expect(f.long.reduce((a, b) => a + b)).toBe(15);
      expect(f.long).toHaveLength(BACKENDS.length);
    }
  });
});

describe("consistent hashing ring", () => {
  const ring = spec<RingSim>("24-hash-ring");
  const without = ring.nodes.filter((n) => n.id !== ring.remove);
  it("walks clockwise: 150 to B, 250 to C, 350 wraps to A", () => {
    expect([150, 250, 350].map((k) => owner(ring.nodes, k, ring.size))).toEqual(["B", "C", "A"]);
  });
  it("removing B moves only B's keys (3 of 14)", () => {
    const keys = ring.keys.map((k) => k.pos);
    expect(keys).toHaveLength(14);
    expect(moved(keys, ring.nodes, without, ring.size)).toBe(3);
  });
  it("hash % N moves 16 of keys 0-19 when 4 becomes 5", () => {
    expect(moduloMoved(Array.from({ length: 20 }, (_, i) => i), 4, 5)).toBe(16);
    expect([14 % 4, 14 % 5]).toEqual([2, 4]);
  });
  it("places distinct virtual nodes on the ring", () => {
    const v = vnodes(["A", "B", "C"], 4, ring.size);
    expect(v).toHaveLength(12);
    expect(new Set(v.map((n) => n.pos)).size).toBe(12);
    expect(v.every((n) => n.pos >= 0 && n.pos < ring.size)).toBe(true);
  });
});

describe("Maglev table", () => {
  const mg = spec<MaglevSim>("new-maglev-table");
  const full = maglevTable(mg.backends, mg.m);
  const less = maglevTable(mg.backends.filter((b) => b !== mg.remove), mg.m);
  it("fills every slot and gives each backend a share", () => {
    expect(full).toHaveLength(31);
    for (const b of mg.backends) expect(full).toContain(b);
  });
  it("flow X's slot maps to C on every balancer", () => {
    expect(full[mg.flowSlot]).toBe("C");
    expect(maglevTable(mg.backends, mg.m)).toEqual(full);
  });
  it("removing E reassigns E's slots plus a few others (10 of 31)", () => {
    const changed = changedSlots(full, less);
    const eSlots = full.flatMap((x, i) => (x === mg.remove ? [i] : []));
    expect(changed).toHaveLength(10);
    expect(eSlots.every((i) => changed.includes(i))).toBe(true);
    expect(less).not.toContain(mg.remove);
  });
});

describe("capacity and overload arithmetic", () => {
  it("sizes 80k QPS at 2,000 per server and 65% target: 62 serving + 1 spare", () => {
    expect(servers(80000, 2000, 0.65, 1)).toEqual({ serving: 62, total: 63, perPlanned: 1300 });
  });
  it("sizes 2M requests per minute at 500 per server: 67 serving + 1 spare", () => {
    const s = servers(2_000_000 / 60, 500, 1, 1);
    expect([s.serving, s.total]).toEqual([67, 68]);
  });
  it("applies Little's Law: 2,000/s at 50 ms is 100 in flight, at 200 ms 400", () => {
    expect(concurrency(2000, 50, 40)).toEqual({ inFlight: 100, instances: 3 });
    expect(concurrency(2000, 200, 40)).toEqual({ inFlight: 400, instances: 10 });
  });
  it("grows the backlog by arrivals minus capacity each second", () => {
    expect(backlog(6000, 2000, 45)).toBe(180000);
    expect(backlog(1000, 2000, 45)).toBe(0);
    expect(admitted(6000, 2000)).toEqual({ admit: 2000, reject: 4000 });
  });
  it("a full bucket absorbs a burst a strict quota would cut", () => {
    expect(burst(250, 150, 100)).toEqual({ bucket: 150, quota: 100 });
  });
});

describe("globe geometry", () => {
  const tokyo = ll(35.7, 139.7);
  const oregon = ll(45.5, -122.7);
  it("puts lat/lon on the sphere", () => {
    expect(radius(tokyo)).toBeCloseTo(1, 9);
    expect(radius(ll(10, 20, 2))).toBeCloseTo(2, 9);
    expect(ll(90, 0)[1]).toBeCloseTo(1, 9);
  });
  it("lifted arcs never dip under the surface and peak mid-way", () => {
    const pts = arcPoints(tokyo, oregon);
    const r = pts.map(radius);
    expect(Math.min(...r)).toBeGreaterThanOrEqual(1.004 - 1e-9);
    expect(r[0]).toBeCloseTo(1.004, 9);
    expect(r.at(-1)).toBeCloseTo(1.004, 9);
    expect(r[Math.floor(r.length / 2)]).toBeGreaterThan(1.1);
    expect(arcPoints(tokyo, tokyo).every((p) => radius(p) >= 1.004 - 1e-9)).toBe(true);
  });
  it("frames polar legs from above, within the camera's clamp", () => {
    expect(framingPolar(ll(80, 0))).toBe(0.5);
    expect(framingPolar(ll(0, 0))).toBe(1.35);
    expect(framingPolar(ll(30, 0))).toBeCloseTo(Math.PI / 3, 9);
  });
});

describe("3D views", () => {
  it("the arena offers a lazy bars view behind a 2D/3D toggle", () => {
    const html = renderSpec(spec("new-balancer-arena"));
    expect(html).toContain('data-view3d="2d"');
    expect(html).toContain('data-view3d="3d"');
    expect(html).toMatch(/<div class="dg-3d" data-family3d="bars" hidden>/);
    expect(html).toContain('data-sim="arena"');
  });
  it("the GSLB flow carries its globe scene as JSON", () => {
    const flow = spec<FlowSpec>("new-gslb-globe");
    const html = renderSpec(flow);
    expect(html).toMatch(/<div class="dg-3d" data-family3d="globe" hidden>/);
    const raw = /data-scene="([^"]+)"/.exec(html)![1].replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    const scene = JSON.parse(raw);
    expect(Object.keys(scene.sites).sort()).toEqual(flow.nodes.map((n) => n.id).sort());
    for (const legs of Object.values(scene.legs) as [string, string][][]) for (const [a, b] of legs) expect(scene.sites[a] && scene.sites[b]).toBeTruthy();
  });
  it("figures without view3d have no 3D toggle", () => {
    expect(renderSpec(spec("new-maglev-table"))).not.toContain("data-view3d");
  });
  it("validation rejects a globe leg to a site that does not exist", () => {
    const flow = structuredClone(spec<FlowSpec>("new-gslb-globe"));
    const mode = flow.modes[0].id;
    flow.view3d!.legs[mode] = [["client", "nowhere"]];
    expect(validateSpec(flow, TOPIC, "new-gslb-globe").join("\n")).toMatch(/globe leg client→nowhere needs two sites/);
  });
});
