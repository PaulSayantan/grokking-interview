/**
 * Database math for topic 4 (`databases-sql-nosql-sharding-replication`)
 * simulations. Pure: shared by the build renderers (render/sim-db.ts), the
 * client (scripts/dg/db.ts) and the tests, so the static figure and the live
 * one agree. Every default reproduces a worked example from the section.
 */

/* --------------------------------------------------------------- quorum */

export interface QuorumState {
  /** Replicas that acknowledged the write (a substitute when sloppy). */
  write: string[];
  /** Replicas the read consults. */
  read: string[];
  /** Replicas in both sets. */
  both: string[];
  /** W + R > N for the fixed replica set. */
  rule: boolean;
}

/**
 * The write lands on the first W replicas (A, B, …) and the read consults the
 * last R (…, B, C), as in the section's order-9001 example. A sloppy write keeps
 * W acknowledgements but stores one of them on the substitute instead of the
 * last normal replica it would have used.
 */
export function quorum(replicas: string[], substitute: string, w: number, r: number, sloppy: boolean): QuorumState {
  const n = replicas.length;
  const normal = replicas.slice(0, w);
  const write = sloppy ? [...normal.slice(0, w - 1), substitute] : normal;
  const read = replicas.slice(n - r);
  const both = read.filter((x) => write.includes(x));
  return { write, read, both, rule: w + r > n };
}

/* ------------------------------------------------------- write sharding */

export type ShardLoad = "ok" | "edge" | "over";

/** Increments per second on each of `keys` counter keys, against a per-key limit. */
export function writeShard(rate: number, limit: number, keys: number): { per: number; status: ShardLoad; minKeys: number } {
  const per = rate / keys;
  const status: ShardLoad = per < limit ? "ok" : per === limit ? "edge" : "over";
  return { per, status, minKeys: Math.ceil(rate / limit) };
}

/* --------------------------------------------------------------- B+tree */

/**
 * Pages per level of a B+tree, root first: leaves hold `fanout` entries and
 * each level above holds `fanout` children, until one root page remains.
 */
export function btreeLevels(rows: number, fanout: number): number[] {
  const levels: number[] = [];
  let pages = Math.max(1, Math.ceil(rows / fanout));
  levels.unshift(pages);
  while (pages > 1) {
    pages = Math.ceil(pages / fanout);
    levels.unshift(pages);
  }
  return levels;
}

/* ---------------------------------------------------------- page writes */

/** Approximate page-write amplification = page_size / changed_row_size. */
export const pageAmp = (pageBytes: number, changedBytes: number): number => pageBytes / Math.max(1, changedBytes);

/* ------------------------------------------------------------------ N+1 */

/** Round-trip time for N+1 sequential queries versus one query plus one batched query. */
export function nPlusOne(orders: number, rttMs: number): { perOrder: { calls: number; ms: number }; batched: { calls: number; ms: number } } {
  return {
    perOrder: { calls: orders + 1, ms: (orders + 1) * rttMs },
    batched: { calls: 2, ms: 2 * rttMs },
  };
}

/* ------------------------------------------------------- feed fan-out */

/** Feed writes one post causes: one per follower when pushed, one stored copy when pulled. */
export const feedWrites = (followers: number, mode: "push" | "pull"): number => (mode === "push" ? followers : 1);

/* ------------------------------------------------------------ TrueTime */

/**
 * TrueTime-style interval at clock reading `t` with half-width `eps`, and the
 * commit-wait rule: a timestamp `s` may be acknowledged once the interval's
 * earliest bound is past it.
 */
export function trueTime(t: number, eps: number, s: number): { earliest: number; latest: number; safe: boolean } {
  return { earliest: t - eps, latest: t + eps, safe: t - eps > s };
}

/** First clock reading (in `step` increments from `t0`) at which `s` is definitely in the past. */
export function commitWaitUntil(t0: number, eps: number, s: number, step = 1): number {
  let t = t0;
  while (!trueTime(t, eps, s).safe) t += step;
  return t;
}
