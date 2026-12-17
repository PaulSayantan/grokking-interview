/**
 * Consistency simulations (topic 5, `cap-theorem-and-consistency`): majority
 * under a partition, G-Counter and PN-Counter merges, vector-clock comparison,
 * Cassandra consistency levels, the new-old inversion, Merkle-tree repair and
 * session guarantees. Same approach as render/sim-db.ts: HTML canvases, the
 * full default state at build time, and exported view functions the client
 * (scripts/dg/consistency.ts) calls to redraw from the same pure math
 * (sim/consistency.ts).
 */
import type { ClSim, ConsistencyLevel, CounterSim, InversionSim, MajoritySim, MerkleSim, SessionSim, VClockSim } from "../schema";
import { compareVectors, inversion, merkleDiff, merkleTrees, mergeMax, overlap, seats, split, sum, tolerated, type VOrder } from "../sim/consistency";
import { buttonGroup, esc, frame } from "./frame";
import { slider } from "./sim-cache";

const note = (s: string) => `<p class="dg-note">${esc(s)}</p>`;
const data = (x: unknown) => ` data-sim-data="${esc(JSON.stringify(x))}"`;
const cx = (...xs: (string | false | undefined)[]) => xs.filter(Boolean).join(" ");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "A", "A and B", "A, B and C". */
const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/* ------------------------------------------------------------- majority */

export const MAJORITY_DEFAULT = "Once fewer replicas than a majority can communicate, that side cannot make new decisions.";

export function majorityView(n: number, side: number) {
  const s = split(n, side);
  const b = n - side;
  const tol = tolerated(n);
  const sideText = (k: number, ok: boolean) => `${plural(k, "node")}: ${ok ? "majority, can decide" : "no majority, waits"}`;
  return {
    ...s,
    tol,
    rule: `Majority ⌊${n}/2⌋ + 1 = ${s.need} · tolerates ⌊(${n} − 1)/2⌋ = ${plural(tol, "failure")}`,
    sideA: sideText(side, s.a),
    sideB: sideText(b, s.b),
    readout:
      s.a || s.b
        ? `Split ${side}–${b}: the ${s.a ? side : b}-node side reaches the majority of ${s.need} and keeps committing; the other side cannot make new decisions.`
        : `Split ${side}–${b}: neither side reaches ${s.need}, so no new decisions can be made until the partition heals.`,
  };
}

export function majorityCaption(spec: Pick<MajoritySim, "presets">, n: number, side: number): string {
  return spec.presets.find((p) => p.n === n && (p.side === side || p.side === n - side))?.caption ?? MAJORITY_DEFAULT;
}

export function majorityBody(n: number, side: number): string {
  const v = majorityView(n, side);
  const dots = (k: number, start: number) => Array.from({ length: k }, (_, i) => `<span class="dg-mj-dot">${start + i + 1}</span>`).join("");
  const grp = (label: string, k: number, start: number, ok: boolean, text: string) =>
    `<div class="${cx("dg-mj-side", ok ? "is-ok" : "is-no")}"><span class="dg-eb">${label}</span>` +
    `<span class="dg-mj-dots">${dots(k, start)}</span><span class="dg-mj-st">${esc(text)}</span></div>`;
  return grp("Side A", side, 0, v.a, v.sideA) + `<span class="dg-mj-cut" aria-hidden="true"></span>` + grp("Side B", n - side, side, v.b, v.sideB);
}

