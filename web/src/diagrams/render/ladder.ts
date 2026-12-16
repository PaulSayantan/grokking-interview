/**
 * Ladder family: orders of magnitude on a log scale (latency numbers). Two
 * views (the source's real values, or its ×10^9 human scale, when the source
 * has one), an optional budget line, range rows ("~16–100 µs") drawn as a
 * solid bar to the low end plus a lighter segment to the high end, and
 * "compare" modes that light the rows a source ratio talks about.
 *
 * Client contract: view buttons carry `data-view` (+ `data-caption` for the
 * human view); compare buttons carry `data-cmp`, `data-rows`, `data-caption`;
 * rows carry `data-i`. The figure's `data-view` attribute selects which value
 * labels show (CSS), so the static figure renders the real view.
 */
import { LADDER, LADDER_NARROW, ladderX } from "../math";
import type { LadderSpec } from "../schema";
import { buttonGroup, esc, frame } from "./frame";

/** Wide: label column, then the bar. Narrow (phones): label above its bar. */
const WIDE = { w: 690, top: 34, row: 26, ...LADDER, narrow: false } as const;
const NARROW = { w: 340, top: 46, row: 38, ...LADDER_NARROW, narrow: true } as const;
type Layout = typeof WIDE | typeof NARROW;

function ladderSvg(spec: LadderSpec, L: Layout, lit: Set<number>): string {
  const X = (ns: number) => ladderX(ns, L.x0, L.x1, spec.maxNs);
  const plotBottom = L.top + spec.rows.length * L.row;
  const H = plotBottom + 30;

  const decades = [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8];
  const grid = decades
    .map((ns) => {
      const x = X(ns).toFixed(1);
      return `<line class="dg-grid" x1="${x}" x2="${x}" y1="${L.top - 6}" y2="${plotBottom}"/>`;
    })
    .join("");
  const ticks = (
    [
      [1, "1 ns"],
      [1e3, "1 µs"],
      [1e6, "1 ms"],
      [1e8, "100 ms"],
    ] as const
  )
    .map(([ns, t]) => `<text class="dg-tick" x="${X(ns).toFixed(1)}" y="${plotBottom + 18}" text-anchor="middle">${t}</text>`)
    .join("");

  const bx = spec.budget ? X(spec.budget.ns).toFixed(1) : "";
  // The line sits under the rows so value labels (haloed) stay readable where it crosses them.
  const budgetLine = spec.budget ? `<line class="dg-budget" x1="${bx}" x2="${bx}" y1="${L.top - 8}" y2="${plotBottom}"/>` : "";
  const budgetLabel = spec.budget
    ? `<text class="dg-budget-l" x="${bx}" y="${L.narrow ? 32 : 18}" text-anchor="end">${esc(spec.budget.label)}</text>`
    : "";

  const rows = spec.rows
    .map((r, i) => {
      const y = L.top + i * L.row;
      const end = X(r.ns);
      const far = r.nsMax ? X(r.nsMax) : end;
      const vx = (far + 8).toFixed(1);
      // Narrow rows stack the label over the bar; the value follows the bar end.
      const ty = L.narrow ? y + 15 : y + 17;
      const by = L.narrow ? y + 22 : y + 8;
      const vy = L.narrow ? y + 31 : y + 17;
      return [
        `<g class="dg-row${lit.has(i) ? " is-on" : ""}" data-i="${i}">`,
        `<rect class="dg-rowbg" x="0" y="${y}" width="${L.w}" height="${L.row}" rx="4"/>`,
        `<text class="dg-op" x="10" y="${ty}">${esc(r.short ?? r.op)}</text>`,
        `<rect class="dg-bar" x="${L.x0}" y="${by}" width="${Math.max(2, end - L.x0).toFixed(1)}" height="10" rx="2"/>`,
        r.nsMax ? `<rect class="dg-bar dg-bar-range" x="${end.toFixed(1)}" y="${by}" width="${Math.max(2, far - end).toFixed(1)}" height="10" rx="2"/>` : "",
        `<text class="dg-v v-real" x="${vx}" y="${vy}">${esc(r.real)}</text>`,
        r.human ? `<text class="dg-v v-human" x="${vx}" y="${vy}">${esc(r.human)}</text>` : "",
        `</g>`,
      ].join("");
    })
    .join("");

  const heads = L.narrow
    ? `<text class="dg-eb" x="10" y="14">LATENCY · LOG SCALE</text>`
    : `<text class="dg-eb" x="10" y="18">OPERATION</text><text class="dg-eb" x="${L.x0}" y="18">LATENCY · LOG SCALE</text>`;

  return (
    `<svg class="dg-svg ${L.narrow ? "dg-narrow" : "dg-wide"}" viewBox="0 0 ${L.w} ${H}" width="${L.w}" height="${H}" role="img" aria-label="${esc(spec.title)}">` +
    heads +
    grid +
    budgetLine +
    rows +
    budgetLabel +
    ticks +
    `</svg>`
  );
}

export function renderLadder(spec: LadderSpec): string {
  const first = spec.compares[0];
  const lit = new Set(first?.rows ?? []);
  const svg = ladderSvg(spec, WIDE, lit) + ladderSvg(spec, NARROW, lit);

  const human = spec.rows.every((r) => r.human) && spec.humanCaption;
  const controls =
    (human
      ? buttonGroup("View", [
          { text: "Real time", pressed: true, attrs: `data-view="real"` },
          { text: "Human scale ×10⁹", pressed: false, attrs: `data-view="human" data-caption="${esc(spec.humanCaption!)}"` },
        ])
      : "") +
    buttonGroup(
      "Compare",
      spec.compares.map((c, i) => ({
        text: c.label,
        pressed: i === 0,
        attrs: `data-cmp="${esc(c.id)}" data-rows="${c.rows.join(" ")}" data-caption="${esc(c.caption)}"`,
      })),
    );

  const text = [
    ...spec.rows.map((r) => `${r.op}: ${r.real}${r.human ? ` (human scale: ${r.human})` : ""}`),
    ...(spec.budget ? [`Budget line: ${spec.budget.label}.`] : []),
    ...spec.compares.map((c) => c.caption),
  ];

  return frame(spec, {
    kind: "ladder",
    controls,
    canvas: svg,
    caption: first?.caption ?? "",
    after: `<p class="dg-note">${esc(spec.note)}</p>`,
    text,
    minWidth: WIDE.w,
  });
}
