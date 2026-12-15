/**
 * The zero-orphan bento for /catalog's grouped view (CONTRACT.md §15.14).
 *
 * A track's domain cards sit in a 6-column grid at >=1024px and a 2-column grid
 * from 640px (one column below). Given how many cards a track shows, these return
 * each card's column span so that every row is exactly full: no lone narrow card
 * at the end of a row, no empty cell beside it.
 *
 * 6 columns (`bentoSpans`): 1 card is the full row; 2 are halves; 3 are thirds;
 * 4 are two rows of halves; otherwise rows of three thirds, a remainder of two in
 * halves and a remainder of one as the full row (5 -> 3 + 2, 7 -> 3 + 3 + 1).
 * 2 columns (`bentoSpansMd`): pairs, and a last odd card takes the full row.
 *
 * Pure. The page calls it at BUILD time for each track's full count (so the
 * no-script page is already orphan-free) and again in the browser for the cards
 * a filter leaves visible.
 *
 * Import from "@lib/bento".
 */

/** Columns of the grouped grid at >=1024px. Spans are in sixths. */
export const BENTO_COLS = 6;
/** Columns of the grouped grid from 640px to 1023px. Spans are in halves. */
export const BENTO_COLS_MD = 2;

const count = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** Column spans (out of 6) for `n` cards, in order. */
export function bentoSpans(n: number): number[] {
  const k = count(n);
  if (k === 0) return [];
  if (k === 1) return [6];
  if (k === 4) return [3, 3, 3, 3];
  const rest = k % 3;
  const thirds = rest === 0 ? k : k - rest;
  const out: number[] = Array.from({ length: thirds }, () => 2);
  if (rest === 2) out.push(3, 3);
  if (rest === 1) out.push(6);
  return out;
}

/** Column spans (out of 2) for `n` cards, in order. */
export function bentoSpansMd(n: number): number[] {
  const k = count(n);
  const out: number[] = Array.from({ length: k }, () => 1);
  if (k % 2 === 1) out[k - 1] = 2;
  return out;
}

/** One card's spans at both breakpoints: `l` (of 6, >=1024px) and `m` (of 2). */
export interface BentoCell {
  l: number;
  m: number;
}

/** Both breakpoints' spans for `n` cards, paired per card. */
export function bentoLayout(n: number): BentoCell[] {
  const l = bentoSpans(n);
  const m = bentoSpansMd(n);
  return l.map((span, i) => ({ l: span, m: m[i] }));
}
