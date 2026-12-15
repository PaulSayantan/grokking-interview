/**
 * The Aa Reader panel's pure helpers (plan 2026-12-15 Phase 2, Task B1 step 1).
 *
 * The panel itself is static markup (ReaderPanel.astro) plus a DOM controller
 * (src/scripts/reader-panel.ts); only the arithmetic and the copy decisions are
 * unit-tested here. The controller module guards its own binding behind
 * `typeof document`, so importing it in node runs no DOM code.
 */
import { describe, it, expect } from "vitest";
import {
  SIZE_LABELS,
  WIDTH_PRESETS,
  estimateCpl,
  fillPercent,
  presetFor,
  sizeLabel,
  widthNote,
} from "../scripts/reader-panel";
import { CPL_DEFAULT, CPL_MAX, CPL_MIN } from "./reader";

describe("widthNote", () => {
  it("is null inside the comfortable range when the window fits the setting", () => {
    expect(widthNote(77, 77)).toBeNull();
    expect(widthNote(60, 61)).toBeNull();
    expect(widthNote(95, 95)).toBeNull();
    expect(widthNote(55, 55)).toBeNull();
  });

  it('is "limited" when the column holds more than 3 characters fewer than asked', () => {
    expect(widthNote(77, 73)).toBe("limited");
    expect(widthNote(130, 90)).toBe("limited");
    // exactly target - 3 is still within tolerance
    expect(widthNote(77, 74)).toBeNull();
  });

  it('is "long" above 95 and "short" below 55 when the window fits', () => {
    expect(widthNote(96, 96)).toBe("long");
    expect(widthNote(130, 129)).toBe("long");
    expect(widthNote(54, 54)).toBe("short");
    expect(widthNote(45, 45)).toBe("short");
  });

  it('"limited" wins over the comfort notes', () => {
    expect(widthNote(130, 100)).toBe("limited");
    expect(widthNote(50, 40)).toBe("limited");
  });
});

describe("presetFor", () => {
  it("names the four presets and nothing else", () => {
    expect(presetFor(60)).toBe("narrow");
    expect(presetFor(77)).toBe("standard");
    expect(presetFor(95)).toBe("wide");
    expect(presetFor(130)).toBe("widest");
    for (const n of [45, 59, 61, 76, 78, 100, 129]) expect(presetFor(n)).toBeNull();
  });

  it("the preset table is 60 / 77 / 95 / 130 in that order, and 77 is the default", () => {
    expect(WIDTH_PRESETS.map((p) => [p.id, p.label, p.cpl])).toEqual([
      ["narrow", "Narrow", 60],
      ["standard", "Standard", 77],
      ["wide", "Wide", 95],
      ["widest", "Widest", 130],
    ]);
    expect(WIDTH_PRESETS.find((p) => p.id === "standard")?.cpl).toBe(CPL_DEFAULT);
  });
});

describe("fillPercent", () => {
  it("maps 45..130 onto 0..100", () => {
    expect(fillPercent(CPL_MIN)).toBe(0);
    expect(fillPercent(CPL_MAX)).toBe(100);
    expect(fillPercent(77)).toBeCloseTo(((77 - 45) / (130 - 45)) * 100, 10);
    expect(fillPercent(87.5)).toBeCloseTo(50, 10);
  });

  it("clamps out-of-range values", () => {
    expect(fillPercent(10)).toBe(0);
    expect(fillPercent(200)).toBe(100);
  });
});

describe("sizeLabel", () => {
  it("names the size and the pack's px at that size, rounded to 0.1", () => {
    expect(sizeLabel("m", 18.5)).toBe("Medium · 18.5px");
    expect(sizeLabel("s", 18.5)).toBe("Small · 16.4px");
    expect(sizeLabel("l", 18.5)).toBe("Large · 20.6px");
    expect(sizeLabel("xl", 18.5)).toBe("X-large · 22.6px");
    expect(sizeLabel("m", 18)).toBe("Medium · 18px");
    expect(sizeLabel("xl", 18)).toBe("X-large · 22px");
    expect(sizeLabel("s", 17)).toBe("Small · 15.1px");
  });

  it("labels every reader size", () => {
    expect(SIZE_LABELS).toEqual({ s: "Small", m: "Medium", l: "Large", xl: "X-large" });
  });
});

describe("estimateCpl", () => {
  it("is width / (em-width per char x prose px), rounded", () => {
    // Red Hat at M: 77 cpl * 0.4612 * 18.5px = 657px
    expect(estimateCpl(657, 0.4612, 18.5)).toBe(77);
    expect(estimateCpl(616, 0.4612, 18.5)).toBe(72);
    expect(estimateCpl(1000, 0.5, 20)).toBe(100);
  });

  it("is 0, never NaN or Infinity, for a degenerate measurement", () => {
    expect(estimateCpl(0, 0.4612, 18.5)).toBe(0);
    expect(estimateCpl(600, 0, 18.5)).toBe(0);
    expect(estimateCpl(600, 0.4612, 0)).toBe(0);
    expect(estimateCpl(Number.NaN, 0.4612, 18.5)).toBe(0);
  });
});