export function renderMajority(spec: MajoritySim): string {
  const p0 = spec.presets[0];
  const v = majorityView(p0.n, p0.side);
  const controls =
    buttonGroup(
      "Example",
      spec.presets.map((p, i) => ({ text: p.label, pressed: i === 0, attrs: `data-n="${p.n}" data-side="${p.side}"` })),
    ) +
    slider("Voting replicas", "n", spec.minN, spec.maxN, 1, p0.n, String(p0.n)) +
    slider("Nodes on side A", "side", 1, p0.n - 1, 1, p0.side, String(p0.side));
  const canvas =
    `<div class="dg-mj"${data({ presets: spec.presets })}>` +
    `<p class="dg-mj-rule dg-mono" data-k="mj-rule">${esc(v.rule)}</p>` +
    `<div class="dg-mj-row" data-k="mj-body">${majorityBody(p0.n, p0.side)}</div></div>`;
  const readout = `<p class="dg-readout" data-k="mj">${esc(v.readout)}</p>`;
  const text = [
    ...Array.from({ length: spec.maxN - spec.minN + 1 }, (_, i) => {
      const n = spec.minN + i;
      const x = majorityView(n, 1);
      return `${n} voting replicas: majority ${x.need}, tolerates ${plural(x.tol, "failure")}.`;
    }),
    ...spec.presets.map((p) => `${p.label}: ${majorityView(p.n, p.side).readout} ${p.caption}`),
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: majorityCaption(spec, p0.n, p0.side), after: readout + note(spec.note), text, attrs: `data-sim="majority"` });
}

/* ------------------------------------------------------------- counters */

export type LikesMerge = "crdt" | "repeat" | "naive";
export type SeatLimit = "none" | "escrow";

const vec = (names: string[], xs: number[]) => `[${names.map((w, i) => `${w}=${xs[i]}`).join(", ")}]`;
const card = (label: string, value: string, sub: string, extra = "") =>
  `<div class="${cx("dg-gc-card", extra)}"><span class="dg-eb">${esc(label)}</span><b class="dg-mono">${esc(value)}</b><span class="dg-gc-sub">${esc(sub)}</span></div>`;
const arrow = `<span class="dg-gc-op" aria-hidden="true">→</span>`;

export function likesView(regions: [string, string], a: number, b: number, merge: LikesMerge) {
  const sa = [a, 0];
  const sb = [0, b];
  const merged = merge === "repeat" ? mergeMax(mergeMax(sa, sb), sa) : mergeMax(sa, sb);
  const [A, B] = regions;
  if (merge === "naive") {
    const lost = Math.min(a, b);
    return {
      body:
        card(`Region ${A}`, String(a), "one number") +
        card(`Region ${B}`, String(b), "one number") +
        arrow +
        card("Merged by maximum", String(Math.max(a, b)), `max(${a}, ${b})`, lost ? "is-bad" : "is-out"),
      readout: `Each region stores one number, so the merge keeps max(${a}, ${b}) = ${Math.max(a, b)}. ${
        lost ? `The merge has discarded ${plural(lost, "like")}.` : "Nothing is lost here only because one region has no likes."
      }`,
    };
  }
  const inputs =
    card(`Region ${A} state`, vec(regions, sa), `sum ${a}`) +
    card(`Region ${B} state`, vec(regions, sb), `sum ${b}`) +
    (merge === "repeat" ? card(`${A}'s state again`, vec(regions, sa), "redelivered") : "");
  return {
    body: inputs + arrow + card("Merged", vec(regions, merged), `display ${merged[0]} + ${merged[1]} = ${sum(merged)}`, "is-out"),
    readout:
      merge === "repeat"
        ? `${A}'s ${vec(regions, sa)} arrives again: the per-entry maximum stays ${vec(regions, merged)}, still ${sum(merged)}.`
        : `${vec(regions, sa)} and ${vec(regions, sb)} merge to ${vec(regions, merged)}, which displays ${merged[0]} + ${merged[1]} = ${sum(merged)}.`,
  };
}

const refusedSub = (asked: number, got: number) => (asked > got ? `${asked - got} refused` : "within allocation");

