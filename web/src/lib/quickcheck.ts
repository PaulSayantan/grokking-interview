/**
 * Section quick-check attribution: which authored questions belong to one H2.
 *
 * The ownership rule is the one `tallyStops` in `manifest.ts` uses for the route
 * panel's per-section counts, so the count beside a heading and the questions its
 * quick check serves can never disagree:
 *   - an H2 owns itself;
 *   - an H3 (or deeper) belongs to the nearest preceding H2;
 *   - the H1 title, and anything before the first H2, owns nothing.
 * A question belongs to a section only when its `ref` is `concepts.md#<anchor>`
 * and that anchor maps to the section's H2. Refs with another prefix, or naming
 * an anchor that matches no owned heading, are not attributed anywhere.
 *
 * Pure functions: no DOM, no storage, no fetch.
 */
import { REF_PREFIX } from "./ref-prefix";

/** heading id → owning H2 id (an H2 owns itself; H3+ belong to the nearest preceding H2; headings before the first H2 own nothing). */
export function sectionOwners(headings: { depth: number; slug: string }[]): Map<string, string> {
  const owners = new Map<string, string>();
  let current: string | null = null;
  for (const h of headings) {
    // The H1 title: not a section and owned by none (same as tallyStops).
    if (h.depth < 2) continue;
    if (h.depth === 2) {
      current = h.slug;
      owners.set(h.slug, h.slug);
      continue;
    }
    if (current !== null) owners.set(h.slug, current);
  }
  return owners;
}

/** The pool's questions owned by section `h2`, in pool order (same objects, not copies). */
export function questionsForSection<T extends { ref?: string }>(
  pool: T[],
  owners: Map<string, string>,
  h2: string,
): T[] {
  return pool.filter((q) => {
    const ref = q.ref;
    if (typeof ref !== "string" || !ref.startsWith(REF_PREFIX)) return false;
    return owners.get(ref.slice(REF_PREFIX.length)) === h2;
  });
}
