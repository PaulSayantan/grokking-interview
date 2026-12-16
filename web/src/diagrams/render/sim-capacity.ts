/**
 * Capacity calculator: fleet size from peak rate, per-server rate, target
 * utilization and spares; and Little's Law instances from rate, latency and a
 * per-instance concurrency limit. Presets are the section's worked examples.
 *
 * Client contract (scripts/dg/capacity.ts): inputs `[data-k=peak|per|target|spares|rps|lat|limit]`,
 * outputs `[data-k=planned|serving|total|inflight|instances]`, preset buttons
 * `button[data-preset]` / `button[data-little]` carrying their values and `data-caption`.
 */
import { formatInt, formatNum } from "../math";
import type { CapacitySim } from "../schema";
import { concurrency, servers } from "../sim/capacity";
import { buttonGroup, esc, frame } from "./frame";

const field = (k: string, label: string, v: number, attrs = "") =>
  `<label class="dg-field"><span class="dg-eb">${label}</span><input type="number" data-k="${k}" value="${v}" min="0" step="any" inputmode="decimal"${attrs}></label>`;
const out = (k: string, label: string, v: string) =>
  `<div class="dg-field"><span class="dg-eb">${label}</span><output class="dg-big" data-k="${k}">${v}</output></div>`;

export function renderCapacity(spec: CapacitySim): string {
  const p = spec.presets[0];
  const l = spec.little[0];
  const s = servers(p.peak, p.perServer, p.target, p.spares);
  const c = concurrency(l.rps, l.latencyMs, l.limit);
  const fleet =
    `<div class="dg-sim-panel"><span class="dg-eb">Fleet size</span>` +
    buttonGroup(
      "Example",
      spec.presets.map((x, i) => ({
        text: x.label,
        pressed: i === 0,
        attrs: `data-preset="${esc(x.id)}" data-v="${x.peak} ${x.perServer} ${x.target} ${x.spares}" data-caption="${esc(x.caption)}"`,
      })),
    ) +
    `<div class="dg-calc">` +
    field("peak", "Peak requests/s", p.peak) +
    field("per", "Per server, measured", p.perServer) +
    field("target", "Target use %", p.target * 100) +
    field("spares", "Spares", p.spares) +
    `</div><div class="dg-calc dg-calc-out">` +
    out("planned", "Planned per server", formatNum(s.perPlanned)) +
    out("serving", "Serving servers", formatInt(s.serving)) +
    out("total", "Provision", formatInt(s.total)) +
    `</div><p class="dg-cap" aria-live="polite" data-k="fleet-cap">${esc(p.caption)}</p></div>`;
  const little =
    `<div class="dg-sim-panel"><span class="dg-eb">Concurrency (Little's Law)</span>` +
    buttonGroup(
      "Example",
      spec.little.map((x, i) => ({
        text: x.label,
        pressed: i === 0,
        attrs: `data-little="${esc(x.id)}" data-v="${x.rps} ${x.latencyMs} ${x.limit}" data-caption="${esc(x.caption)}"`,
      })),
    ) +
    `<div class="dg-calc">` +
    field("rps", "Requests/s (λ)", l.rps) +
    field("lat", "Time in system ms (W)", l.latencyMs) +
    field("limit", "Concurrent per instance", l.limit) +
    `</div><div class="dg-calc dg-calc-out">` +
    out("inflight", "In flight (L = λ × W)", formatNum(c.inFlight)) +
    out("instances", "Instances, before headroom", formatInt(c.instances)) +
    `</div><p class="dg-cap" aria-live="polite" data-k="little-cap">${esc(l.caption)}</p></div>`;
  const text = [
    ...spec.presets.map((x) => {
      const r = servers(x.peak, x.perServer, x.target, x.spares);
      return `${x.label}: ${formatInt(x.peak)} ÷ (${formatInt(x.perServer)} × ${formatNum(x.target * 100)}%) → ${r.serving} serving + ${x.spares} spare = ${r.total}. ${x.caption}`;
    }),
    ...spec.little.map((x) => {
      const r = concurrency(x.rps, x.latencyMs, x.limit);
      return `${x.label}: ${formatInt(x.rps)}/s × ${x.latencyMs / 1000} s = ${formatNum(r.inFlight)} in flight → ${r.instances} instances at ${x.limit} each. ${x.caption}`;
    }),
    spec.note,
  ];
  return frame(spec, {
    kind: "calculator",
    canvas: fleet + little,
    text,
    after: `<p class="dg-note">${esc(spec.note)}</p>`,
    attrs: `data-sim="capacity"`,
  });
}
