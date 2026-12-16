/**
 * Saturation family: utilization ρ against the response-time multiplier
 * 1/(1−ρ) on a log axis, the source's marker points and planning band, a live
 * point driven by a range input, and a Little's Law strip.
 *
 * Client contract: the range input `[data-k=rho]` carries `data-band`,
 * `data-cap-curve`, `data-cap-band`; the live point is `.dg-dot` + `.dg-guide`;
 * readouts are `[data-k=rho-out|mult|wait]`; Little's Law inputs are
 * `[data-k=tp]` (requests/s) and `[data-k=lat]` (ms) with `[data-k=inflight]`.
 */
import {
  SAT,
  SAT_NARROW,
  type SatGeom,
  formatInt,
  formatNum,
  littlesLaw,
  responseMultiplier,
  satX,
  satY,
  waitingMultiplier,
} from "../math";
import type { SaturationSpec } from "../schema";
import { esc, frame } from "./frame";

/** Wide and narrow (phone) plots; the client reads each plot box from `data-geom`. */
const WIDE = { w: 680, h: 250, g: SAT as SatGeom, narrow: false } as const;
const NARROW = { w: 350, h: 244, g: SAT_NARROW, narrow: true } as const;
type Layout = typeof WIDE | typeof NARROW;

function satSvg(spec: SaturationSpec, L: Layout): string {
  const { g } = L;
  const X = (r: number) => satX(r, g);
  const Y = (m: number) => satY(m, g);
  const pts: string[] = [];
  for (let i = 0; i <= 198; i++) {
    const r = Math.min(SAT.maxRho, i * 0.005);
    pts.push(`${X(r).toFixed(1)} ${Y(responseMultiplier(r)).toFixed(1)}`);
  }
  const yTicks = [1, 2, 5, 10, 20, 50, 100]
    .map((m) => {
      const y = Y(m).toFixed(1);
      return `<line class="dg-grid" x1="${g.x0}" x2="${g.x1}" y1="${y}" y2="${y}"/><text class="dg-tick" x="${g.x0 - 8}" y="${(+y + 4).toFixed(1)}" text-anchor="end">×${m}</text>`;
    })
    .join("");
  const xTicks = [0, 0.25, 0.5, 0.75, 1]
    .map((r) => {
      const x = X(r).toFixed(1);
      return `<line class="dg-grid" x1="${x}" x2="${x}" y1="${g.yTop}" y2="${g.yBot}"/><text class="dg-tick" x="${x}" y="${g.yBot + 18}" text-anchor="middle">${r * 100}%</text>`;
    })
    .join("");

  const [b0, b1] = spec.band;
  // Narrow: the band label moves to the foot of the band, clear of the ×100 marker label at the top.
  const bandLy = L.narrow ? g.yBot - 8 : g.yTop - 6;
  const band =
    `<rect class="dg-band" x="${X(b0).toFixed(1)}" y="${g.yTop}" width="${(X(b1) - X(b0)).toFixed(1)}" height="${g.yBot - g.yTop}"/>` +
    `<text class="dg-band-l" x="${((X(b0) + X(b1)) / 2).toFixed(1)}" y="${bandLy}" text-anchor="middle">plan ${b0 * 100}–${b1 * 100}%</text>`;

  const marks = spec.markers
    .map((m) => {
      const x = X(m.rho);
      const y = Y(m.mult);
      return `<circle class="dg-mark" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5"/><text class="dg-mark-l" x="${(x - 8).toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="end">×${m.mult} at ${Math.round(m.rho * 100)}%</text>`;
    })
    .join("");

  const r0 = spec.initial;
  const dx = X(r0).toFixed(1);
  const dy = Y(responseMultiplier(r0)).toFixed(1);
  const live =
    `<line class="dg-guide" x1="${dx}" x2="${dx}" y1="${dy}" y2="${g.yBot}"/>` +
    `<circle class="dg-dot" cx="${dx}" cy="${dy}" r="6"/>`;

  return (
    `<svg class="dg-svg ${L.narrow ? "dg-narrow" : "dg-wide"}" viewBox="0 0 ${L.w} ${L.h}" width="${L.w}" height="${L.h}" role="img" aria-label="${esc(spec.title)}" data-geom="${g.x0} ${g.x1} ${g.yTop} ${g.yBot}">` +
    yTicks +
    xTicks +
    band +
    `<path class="dg-curve" d="M${pts.join(" L")}"/>` +
    marks +
    live +
    // SVG eyebrows are written in capitals (no CSS uppercase), so ρ stays lowercase.
    `<text class="dg-eb" x="${g.x1}" y="${L.h - 2}" text-anchor="end">UTILIZATION ρ</text>` +
    `<text class="dg-eb" x="${g.x0}" y="${g.yTop - 6}">RESPONSE TIME ×</text>` +
    `</svg>`
  );
}

export function renderSaturation(spec: SaturationSpec): string {
  const svg = satSvg(spec, WIDE) + satSvg(spec, NARROW);
  const [b0, b1] = spec.band;
  const r0 = spec.initial;
  const inBand = r0 >= b0 && r0 <= b1;
  const controls =
    // ρ sits outside the uppercase label: text-transform would turn it into a capital Ρ, which reads as "P".
    `<div class="dg-group dg-rangebox"><label class="dg-range"><span class="dg-glabel">Utilization <span class="dg-sym-lc">ρ</span></span>` +
    `<input type="range" min="0" max="${Math.round(SAT.maxRho * 100)}" step="1" value="${Math.round(r0 * 100)}" data-k="rho" data-band="${b0} ${b1}" data-cap-curve="${esc(spec.captions.curve)}" data-cap-band="${esc(spec.captions.band)}">` +
    `</label><output class="dg-mono" data-k="rho-out">${Math.round(r0 * 100)}%</output></div>` +
    `<div class="dg-readout">response time <b data-k="mult">×${formatNum(responseMultiplier(r0))}</b> · waiting <b data-k="wait">×${formatNum(waitingMultiplier(r0))}</b></div>`;

  const { throughput, latencyMs } = spec.little;
  const little =
    `<div class="dg-little"><span class="dg-eb">Little's Law</span>` +
    `<label class="dg-field"><span class="dg-eb">Throughput /s</span><input type="number" min="1" step="1" value="${throughput}" data-k="tp" inputmode="numeric"></label>` +
    `<span class="dg-sym" aria-hidden="true">×</span>` +
    `<label class="dg-field"><span class="dg-eb">Latency ms</span><input type="number" min="1" step="1" value="${latencyMs}" data-k="lat" inputmode="numeric"></label>` +
    `<span class="dg-sym" aria-hidden="true">=</span>` +
    `<div class="dg-field"><span class="dg-eb">In flight</span><output class="dg-big" data-k="inflight">${formatInt(littlesLaw(throughput, latencyMs))}</output></div>` +
    `</div><p class="dg-note">${esc(spec.captions.little)}</p>`;

  const text = [
    ...spec.markers.map((m) => `At ${Math.round(m.rho * 100)}% utilization, mean response time is ×${m.mult}.`),
    spec.captions.curve,
    spec.captions.band,
    `${spec.captions.little} Example: ${formatInt(throughput)}/s × ${latencyMs / 1000} s = ${formatInt(littlesLaw(throughput, latencyMs))} in flight.`,
  ];

  return frame(spec, {
    kind: "saturation",
    controls,
    canvas: svg,
    caption: inBand ? spec.captions.band : spec.captions.curve,
    after: little,
    text,
    minWidth: WIDE.w,
  });
}
