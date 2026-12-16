/**
 * Flow family: request/data paths and stage sequences (spec §3.3). Nodes are
 * hand-placed in the spec; edges are hand-routed (`d`) or auto-routed between
 * the boxes (render/graph.ts). Modes light a subset of nodes and edges and
 * swap the caption. A flow with a single mode is a static figure: no control
 * row, and its nodes and edges draw in the neutral style (nothing is "lit").
 * The wide SVG never grows past its own width (`--dg-w`), so a small flow
 * keeps its text size instead of stretching to the column.
 *
 * Client contract (src/scripts/diagrams.ts): mode buttons carry
 * `data-on="<node ids>"`, `data-edges="<edge indices>"` and `data-caption`;
 * nodes carry `data-id`; edges and edge labels carry `data-e` (plus
 * `data-from` / `data-to`). The static markup already shows the initial mode,
 * so the figure is complete without JavaScript.
 */
import type { Box, EdgeRoute, FlowEdge, FlowGroup, FlowMode, FlowSpec } from "../schema";
import { buttonGroup, domId, esc, frame, markers } from "./frame";
import { STACK, edgeMarkup, groupMarkup, nodeMarkup, route, stackBoxes, stackRoute } from "./graph";

interface FlowLayout {
  cls: "dg-wide" | "dg-narrow";
  uid: string;
  w: number;
  h: number;
  boxes: Record<string, Box>;
  groups: FlowGroup[];
  /** Per-edge routing for this layout; the wide layout uses the edges' own fields. */
  routes: (EdgeRoute | null | undefined)[] | null;
}

/** Edge indices lit by a mode: explicit, or every edge with both ends lit. */
export function litEdges(spec: FlowSpec, m: FlowMode): number[] {
  if (m.edges) return [...m.edges].sort((a, b) => a - b);
  const on = new Set(m.on);
  return spec.edges.flatMap((e, i) => (on.has(e.from) && on.has(e.to) ? [i] : []));
}

function flowSvg(spec: FlowSpec, L: FlowLayout, on: Set<string>, edgesOn: Set<number>): string {
  const single = spec.modes.length < 2;
  const edges = spec.edges
    .map((e: FlowEdge, i) => {
      // The wide layout routes by the edge's own hints; a narrow layout only by its own.
      const r: EdgeRoute = L.routes ? (L.routes[i] ?? {}) : e;
      return edgeMarkup(i, e, route(L.boxes[e.from], L.boxes[e.to], r), single ? null : edgesOn.has(i), L.uid);
    })
    .join("");
  return (
    `<svg class="dg-svg ${L.cls}" viewBox="0 0 ${L.w} ${L.h}" width="${L.w}" height="${L.h}"${L.cls === "dg-wide" ? ` style="--dg-w:${L.w}px"` : ""} role="img" aria-label="${esc(spec.title)}" data-uid="${L.uid}">` +
    markers(L.uid) +
    L.groups.map(groupMarkup).join("") +
    edges +
    spec.nodes.map((n) => nodeMarkup(n, L.boxes[n.id], single ? null : on.has(n.id))).join("") +
    `</svg>`
  );
}

export function renderFlow(spec: FlowSpec): string {
  const initial = spec.modes.find((m) => m.id === spec.initial) ?? spec.modes[0];
  const on = new Set(initial.on);
  const edgesOn = new Set(litEdges(spec, initial));
  const uid = domId(spec.id);

  const wideBoxes = Object.fromEntries(spec.nodes.map((n) => [n.id, { x: n.x, y: n.y, w: n.w, h: n.h }]));
  let svg = flowSvg(
    spec,
    { cls: "dg-wide", uid, w: spec.w, h: spec.h, boxes: wideBoxes, groups: spec.groups ?? [], routes: null },
    on,
    edgesOn,
  );

  const nw = spec.narrow;
  if (nw === "stack") {
    // Chains: one column in node order; skip and back edges take the gutters.
    const { boxes, h } = stackBoxes(spec.nodes);
    const order = spec.nodes.map((n) => n.id);
    const routes = spec.edges.map((e) => stackRoute(order, e.from, e.to));
    svg += flowSvg(spec, { cls: "dg-narrow", uid: `${uid}-n`, w: STACK.w, h, boxes, groups: [], routes }, on, edgesOn);
  } else if (nw) {
    // Same nodes and edges, re-placed by hand for phones; marker ids get their own suffix.
    svg += flowSvg(
      spec,
      { cls: "dg-narrow", uid: `${uid}-n`, w: nw.w, h: nw.h, boxes: nw.nodes, groups: nw.groups ?? [], routes: nw.edges ?? [] },
      on,
      edgesOn,
    );
  }

  // Control row: one button group per mode group, in first-seen order. A single mode needs none.
  const groups: string[] = [];
  for (const m of spec.modes) if (!groups.includes(m.group ?? "Show")) groups.push(m.group ?? "Show");
  const controls =
    spec.modes.length < 2
      ? undefined
      : groups
          .map((g) =>
            buttonGroup(
              g,
              spec.modes
                .filter((m) => (m.group ?? "Show") === g)
                .map((m) => ({
                  text: m.label,
                  pressed: m.id === initial.id,
                  attrs: `data-mode="${esc(m.id)}" data-on="${esc(m.on.join(" "))}" data-edges="${litEdges(spec, m).join(" ")}" data-caption="${esc(m.caption)}"`,
                })),
            ),
          )
          .join("");

  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  const name = (id: string) => byId.get(id)?.lines[0] ?? id;
  const text = spec.text ?? [
    ...spec.nodes.map((n) => [n.eyebrow, n.lines.join(" — ")].filter(Boolean).join(": ")),
    ...spec.edges.map((e) => `${name(e.from)} → ${name(e.to)}${e.label ? ` (${e.label})` : ""}`),
  ];

  return frame(spec, {
    kind: "flow",
    controls,
    canvas: svg,
    caption: initial.caption,
    text,
    minWidth: spec.w,
    view3d: spec.view3d ? { family: "globe", scene: spec.view3d } : undefined,
    attrs: spec.view3d ? `data-mode="${esc(initial.id)}"` : undefined,
  });
}