export function seatsView(spec: Pick<CounterSim, "regions" | "seats" | "escrowA">, soldA: number, soldB: number, limit: SeatLimit) {
  const [A, B] = spec.regions;
  if (limit === "none") {
    const s = seats(spec.seats, soldA, soldB);
    return {
      body:
        card(`Region ${A} sold`, String(soldA), "decrements") +
        card(`Region ${B} sold`, String(soldB), "decrements") +
        arrow +
        card("Merged seats", `${spec.seats} − ${soldA} − ${soldB} = ${s.left}`, s.left < 0 ? "oversold" : "left", s.left < 0 ? "is-bad" : "is-out"),
      readout: `Both regions start from ${spec.seats} seats. Merging their decrements gives ${spec.seats} − ${soldA} − ${soldB} = ${s.left}${
        s.left < 0 ? ": more seats sold than exist." : " seats left."
      }`,
    };
  }
  const ownB = spec.seats - spec.escrowA;
  const s = seats(spec.seats, soldA, soldB, spec.escrowA);
  const refused = (asked: number, got: number) => (asked > got ? ` and refuses ${asked - got}` : "");
  return {
    body:
      card(`Region ${A} owns ${spec.escrowA}`, `sold ${s.soldA}`, refusedSub(soldA, s.soldA)) +
      card(`Region ${B} owns ${ownB}`, `sold ${s.soldB}`, refusedSub(soldB, s.soldB)) +
      arrow +
      card("Merged seats", `${spec.seats} − ${s.soldA} − ${s.soldB} = ${s.left}`, "never below zero", "is-out"),
    readout: `Each region spends only seats it owns: ${A} sells ${s.soldA}${refused(soldA, s.soldA)}; ${B} sells ${s.soldB}${refused(soldB, s.soldB)}. ${plural(s.left, "seat")} left.`,
  };
}

export function renderCounter(spec: CounterSim): string {
  const [A, B] = spec.regions;
  const lv = likesView(spec.regions, spec.likes0[0], spec.likes0[1], "crdt");
  const controls =
    buttonGroup("Counter", [
      { text: "Likes: G-Counter", pressed: true, attrs: `data-gc-mode="likes"` },
      { text: "Seats: PN-Counter", pressed: false, attrs: `data-gc-mode="seats"` },
    ]) +
    `<div class="dg-gc-ctl" data-panel="likes">` +
    slider(`Likes in ${A}`, "la", 0, spec.maxLikes, 1, spec.likes0[0], String(spec.likes0[0])) +
    slider(`Likes in ${B}`, "lb", 0, spec.maxLikes, 1, spec.likes0[1], String(spec.likes0[1])) +
    buttonGroup("Merge", [
      { text: "Per-entry maximum", pressed: true, attrs: `data-merge="crdt"` },
      { text: `${A}'s state twice`, pressed: false, attrs: `data-merge="repeat"` },
      { text: "One number each", pressed: false, attrs: `data-merge="naive"` },
    ]) +
    `</div><div class="dg-gc-ctl" data-panel="seats" hidden>` +
    slider(`Sold in ${A}`, "sa", 0, spec.seats, 1, spec.sold0[0], String(spec.sold0[0])) +
    slider(`Sold in ${B}`, "sb", 0, spec.seats, 1, spec.sold0[1], String(spec.sold0[1])) +
    buttonGroup("Allocation", [
      { text: "None", pressed: true, attrs: `data-limit="none"` },
      { text: `Escrow ${spec.escrowA} / ${spec.seats - spec.escrowA}`, pressed: false, attrs: `data-limit="escrow"` },
    ]) +
    `</div>`;
  const canvas = `<div class="dg-gc"${data({ regions: spec.regions, seats: spec.seats, escrowA: spec.escrowA, captions: spec.captions })}><div class="dg-gc-row" data-k="gc-body">${lv.body}</div></div>`;
  const readout = `<p class="dg-readout" data-k="gc">${esc(lv.readout)}</p>`;
  const [la, lb] = spec.likes0;
  const [sa, sb] = spec.sold0;
  const text = [
    `G-Counter: ${likesView(spec.regions, la, lb, "crdt").readout}`,
    `Redelivery: ${likesView(spec.regions, la, lb, "repeat").readout}`,
    `One number per region: ${likesView(spec.regions, la, lb, "naive").readout}`,
    `PN-Counter: ${seatsView(spec, sa, sb, "none").readout} ${spec.captions.pn}`,
    `Escrow (illustrative ${spec.escrowA} / ${spec.seats - spec.escrowA} split): ${seatsView(spec, sa, sb, "escrow").readout} ${spec.captions.escrow}`,
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.captions.merge, after: readout + note(spec.note), text, attrs: `data-sim="gcounter"` });
}

