/**
 * Consistency math for topic 5 (`cap-theorem-and-consistency`) simulations.
 * Pure: shared by the build renderers (render/sim-consistency.ts), the client
 * (scripts/dg/consistency.ts) and the tests, so the static figure and the live
 * one agree. Every default reproduces a worked example from the section.
 */

/* ------------------------------------------------------------- majority */

/** A majority of N voters: floor(N/2) + 1. */
export const majority = (n: number): number => Math.floor(n / 2) + 1;
/** Voters the group can lose and still have a majority: floor((N − 1) / 2). */
export const tolerated = (n: number): number => Math.floor((n - 1) / 2);

/** Which side of a split can still make decisions (at most one can). */
export function split(n: number, sideA: number): { a: boolean; b: boolean; need: number } {
  const need = majority(n);
  return { a: sideA >= need, b: n - sideA >= need, need };
}

/* ------------------------------------------------------------- counters */

/** G-Counter merge: the maximum per writer entry. */
export const mergeMax = (a: number[], b: number[]): number[] => a.map((x, i) => Math.max(x, b[i] ?? 0));
export const sum = (xs: number[]): number => xs.reduce((s, x) => s + x, 0);

/** A PN-Counter's value: increments minus decrements. Escrow caps each region at its allocation. */
export function seats(start: number, soldA: number, soldB: number, escrowA?: number): { left: number; soldA: number; soldB: number } {
  if (escrowA === undefined) return { left: start - soldA - soldB, soldA, soldB };
  const a = Math.min(soldA, escrowA);
  const b = Math.min(soldB, start - escrowA);
  return { left: start - a - b, soldA: a, soldB: b };
}

/* --------------------------------------------------------- vector clocks */

export type VOrder = "equal" | "dominates" | "dominated" | "concurrent";

/** A dominates B when every entry is at least as large and at least one is larger. */
export function compareVectors(a: number[], b: number[]): VOrder {
  let ge = true;
  let le = true;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x < y) ge = false;
    if (x > y) le = false;
  }
  if (ge && le) return "equal";
  if (ge) return "dominates";
  if (le) return "dominated";
  return "concurrent";
}

/* ---------------------------------------------------- consistency levels */

export type Level = "ONE" | "TWO" | "QUORUM" | "ALL" | "LOCAL_ONE" | "LOCAL_QUORUM" | "EACH_QUORUM";
export interface Replica {
  id: string;
  dc: string;
}

/** Does this set of replicas satisfy the level, for a request coordinated in `local`? */
export function satisfies(set: Replica[], all: Replica[], level: Level, local: string): boolean {
  const dcs = [...new Set(all.map((r) => r.dc))];
  const inDc = (xs: Replica[], dc: string) => xs.filter((r) => r.dc === dc).length;
  const q = (n: number) => Math.floor(n / 2) + 1;
  switch (level) {
    case "ONE":
      return set.length >= 1;
    case "TWO":
      return set.length >= 2;
    case "QUORUM":
      return set.length >= q(all.length);
    case "ALL":
      return set.length >= all.length;
    case "LOCAL_ONE":
      return inDc(set, local) >= 1;
    case "LOCAL_QUORUM":
      return inDc(set, local) >= q(inDc(all, local));
    case "EACH_QUORUM":
      return dcs.every((dc) => inDc(set, dc) >= q(inDc(all, dc)));
  }
}

/** Replicas a level counts at minimum, as a number (for the readout). */
export function counted(all: Replica[], level: Level, local: string): number {
  return minimalSets(all, level, local)[0]?.length ?? 0;
}

function subsets(all: Replica[]): Replica[][] {
  const out: Replica[][] = [];
  for (let m = 1; m < 1 << all.length; m++) out.push(all.filter((_, i) => m & (1 << i)));
  return out;
}

/** Smallest replica sets that satisfy the level, local replicas first. */
export function minimalSets(all: Replica[], level: Level, local: string): Replica[][] {
  const ok = subsets(all).filter((s) => satisfies(s, all, level, local));
  const min = Math.min(...ok.map((s) => s.length));
  return ok.filter((s) => s.length === min);
}

/**
 * Must every read set overlap every acknowledged write set? Returns an example
 * pair: a disjoint one when the levels allow it, otherwise the smallest overlap.
 */
export function overlap(all: Replica[], write: Level, writeDc: string, read: Level, readDc: string) {
  const ws = minimalSets(all, write, writeDc);
  const rs = minimalSets(all, read, readDc);
  let best: { write: Replica[]; read: Replica[]; both: Replica[] } | null = null;
  for (const w of ws)
    for (const r of rs) {
      const both = r.filter((x) => w.includes(x));
      if (!best || both.length < best.both.length) best = { write: w, read: r, both };
    }
  const ex = best ?? { write: [], read: [], both: [] };
  return { guaranteed: ex.both.length > 0, ...ex };
}

/* ------------------------------------------------------- new-old inversion */

export interface InversionStep {
  replicas: [string, string, string];
  x?: string;
  y?: string;
}

/**
 * The section's in-flight write on R1, R2, R3: v1 reaches R1 only; reader X
 * reads R1 and R2 and returns the newer value; reader Y later reads R2 and R3.
 * With `repair`, X writes the value it returns back to a quorum (R1, R2) first.
 */
export function inversion(repair: boolean): { steps: InversionStep[]; linearizable: boolean } {
  const steps: InversionStep[] = [{ replicas: ["v0", "v0", "v0"] }, { replicas: ["v1", "v0", "v0"] }];
  const xReturns = "v1";
  const afterX: [string, string, string] = repair ? ["v1", "v1", "v0"] : ["v1", "v0", "v0"];
  steps.push({ replicas: afterX, x: xReturns });
  const yReturns = afterX[1] === "v1" || afterX[2] === "v1" ? "v1" : "v0";
  steps.push({ replicas: afterX, x: xReturns, y: yReturns });
  return { steps, linearizable: !(xReturns === "v1" && yReturns === "v0") };
}

/* ----------------------------------------------------------- Merkle tree */

/** A short, stable hash for a label (FNV-1a, 16 bits shown as 4 hex digits). */
export function hash4(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ((h ^ (h >>> 16)) & 0xffff).toString(16).padStart(4, "0");
}

/**
 * Hash trees of two replicas over `leaves` key ranges (a power of two), as heap
 * arrays (index 1 is the root, leaves at leaves..2·leaves−1). Replica B differs
 * in the ranges listed in `diff`.
 */
export function merkleTrees(leaves: number, diff: number[]): { a: string[]; b: string[] } {
  const build = (changed: Set<number>) => {
    const t: string[] = new Array(2 * leaves).fill("");
    for (let i = 0; i < leaves; i++) t[leaves + i] = hash4(`range-${i}-${changed.has(i) ? "v2" : "v1"}`);
    for (let i = leaves - 1; i >= 1; i--) t[i] = hash4(t[2 * i] + t[2 * i + 1]);
    return t;
  };
  return { a: build(new Set()), b: build(new Set(diff)) };
}

/** Descend from the root, comparing both children only where hashes differ. */
export function merkleDiff(leaves: number, diff: number[]): { compared: number[]; differing: number[]; repair: number[] } {
  const { a, b } = merkleTrees(leaves, diff);
  const compared: number[] = [];
  const differing: number[] = [];
  const queue = [1];
  while (queue.length) {
    const i = queue.shift()!;
    compared.push(i);
    if (a[i] === b[i]) continue;
    differing.push(i);
    if (i < leaves) queue.push(2 * i, 2 * i + 1);
  }
  return { compared, differing, repair: differing.filter((i) => i >= leaves).map((i) => i - leaves) };
}
