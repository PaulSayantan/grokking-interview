/**
 * Shared box-and-arrow geometry for the flow and state families: orthogonal
 * edge routing between boxes, label placement, and the node / group / edge
 * markup. Pure and deterministic (build time only).
 *
 * Routing: an edge without hand-written `d` leaves the source from a side and
 * enters the target from a side. Sides default to the dominant axis between
 * the two box centres (below → bottom→top, right → right→left). The path is
 * one straight segment when the ports line up, otherwise an elbow through the
 * midpoint; same-side pairs (r→r, l→l, t→t, b→b) loop around a 20 px gutter.
 * The path stops 2 px short of the target, where the arrow tip sits.
 */
import type { Box, EdgeRoute, FlowGroup, FlowNode, Side } from "../schema";
import { esc } from "./frame";

const GAP = 2;
const LOOP = 20;

export const port = (b: Box, side: Side, f = 0.5): [number, number] => {
  switch (side) {
    case "t":
      return [b.x + b.w * f, b.y];
    case "b":
      return [b.x + b.w * f, b.y + b.h];
    case "l":
      return [b.x, b.y + b.h * f];
    case "r":
      return [b.x + b.w, b.y + b.h * f];
  }
};

export function autoSides(a: Box, b: Box): [Side, Side] {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  // Vertical when the boxes overlap horizontally or the drop dominates.
  const overlapX = a.x < b.x + b.w && b.x < a.x + a.w;
  if (overlapX || Math.abs(dy) > Math.abs(dx)) return dy >= 0 ? ["b", "t"] : ["t", "b"];
  return dx >= 0 ? ["r", "l"] : ["l", "r"];
}

const vertical = (s: Side) => s === "t" || s === "b";
const outward: Record<Side, [number, number]> = { t: [0, -1], b: [0, 1], l: [-1, 0], r: [1, 0] };
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface Routed {
  d: string;
  /** Label anchor and alignment; `rotate` turns the label along a vertical gutter. */
  lx: number;
  ly: number;
  anchor: "start" | "middle" | "end";
  rotate?: boolean;
}

/** Orthogonal route from box a to box b. */
export function route(a: Box, b: Box, r: EdgeRoute = {}): Routed {
  const [as, bs] = autoSides(a, b);
  const s0 = r.fromSide ?? as;
  const s1 = r.toSide ?? bs;
  const [x0, y0] = port(a, s0, r.ff);
  let [x1, y1] = port(b, s1, r.tf);
  const [ox, oy] = outward[s1];
  x1 += ox * GAP;
  y1 += oy * GAP;

  const pts: [number, number][] = [[x0, y0]];
  let gutter: number | null = null;
  if (s0 === s1) {
    // Loop around the shared side through a gutter.
    const [ux, uy] = outward[s0];
    if (vertical(s0)) {
      const g = uy < 0 ? Math.min(y0, y1) - LOOP : Math.max(y0, y1) + LOOP;
      pts.push([x0, g], [x1, g]);
    } else {
      const g = ux < 0 ? Math.min(x0, x1) - LOOP : Math.max(x0, x1) + LOOP;
      gutter = g;
      pts.push([g, y0], [g, y1]);
    }
  } else if (vertical(s0) && vertical(s1)) {
    if (Math.abs(x0 - x1) > 0.5) {
      const m = (y0 + y1) / 2;
      pts.push([x0, m], [x1, m]);
    }
  } else if (!vertical(s0) && !vertical(s1)) {
    if (Math.abs(y0 - y1) > 0.5) {
      const m = (x0 + x1) / 2;
      pts.push([m, y0], [m, y1]);
    }
  } else if (vertical(s0)) {
    pts.push([x0, y1]);
  } else {
    pts.push([x1, y0]);
  }
  pts.push([x1, y1]);

  const d = r.d ?? `M${r1(pts[0][0])} ${r1(pts[0][1])}` + pts.slice(1).map(([x, y]) => ` L${r1(x)} ${r1(y)}`).join("");
  if (r.lx !== undefined && r.ly !== undefined) return { d, lx: r.lx, ly: r.ly, anchor: r.lanchor ?? "middle", rotate: r.lrot };

  if (gutter !== null) {
    // A side loop: run the label up the gutter, on the box side of the line.
    const right = s0 === "r";
    return { d, lx: r1(right ? gutter - 4 : gutter + 11), ly: r1((y0 + y1) / 2), anchor: "middle", rotate: true };
  }
  // Otherwise on the longest segment: beside a vertical run, above a horizontal one.
  let best = 0;
  let li = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.abs(pts[i + 1][0] - pts[i][0]) + Math.abs(pts[i + 1][1] - pts[i][1]);
    if (len > best) {
      best = len;
      li = i;
    }
  }
  const [p, q] = [pts[li], pts[li + 1]];
  return Math.abs(p[0] - q[0]) < 0.5
    ? { d, lx: r1(p[0] + 7), ly: r1((p[1] + q[1]) / 2 + 4), anchor: "start" }
    : { d, lx: r1((p[0] + q[0]) / 2), ly: r1(p[1] - 6), anchor: "middle" };
}

/* ---------------------------------------------------------------- markup */