/* --------------------------------------------------------- vector clocks */

const VNAMES = ["Version 1", "Version 2"] as const;

export function vclockView(writers: string[], a: number[], b: number[]) {
  const rel: VOrder = compareVectors(a, b);
  const fmt = (xs: number[]) => `[${writers.map((w, i) => `${w}:${xs[i]}`).join(", ")}]`;
  const verdict: Record<VOrder, string> = {
    equal: "Equal: both carry the same version.",
    dominates: `${VNAMES[0]} dominates ${VNAMES[1]}: they are ordered, keep ${VNAMES[0]}.`,
    dominated: `${VNAMES[1]} dominates ${VNAMES[0]}: they are ordered, keep ${VNAMES[1]}.`,
    concurrent: "Concurrent: each is ahead in at least one entry. Keep both as siblings.",
  };
  const chip: Record<VOrder, string> = { equal: "Equal", dominates: "1 dominates 2", dominated: "2 dominates 1", concurrent: "Concurrent: siblings" };
  return {
    rel,
    cmp: writers.map((_, i) => (a[i] > b[i] ? ">" : a[i] < b[i] ? "<" : "=")),
    chip: chip[rel],
    readout: `${fmt(a)} versus ${fmt(b)}. ${verdict[rel]}`,
  };
}

export function vclockCaption(spec: Pick<VClockSim, "presets" | "captions">, a: number[], b: number[]): string {
  const same = (x: number[], y: number[]) => x.every((v, i) => v === y[i]);
  return spec.presets.find((p) => same(p.a, a) && same(p.b, b))?.caption ?? spec.captions[compareVectors(a, b)];
}

export function renderVClock(spec: VClockSim): string {
  const p0 = spec.presets[0];
  const v = vclockView(spec.writers, p0.a, p0.b);
  const controls = buttonGroup(
    "Example",
    spec.presets.map((p, i) => ({ text: p.label, pressed: i === 0, attrs: `data-a="${p.a.join(" ")}" data-b="${p.b.join(" ")}"` })),
  );
  const row = (k: "a" | "b", name: string, xs: number[]) =>
    `<div class="dg-vc-v"><span class="dg-eb">${name}</span><span class="dg-vc-es">` +
    spec.writers
      .map(
        (w, i) =>
          `<span class="dg-vc-e"><span class="dg-vc-w">${esc(w)}</span>` +
          `<button type="button" class="dg-vc-b" data-vec="${k}" data-i="${i}" data-d="-1" aria-label="${name}: lower ${esc(w)}">−</button>` +
          `<b class="dg-mono" data-vv="${k}${i}">${xs[i]}</b>` +
          `<button type="button" class="dg-vc-b" data-vec="${k}" data-i="${i}" data-d="1" aria-label="${name}: raise ${esc(w)}">+</button></span>`,
      )
      .join("") +
    `</span></div>`;
  const cmp = `<div class="dg-vc-cmp" aria-hidden="true"><span class="dg-eb">Compare</span><span class="dg-vc-es">${spec.writers
    .map((w, i) => `<span class="dg-vc-c"><span class="dg-vc-w">${esc(w)}</span><b class="dg-mono" data-vc="${i}">${v.cmp[i]}</b></span>`)
    .join("")}</span></div>`;
  const canvas =
    `<div class="dg-vc"${data({ writers: spec.writers, max: spec.max, presets: spec.presets, captions: spec.captions })}>` +
    row("a", VNAMES[0], p0.a) +
    cmp +
    row("b", VNAMES[1], p0.b) +
    `<p class="dg-vc-st"><span class="dg-vc-chip is-${v.rel}" data-k="vc-chip">${esc(v.chip)}</span></p></div>`;
  const readout = `<p class="dg-readout" data-k="vc">${esc(v.readout)}</p>`;
  const text = spec.presets.map((p) => `${p.label}: ${vclockView(spec.writers, p.a, p.b).readout} ${p.caption}`);
  return frame(spec, { kind: "simulation", controls, canvas, caption: vclockCaption(spec, p0.a, p0.b), after: readout + note(spec.note), text, attrs: `data-sim="vclock"` });
}

