/**
 * Consistent-hashing ring simulation (replaces the topic's ring flowchart).
 * The four views (three nodes or B removed, × one position each or virtual
 * nodes) are all built here; the client only switches which one shows.
 *
 * Client contract (scripts/dg/ring.ts): `button[data-members]` (all | removed)
 * and `button[data-place]` (one | vnodes); each view is `g.dg-ring-view[data-view]`
 * with its caption in `data-caption` and moved-key count in `data-moved`; the
 * figure's `data-view` is "<members>-<place>"; the readout is `[data-k=moved]`.
 */
import type { RingSim } from "../schema";
import { moduloMoved, moved, owner, vnodes, type RingNode } from "../sim/ring";
import { buttonGroup, esc, frame } from "./frame";

const S = 360;
const C = S / 2;
const R = 124;
const KR = R - 24;
const r1 = (n: number) => Math.round(n * 10) / 10;

const ang = (pos: number, size: number) => (pos / size) * 2 * Math.PI - Math.PI / 2;
const pt = (pos: number, size: number, r: number): [number, number] => [C + r * Math.cos(ang(pos, size)), C + r * Math.sin(ang(pos, size))];

/** Arc from position a to b, clockwise, at radius r. */
function arc(a: number, b: number, size: number, r: number): string {
  let span = (b - a + size) % size;
  if (span === 0) span = size;
  const [x0, y0] = pt(a, size, r);
  const [x1, y1] = pt(a + span - 0.001, size, r);
  return `M${r1(x0)} ${r1(y0)} A${r} ${r} 0 ${span > size / 2 ? 1 : 0} 1 ${r1(x1)} ${r1(y1)}`;
}

function view(spec: RingSim, key: string, nodes: RingNode[], ids: string[], caption: string, movedN: number, shown: boolean): string {
  const size = spec.size;
  const sorted = [...nodes].sort((a, b) => a.pos - b.pos);
  const col = (id: string) => `dg-own-${ids.indexOf(id) + 1}`;
  const arcs = sorted
    .map((n, i) => {
      const prev = sorted[(i - 1 + sorted.length) % sorted.length];
      return `<path class="dg-ring-arc ${col(n.id)}" d="${arc(prev.pos, n.pos, size, R)}"/>`;
    })
    .join("");
  const nodeDots = sorted
    .map((n) => {
      const [x, y] = pt(n.pos, size, R);
      const [lx, ly] = pt(n.pos, size, R + 20);
      const big = spec.nodes.some((o) => o.id === n.id && o.pos === n.pos);
      // Beside the ring (3 or 9 o'clock) anchor the label away from the dot; above or below, centre it.
      const side = Math.abs(lx - x) > Math.abs(ly - y) ? Math.sign(lx - x) : 0;
      const tx = side ? x + side * 12 : lx;
      const anchor = side > 0 ? "start" : side < 0 ? "end" : "middle";
      return (
        `<circle class="dg-ring-node ${col(n.id)}${big ? "" : " is-v"}" cx="${r1(x)}" cy="${r1(y)}" r="${big ? 7 : 4.5}"/>` +
        (big ? `<text class="dg-ring-nl" x="${r1(tx)}" y="${r1(side ? y + 4 : ly + 4)}" text-anchor="${anchor}">${esc(n.id)} · ${n.pos}</text>` : "")
      );
    })
    .join("");
  const keys = spec.keys
    .map((k) => {
      const o = owner(nodes, k.pos, size)!;
      const [x, y] = pt(k.pos, size, KR);
      const target = sorted.find((n) => n.pos >= k.pos) ?? sorted[0];
      const path = k.label ? `<path class="dg-ring-walk ${col(o)}" d="${arc(k.pos, target.pos, size, KR)}"/>` : "";
      const [tx, ty] = pt(k.pos, size, KR - 16);
      return (
        path +
        `<rect class="dg-ring-key ${col(o)}" x="${r1(x - 4)}" y="${r1(y - 4)}" width="8" height="8" transform="rotate(45 ${r1(x)} ${r1(y)})"/>` +
        (k.label ? `<text class="dg-ring-kl" x="${r1(tx)}" y="${r1(ty + 4)}" text-anchor="middle">${k.pos}</text>` : "")
      );
    })
    .join("");
  return `<g class="dg-ring-view${shown ? " is-shown" : ""}" data-view="${key}" data-caption="${esc(caption)}" data-moved="${movedN}">${arcs}${keys}${nodeDots}</g>`;
}

