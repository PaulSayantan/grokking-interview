/**
 * Consistent-hashing ring math (topic 2, "Consistent hashing"): a key moves
 * clockwise to the first backend position at or after it, wrapping at the end.
 * Pure: shared by the build renderer and the client.
 */
export interface RingNode {
  id: string;
  pos: number;
}

/** Owner of `key` on a ring of `size` positions. */
export function owner(nodes: RingNode[], key: number, size: number): string | null {
  if (!nodes.length) return null;
  const sorted = [...nodes].sort((a, b) => a.pos - b.pos);
  const k = ((key % size) + size) % size;
  return (sorted.find((n) => n.pos >= k) ?? sorted[0]).id;
}

/**
 * Virtual nodes: `per` deterministic positions per backend, spread around the
 * ring (illustrative placement, not any product's hash).
 */
export function vnodes(ids: string[], per: number, size: number): RingNode[] {
  const out: RingNode[] = [];
  ids.forEach((id, i) => {
    for (let v = 0; v < per; v++) {
      const pos = Math.round(((v * ids.length + i + 0.5) * size) / (ids.length * per) + ((v * 37 + i * 11) % 13) - 6);
      out.push({ id, pos: ((pos % size) + size) % size });
    }
  });
  return out;
}

/** How many keys change owner between two memberships. */
export function moved(keys: number[], before: RingNode[], after: RingNode[], size: number): number {
  return keys.filter((k) => owner(before, k, size) !== owner(after, k, size)).length;
}

/** Keys whose `key % n` answer changes when the divisor goes from `a` to `b`. */
export const moduloMoved = (keys: number[], a: number, b: number): number => keys.filter((k) => k % a !== k % b).length;