/* ---------------------------------------------------- consistency levels */

type Topology = ClSim["topologies"][number];

export function clView(t: Topology, write: ConsistencyLevel, read: ConsistencyLevel, readDc: string) {
  const o = overlap(t.replicas, write, t.writeDc, read, readDc);
  const ids = (xs: { id: string }[]) => list(xs.map((x) => x.id));
  const multi = new Set(t.replicas.map((r) => r.dc)).size > 1;
  const where = (dc: string) => (multi ? ` in ${dc}` : "");
  return {
    ...o,
    readout: o.guaranteed
      ? `A write at ${write}${where(t.writeDc)} waits for ${plural(o.write.length, "acknowledgment")}; a read at ${read}${where(readDc)} needs ${plural(o.read.length, "reply", "replies")}. Any two such sets share at least ${plural(o.both.length, "replica")}, so the read reaches the acknowledged write.`
      : `A write at ${write}${where(t.writeDc)} can return after ${ids(o.write)} acknowledge, and a read at ${read}${where(readDc)} can be answered by ${ids(o.read)}: no replica in common, so the read can return an older value.`,
  };
}

export function clBody(t: Topology, write: ConsistencyLevel, read: ConsistencyLevel, readDc: string): string {
  const v = clView(t, write, read, readDc);
  const dcs = [...new Set(t.replicas.map((r) => r.dc))];
  const has = (xs: { id: string }[], id: string) => xs.some((x) => x.id === id);
  return dcs
    .map((dc) => {
      const role = [dc === t.writeDc ? "write here" : "", dc === readDc ? "read here" : ""].filter(Boolean).join(" · ");
      const chips = t.replicas
        .filter((r) => r.dc === dc)
        .map((r) => {
          const w = has(v.write, r.id);
          const rd = has(v.read, r.id);
          const tag = w && rd ? "ack + read" : w ? "ack" : rd ? "read" : "";
          return `<span class="${cx("dg-cl-r", w && "is-w", rd && "is-r", w && rd && "is-both")}"><b>${esc(r.id)}</b><span class="dg-cl-t">${tag}</span></span>`;
        })
        .join("");
      return `<div class="dg-cl-dc"><span class="dg-eb">${esc(dc)}${role ? ` · ${role}` : ""}</span><span class="dg-cl-rs">${chips}</span></div>`;
    })
    .join("");
}