const EYEBROW_H = 22;
const LINE_GAP = 17;
const SUB_GAP = 15;

/** Outline for a node shape. */
function shapeMarkup(n: Box & { shape?: FlowNode["shape"] }): string {
  const { x, y, w, h } = n;
  switch (n.shape) {
    case "store":
      // A data store: rounded body plus the arc of a cylinder's top.
      return (
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/>` +
        `<path class="dg-lid" d="M${x} ${y + 8} Q${x + w / 2} ${y + 17} ${x + w} ${y + 8}"/>`
      );
    case "decision": {
      const c = Math.min(12, h / 3);
      return `<polygon points="${x + c},${y} ${x + w - c},${y} ${x + w},${y + c} ${x + w},${y + h - c} ${x + w - c},${y + h} ${x + c},${y + h} ${x},${y + h - c} ${x},${y + c}"/>`;
    }
    // A start or end point: the same corners as a box; its text is centred (nodeMarkup).
    case "pill":
    default:
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/>`;
  }
}

/** Node markup: shape, optional eyebrow, a title line and up to two mono detail lines. */
export function nodeMarkup(n: FlowNode, box: Box, lit: boolean | null): string {
  const b = { ...box, shape: n.shape };
  const top = n.eyebrow ? b.y + EYEBROW_H : b.y + (n.shape === "store" ? 6 : 0);
  const avail = b.h - (top - b.y);
  const subs = n.lines.length - 1;
  const block = subs ? 13 + LINE_GAP + (subs - 1) * SUB_GAP : 13;
  const base = top + (avail - block) / 2 + 12;
  // Start/end points centre their text; every other shape reads from the left edge.
  const centred = n.shape === "pill";
  const x = centred ? r1(b.x + b.w / 2) : b.x + 12;
  const anchor = centred ? ` text-anchor="middle"` : "";
  const state = lit === null ? "" : lit ? " is-on" : " is-off";
  const tone = n.tone ? ` tone-${n.tone}` : "";
  return [
    `<g class="dg-n${tone}${state}" data-id="${esc(n.id)}">`,
    shapeMarkup(b),
    n.eyebrow ? `<text class="dg-eb" x="${x}" y="${b.y + 16}"${anchor}>${esc(n.eyebrow)}</text>` : "",
    `<text class="dg-t" x="${x}" y="${r1(base)}"${anchor}>${esc(n.lines[0])}</text>`,
    ...n.lines
      .slice(1)
      .map((l, i) => `<text class="dg-t2" x="${x}" y="${r1(base + LINE_GAP + i * SUB_GAP)}"${anchor}>${esc(l)}</text>`),
    `</g>`,
  ].join("");
}

export function groupMarkup(g: FlowGroup): string {
  return (
    `<g class="dg-grp" data-group="${esc(g.id)}"><rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="9"/>` +
    `<text class="dg-eb" x="${g.x + 10}" y="${g.y + 15}">${esc(g.label.toUpperCase())}</text></g>`
  );
}

/** One edge: path (+ label), lit or not, with its figure-scoped marker. */
export function edgeMarkup(
  i: number,
  e: { from: string; to: string; label?: string; dashed?: boolean },
  rt: Routed,
  /** true = lit by the current mode, false = dimmed, null = a static figure (no modes). */
  lit: boolean | null,
  uid: string,
): string {
  const st = lit === null ? "is-plain" : lit ? "is-on" : "is-off";
  const ends = `data-e="${i}" data-from="${esc(e.from)}" data-to="${esc(e.to)}"`;
  const dash = e.dashed ? " dg-dash" : "";
  const path = `<path class="dg-e${dash} ${st}" d="${esc(rt.d)}" ${ends} marker-end="url(#${uid}-a${lit ? "-on" : ""})"/>`;
  const rot = rt.rotate ? ` transform="rotate(-90 ${rt.lx} ${rt.ly})"` : "";
  const label = e.label
    ? `<text class="dg-el ${st}" x="${rt.lx}" y="${rt.ly}" text-anchor="${rt.anchor}"${rot} ${ends}>${esc(e.label)}</text>`
    : "";
  return path + label;
}

/**
 * Stack layout for phones: boxes in array order, one column, 26 px apart.
 * Adjacent edges run straight down; skip edges use the right gutter and back
 * edges the left gutter, so nothing crosses a box.
 */
export const STACK = { w: 340, x: 26, bw: 288, gap: 26, top: 6 } as const;

export function stackBoxes(nodes: { id: string; h: number }[]): { boxes: Record<string, Box>; h: number } {
  const boxes: Record<string, Box> = {};
  let y: number = STACK.top;
  for (const n of nodes) {
    const h = Math.max(44, n.h);
    boxes[n.id] = { x: STACK.x, y, w: STACK.bw, h };
    y += h + STACK.gap;
  }
  return { boxes, h: y - STACK.gap + STACK.top };
}

export function stackRoute(order: string[], from: string, to: string): EdgeRoute {
  const i = order.indexOf(from);
  const j = order.indexOf(to);
  if (j === i + 1) return { fromSide: "b", toSide: "t" };
  if (j > i) return { fromSide: "r", toSide: "r" };
  return { fromSide: "l", toSide: "l" };
}
