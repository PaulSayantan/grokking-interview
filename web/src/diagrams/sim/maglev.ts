/**
 * Maglev lookup-table population (Eisenbud et al., NSDI 2016): each backend
 * gets a preference permutation of the M slots from an offset and a skip, and
 * backends take turns claiming their next free preferred slot until the table
 * is full. Deterministic, so independent balancers with the same backend set
 * build the same table. Pure: shared by the build renderer and the client.
 *
 * The hashes here are a small illustrative FNV-1a, not a production hash.
 */
function fnv(s: string, seed: number): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Build a table of `m` slots (m prime) over `backends`; each slot holds a backend id. */
export function maglevTable(backends: string[], m: number): string[] {
  const n = backends.length;
  if (!n) return Array(m).fill("");
  const offset = backends.map((b) => fnv(b, 0x9e37) % m);
  const skip = backends.map((b) => (fnv(b, 0x85eb) % (m - 1)) + 1);
  const next = Array(n).fill(0);
  const table: string[] = Array(m).fill("");
  let filled = 0;
  while (filled < m) {
    for (let i = 0; i < n && filled < m; i++) {
      let c = (offset[i] + next[i] * skip[i]) % m;
      while (table[c]) {
        next[i] += 1;
        c = (offset[i] + next[i] * skip[i]) % m;
      }
      table[c] = backends[i];
      next[i] += 1;
      filled += 1;
    }
  }
  return table;
}

/** Slots whose backend differs between two tables. */
export const changedSlots = (a: string[], b: string[]): number[] => a.flatMap((x, i) => (x !== b[i] ? [i] : []));