export function renderCl(spec: ClSim): string {
  const t0 = spec.topologies.find((t) => t.id === spec.topology0) ?? spec.topologies[0];
  const rd0 = t0.readDcs[t0.readDcs.length - 1];
  const v = clView(t0, spec.write0, spec.read0, rd0);
  const allDcs = [...new Set(spec.topologies.flatMap((t) => t.readDcs))];
  const controls =
    buttonGroup(
      "Replicas",
      spec.topologies.map((t) => ({ text: t.label, pressed: t.id === t0.id, attrs: `data-topo="${esc(t.id)}"` })),
    ) +
    buttonGroup(
      "Write at",
      spec.writeLevels.map((l) => ({ text: l, pressed: l === spec.write0, attrs: `data-wl="${l}"` })),
    ) +
    buttonGroup(
      "Read at",
      spec.readLevels.map((l) => ({ text: l, pressed: l === spec.read0, attrs: `data-rl="${l}"` })),
    ) +
    `<div class="dg-cl-in"${t0.readDcs.length > 1 ? "" : " hidden"}>` +
    buttonGroup(
      "Read in",
      allDcs.map((dc) => ({ text: dc, pressed: dc === rd0, attrs: `data-rdc="${esc(dc)}"${t0.readDcs.includes(dc) ? "" : " hidden"}` })),
    ) +
    `</div>`;
  const canvas =
    `<div class="dg-cl"${data({ topologies: spec.topologies, captions: spec.captions })}>` +
    `<p class="dg-cl-head"><span class="dg-eb" data-k="cl-topo">${esc(t0.caption)}</span></p>` +
    `<div class="dg-cl-dcs" data-k="cl-body">${clBody(t0, spec.write0, spec.read0, rd0)}</div>` +
    `<p class="dg-cl-st"><span class="${cx("dg-cl-chip", v.guaranteed && "is-ok")}" data-k="cl-chip">${v.guaranteed ? "Overlap guaranteed" : "Can miss the write"}</span></p></div>`;
  const readout = `<p class="dg-readout" data-k="cl">${esc(v.readout)}</p>`;
  const pairs: [ConsistencyLevel, ConsistencyLevel][] = [
    [spec.write0, spec.read0],
    ["ONE", "ONE"],
    ["QUORUM", "QUORUM"],
    ["EACH_QUORUM", "LOCAL_QUORUM"],
  ];
  const usable = pairs.filter(
    ([w, r], i) => spec.writeLevels.includes(w) && spec.readLevels.includes(r) && pairs.findIndex(([w2, r2]) => w2 === w && r2 === r) === i,
  );
  const text = spec.topologies.flatMap((t) =>
    t.readDcs.flatMap((dc) =>
      usable.map(([w, r]) => `${t.label}, write ${w}, read ${r}${t.readDcs.length > 1 ? ` in ${dc}` : ""}: ${clView(t, w, r, dc).readout}`),
    ),
  );
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas,
    caption: v.guaranteed ? spec.captions.overlap : spec.captions.miss,
    after: readout + note(spec.note),
    text,
    attrs: `data-sim="cl"`,
  });
}

/* ------------------------------------------------------- new-old inversion */

const RIDS = ["R1", "R2", "R3"] as const;

export function inversionBody(step: number, repair: boolean, verdicts: InversionSim["verdicts"]): string {
  const run = inversion(repair);
  const s = run.steps[step];
  const readBy = step === 2 ? [0, 1] : step === 3 ? [1, 2] : [];
  const reader = step === 2 ? "x" : step === 3 ? "y" : "";
  const reps = RIDS.map((id, i) => {
    const prev = run.steps[Math.max(0, step - 1)].replicas[i];
    const repaired = step === 2 && repair && prev !== s.replicas[i];
    const tag = repaired ? "written back" : readBy.includes(i) ? `read by ${reader.toUpperCase()}` : step === 1 && i === 0 ? "write applied" : "";
    return (
      `<div class="${cx("dg-inv-r", s.replicas[i] === "v1" && "is-new", readBy.includes(i) && `is-${reader}`, repaired && "is-repaired")}">` +
      `<span class="dg-eb">${id}</span><b class="dg-mono">${s.replicas[i]}</b><span class="dg-inv-t">${tag}</span></div>`
    );
  }).join("");
  const rd = (who: "X" | "Y", reads: string, val: string | undefined, bad: boolean) =>
    `<div class="${cx("dg-inv-rd", val === undefined && "is-idle", bad && "is-bad")}"><span class="dg-eb">Reader ${who}</span>` +
    `<span class="dg-inv-q">reads ${reads}</span><b class="dg-mono">${val === undefined ? "not yet" : `returns ${val}`}</b></div>`;
  const inverted = step === 3 && !run.linearizable;
  const chip =
    step === 3
      ? `<p class="dg-inv-st"><span class="${cx("dg-inv-chip", run.linearizable ? "is-ok" : "is-bad")}">${esc(run.linearizable ? verdicts.repaired : verdicts.inversion)}</span></p>`
      : "";
  return (
    `<div class="dg-inv-row">${reps}</div>` +
    `<div class="dg-inv-row is-readers">${rd("X", "R1 and R2", s.x, false)}${rd("Y", "R2 and R3", s.y, inverted)}</div>` +
    chip
  );
}

