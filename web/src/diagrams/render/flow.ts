/**
 * Flow family: request/data paths and stage sequences (spec §3.3). Nodes and
 * edges are hand-placed in the spec; modes light a subset of nodes (an edge is
 * lit when both of its ends are) and swap the caption.
 *
 * Client contract (src/scripts/diagrams.ts): mode buttons carry
 * `data-on="<node ids>"` and `data-caption`; nodes carry `data-id`; edges and
 * edge labels carry `data-from` / `data-to`. The static markup already shows
 * the initial mode, so the figure is complete without JavaScript.
 */
import type { FlowEdge, FlowNode, FlowSpec } from "../schema";
import { buttonGroup, domId, esc, frame, markers } from "./frame";

const EYEBROW_H = 22;
const LINE_GAP = 17;

function nodeMarkup(n: FlowNode, lit: boolean): string {
  const top = n.eyebrow ? n.y + EYEBROW_H : n.y;
  const avail = n.h - (n.eyebrow ? EYEBROW_H : 0);
  const block = n.lines.length > 1 ? 13 + LINE_GAP : 13;
  const base = top + (avail - block) / 2 + 12;
  const x = n.x + 12;
  return [
    `<g class="dg-n ${lit ? "is-on" : "is-off"}" data-id="${esc(n.id)}">`,
    `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="6"/>`,
    n.eyebrow ? `<text class="dg-eb" x="${x}" y="${n.y + 16}">${esc(n.eyebrow)}</text>` : "",
    `<text class="dg-t" x="${x}" y="${base}">${esc(n.lines[0])}</text>`,
    n.lines[1] ? `<text class="dg-t2" x="${x}" y="${base + LINE_GAP}">${esc(n.lines[1])}</text>` : "",
    `</g>`,
  ].join("");
}

interface FlowLayout {
  cls: "dg-wide" | "dg-narrow";
  uid: string;
  w: number;
  h: number;
  nodes: FlowNode[];
  edges: FlowEdge[];
}

function flowSvg(spec: FlowSpec, L: FlowLayout, on: Set<string>): string {
  const edgeLit = (from: string, to: string) => on.has(from) && on.has(to);
  const edges = L.edges
    .map((e) => {
      const lit = edgeLit(e.from, e.to);
      const ends = `data-from="${esc(e.from)}" data-to="${esc(e.to)}"`;
      const path = `<path class="dg-e ${lit ? "is-on" : "is-off"}" d="${esc(e.d)}" ${ends} marker-end="url(#${L.uid}-a${lit ? "-on" : ""})"/>`;
      const label =
        e.label && e.lx !== undefined && e.ly !== undefined
          ? `<text class="dg-el ${lit ? "is-on" : "is-off"}" x="${e.lx}" y="${e.ly}" text-anchor="middle" ${ends}>${esc(e.label)}</text>`
          : "";
      return path + label;
    })
    .join("");
  return (
    `<svg class="dg-svg ${L.cls}" viewBox="0 0 ${L.w} ${L.h}" width="${L.w}" height="${L.h}" role="img" aria-label="${esc(spec.title)}" data-uid="${L.uid}">` +
    markers(L.uid) +
    edges +
    L.nodes.map((n) => nodeMarkup(n, on.has(n.id))).join("") +
    `</svg>`
  );
}

export function renderFlow(spec: FlowSpec): string {
  const initial = spec.modes.find((m) => m.id === spec.initial) ?? spec.modes[0];
  const on = new Set(initial.on);
  const uid = domId(spec.id);

  let svg = flowSvg(spec, { cls: "dg-wide", uid, w: spec.w, h: spec.h, nodes: spec.nodes, edges: spec.edges }, on);
  const nw = spec.narrow;
  if (nw) {
    // Same nodes and edges, re-placed by hand for phones; marker ids get their own suffix.
    const nodes = spec.nodes.map((n) => ({ ...n, ...nw.nodes[n.id] }));
    const edges = spec.edges.map((e, i) => ({ ...e, ...nw.edges[i] }));
    svg += flowSvg(spec, { cls: "dg-narrow", uid: `${uid}-n`, w: nw.w, h: nw.h, nodes, edges }, on);
  }

  // Control row: one button group per mode group, in first-seen order.
  const groups: string[] = [];
  for (const m of spec.modes) if (!groups.includes(m.group ?? "Show")) groups.push(m.group ?? "Show");
  const controls = groups
    .map((g) =>
      buttonGroup(
        g,
        spec.modes
          .filter((m) => (m.group ?? "Show") === g)
          .map((m) => ({
            text: m.label,
            pressed: m.id === initial.id,
            attrs: `data-mode="${esc(m.id)}" data-on="${esc(m.on.join(" "))}" data-caption="${esc(m.caption)}"`,
          })),
      ),
    )
    .join("");

  const text =
    spec.text ??
    spec.nodes.map((n) => [n.eyebrow, n.lines.join(" — ")].filter(Boolean).join(": "));

  return frame(spec, { kind: "flow", controls, canvas: svg, caption: initial.caption, text, minWidth: spec.w });
}
