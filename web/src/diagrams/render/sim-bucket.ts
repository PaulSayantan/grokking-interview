/**
 * Token bucket vs a strict per-second quota for one back-to-back burst.
 *
 * Client contract (scripts/dg/bucket.ts): slider `input[data-k=burst]` carrying
 * `data-size` and `data-rate`; outputs `[data-k=burst-out|tb-ok|tb-no|q-ok|q-no]`;
 * meters `.dg-meter[data-k=tb|q]` whose accepted share is the CSS variable `--ok`.
 */
import { formatInt } from "../math";
import type { BucketSim } from "../schema";
import { burst } from "../sim/overload";
import { esc, frame } from "./frame";

export function meter(k: string, label: string, ok: number, n: number): string {
  const pct = n ? (ok / n) * 100 : 0;
  return (
    `<div class="dg-meter-row"><span class="dg-eb">${esc(label)}</span>` +
    `<div class="dg-meter" data-k="${k}" style="--ok:${pct.toFixed(1)}%"><span class="dg-meter-ok"></span><span class="dg-meter-no"></span></div>` +
    `<span class="dg-meter-v"><b data-k="${k}-ok">${formatInt(ok)}</b> accepted · <b data-k="${k}-no">${formatInt(n - ok)}</b> rejected</span></div>`
  );
}

export function renderBucket(spec: BucketSim): string {
  const b = burst(spec.burst0, spec.size, spec.rate);
  const controls =
    `<div class="dg-group dg-rangebox"><label class="dg-range"><span class="dg-glabel">Burst</span>` +
    `<input type="range" min="0" max="${spec.maxBurst}" step="10" value="${spec.burst0}" data-k="burst" data-size="${spec.size}" data-rate="${spec.rate}"></label>` +
    `<output class="dg-mono" data-k="burst-out">${spec.burst0} requests</output></div>`;
  const canvas =
    `<div class="dg-meters">` +
    meter("tb", `Token bucket · ${spec.size} tokens, refill ${spec.rate}/s`, b.bucket, spec.burst0) +
    meter("q", `Strict quota · ${spec.rate} per second`, b.quota, spec.burst0) +
    `</div>`;
  const text = [
    `A full token bucket of ${spec.size} accepts up to ${spec.size} back-to-back requests, then sustains ${spec.rate} per second.`,
    `A strict ${spec.rate}-per-second quota accepts at most ${spec.rate} of the same burst.`,
    spec.caption,
  ];
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas,
    caption: spec.caption,
    after: `<p class="dg-note">${esc(spec.note)}</p>`,
    text,
    attrs: `data-sim="bucket"`,
  });
}
