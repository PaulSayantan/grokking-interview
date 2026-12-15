/**
 * The zero-orphan bento behind /catalog's grouped view (CONTRACT.md §15.14).
 *
 * A track's domains sit in a 6-column grid at >=1024px and a 2-column grid from
 * 640px. The spans are computed at BUILD time from the track's domain count (and
 * recomputed by the page for the domains a filter leaves visible), so no row ever
 * ends in a lone narrow card or an empty cell.
 */
import { describe, it, expect } from "vitest";
import { BENTO_COLS, BENTO_COLS_MD, bentoSpans, bentoSpansMd, bentoLayout } from "./bento";
import { TRACKS } from "./channels";

/** The rows a list of spans fills, in order; throws if a span crosses a row edge. */
function rows(spans: number[], cols: number): number[][] {
  const out: number[][] = [];
  let row: number[] = [];
  let used = 0;
  for (const s of spans) {
    if (used + s > cols) throw new Error(`span ${s} crosses the row edge at ${used}/${cols}`);
    row.push(s);
    used += s;
    if (used === cols) {
      out.push(row);
      row = [];
      used = 0;
    }
  }
  if (row.length) out.push(row);
  return out;
}

describe("bentoSpans (6 columns, >=1024px)", () => {
  it("the cases the catalog spec names", () => {
    expect(bentoSpans(1)).toEqual([6]);
    expect(bentoSpans(2)).toEqual([3, 3]);
    expect(bentoSpans(3)).toEqual([2, 2, 2]);
    expect(bentoSpans(4)).toEqual([3, 3, 3, 3]);
    expect(bentoSpans(5)).toEqual([2, 2, 2, 3, 3]);
  });

  it("the general rule: rows of three, a remainder of two in halves, a remainder of one full", () => {
    expect(bentoSpans(6)).toEqual([2, 2, 2, 2, 2, 2]);
    expect(bentoSpans(7)).toEqual([2, 2, 2, 2, 2, 2, 6]);
    expect(bentoSpans(8)).toEqual([2, 2, 2, 2, 2, 2, 3, 3]);
  });

  it("is empty for zero (and for a nonsense count)", () => {
    expect(bentoSpans(0)).toEqual([]);
    expect(bentoSpans(-2)).toEqual([]);
    expect(bentoSpans(Number.NaN)).toEqual([]);
  });

  it("never leaves an orphan: every row is exactly full, for 1 to 30 domains", () => {
    for (let n = 1; n <= 30; n++) {
      const s = bentoSpans(n);
      expect(s, `n=${n}`).toHaveLength(n);
      for (const r of rows(s, BENTO_COLS)) {
        expect(r.reduce((a, b) => a + b, 0), `n=${n}: ${JSON.stringify(s)}`).toBe(BENTO_COLS);
      }
    }
  });

  it("only ever uses thirds, halves and the full row", () => {
    for (let n = 1; n <= 30; n++) {
      for (const s of bentoSpans(n)) expect([2, 3, 6]).toContain(s);
    }
  });
});

describe("bentoSpansMd (2 columns, 640-1023px)", () => {
  it("pairs, and a last odd card takes the full row", () => {
    expect(bentoSpansMd(1)).toEqual([2]);
    expect(bentoSpansMd(2)).toEqual([1, 1]);
    expect(bentoSpansMd(3)).toEqual([1, 1, 2]);
    expect(bentoSpansMd(5)).toEqual([1, 1, 1, 1, 2]);
    expect(bentoSpansMd(0)).toEqual([]);
  });

  it("never leaves an orphan, for 1 to 30 domains", () => {
    for (let n = 1; n <= 30; n++) {
      for (const r of rows(bentoSpansMd(n), BENTO_COLS_MD)) {
        expect(r.reduce((a, b) => a + b, 0), `n=${n}`).toBe(BENTO_COLS_MD);
      }
    }
  });
});

describe("bentoLayout", () => {
  it("pairs both breakpoints per card", () => {
    expect(bentoLayout(3)).toEqual([
      { l: 2, m: 1 },
      { l: 2, m: 1 },
      { l: 2, m: 2 },
    ]);
  });

  it("lays out every real track without an orphan (today 3, 3, 3, 5, 2, 2, 2; Design's flagship is full)", () => {
    for (const t of TRACKS) {
      const cards = bentoLayout(t.domains.length);
      expect(cards).toHaveLength(t.domains.length);
      for (const r of rows(cards.map((c) => c.l), BENTO_COLS)) {
        expect(r.reduce((a, b) => a + b, 0), t.key).toBe(BENTO_COLS);
      }
    }
  });
});