export function renderInversion(spec: InversionSim): string {
  const controls =
    buttonGroup(
      "Step",
      spec.steps.map((s, i) => ({ text: `${i + 1}. ${s.label}`, pressed: i === 0, attrs: `data-step="${i}"` })),
    ) +
    buttonGroup("Reader X", [
      { text: "Returns without repair", pressed: true, attrs: `data-repair="0"` },
      { text: "Writes back to a quorum first", pressed: false, attrs: `data-repair="1"` },
    ]);
  const canvas = `<div class="dg-inv"${data({ steps: spec.steps, verdicts: spec.verdicts })}><div data-k="inv-body">${inversionBody(0, false, spec.verdicts)}</div></div>`;
  const text = [
    ...spec.steps.map((s, i) => `Step ${i + 1}, without repair: ${s.plain}`),
    spec.verdicts.inversion,
    ...spec.steps.map((s, i) => `Step ${i + 1}, with write-back: ${s.repair}`),
    spec.verdicts.repaired,
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.steps[0].plain, after: note(spec.note), text, attrs: `data-sim="inversion"` });
}

/* ----------------------------------------------------------- Merkle tree */

export function merkleView(leaves: number, diff: number[]) {
  const d = merkleDiff(leaves, diff);
  const total = 2 * leaves - 1;
  const ranges = d.repair.map((i) => String(i + 1));
  return {
    ...d,
    readout: d.repair.length
      ? `Compared ${d.compared.length} of ${total} hashes. Repair ${ranges.length === 1 ? "range" : "ranges"} ${list(ranges)}; every other range is skipped.`
      : `Root hashes are equal after 1 comparison: skip the entire range.`,
  };
}

export function merkleBody(leaves: number, diff: number[]): string {
  const { a, b } = merkleTrees(leaves, diff);
  const v = merkleDiff(leaves, diff);
  const state = (i: number) => (v.differing.includes(i) ? "is-diff" : v.compared.includes(i) ? "is-eq" : "is-skip");
  const node = (i: number) =>
    `<span class="${cx("dg-mk-n", state(i))}"><b class="dg-mono">${a[i]}</b>${a[i] !== b[i] ? `<span class="dg-mono dg-mk-b">${b[i]}</span>` : ""}</span>`;
  const rows: string[] = [];
  for (let w = 1; w < leaves; w *= 2) rows.push(`<div class="dg-mk-lv">${Array.from({ length: w }, (_, k) => node(w + k)).join("")}</div>`);
  const leafRow = Array.from({ length: leaves }, (_, k) => {
    const i = leaves + k;
    const on = diff.includes(k);
    return (
      `<button type="button" class="${cx("dg-mk-n", "dg-mk-leaf", state(i))}" data-leaf="${k}" aria-pressed="${on}" aria-label="Range ${k + 1}: ${on ? "differs on replica B" : "same on both"}">` +
      `<span class="dg-mk-k">${k + 1}</span><b class="dg-mono">${a[i]}</b>${on ? `<span class="dg-mono dg-mk-b">${b[i]}</span>` : ""}</button>`
    );
  }).join("");
  return rows.join("") + `<div class="dg-mk-lv">${leafRow}</div>`;
}

