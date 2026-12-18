/**
 * Messaging math for topic 6 (`message-queues-and-async`) simulations. Pure:
 * shared by the build renderers (render/sim-mq.ts), the client
 * (scripts/dg/mq.ts), the lag 3D view (scripts/dg/lag3d.ts) and the tests, so
 * the static figure and the live one agree. Every default reproduces a worked
 * example from the section.
 */

/* --------------------------------------------------------- consumer group */

/** Range-style assignment: member i owns a contiguous block; the first P % M members get one extra. */
export function assign(partitions: number, members: number): number[][] {
  const out: number[][] = [];
  const base = Math.floor(partitions / members);
  const extra = partitions % members;
  let p = 0;
  for (let i = 0; i < members; i++) {
    const n = base + (i < extra ? 1 : 0);
    out.push(Array.from({ length: n }, (_, k) => p + k));
    p += n;
  }
  return out;
}

export interface GroupRun {
  owners: number[][];
  /** lag[t][p]: records waiting on partition p after second t (t = 0 is the start). */
  lag: number[][];
  total: number[];
  /** Net change per second once the group settles (negative drains). */
  rate: number;
  /** Seconds until the backlog clears, when it does within the run. */
  clearAt: number | null;
}

/**
 * One-second steps: arrivals spread evenly over the partitions; each member
 * spends up to `perMember` records per second over its partitions, evenly
 * across those that have work. Members beyond the partition count sit idle.
 */
export function runGroup(partitions: number, members: number, arrival: number, perMember: number, backlog: number, seconds: number): GroupRun {
  const owners = assign(partitions, members);
  const inflow = arrival / partitions;
  let cur = Array.from({ length: partitions }, () => backlog / partitions);
  const lag = [cur.slice()];
  const total = [backlog];
  let clearAt: number | null = backlog > 0 ? null : 0;
  for (let t = 1; t <= seconds; t++) {
    const next = cur.map((x) => x + inflow);
    for (const parts of owners) {
      let left = perMember;
      const order = parts.slice().sort((a, b) => next[a] - next[b]);
      order.forEach((p, i) => {
        const take = Math.min(next[p], left / (order.length - i));
        next[p] -= take;
        left -= take;
      });
    }
    cur = next.map((x) => (x < 1e-9 ? 0 : x));
    lag.push(cur.slice());
    const sum = cur.reduce((s, x) => s + x, 0);
    total.push(sum);
    if (clearAt === null && backlog > 0 && sum <= 1e-6) clearAt = t;
  }
  const active = Math.min(members, partitions);
  const capacity = owners.reduce((s, parts) => s + Math.min(perMember, parts.length * inflow), 0);
  const drainCap = active * perMember;
  const rate = backlog > 0 && drainCap > arrival ? arrival - drainCap : arrival - capacity;
  return { owners, lag, total, rate, clearAt };
}

/* ----------------------------------------------------- retry amplification */

/** Worst case at the deepest service when every layer retries the one below. */
export const amplification = (layers: number, attempts: number): number => attempts ** layers;

/** Mean attempts per request with independent failure probability p: 1 + p + p² + … */
export function meanAttempts(p: number, attempts: number): number {
  let s = 0;
  for (let k = 0; k < attempts; k++) s += p ** k;
  return s;
}

/** Attempts per second at one layer, with an optional retry budget (fraction of originals). */
export function retryLoad(originals: number, p: number, attempts: number, budget: number | null) {
  const retries = originals * (meanAttempts(p, attempts) - 1);
  const allowed = budget === null ? retries : Math.min(retries, budget * originals);
  return { retries, allowed, total: originals + allowed };
}

/* ------------------------------------------------------ capacity estimate */

export interface CapInputs {
  users: number;
  eventsPerUser: number;
  bytes: number;
  peak: number;
  /** Planning write rate per partition, MB/s (decimal). */
  partitionMBs: number;
  days: number;
  copies: number;
  /** Records per second one consumer sustains at a safe utilization. */
  perConsumer: number;
}

export function capacity(x: CapInputs) {
  const perDay = x.users * x.eventsPerUser;
  const avg = perDay / 86_400;
  const peak = avg * x.peak;
  const avgMBs = (avg * x.bytes) / 1e6;
  const peakMBs = (peak * x.bytes) / 1e6;
  const dayTB = (perDay * x.bytes) / 1e12;
  return {
    perDay,
    avg,
    peak,
    avgMBs,
    peakMBs,
    partitions: Math.ceil(peakMBs / x.partitionMBs - 1e-9),
    dayTB,
    retainedTB: dayTB * x.days * x.copies,
    followerMBs: peakMBs * (x.copies - 1),
    consumers: Math.ceil(peak / x.perConsumer - 1e-9),
  };
}

