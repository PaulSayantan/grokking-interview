/**
 * ⌘K command palette: the pure ranking + highlighting logic (Task 0.3).
 *
 * No DOM, no fetch: the island (`CommandPalette.tsx`) feeds every group
 * (Actions, Go to, This page) through `rankItems` and renders titles through
 * `highlightSegments`. Full-text results come pre-ranked from Pagefind.
 *
 * Import from "@lib/palette".
 */

export type PaletteKind = "action" | "domain" | "topic" | "heading" | "text";

export interface PaletteItem {
  id: string;
  kind: PaletteKind;
  title: string;
  hint?: string;
  href?: string;
  keywords?: string;
  disabled?: boolean;
}

/** Score one item against a query: 0 = no match. Every whitespace token must match (AND). */
export function scoreItem(item: PaletteItem, query: string): number {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return 1;
  const title = item.title.toLowerCase();
  const hay = `${title} ${(item.hint ?? "").toLowerCase()} ${(item.keywords ?? "").toLowerCase()}`;
  let score = 0;
  for (const t of tokens) {
    if (title.startsWith(t)) score += 100;
    else if (new RegExp(`(^|[\\s/·(-])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(title)) score += 60;
    else if (title.includes(t)) score += 30;
    else if (hay.includes(t)) score += 10;
    else return 0;
  }
  return score - Math.min(title.length, 80) / 100; // shorter titles win ties
}

export function rankItems(items: PaletteItem[], query: string, limit = 50): PaletteItem[] {
  return items
    .map((item, i) => ({ item, i, s: scoreItem(item, query) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.item);
}

/** One run of a title, flagged when it is part of a matched query token. */
export interface HighlightSegment {
  text: string;
  match: boolean;
}

/**
 * Split `title` into plain and matched runs for every query token (case-insensitive,
 * first occurrence of each token, overlapping ranges merged). Rendering the runs as
 * JSX text keeps the title escaped; no HTML is built here.
 */
export function highlightSegments(title: string, query: string): HighlightSegment[] {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!tokens.length || !title) return [{ text: title, match: false }];
  const lower = title.toLowerCase();
  const ranges: [number, number][] = [];
  for (const t of tokens) {
    const at = lower.indexOf(t);
    if (at >= 0) ranges.push([at, at + t.length]);
  }
  if (!ranges.length) return [{ text: title, match: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [ranges[0]];
  for (const [s, e] of ranges.slice(1)) {
    const last = merged[merged.length - 1];
    if (s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  const out: HighlightSegment[] = [];
  let pos = 0;
  for (const [s, e] of merged) {
    if (s > pos) out.push({ text: title.slice(pos, s), match: false });
    out.push({ text: title.slice(s, e), match: true });
    pos = e;
  }
  if (pos < title.length) out.push({ text: title.slice(pos), match: false });
  return out;
}
