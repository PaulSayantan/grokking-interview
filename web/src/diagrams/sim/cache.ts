/**
 * Caching math for topic 3 (`caching-and-cdn`) simulations. Pure: shared by
 * the build renderers (render/sim-cache.ts), the client (scripts/dg/cache.ts)
 * and the tests, so the static figure and the live one agree.
 */
import type { EvictionSim, StampedeMode } from "../schema";

/** Average latency = h × L_hit + (1 − h) × L_miss, split into the two parts. */
export function average(h: number, hitMs: number, missMs: number): { avg: number; hitPart: number; missPart: number } {
  const hitPart = h * hitMs;
  const missPart = (1 - h) * missMs;
  return { avg: hitPart + missPart, hitPart, missPart };
}

export type Policy = "lru" | "lfu" | "fifo";

export interface ReplayStep {
  key: string;
  hit: boolean;
  /** Cache contents after the access, in slot order. */
  cache: string[];
  /** Phase of the access stream. */
  phase: "warm" | "scan" | "after";
}

/** The access stream: the hot set `rounds` times, a scan of new keys, then the hot set `after` times. */
export function accessStream(r: EvictionSim["replay"]): { key: string; phase: ReplayStep["phase"] }[] {
  const out: { key: string; phase: ReplayStep["phase"] }[] = [];
  for (let i = 0; i < r.rounds; i++) for (const k of r.hot) out.push({ key: k, phase: "warm" });
  for (let i = 1; i <= r.scan; i++) out.push({ key: `s${i}`, phase: "scan" });
  for (let i = 0; i < r.after; i++) for (const k of r.hot) out.push({ key: k, phase: "after" });
  return out;
}

/**
 * Replays the stream against one policy. LFU counts uses while an entry is
 * cached and breaks ties by least recent use; FIFO evicts the earliest
 * insertion; LRU the least recent use. A new entry takes the victim's slot.
 */
export function replay(policy: Policy, r: EvictionSim["replay"]): ReplayStep[] {
  const slots: string[] = [];
  const meta = new Map<string, { inserted: number; used: number; uses: number }>();
  const steps: ReplayStep[] = [];
  accessStream(r).forEach(({ key, phase }, t) => {
    const m = meta.get(key);
    if (m) {
      m.used = t;
      m.uses += 1;
      steps.push({ key, hit: true, cache: [...slots], phase });
      return;
    }
    let slot = slots.length;
    if (slots.length >= r.capacity) {
      const score = (k: string) => {
        const x = meta.get(k)!;
        return policy === "fifo" ? [x.inserted] : policy === "lru" ? [x.used] : [x.uses, x.used];
      };
      let victim = slots[0];
      for (const k of slots) {
        const a = score(k);
        const b = score(victim);
        if (a[0] < b[0] || (a[0] === b[0] && (a[1] ?? 0) < (b[1] ?? 0))) victim = k;
      }
      slot = slots.indexOf(victim);
      meta.delete(victim);
    }
    slots[slot] = key;
    meta.set(key, { inserted: t, used: t, uses: 1 });
    steps.push({ key, hit: false, cache: [...slots], phase });
  });
  return steps;
}

/** Hot-set misses after the scan: how much the scan polluted the cache. */
export const missesAfterScan = (steps: ReplayStep[]): number => steps.filter((s) => s.phase === "after" && !s.hit).length;

export interface StampedeResult {
  /** Requests that arrive while the rebuild runs: rate × rebuild time. */
  arrivals: number;
  /** Database loads started for the key. */
  loads: number;
  /** False when the count is typical rather than guaranteed (early recomputation). */
  exact: boolean;
  /** Readers that wait for a load. */
  waiting: number;
  /** Readers answered from a stale or still-valid copy. */
  reuse: number;
}

export function stampede(rate: number, rebuildMs: number, mode: StampedeMode, processes: number): StampedeResult {
  const arrivals = Math.round((rate * rebuildMs) / 1000);
  switch (mode) {
    case "none":
      return { arrivals, loads: arrivals, exact: true, waiting: arrivals, reuse: 0 };
    case "singleflight":
      return { arrivals, loads: Math.min(processes, arrivals), exact: true, waiting: arrivals, reuse: 0 };
    case "lock":
      return { arrivals, loads: Math.min(1, arrivals), exact: true, waiting: arrivals, reuse: 0 };
    case "swr":
      return { arrivals, loads: Math.min(1, arrivals), exact: true, waiting: 0, reuse: arrivals };
    case "xfetch":
      return { arrivals, loads: Math.min(1, arrivals), exact: false, waiting: 0, reuse: arrivals };
  }
}

/** XFetch head start: −delta × beta × ln(rand). */
export const headStart = (deltaMs: number, beta: number, rand: number): number => -deltaMs * beta * Math.log(rand);

/** Reads per second each owner of the hot key serves. */
export function hotKey(keyRate: number, mode: "owner" | "split" | "l1", copies: number, servers: number, ttlS: number): number[] {
  if (mode === "split") return Array.from({ length: copies }, () => keyRate / copies);
  if (mode === "l1") return [Math.min(keyRate, servers / ttlS)];
  return [keyRate];
}

export type Freshness = "fresh" | "swr" | "stale";

/** A cache's view of a response of age `age`: fresh, inside the SWR grace, or stale. */
export function freshness(age: number, freshS: number, swrS: number): Freshness {
  if (age < freshS) return "fresh";
  if (age < freshS + swrS) return "swr";
  return "stale";
}

/**
 * Keys written together, each with a TTL chosen uniformly in [max − jitter, max]
 * (at or below the freshness limit): expiries per one-second bucket at the peak.
 */
export const jitterPeak = (keys: number, jitterS: number): number => keys / Math.max(1, Math.round(jitterS));

/**
 * Up to `max` dots for the stampede strip, in order: loads, waiting readers,
 * readers served from a copy. Each dot stands for `per` requests.
 */
export function stampedeDots(r: StampedeResult, max = 400): { per: number; kinds: ("load" | "wait" | "reuse")[] } {
  const per = Math.max(1, Math.ceil(r.arrivals / max));
  const n = Math.ceil(r.arrivals / per);
  const loads = r.loads ? Math.max(1, Math.round(r.loads / per)) : 0;
  const wait = Math.min(n - loads, Math.round(Math.max(0, r.waiting - r.loads) / per));
  const kinds: ("load" | "wait" | "reuse")[] = [];
  for (let i = 0; i < n; i++) kinds.push(i < loads ? "load" : i < loads + wait ? "wait" : "reuse");
  return { per, kinds };
}
