/**
 * Diagram components (CONTRACT §17): the pure pieces every figure leans on.
 *
 * - The source hash is what ties a spec to exactly one ```mermaid block; it
 *   must ignore whitespace-only edits and change on any content edit, or a
 *   page either loses a figure for no reason or shows a stale one.
 * - The formulas are shared by the build renderer and the client script, so a
 *   wrong value here is wrong in both places at once. Expected values were
 *   computed by running the functions, then checked against the topic's
 *   appendix (3 × 99.9% in series = 99.70%, 2 × 99% in parallel = 99.99%).
 * - validateSpec is the gate the drift test runs over every spec.
 */
import { describe, expect, it } from "vitest";
import { mermaidHash, normalizeMermaid } from "../diagrams/hash";
import {
  SAT,
  SAT_NARROW,
  availFormula,
  composeAvail,
  formatNum,
  formatPct,
  ladderX,
  littlesLaw,
  monthDowntimeS,
  responseMultiplier,
  satX,
  satY,
  waitingMultiplier,
} from "../diagrams/math";
import { type FlowSpec, validateSpec } from "../diagrams/schema";

describe("mermaid source hash", () => {
  it("normalizes line endings, indentation and blank lines", () => {
    expect(normalizeMermaid("\r\n flowchart LR\r\n\r\n   A --> B   \n")).toBe("flowchart LR\nA --> B");
  });

  it("is 16 hex chars and stable across whitespace-only edits", () => {
    const h = mermaidHash("flowchart LR\n  A --> B\n");
    expect(h).toMatch(/^[0-9a-f]{16}$/);
    expect(h).toBe("e52b4b37f626102c");
    expect(mermaidHash("\r\n flowchart LR\r\n\r\n A --> B   ")).toBe(h);
  });

  it("changes on any content edit", () => {
    expect(mermaidHash("flowchart LR\nA --> C")).not.toBe(mermaidHash("flowchart LR\nA --> B"));
    expect(mermaidHash("flowchart TD\nA --> B")).not.toBe(mermaidHash("flowchart LR\nA --> B"));
  });
});

describe("availability math", () => {
  it("rounds down and shows enough decimals for the nines", () => {
    expect(formatPct(0.999 ** 3)).toBe("99.70%");
    expect(formatPct(0.99)).toBe("99.00%");
    expect(formatPct(0.999999)).toBe("99.9999%");
    expect(formatPct(1)).toBe("100%");
    expect(formatPct(0)).toBe("0%");
  });

  it("composes series and parallel the way the source writes them", () => {
    expect(availFormula("series", 0.999, 3)).toBe("0.999 × 0.999 × 0.999 = 99.70%");
    expect(availFormula("parallel", 0.99, 2)).toBe("1 − (1 − 0.99)^2 = 99.99%");
    expect(availFormula("series", 0.9995, 5)).toBe("0.9995^5 = 99.75%");
    expect(composeAvail("series", 0.99, 1)).toBeCloseTo(0.99, 12);
    expect(composeAvail("parallel", 0.9, 3)).toBeCloseTo(0.999, 12);
  });

  it("gives the source's monthly downtime", () => {
    expect(monthDowntimeS(0.999) / 60).toBeCloseTo(43.2, 6);
    expect(monthDowntimeS(0.9999) / 60).toBeCloseTo(4.32, 6);
  });
});

describe("queueing and Little's Law", () => {
  it("uses 1/(1−ρ) and ρ/(1−ρ)", () => {
    expect(responseMultiplier(0.5)).toBe(2);
    expect(responseMultiplier(0.8)).toBeCloseTo(5, 12);
    expect(waitingMultiplier(0.8)).toBeCloseTo(4, 12);
  });

  it("multiplies throughput by latency", () => {
    expect(littlesLaw(2000, 50)).toBe(100);
  });

  it("trims numbers without trailing zeros", () => {
    expect(formatNum(5)).toBe("5");
    expect(formatNum(1.25)).toBe("1.3");
    expect(formatNum(99.95, 4)).toBe("99.95");
    expect(formatNum(0.999 * 100, 4)).toBe("99.9");
  });
});

