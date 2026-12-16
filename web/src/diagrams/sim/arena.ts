/**
 * Balancer arena (topic 2, "Load balancing algorithms"): an illustrative,
 * deterministic request stream placed on backends A–D by round robin,
 * weighted round robin, least connections or power of two choices.
 *
 * Model (illustrative, fixed seed): time advances in 100 ms ticks; two
 * requests arrive per tick; every eighth request is a long one (30 s, as in
 * the section's example), the rest finish within the tick. No long request
 * finishes inside the 6-second run, so a backend's tower is exactly the long
 * work it was handed: the "unfinished work" least connections reads.
 * Pure and deterministic, so the build poster and the client agree.
 */
export type Algorithm = "rr" | "wrr" | "lc" | "p2c";

export const BACKENDS = ["A", "B", "C", "D"] as const;
export const TICK_MS = 100;
export const PER_TICK = 2;
export const LONG_EVERY = 8;
export const LONG_TICKS = 300;
export const TICKS = 60;
/** Weighted round robin: A=1, B=1, C=1, D=2 (the section's example). */
export const WEIGHTS = [1, 1, 1, 2];
const WRR_CYCLE = [0, 1, 2, 3, 3];

export interface ArenaFrame {
  /** In-flight requests per backend after the tick. */
  inflight: number[];
  /** Long requests among them. */
  long: number[];
  /** Requests sent to each backend so far. */
  sent: number[];
}

/** mulberry32: a tiny seeded PRNG so P2C samples are reproducible. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulate(alg: Algorithm, ticks = TICKS, seed = 42): ArenaFrame[] {
  const n = BACKENDS.length;
  const sent = Array(n).fill(0);
  // Each active request: [backend, remaining work, long?]
  let active: { b: number; left: number; long: boolean }[] = [];
  const rand = rng(seed);
  const frames: ArenaFrame[] = [];
  let req = 0;
  let turn = 0;
  const load = () => {
    const c = Array(n).fill(0);
    for (const r of active) c[r.b] += 1;
    return c;
  };
  for (let t = 0; t < ticks; t++) {
    for (let k = 0; k < PER_TICK; k++) {
      const long = req % LONG_EVERY === 0;
      let b: number;
      if (alg === "rr") b = turn++ % n;
      else if (alg === "wrr") b = WRR_CYCLE[turn++ % WRR_CYCLE.length];
      else if (alg === "lc") {
        const c = load();
        b = c.indexOf(Math.min(...c));
      } else {
        const c = load();
        const i = Math.floor(rand() * n);
        let j = Math.floor(rand() * (n - 1));
        if (j >= i) j += 1;
        b = c[j] < c[i] ? j : i;
      }
      active.push({ b, left: long ? LONG_TICKS : 1, long });
      sent[b] += 1;
      req += 1;
    }
    for (const r of active) r.left -= 1;
    active = active.filter((r) => r.left > 0);
    const inflight = Array(n).fill(0);
    const lg = Array(n).fill(0);
    for (const r of active) {
      inflight[r.b] += 1;
      if (r.long) lg[r.b] += 1;
    }
    frames.push({ inflight, long: lg, sent: [...sent] });
  }
  return frames;
}
