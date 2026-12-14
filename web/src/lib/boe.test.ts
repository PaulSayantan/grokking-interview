/**
 * Back-of-the-envelope estimator. The fixture is the classic 200M-DAU worked
 * example; every expected value was recomputed from the formulas, not copied.
 */
import { describe, it, expect } from "vitest";
import { estimate, type BoeInput } from "./boe";

const FIXTURE: BoeInput = {
  dauMillions: 200,
  reqPerUserPerDay: 12,
  peakMultiplier: 3,
  payloadKb: 8,
  writePct: 10,
  serverQps: 1270,
};

describe("estimate", () => {
  it("matches the worked 200M-DAU example", () => {
    const o = estimate(FIXTURE);
    expect(o.dailyRequests).toBe(2.4e9);
    expect(o.avgQps).toBeCloseTo(27_777.78, 2);
    expect(o.peakQps).toBeCloseTo(83_333.33, 2);
    expect(o.bandwidthMBps).toBeCloseTo(651.04, 2);
    expect(o.bandwidthGbps).toBeCloseTo(5.086, 3);
    expect(o.dailyStorageGB).toBeCloseTo(1_831.05, 2);
    expect(o.fiveYearStorageTB).toBeCloseTo(3_263.35, 2);
    expect(o.servers).toBe(66);
  });

  it("all-zero input gives all-zero output, including 0 servers", () => {
    const o = estimate({
      dauMillions: 0,
      reqPerUserPerDay: 0,
      peakMultiplier: 0,
      payloadKb: 0,
      writePct: 0,
      serverQps: 0,
    });
    expect(o).toEqual({
      dailyRequests: 0,
      avgQps: 0,
      peakQps: 0,
      bandwidthMBps: 0,
      bandwidthGbps: 0,
      dailyStorageGB: 0,
      fiveYearStorageTB: 0,
      servers: 0,
    });
  });

  it("clamps negative and NaN inputs to 0", () => {
    expect(estimate({ ...FIXTURE, dauMillions: -5 }).dailyRequests).toBe(0);
    expect(estimate({ ...FIXTURE, reqPerUserPerDay: NaN }).dailyRequests).toBe(0);
    expect(estimate({ ...FIXTURE, peakMultiplier: -1 }).peakQps).toBe(0);
    expect(estimate({ ...FIXTURE, payloadKb: NaN }).bandwidthMBps).toBe(0);
    expect(estimate({ ...FIXTURE, writePct: -10 }).dailyStorageGB).toBe(0);
    for (const v of Object.values(estimate({ ...FIXTURE, dauMillions: NaN }))) {
      expect(Number.isNaN(v)).toBe(false);
    }
  });

  it("treats serverQps below 1 as 1 so the server count stays finite", () => {
    // peak 83,333.33 / max(1, 0) → 83,334 servers.
    expect(estimate({ ...FIXTURE, serverQps: 0 }).servers).toBe(83_334);
    expect(estimate({ ...FIXTURE, serverQps: -50 }).servers).toBe(83_334);
  });

  it("rounds the server count up", () => {
    // 83,333.33 / 83,333 is just over 1.
    expect(estimate({ ...FIXTURE, serverQps: 83_333 }).servers).toBe(2);
    expect(estimate({ ...FIXTURE, serverQps: 100_000 }).servers).toBe(1);
  });
});
