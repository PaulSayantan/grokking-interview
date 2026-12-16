/**
 * Overload simulation (flash sale): backlog over the warm-up window when the
 * fleet accepts everything, versus admission control at the fleet's capacity.
 *
 * Client contract (scripts/dg/overload.ts): `button[data-policy]` (accept | shed)
 * with `data-caption`; slider `input[data-k=t]` carrying `data-cap`, `data-arr`;
 * readouts `[data-k=t-out|done|rejected|backlog]`; plot SVGs carry
 * `data-geom="x0 x1 yTop yBot tMax yMax"` with `.dg-dot` + `.dg-guide`.
 */
import { formatInt } from "../math";
import type { OverloadSim } from "../schema";
import { admitted, backlog } from "../sim/overload";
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
const WIDE: G = { w: 690, h: 240, x0: 70, x1: 664, yTop: 18, yBot: 200, narrow: false };
const NARROW: G = { w: 340, h: 232, x0: 52, x1: 328, yTop: 18, yBot: 192, narrow: true };
const r1 = (n: number) => Math.round(n * 10) / 10;
const k = (n: number) => (n >= 1000 ? `${formatInt(n / 1000)}k` : formatInt(n));

function plot(spec: OverloadSim, g: G): string {
  const yMax = backlog(spec.arrivals, spec.capacity, spec.warmup);
  const X = (t: number) => g.x0 + (t / spec.warmup) * (g.x1 - g.x0);
  const Y = (v: number) => g.yBot - (v / yMax) * (g.yBot - g.yTop);
  const ticksY = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => `<line class="dg-grid" x1="${g.x0}" x2="${g.x1}" y1="${r1(Y(yMax * f))}" y2="${r1(Y(yMax * f))}"/><text class="dg-tick" x="${g.x0 - 8}" y="${r1(Y(yMax * f) + 4)}" text-anchor="end">${k(yMax * f)}</text>`)
    .join("");
  const ticksX = [0, 30, 60, 90]
    .filter((t) => t <= spec.warmup)
    .map((t) => `<text class="dg-tick" x="${r1(X(t))}" y="${g.yBot + 18}" text-anchor="middle">${t} s</text>`)
    .join("");
  const accept = `<path class="dg-curve dg-ov-line is-on" data-policy="accept" d="M${X(0)} ${Y(0)} L${r1(X(spec.warmup))} ${r1(Y(yMax))}"/>`;
  const shed = `<path class="dg-curve dg-ov-line dg-ov-shed" data-policy="shed" d="M${X(0)} ${r1(Y(0) - 1.5)} L${r1(X(spec.warmup))} ${r1(Y(0) - 1.5)}"/>`;
  const t0 = spec.warmup;
  return (
    `<svg class="dg-svg ${g.narrow ? "dg-narrow" : "dg-wide"}" viewBox="0 0 ${g.w} ${g.h}" width="${g.w}" height="${g.h}" role="img" aria-label="${esc(spec.title)}" data-geom="${g.x0} ${g.x1} ${g.yTop} ${g.yBot} ${spec.warmup} ${yMax}">` +
    ticksY +
    ticksX +
    accept +
    shed +
    `<line class="dg-guide" x1="${r1(X(t0))}" x2="${r1(X(t0))}" y1="${r1(Y(yMax))}" y2="${g.yBot}"/><circle class="dg-dot" cx="${r1(X(t0))}" cy="${r1(Y(yMax))}" r="6"/>` +
    `<text class="dg-eb" x="${g.x0}" y="${g.yTop - 6}">REQUESTS WAITING</text>` +
    `<text class="dg-eb" x="${g.x1}" y="${g.h - 2}" text-anchor="end">SECONDS UNTIL NEW INSTANCES ARE READY</text>` +
    `</svg>`
  );
}

export function renderOverload(spec: OverloadSim): string {
  const { reject } = admitted(spec.arrivals, spec.capacity);
  const controls =
    buttonGroup("Policy", [
      { text: "Accept everything", pressed: true, attrs: `data-policy="accept" data-caption="${esc(spec.captions.accept)}"` },
      { text: "Admission control", pressed: false, attrs: `data-policy="shed" data-caption="${esc(spec.captions.shed)}"` },
    ]) +
    `<div class="dg-group dg-rangebox"><label class="dg-range"><span class="dg-glabel">Time</span>` +
    `<input type="range" min="0" max="${spec.warmup}" step="1" value="${spec.warmup}" data-k="t" data-cap="${spec.capacity}" data-arr="${spec.arrivals}"></label>` +
    `<output class="dg-mono" data-k="t-out">${spec.warmup} s</output></div>` +
    `<div class="dg-readout">arrivals <b>${formatInt(spec.arrivals)}</b>/s · completions <b>${formatInt(spec.capacity)}</b>/s · rejected <b data-k="rejected">0</b>/s · waiting <b data-k="backlog">${formatInt(backlog(spec.arrivals, spec.capacity, spec.warmup))}</b></div>`;
  const text = [
    `Capacity ${formatInt(spec.capacity)} RPS; arrivals ${formatInt(spec.arrivals)} RPS; new instances ready after ${spec.warmup} s.`,
    `Accept everything: the queue grows by ${formatInt(spec.arrivals - spec.capacity)} per second, ${formatInt(backlog(spec.arrivals, spec.capacity, spec.warmup))} after ${spec.warmup} s. ${spec.captions.accept}`,
    `Admission control: admit ${formatInt(spec.capacity)} per second, reject ${formatInt(reject)} per second. ${spec.captions.shed}`,
  ];
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas: plot(spec, WIDE) + plot(spec, NARROW),
    caption: spec.captions.accept,
    after: `<p class="dg-note">${esc(spec.note)}</p>`,
    text,
    minWidth: WIDE.w,
    attrs: `data-sim="overload" data-policy="accept"`,
  });
}
