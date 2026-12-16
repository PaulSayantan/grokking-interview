/**
 * Scaling-curve simulation (Amdahl + USL). Static poster: every model's curve,
 * the selected one traced, the target line, and a live point at `n0`.
 *
 * Client contract (scripts/dg/scaling.ts): model buttons `button[data-model]`
 * carry the model as JSON in `data-m` and `data-caption`; the slider is
 * `input[data-k=n]`; readouts `[data-k=n-out|cap|qps|extra]`; each plot SVG
 * carries `data-geom="x0 x1 yTop yBot maxN yMax"`, curves `.dg-curve[data-model]`,
 * and the live `.dg-dot` + `.dg-guide`.
 */
import { formatInt, formatNum } from "../math";
import type { ScalingSim } from "../schema";
import { capacity, scalingExtra } from "../sim/scaling";
import { buttonGroup, esc, frame } from "./frame";

interface G {
  w: number;
  h: number;
  x0: number;
  x1: number;
  yTop: number;
  yBot: number;
  narrow: boolean;
}
const WIDE: G = { w: 690, h: 280, x0: 56, x1: 664, yTop: 16, yBot: 236, narrow: false };
const NARROW: G = { w: 340, h: 268, x0: 40, x1: 326, yTop: 16, yBot: 224, narrow: true };

const r1 = (n: number) => Math.round(n * 10) / 10;

function plot(spec: ScalingSim, g: G): string {
  const X = (n: number) => g.x0 + (n / spec.maxN) * (g.x1 - g.x0);
  const Y = (c: number) => g.yBot - (Math.min(c, spec.yMax) / spec.yMax) * (g.yBot - g.yTop);
  const step = spec.maxN / 200;
  const curves = spec.models
    .map((m) => {
      const pts: string[] = [];
      for (let n = 1; n <= spec.maxN + 1e-9; n += step) {
        const c = capacity(m.model, n);
        pts.push(`${r1(X(n))} ${r1(Y(c))}`);
        if (c >= spec.yMax) break;
      }
      const on = m.id === spec.initial ? " is-on" : "";
      // End label: at the clip point for a curve that leaves the top, else at the right edge.
      const nEnd = Math.min(spec.maxN, ...(m.model.kind === "linear" ? [spec.yMax] : []));
      const cEnd = capacity(m.model, nEnd);
      const clipped = cEnd >= spec.yMax;
      let ly = Y(cEnd) - 6;
      if (Math.abs(ly + 6 - Y(spec.target.value)) < 12) ly = Y(cEnd) + 15;
      const lab = clipped
        ? `<text class="dg-sc-l${on}" data-model="${esc(m.id)}" x="${r1(X(nEnd) + 6)}" y="${r1(g.yTop + 14)}">${esc(m.label)}</text>`
        : `<text class="dg-sc-l${on}" data-model="${esc(m.id)}" x="${g.x1}" y="${r1(ly)}" text-anchor="end">${esc(m.label)}</text>`;
      // Phones show only the selected curve's label (CSS); all four would collide in 340px.
      return `<path class="dg-curve dg-sc-curve${on}" data-model="${esc(m.id)}" d="M${pts.join(" L")}"/>` + lab;
    })
    .join("");
  const yStep = spec.yMax / (g.narrow ? 4 : 7);
  const yTicks = Array.from({ length: (g.narrow ? 4 : 7) + 1 }, (_, i) => i * yStep)
    .map((c) => `<line class="dg-grid" x1="${g.x0}" x2="${g.x1}" y1="${r1(Y(c))}" y2="${r1(Y(c))}"/><text class="dg-tick" x="${g.x0 - 8}" y="${r1(Y(c) + 4)}" text-anchor="end">${formatNum(c)}</text>`)
    .join("");
  const xTicks = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const n = Math.round(spec.maxN * f);
      return `<text class="dg-tick" x="${r1(X(n))}" y="${g.yBot + 18}" text-anchor="middle">${n}</text>`;
    })
    .join("");
  const ty = r1(Y(spec.target.value));
  const target =
    `<line class="dg-budget" x1="${g.x0}" x2="${g.x1}" y1="${ty}" y2="${ty}"/>` +
    `<text class="dg-budget-l" x="${g.x0 + 6}" y="${r1(ty - 6)}">${esc(spec.target.label)}</text>`;
  const m0 = spec.models.find((m) => m.id === spec.initial)!;
  const dx = r1(X(spec.n0));
  const dy = r1(Y(capacity(m0.model, spec.n0)));
  return (
    `<svg class="dg-svg ${g.narrow ? "dg-narrow" : "dg-wide"}" viewBox="0 0 ${g.w} ${g.h}" width="${g.w}" height="${g.h}" role="img" aria-label="${esc(spec.title)}" data-geom="${g.x0} ${g.x1} ${g.yTop} ${g.yBot} ${spec.maxN} ${spec.yMax}">` +
    yTicks +
    xTicks +
    target +
    curves +
    `<line class="dg-guide" x1="${dx}" x2="${dx}" y1="${dy}" y2="${g.yBot}"/><circle class="dg-dot" cx="${dx}" cy="${dy}" r="6"/>` +
    `<text class="dg-eb" x="${g.x0}" y="${g.yTop - 4}">SERVER-EQUIVALENTS</text>` +
    `<text class="dg-eb" x="${g.x1}" y="${g.h - 2}" text-anchor="end">SERVERS (N)</text>` +
    `</svg>`
  );
}

export function renderScaling(spec: ScalingSim): string {
  const m0 = spec.models.find((m) => m.id === spec.initial)!;
  const c0 = capacity(m0.model, spec.n0);
  const controls =
    buttonGroup(
      "Model",
      spec.models.map((m) => ({
        text: m.label,
        pressed: m.id === spec.initial,
        attrs: `data-model="${esc(m.id)}" data-m="${esc(JSON.stringify(m.model))}" data-caption="${esc(m.caption)}"`,
      })),
    ) +
    `<div class="dg-group dg-rangebox"><label class="dg-range"><span class="dg-glabel">Servers</span>` +
    `<input type="range" min="1" max="${spec.maxN}" step="1" value="${spec.n0}" data-k="n" data-target="${spec.target.value}" data-per="${spec.perEquivalent}"></label>` +
    `<output class="dg-mono" data-k="n-out">${spec.n0}</output></div>`;
  const readout =
    `<div class="dg-readout">capacity <b data-k="cap">${formatNum(c0)}</b> server-equivalents · ≈ <b data-k="qps">${formatInt(Math.round((c0 * spec.perEquivalent) / 100) * 100)}</b> QPS at ${formatInt(spec.perEquivalent)} each · <span data-k="extra">${esc(scalingExtra(m0.model, spec.target.value, spec.maxN))}</span></div>`;
  const text = [
    ...spec.models.map((m) => `${m.label}: ${m.caption} ${scalingExtra(m.model, spec.target.value, spec.maxN)}`),
    `Target: ${spec.target.label}.`,
    spec.note,
  ];
  return frame(spec, {
    kind: "simulation",
    controls: controls + readout,
    canvas: plot(spec, WIDE) + plot(spec, NARROW),
    caption: m0.caption,
    after: `<p class="dg-note">${esc(spec.note)}</p>`,
    text,
    minWidth: WIDE.w,
    attrs: `data-sim="scaling"`,
  });
}