export function renderRing(spec: RingSim): string {
  const ids = spec.nodes.map((n) => n.id);
  const all = spec.nodes;
  const removed = all.filter((n) => n.id !== spec.remove);
  const vAll = vnodes(ids, spec.vnodes, spec.size);
  const vRemoved = vAll.filter((n) => n.id !== spec.remove);
  const kp = spec.keys.map((k) => k.pos);
  const views = [
    view(spec, "all-one", all, ids, spec.captions.base, 0, true),
    view(spec, "removed-one", removed, ids, spec.captions.removed, moved(kp, all, removed, spec.size), false),
    view(spec, "all-vnodes", vAll, ids, spec.captions.vnodes, 0, false),
    view(spec, "removed-vnodes", vRemoved, ids, spec.captions.vnodesRemoved, moved(kp, vAll, vRemoved, spec.size), false),
  ].join("");
  const svg =
    `<svg class="dg-svg dg-ring" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img" aria-label="${esc(spec.title)}">` +
    `<circle class="dg-ring-base" cx="${C}" cy="${C}" r="${R}"/>` +
    `<text class="dg-eb" x="${C}" y="${C - 4}" text-anchor="middle">RING OF ${spec.size}</text>` +
    `<text class="dg-ring-sub" x="${C}" y="${C + 14}" text-anchor="middle">keys walk clockwise</text>` +
    views +
    `</svg>`;

  const controls =
    buttonGroup("Members", [
      { text: `All ${ids.length}`, pressed: true, attrs: `data-members="all"` },
      { text: `Remove ${spec.remove}`, pressed: false, attrs: `data-members="removed"` },
    ]) +
    buttonGroup("Placement", [
      { text: "One position each", pressed: true, attrs: `data-place="one"` },
      { text: `${spec.vnodes} virtual nodes each`, pressed: false, attrs: `data-place="vnodes"` },
    ]);

  const { key, from, to, keys } = spec.modulo;
  const range = Array.from({ length: keys }, (_, i) => i);
  const modN = moduloMoved(range, from, to);
  const after =
    `<div class="dg-readout">keys that change owner: <b data-k="moved">0</b> of ${spec.keys.length}</div>` +
    `<div class="dg-sim-panel"><span class="dg-eb">Compare: hash % N</span>` +
    `<p class="dg-sim-p">Key ${key}: <code>${key} % ${from} = ${key % from}</code> → <code>${key} % ${to} = ${key % to}</code>. ` +
    `Across keys 0–${keys - 1}, <b>${modN} of ${keys}</b> change backend when ${from} becomes ${to}.</p>` +
    `<p class="dg-sim-p dg-muted">${esc(spec.captions.modulo)}</p></div>` +
    `<p class="dg-note">${esc(spec.note)}</p>`;

  const text = [
    `Backends: ${spec.nodes.map((n) => `${n.id} at ${n.pos}`).join(", ")} on a ring of ${spec.size}.`,
    ...spec.keys.filter((k) => k.label).map((k) => `Key ${k.pos} goes to ${owner(all, k.pos, spec.size)}; without ${spec.remove}, to ${owner(removed, k.pos, spec.size)}.`),
    spec.captions.base,
    spec.captions.removed,
    spec.captions.vnodes,
    `hash % N: ${modN} of ${keys} keys move when ${from} becomes ${to}.`,
  ];
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas: svg,
    caption: spec.captions.base,
    after,
    text,
    attrs: `data-sim="ring" data-view="all-one"`,
  });
}