describe("plot geometry", () => {
  it("maps the ladder's range onto the wide and narrow bar spans, clamped", () => {
    expect(ladderX(0.5)).toBe(262);
    expect(ladderX(2e8)).toBe(556);
    expect(ladderX(1e12)).toBe(556);
    expect(ladderX(0.5, 10, 236)).toBe(10);
    expect(ladderX(2e8, 10, 236)).toBe(236);
  });

  it("maps the saturation plot for either plot box", () => {
    expect([satX(0), satX(1), satY(1), satY(100), satY(1000)]).toEqual([SAT.x0, SAT.x1, SAT.yBot, SAT.yTop, SAT.yTop]);
    expect(satX(0.5, SAT_NARROW)).toBe(188);
    expect(satY(10, SAT_NARROW)).toBe(115);
  });
});

describe("validateSpec", () => {
  const flow = (over: Partial<FlowSpec> = {}): FlowSpec => ({
    id: "t/01-x",
    topic: "t",
    family: "flow",
    title: "A flow",
    source: { kind: "mermaid", hash: "0123456789abcdef", heading: "Some heading" },
    w: 200,
    h: 100,
    nodes: [
      { id: "a", x: 0, y: 0, w: 50, h: 40, lines: ["A"] },
      { id: "b", x: 100, y: 0, w: 50, h: 40, lines: ["B"] },
    ],
    edges: [{ from: "a", to: "b", d: "M50 20 H98" }],
    modes: [{ id: "all", label: "All", on: ["a", "b"], caption: "Both." }],
    ...over,
  });

  it("accepts a well-formed spec", () => {
    expect(validateSpec(flow(), "t", "01-x")).toEqual([]);
  });

  it("enforces id, topic and file naming", () => {
    const p = validateSpec(flow(), "u", "x");
    expect(p.some((s) => s.includes('id "t/01-x" must be "u/x"'))).toBe(true);
    expect(p.some((s) => s.includes('topic "t" must be "u"'))).toBe(true);
    expect(p.some((s) => s.includes('named "NN-…"'))).toBe(true);
    const neu = flow({ id: "t/new-x", source: { kind: "new", heading: "H", placement: "end-of-section" } });
    expect(validateSpec(neu, "t", "new-x")).toEqual([]);
    expect(validateSpec({ ...neu, id: "t/01-x" }, "t", "01-x").some((s) => s.includes("named"))).toBe(true);
  });

  it("rejects a bad hash, dangling edges and unknown mode nodes", () => {
    const p = validateSpec(
      flow({
        source: { kind: "mermaid", hash: "XYZ", heading: "H" },
        edges: [{ from: "a", to: "zz", d: "M0 0" }],
        modes: [{ id: "m", label: "M", on: ["zz"], caption: "" }],
        initial: "missing",
      }),
      "t",
      "01-x",
    );
    expect(p).toEqual(
      expect.arrayContaining([
        "t/01-x: source.hash must be 16 hex chars",
        "t/01-x: edge a→zz references a missing node",
        't/01-x: mode "m" has no caption',
        't/01-x: mode "m" lights missing node "zz"',
        't/01-x: initial mode "missing" not found',
      ]),
    );
  });

  it("requires a complete narrow layout when one is given", () => {
    const narrow = { w: 100, h: 200, nodes: { a: { x: 0, y: 0, w: 90, h: 40 } }, edges: [] };
    const p = validateSpec(flow({ narrow }), "t", "01-x");
    expect(p).toContain('t/01-x: narrow layout is missing a box for node "b"');
    expect(p).toContain("t/01-x: narrow layout needs one edge per edge");
    const extra = { ...narrow, nodes: { ...narrow.nodes, b: { x: 0, y: 60, w: 90, h: 40 }, c: { x: 0, y: 0, w: 1, h: 1 } } };
    expect(validateSpec(flow({ narrow: { ...extra, edges: [{ d: "M0 0" }] } }), "t", "01-x")).toEqual([
      't/01-x: narrow layout has unknown node "c"',
    ]);
  });
});
