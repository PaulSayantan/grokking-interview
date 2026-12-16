/**
 * Balancer arena: towers of in-flight long requests per backend under each
 * algorithm, with the requests sent so far beneath. The static poster is the
 * last frame of the initial algorithm.
 *
 * Client contract (scripts/dg/arena.ts): `button[data-alg]` with `data-caption`;
 * `button[data-play]`, `button[data-reset]`; slider `input[data-k=t]`; readout
 * `[data-k=t-out]`; each SVG column `g.dg-ar-col[data-b]` holds pre-drawn blocks
 * `rect.dg-ar-blk[data-n]` (lit when n < in-flight) and `text[data-k=sent]`.
 */
import type { ArenaSim } from "../schema";
import { BACKENDS, LONG_TICKS, PER_TICK, TICKS, TICK_MS, simulate } from "../sim/arena";
import { buttonGroup, esc, frame } from "./frame";

const MAX = 15;

function towers(spec: ArenaSim, narrow: boolean): string {
  const w = narrow ? 340 : 690;
  const h = 260;
  const base = 210;
  const blkH = 10;
  const gap = 2;
  const colW = narrow ? 64 : 120;
  const step = (w - 20) / BACKENDS.length;
  const last = simulate(spec.initial).at(-1)!;
  const cols = BACKENDS.map((b, i) => {
    const cx = 10 + step * (i + 0.5);
    const blocks = Array.from({ length: MAX }, (_, n) => {
      const y = base - (n + 1) * (blkH + gap);
      return `<rect class="dg-ar-blk${n < last.long[i] ? " is-on" : ""}" data-n="${n}" x="${cx - colW / 2}" y="${y}" width="${colW}" height="${blkH}" rx="2"/>`;
    }).join("");
    return (
      `<g class="dg-ar-col" data-b="${i}">` +
      `<line class="dg-grid" x1="${cx - colW / 2 - 6}" x2="${cx + colW / 2 + 6}" y1="${base}" y2="${base}"/>` +
      blocks +
      `<text class="dg-t" x="${cx}" y="${base + 20}" text-anchor="middle">${b}</text>` +
      `<text class="dg-tick" x="${cx}" y="${base + 38}" text-anchor="middle">sent <tspan data-k="sent">${last.sent[i]}</tspan></text>` +
      `</g>`
    );
  }).join("");
  return (
    `<svg class="dg-svg ${narrow ? "dg-narrow" : "dg-wide"}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(spec.title)}">` +
    `<text class="dg-eb" x="10" y="14">LONG REQUESTS IN FLIGHT (${(LONG_TICKS * TICK_MS) / 1000} S EACH)</text>` +
    cols +
    `</svg>`
  );
}

export function renderArena(spec: ArenaSim): string {
  const a0 = spec.algorithms.find((a) => a.id === spec.initial)!;
  const secs = (TICKS * TICK_MS) / 1000;
  const controls =
    buttonGroup(
      "Algorithm",
      spec.algorithms.map((a) => ({ text: a.label, pressed: a.id === spec.initial, attrs: `data-alg="${a.id}" data-caption="${esc(a.caption)}"` })),
    ) +
    `<div class="dg-group dg-rangebox"><span class="dg-glabel">Time</span>` +
    `<button type="button" class="dg-btn" data-play aria-pressed="false">Play</button>` +
    `<label class="dg-range"><input type="range" min="1" max="${TICKS}" step="1" value="${TICKS}" data-k="t" aria-label="Time"></label>` +
    `<output class="dg-mono" data-k="t-out">${secs.toFixed(1)} s</output></div>`;
  const text = [
    `Illustrative stream: ${PER_TICK} requests every ${TICK_MS} ms for ${secs} s; every eighth request runs ${(LONG_TICKS * TICK_MS) / 1000} s, the rest finish at once.`,
    ...spec.algorithms.map((a) => {
      const f = simulate(a.id).at(-1)!;
      return `${a.label}: long requests in flight ${BACKENDS.map((b, i) => `${b}=${f.long[i]}`).join(", ")}; sent ${BACKENDS.map((b, i) => `${b}=${f.sent[i]}`).join(", ")}. ${a.caption}`;
    }),
  ];
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas: towers(spec, false) + towers(spec, true),
    caption: a0.caption,
    after: `<p class="dg-note">${esc(spec.note)}</p>`,
    text,
    minWidth: 690,
    attrs: `data-sim="arena" data-alg="${spec.initial}"`,
    view3d: spec.view3d,
  });
}