/* ---------------------------------------------------- event-time windows */

export interface Click {
  id: string;
  /** Seconds after the window start (12:00:00). */
  event: number;
  arrival: number;
}

/**
 * Tumbling window [0, size). Clicks are handled in arrival order; the
 * watermark is the largest event time seen minus `delay`. The window publishes
 * when the watermark reaches its end; a click for it arriving afterwards is late.
 */
export function tumble(clicks: Click[], size: number, delay: number) {
  const order = clicks.slice().sort((a, b) => a.arrival - b.arrival);
  let maxSeen = -Infinity;
  let publishedAt: number | null = null;
  const counted: string[] = [];
  const late: string[] = [];
  const marks: { id: string; watermark: number }[] = [];
  for (const c of order) {
    if (c.event < size) (publishedAt === null ? counted : late).push(c.id);
    maxSeen = Math.max(maxSeen, c.event);
    const wm = maxSeen - delay;
    marks.push({ id: c.id, watermark: wm });
    if (publishedAt === null && wm >= size) publishedAt = c.arrival;
  }
  return { counted, late, publishedAt, marks };
}

/** "12:05:20" from seconds after 12:00:00. */
export function clock(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.round(s - m * 60);
  return `12:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/* ------------------------------------------------------ ack and visibility */

export type AckOrder = "ack-first" | "commit-first" | "idempotent";
export type Crash = "none" | "between";

/** What a crash between the two steps does to one invoice job. */
export function ackOutcome(order: AckOrder, crash: Crash): { invoices: number; redelivered: boolean; guarantee: string } {
  if (crash === "none") return { invoices: 1, redelivered: false, guarantee: "none needed" };
  if (order === "ack-first") return { invoices: 0, redelivered: false, guarantee: "at-most-once" };
  if (order === "commit-first") return { invoices: 2, redelivered: true, guarantee: "at-least-once" };
  return { invoices: 1, redelivered: true, guarantee: "effectively-once" };
}

/** SQS: a job longer than the visibility timeout becomes visible to a second worker. */
export function visibility(jobS: number, timeoutS: number, extend: boolean) {
  const overlap = !extend && jobS > timeoutS;
  return { overlap, secondAt: overlap ? timeoutS : null };
}

/* ---------------------------------------------------- partitions and keys */

/** The section's illustrative rule: hash(key) % numPartitions, with hash(k) = k. */
export const partitionOf = (hash: number, partitions: number): number => ((hash % partitions) + partitions) % partitions;

/** Share of hashes whose partition changes from `from` to `to` partitions, over one full period (lcm). */
export function moved(from: number, to: number): number {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const period = (from / gcd(from, to)) * to;
  let n = 0;
  for (let h = 0; h < period; h++) if (partitionOf(h, from) !== partitionOf(h, to)) n++;
  return n / period;
}

/** A hot key split over `salts` suffixes, assuming an even split. */
export const perSuffix = (rate: number, salts: number): number => rate / salts;

/* ------------------------------------------------------------- rebalance */

export type Protocol = "eager" | "cooperative" | "static-return" | "static-dead" | "kip848";

/**
 * One member of `members` leaves a range-assigned group of `partitions`.
 * Survivors keep what they own where the protocol allows; the departed
 * member's partitions are dealt to the survivors with the fewest.
 */
export function rebalance(partitions: number, members: number, protocol: Protocol) {
  const before = assign(partitions, members);
  const gone = before[members - 1];
  if (protocol === "static-return") return { before, after: before, revoked: 0, moved: 0, idle: 0 };
  if (protocol === "static-dead") return { before, after: before, revoked: 0, moved: 0, idle: gone.length };
  const after = before.slice(0, members - 1).map((p) => p.slice());
  for (const p of gone) {
    const i = after.reduce((best, cur, k) => (cur.length < after[best].length ? k : best), 0);
    after[i].push(p);
  }
  return { before, after, revoked: protocol === "eager" ? partitions : gone.length, moved: gone.length, idle: 0 };
}

/** Serial batch time against max.poll.interval.ms. */
export function pollCheck(records: number, msPerRecord: number, limitS: number) {
  const seconds = (records * msPerRecord) / 1000;
  return { seconds, over: seconds > limitS };
}

/* ------------------------------------------------- Little's Law and queues */

export const little = (throughput: number, seconds: number): number => throughput * seconds;

/** M/M/1 mean wait in line, in seconds: ρ / (μ (1 − ρ)). */
export const mm1Wait = (rho: number, mu: number): number => rho / (mu * (1 - rho));

/** Seconds for a backlog to clear while arrivals continue; null if it never drains. */
export function drain(backlog: number, completion: number, arrival: number): number | null {
  return completion > arrival ? backlog / (completion - arrival) : null;
}
