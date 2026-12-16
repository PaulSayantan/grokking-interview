/**
 * Maglev table simulation. Two independent balancers build the lookup table
 * from the same backend set, so they agree slot for slot; removing a backend
 * rebuilds both tables and highlights the slots that changed.
 *
 * Client contract (scripts/dg/maglev.ts): `button[data-members]` (all | removed);
 * each table state is `div.dg-mg-state[data-state]` with `data-caption`; the
 * figure's `data-state` selects the visible one.
 */
import type { MaglevSim } from "../schema";
import { changedSlots, maglevTable } from "../sim/maglev";
import { buttonGroup, esc, frame } from "./frame";

function table(label: string, t: string[], ids: string[], changed: Set<number>, flow: number): string {
  return (
    `<div class="dg-mg-row"><span class="dg-eb">${esc(label)}</span><div class="dg-mg-cells" role="list">` +
    t
      .map(
        (b, i) =>
          `<span role="listitem" class="dg-mg-cell dg-own-${ids.indexOf(b) + 1}${changed.has(i) ? " is-changed" : ""}${i === flow ? " is-flow" : ""}" title="slot ${i}: ${esc(b)}">${esc(b)}</span>`,
      )
      .join("") +
    `</div></div>`
  );
}

export function renderMaglev(spec: MaglevSim): string {
  const ids = spec.backends;
  const before = maglevTable(ids, spec.m);
  const after = maglevTable(ids.filter((b) => b !== spec.remove), spec.m);
  const changed = changedSlots(before, after);
  const owned = before.filter((b) => b === spec.remove).length;
  const state = (key: string, t: string[], ch: Set<number>, caption: string, shown: boolean) =>
    `<div class="dg-mg-state${shown ? " is-shown" : ""}" data-state="${key}" data-caption="${esc(caption)}">` +
    table("Balancer A", t, ids, ch, spec.flowSlot) +
    table("Balancer B", t, ids, ch, spec.flowSlot) +
    `<p class="dg-sim-p">Flow X hashes to slot ${spec.flowSlot} on both balancers → backend <b>${esc(t[spec.flowSlot])}</b>.` +
    (key === "removed" ? ` ${changed.length} of ${spec.m} slots changed: ${owned} that ${esc(spec.remove)} owned, plus ${changed.length - owned} more.` : "") +
    `</p></div>`;
  const canvas =
    `<div class="dg-mg">` +
    state("all", before, new Set(), spec.captions.base, true) +
    state("removed", after, new Set(changed), spec.captions.removed, false) +
    `</div>`;
  const controls = buttonGroup("Backends", [
    { text: ids.join(" "), pressed: true, attrs: `data-members="all"` },
    { text: `Remove ${spec.remove}`, pressed: false, attrs: `data-members="removed"` },
  ]);
  const text = [
    `Table with ${ids.join(", ")} (${spec.m} slots): ${before.join(" ")}.`,
    `Without ${spec.remove}: ${after.join(" ")}.`,
    `${changed.length} of ${spec.m} slots change: ${owned} that ${spec.remove} owned and ${changed.length - owned} others.`,
    spec.captions.base,
    spec.captions.removed,
  ];
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas,
    caption: spec.captions.base,
    after: `<p class="dg-note">${esc(spec.note)}</p>`,
    text,
    attrs: `data-sim="maglev" data-state="all"`,
  });
}
