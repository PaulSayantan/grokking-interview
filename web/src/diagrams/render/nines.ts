/**
 * Nines family: availability targets → downtime allowances, and a composer
 * for series / parallel dependencies (formulas from the topic's appendix).
 *
 * Client contract: target buttons carry `data-i` and the row's
 * `data-year` / `data-month` / `data-day`; readouts are `[data-k=year|month|day]`;
 * bar rows are `.dg-nrow[data-i]`; topology buttons carry `data-kind`;
 * inputs are `[data-k=n]` and `[data-k=a]`; the result is `[data-k=total]`,
 * the worked formula `[data-k=formula]`; example buttons carry `data-ex`,
 * `data-kind`, `data-n`, `data-a`, `data-caption`; the live caption is the
 * composer's `.dg-cap`.
 */
import { availFormula, composeAvail, formatNum, formatPct, monthDowntimeS } from "../math";
import type { NinesSpec } from "../schema";
import { buttonGroup, esc, frame } from "./frame";

/** Wide and narrow (phone) bar layouts; the narrow one keeps a single line per row. */
const WIDE = { w: 690, barX: 116, barW: 400, narrow: false } as const;
const NARROW = { w: 340, barX: 84, barW: 150, narrow: true } as const;
type Layout = typeof WIDE | typeof NARROW;
const ROW = 30;
/** The source's two formulas, shown when the reader composes their own case. */
const SERIES_CAPTION =
  "Series: every required synchronous dependency must work, so A_total = A^n and each one lowers the ceiling.";
const PARALLEL_CAPTION =
  "Parallel: any one independent replica can answer, so A_total = 1 − (1 − A)^n. The gain depends on independence and a working failover path.";

const LO = Math.log10(1); // 1 s
const HI = Math.log10(30_000); // ~8.3 h

const barW = (a: number, max: number) => {
  const t = (Math.log10(Math.max(1, monthDowntimeS(a))) - LO) / (HI - LO);
  return Math.max(3, Math.min(1, t) * max);
};

function barsSvg(spec: NinesSpec, L: Layout): string {
  const H = 30 + spec.rows.length * ROW + 4;
  const bars = spec.rows
    .map((r, i) => {
      const y = 30 + i * ROW;
      const w = barW(r.a, L.barW);
      return [
        `<g class="dg-nrow${i === spec.initial ? " is-on" : ""}" data-i="${i}">`,
        `<rect class="dg-rowbg" x="0" y="${y}" width="${L.w}" height="${ROW}" rx="4"/>`,
        `<text class="dg-op dg-mono" x="12" y="${y + 19}">${esc(r.label)}</text>`,
        `<rect class="dg-bar" x="${L.barX}" y="${y + 10}" width="${w.toFixed(1)}" height="10" rx="2"/>`,
        `<text class="dg-v" x="${(L.barX + w + 8).toFixed(1)}" y="${y + 19}">${esc(r.month)}</text>`,
        `</g>`,
      ].join("");
    })
    .join("");
  const head = L.narrow ? "PER 30-DAY MONTH · LOG SCALE" : "DOWNTIME PER 30-DAY MONTH · LOG SCALE · EACH NINE ÷ 10";
  return (
    `<svg class="dg-svg ${L.narrow ? "dg-narrow" : "dg-wide"}" viewBox="0 0 ${L.w} ${H}" width="${L.w}" height="${H}" role="img" aria-label="${esc(spec.title)}">` +
    `<text class="dg-eb" x="12" y="18">TARGET</text>` +
    `<text class="dg-eb" x="${L.barX}" y="18">${head}</text>` +
    bars +
    `</svg>`
  );
}

export function renderNines(spec: NinesSpec): string {
  const sel = spec.rows[spec.initial];
  const ex = spec.examples[0];
  const total = composeAvail(ex.kind, ex.a, ex.n);
  const svg = barsSvg(spec, WIDE) + barsSvg(spec, NARROW);

  const tiles =
    `<div class="dg-tiles">` +
    (
      [
        ["year", "Per year", sel.year],
        ["month", "Per 30-day month", sel.month],
        ["day", "Per day", sel.day],
      ] as const
    )
      .map(([k, t, v]) => `<div class="dg-tile"><span class="dg-eb">${t}</span><b class="dg-big" data-k="${k}">${esc(v)}</b></div>`)
      .join("") +
    `</div>`;

  const targets = buttonGroup(
    "Target",
    spec.rows.map((r, i) => ({
      text: r.label,
      pressed: i === spec.initial,
      attrs: `data-i="${i}" data-year="${esc(r.year)}" data-month="${esc(r.month)}" data-day="${esc(r.day)}"`,
    })),
  );

  const options = spec.choices
    // Option labels are targets as people write them ("99.9%"), not computed results.
    .map((a) => `<option value="${a}"${a === ex.a ? " selected" : ""}>${esc(`${formatNum(a * 100, 4)}%`)}</option>`)
    .join("");
  const composer =
    `<div class="dg-compose">` +
    `<div class="dg-compose-row">` +
    buttonGroup("Dependencies", [
      {
        text: "Series · all required",
        pressed: ex.kind === "series",
        attrs: `data-kind="series" data-caption="${esc(SERIES_CAPTION)}"`,
      },
      {
        text: "Parallel · any one answers",
        pressed: ex.kind === "parallel",
        attrs: `data-kind="parallel" data-caption="${esc(PARALLEL_CAPTION)}"`,
      },
    ]) +
    `<label class="dg-field"><span class="dg-eb">Components</span><input type="number" min="1" max="9" step="1" value="${ex.n}" data-k="n" inputmode="numeric"></label>` +
    `<label class="dg-field"><span class="dg-eb">Each at</span><select data-k="a">${options}</select></label>` +
    `<div class="dg-field"><span class="dg-eb">End to end</span><output class="dg-big" data-k="total">${esc(formatPct(total))}</output></div>` +
    `</div>` +
    `<code class="dg-formula" data-k="formula">${esc(availFormula(ex.kind, ex.a, ex.n))}</code>` +
    buttonGroup(
      "Worked examples",
      spec.examples.map((x, i) => ({
        text: x.label,
        pressed: i === 0,
        attrs: `data-ex="${esc(x.id)}" data-kind="${x.kind}" data-n="${x.n}" data-a="${x.a}" data-caption="${esc(x.caption)}"`,
      })),
    ) +
    `<p class="dg-cap" aria-live="polite">${esc(ex.caption)}</p>` +
    `</div>`;

  const text = [
    ...spec.rows.map((r) => `${r.label}: ${r.year} per year, ${r.month} per 30-day month, ${r.day} per day.`),
    ...spec.examples.map((x) => `${x.caption} (${availFormula(x.kind, x.a, x.n)})`),
    spec.note,
  ];

  return frame(spec, {
    kind: "nines",
    controls: targets,
    canvas: tiles + svg,
    after: composer + `<p class="dg-note">${esc(spec.note)}</p>`,
    text,
    minWidth: WIDE.w,
  });
}
