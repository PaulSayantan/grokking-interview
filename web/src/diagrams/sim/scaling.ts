/**
 * Scaling-law math for the scaling-curve figure (topic 2, "Why adding servers
 * can make things worse"). The source's own formulas:
 *   Amdahl  speedup(N) = 1 / (s + (1 − s) / N)
 *   USL     capacity(N) = N / (1 + α(N − 1) + βN(N − 1)),  peak N* = sqrt((1 − α) / β)
 * Pure: shared by the build renderer and the client.
 */
import { formatNum } from "../math";
export type ScalingModel =
  | { kind: "linear" }
  | { kind: "amdahl"; s: number }
  | { kind: "usl"; alpha: number; beta: number };

export function capacity(m: ScalingModel, n: number): number {
  if (n <= 0) return 0;
  switch (m.kind) {
    case "linear":
      return n;
    case "amdahl":
      return 1 / (m.s + (1 - m.s) / n);
    case "usl":
      return n / (1 + m.alpha * (n - 1) + m.beta * n * (n - 1));
  }
}

/** The continuous USL peak, or null when the model has no interior peak. */
export function uslPeak(m: ScalingModel): number | null {
  if (m.kind !== "usl" || !(m.beta > 0)) return null;
  const p = Math.sqrt((1 - m.alpha) / m.beta);
  return p >= 1 ? p : null;
}

/** Smallest whole N in [1, maxN] whose capacity reaches `target`, or null. */
export function firstReaching(m: ScalingModel, target: number, maxN: number): number | null {
  for (let n = 1; n <= maxN; n++) if (capacity(m, n) >= target) return n;
  return null;
}

/** One-line summary of a model against the target (readout + text version). */
export function scalingExtra(m: ScalingModel, target: number, maxN: number): string {
  const peak = uslPeak(m);
  const reach = firstReaching(m, target, maxN);
  if (m.kind === "linear") return `Reaches ${formatNum(target)} at ${Math.ceil(target)} servers.`;
  if (peak && peak <= maxN) {
    const at = Math.round(peak);
    return `Peaks near ${at} nodes at ${formatNum(capacity(m, at))}${reach ? `; reaches ${formatNum(target)} at ${reach}` : `; never reaches ${formatNum(target)}`}.`;
  }
  return reach ? `Reaches ${formatNum(target)} at ${reach} servers.` : `Ceiling ${m.kind === "amdahl" ? formatNum(1 / m.s) : "—"}: never reaches ${formatNum(target)}.`;
}
