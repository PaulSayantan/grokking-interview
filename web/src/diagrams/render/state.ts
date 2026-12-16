/**
 * State family: lifecycles and breakers (spec §3.3). States are hand-placed
 * boxes; transitions are routed edges labelled with their event. The reader
 * fires events: only transitions out of the current state are enabled, the
 * current state is lit, and the last transition traces in the primary.
 *
 * Client contract: event buttons are `button[data-t]` with `data-from`,
 * `data-to` and `data-caption`; Reset is `button[data-reset]` (with the intro
 * as `data-caption`); states carry `.dg-n[data-id]`; transitions carry
 * `[data-e]`. The figure's `data-state` holds the current state id.
 */
import type { Box, EdgeRoute, FlowNode, StateSpec } from "../schema";
import { domId, esc, frame, markers } from "./frame";
import { edgeMarkup, nodeMarkup, route } from "./graph";

const asNode = (s: StateSpec["states"][number]): FlowNode => ({
  id: s.id,
  x: s.x,
  y: s.y,
  w: s.w,
  h: s.h,
  lines: s.detail ? [s.label, s.detail] : [s.label],
  tone: s.tone,
});

function stateSvg(
  spec: StateSpec,
  cls: "dg-wide" | "dg-narrow",
  uid: string,
  w: number,
  h: number,
  boxes: Record<string, Box>,
  routes: (EdgeRoute | null | undefined)[] | null,
): string {
  const start = boxes[spec.start];
  // The initial-state dot sits left of the start state when there is room, else above it.
  const left = start.x >= 34;
  const dot = left
    ? { cx: start.x - 24, cy: start.y + start.h / 2, d: `M${start.x - 18} ${start.y + start.h / 2} H${start.x - 2}` }
    : { cx: start.x + 24, cy: start.y - 22, d: `M${start.x + 24} ${start.y - 16} V${start.y - 2}` };
  const trans = spec.transitions
    .map((t, i) => {
      const r: EdgeRoute = routes ? (routes[i] ?? {}) : t;
      // Phone layouts drop the edge labels: the event buttons name every transition.
      const label = cls === "dg-narrow" ? undefined : t.event;
      return edgeMarkup(i, { from: t.from, to: t.to, label }, route(boxes[t.from], boxes[t.to], r), false, uid);
    })
    .join("");
  return (
    `<svg class="dg-svg ${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(spec.title)}" data-uid="${uid}">` +
    markers(uid) +
    `<circle class="dg-start" cx="${dot.cx}" cy="${dot.cy}" r="5"/><path class="dg-e" d="${dot.d}" marker-end="url(#${uid}-a)"/>` +
    trans +
    spec.states.map((s) => nodeMarkup(asNode(s), boxes[s.id], s.id === spec.start)).join("") +
    `</svg>`
  );
}

export function renderState(spec: StateSpec): string {
  const uid = domId(spec.id);
  const wide = Object.fromEntries(spec.states.map((s) => [s.id, { x: s.x, y: s.y, w: s.w, h: s.h }]));
  let svg = stateSvg(spec, "dg-wide", uid, spec.w, spec.h, wide, null);
  if (spec.narrow) {
    const nw = spec.narrow;
    svg += stateSvg(spec, "dg-narrow", `${uid}-n`, nw.w, nw.h, nw.nodes, nw.transitions ?? []);
  }

  const byId = new Map(spec.states.map((s) => [s.id, s]));
  const controls =
    `<div class="dg-group" role="group" aria-label="Events"><span class="dg-glabel">Events</span>` +
    spec.transitions
      .map((t, i) => {
        const cap = t.caption ?? byId.get(t.to)!.caption;
        const off = t.from !== spec.start ? " disabled" : "";
        return `<button type="button" class="dg-btn" data-t="${i}" data-from="${esc(t.from)}" data-to="${esc(t.to)}" data-caption="${esc(cap)}"${off}>${esc(t.event)}</button>`;
      })
      .join("") +
    `<button type="button" class="dg-btn dg-btn-quiet" data-reset data-caption="${esc(spec.intro)}">Reset</button></div>`;

  const label = (id: string) => byId.get(id)?.label ?? id;
  const text = spec.text ?? [
    `Starts in ${label(spec.start)}.`,
    ...spec.states.map((s) => `${s.label}: ${s.caption}`),
    ...spec.transitions.map((t) => `${label(t.from)} → ${label(t.to)} when ${t.event}.`),
  ];

  return frame(spec, {
    kind: "state",
    controls,
    canvas: svg,
    caption: spec.intro,
    text,
    minWidth: spec.w,
    attrs: `data-state="${esc(spec.start)}"`,
  });
}
