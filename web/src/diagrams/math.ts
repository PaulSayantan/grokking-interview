/**
 * Pure geometry and formulas shared by the build-time renderers and the client
 * script, so the static figure and the interactive one never disagree.
 * No DOM, no Node APIs: safe in both bundles.
 *
 * Formulas are the source's own (fundamentals-and-framework appendix):
 *   series     A_total = A^n
 *   parallel   A_total = 1 − (1 − A)^n
 *   queueing   response multiplier = 1 / (1 − ρ), waiting = ρ / (1 − ρ)
 *   Little     in-flight = throughput × latency
 */

export const seriesAvail = (a: number, n: number): number => a ** n;
export const parallelAvail = (a: number, n: number): number => 1 - (1 - a) ** n;
export const responseMultiplier = (rho: number): number => 1 / (1 - rho);
export const waitingMultiplier = (rho: number): number => rho / (1 - rho);
/** Throughput in requests/s, latency in ms → average requests in flight. */
export const littlesLaw = (throughputPerS: number, latencyMs: number): number => (throughputPerS * latencyMs) / 1000;

/**
 * Availability as a percentage with enough decimals to show its nines, rounded
 * DOWN so a figure never overstates availability: 0.997003 → "99.70%",
 * 0.9999 → "99.99%", 0.999999 → "99.9999%".
 */
export function formatPct(x: number): string {
  if (!(x > 0)) return "0%";
  if (x >= 1) return "100%";
  const decimals = Math.min(6, Math.max(2, Math.ceil(-Math.log10(1 - x) - 1e-9) - 2));
  const f = 10 ** decimals;
  return `${(Math.floor(x * 100 * f + 1e-7) / f).toFixed(decimals)}%`;
}

export type Topology = "series" | "parallel";

export const composeAvail = (kind: Topology, a: number, n: number): number =>
  kind === "series" ? seriesAvail(a, n) : parallelAvail(a, n);

/** The worked formula as the source writes it: "0.999 × 0.999 × 0.999 = 99.70%", "1 − (1 − 0.99)^2 = 99.99%". */
export function availFormula(kind: Topology, a: number, n: number): string {
  const total = formatPct(composeAvail(kind, a, n));
  if (kind === "parallel") return `1 − (1 − ${a})^${n} = ${total}`;
  return `${n <= 4 ? Array(n).fill(String(a)).join(" × ") : `${a}^${n}`} = ${total}`;
}

/** Downtime a 30-day month allows at availability `a`, in seconds. */
export const monthDowntimeS = (a: number): number => (1 - a) * 30 * 24 * 3600;

export const formatInt = (n: number): string => Math.round(n).toLocaleString("en-US");

/** Trim a number to at most `d` decimals without trailing zeros: 5 → "5", 1.25 → "1.3" (d=1). */
export const formatNum = (n: number, d = 1): string => {
  const s = n.toFixed(d);
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
};

/* ------------------------------------------------------------ ladder */

/** Latency ladder: log-scale bar end for a latency in ns. */
export const LADDER = { x0: 262, x1: 556, minNs: 0.5, maxNs: 2e8 } as const;
/** The same scale in the narrow (phone) layout, where labels sit above the bars. */
export const LADDER_NARROW = { x0: 10, x1: 236 } as const;

export function ladderX(ns: number, x0: number = LADDER.x0, x1: number = LADDER.x1, maxNs: number = LADDER.maxNs): number {
  const lo = Math.log10(LADDER.minNs);
  const t = (Math.log10(ns) - lo) / (Math.log10(maxNs) - lo);
  return x0 + Math.min(1, Math.max(0, t)) * (x1 - x0);
}

/* -------------------------------------------------------- saturation */

/** Saturation chart: ρ on x (0..1), multiplier on a log y-axis (1..100). */
export interface SatGeom {
  x0: number;
  x1: number;
  yTop: number;
  yBot: number;
}

export const SAT = { x0: 56, x1: 652, yTop: 18, yBot: 214, maxMult: 100, maxRho: 0.99 } as const;
/** Plot box of the narrow (phone) layout. */
export const SAT_NARROW: SatGeom = { x0: 40, x1: 336, yTop: 24, yBot: 206 };

export const satX = (rho: number, g: SatGeom = SAT): number => g.x0 + rho * (g.x1 - g.x0);

export function satY(mult: number, g: SatGeom = SAT): number {
  const t = Math.log10(Math.max(1, Math.min(SAT.maxMult, mult))) / Math.log10(SAT.maxMult);
  return g.yBot - t * (g.yBot - g.yTop);
}