export function renderMerkle(spec: MerkleSim): string {
  const v = merkleView(spec.leaves, spec.diff0);
  const all = Array.from({ length: spec.leaves }, (_, i) => i);
  const controls = buttonGroup("Replica B differs in", [
    { text: "No ranges", pressed: false, attrs: `data-diff=""` },
    { text: plural(spec.diff0.length, "range"), pressed: true, attrs: `data-diff="${spec.diff0.join(" ")}"` },
    { text: "Every range", pressed: false, attrs: `data-diff="${all.join(" ")}"` },
  ]);
  const canvas =
    `<div class="dg-mk" data-leaves="${spec.leaves}"${data({ captions: spec.captions })}>` +
    `<p class="dg-mk-head"><span class="dg-eb">Hash on A · B's below if different</span>` +
    `<span class="dg-mk-key"><span class="dg-mk-li"><span class="dg-mk-sw is-diff"></span>differ, descend</span><span class="dg-mk-li"><span class="dg-mk-sw is-eq"></span>equal, skip</span><span class="dg-mk-li"><span class="dg-mk-sw is-skip"></span>never compared</span></span></p>` +
    `<div class="dg-mk-tree" data-k="mk-body">${merkleBody(spec.leaves, spec.diff0)}</div></div>`;
  const readout = `<p class="dg-readout" data-k="mk">${esc(v.readout)}</p>`;
  const text = [
    `No differing range: ${merkleView(spec.leaves, []).readout}`,
    ...all.map((i) => `Range ${i + 1} differs: ${merkleView(spec.leaves, [i]).readout}`),
    `Every range differs: ${merkleView(spec.leaves, all).readout}`,
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.captions.diff, after: readout + note(spec.note), text, attrs: `data-sim="merkle"` });
}

/* ------------------------------------------------------ session guarantees */

type Route = SessionSim["guarantees"][number]["routes"][number];

export function sessionBody(replicas: SessionSim["replicas"], route: Route): string {
  const reps = replicas
    .map((r) => {
      const on = r.id === route.target;
      return (
        `<div class="${cx("dg-ss-r", on && "is-target", on && (route.ok ? "is-ok" : "is-bad"))}">` +
        `<span class="dg-ss-name">${esc(r.label)}</span><span class="dg-ss-pos dg-mono">applied through ${r.applied}</span>` +
        `<span class="dg-ss-ret">${on ? esc(route.returns) : ""}</span></div>`
      );
    })
    .join("");
  return `${reps}<p class="dg-ss-st"><span class="${cx("dg-ss-chip", route.ok ? "is-ok" : "is-bad")}">${route.ok ? "Promise kept" : "Promise broken"}</span></p>`;
}

export function renderSession(spec: SessionSim): string {
  const g0 = spec.guarantees[0];
  const r0 = g0.routes[0];
  const controls =
    buttonGroup(
      "Guarantee",
      spec.guarantees.map((g, i) => ({ text: g.label, pressed: i === 0, attrs: `data-g="${esc(g.id)}"` })),
    ) +
    buttonGroup(
      "Route the read",
      spec.guarantees.flatMap((g, gi) =>
        g.routes.map((r, ri) => ({ text: r.label, pressed: gi === 0 && ri === 0, attrs: `data-route="${esc(`${g.id}:${r.id}`)}"${gi === 0 ? "" : " hidden"}` })),
      ),
    );
  const canvas = `<div class="dg-ss"${data({ replicas: spec.replicas, guarantees: spec.guarantees })}><div class="dg-ss-rs" data-k="ss-body">${sessionBody(spec.replicas, r0)}</div></div>`;
  const readout = `<p class="dg-readout" data-k="ss">${esc(r0.text)}</p>`;
  const text = spec.guarantees.flatMap((g) => [`${g.label}: ${g.caption}`, ...g.routes.map((r) => `${r.label}: ${r.text}`)]);
  return frame(spec, { kind: "simulation", controls, canvas, caption: g0.caption, after: readout + note(spec.note), text, attrs: `data-sim="session"` });
}
