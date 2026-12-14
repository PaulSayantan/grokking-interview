/**
 * Back-of-the-envelope (BOE) capacity estimator for the calculator tool.
 *
 * Pure math, no DOM, no storage. Units follow the usual interview convention:
 * 1 KB = 1024 bytes up the ladder (KB → MB → GB → TB), a day is 86,400 s, and
 * bandwidth in Gbps is MB/s × 8 / 1024.
 *
 *   dailyRequests     = dauMillions × 1e6 × reqPerUserPerDay
 *   avgQps            = dailyRequests / 86,400
 *   peakQps           = avgQps × peakMultiplier
 *   bandwidthMBps     = peakQps × payloadKb / 1024
 *   bandwidthGbps     = bandwidthMBps × 8 / 1024
 *   dailyStorageGB    = dailyRequests × (writePct / 100) × payloadKb / 1024 / 1024
 *   fiveYearStorageTB = dailyStorageGB × 365 × 5 / 1024
 *   servers           = ceil(peakQps / max(1, serverQps))
 *
 * Every input that is negative or not a finite number is clamped to 0, so a
 * half-typed field never produces NaN or a negative estimate.
 */

export interface BoeInput {
  dauMillions: number;
  reqPerUserPerDay: number;
  peakMultiplier: number;
  payloadKb: number;
  writePct: number;
  serverQps: number;
}

export interface BoeOutput {
  dailyRequests: number;
  avgQps: number;
  peakQps: number;
  bandwidthMBps: number;
  bandwidthGbps: number;
  dailyStorageGB: number;
  fiveYearStorageTB: number;
  servers: number;
}

const SECONDS_PER_DAY = 86_400;

/** Negative, NaN and ±Infinity all become 0. */
function clamp(x: number): number {
  return Number.isFinite(x) && x > 0 ? x : 0;
}

export function estimate(i: BoeInput): BoeOutput {
  const dau = clamp(i.dauMillions);
  const req = clamp(i.reqPerUserPerDay);
  const mult = clamp(i.peakMultiplier);
  const payloadKb = clamp(i.payloadKb);
  const writePct = clamp(i.writePct);
  const serverQps = clamp(i.serverQps);

  const dailyRequests = dau * 1e6 * req;
  const avgQps = dailyRequests / SECONDS_PER_DAY;
  const peakQps = avgQps * mult;
  const bandwidthMBps = (peakQps * payloadKb) / 1024;
  const bandwidthGbps = (bandwidthMBps * 8) / 1024;
  const dailyStorageGB = (dailyRequests * (writePct / 100) * payloadKb) / 1024 / 1024;
  const fiveYearStorageTB = (dailyStorageGB * 365 * 5) / 1024;
  const servers = Math.ceil(peakQps / Math.max(1, serverQps));

  return {
    dailyRequests,
    avgQps,
    peakQps,
    bandwidthMBps,
    bandwidthGbps,
    dailyStorageGB,
    fiveYearStorageTB,
    servers,
  };
}
