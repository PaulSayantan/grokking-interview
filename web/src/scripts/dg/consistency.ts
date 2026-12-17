/**
 * Consistency simulations (topic 5): majority, counters, vector clocks,
 * consistency levels, new-old inversion, Merkle repair and session guarantees.
 * Each init reads its inputs from the build markup (render/sim-consistency.ts)
 * and redraws with the same view functions, so static and live states agree.
 */
import {
  clBody,
  clView,
  inversionBody,
  likesView,
  majorityBody,
  majorityCaption,
  majorityView,
  merkleBody,
  merkleView,
  seatsView,
  sessionBody,
  vclockCaption,
  vclockView,
  type LikesMerge,
  type SeatLimit,
} from "../../diagrams/render/sim-consistency";
import type { ClSim, ConsistencyLevel, CounterSim, InversionSim, MajoritySim, MerkleSim, SessionSim, VClockSim } from "../../diagrams/schema";
import { nums, out, press, q, qa, setCaption } from "./util";

const input = (root: ParentNode, k: string) => q<HTMLInputElement>(root, `input[data-k="${k}"]`);
const num = (root: ParentNode, k: string) => Number(input(root, k)?.value) || 0;
const simData = <T>(fig: HTMLElement, sel: string): T => JSON.parse(q<HTMLElement>(fig, sel)?.dataset.simData ?? "{}") as T;
const pressedIn = (btns: HTMLButtonElement[]) => btns.find((b) => b.getAttribute("aria-pressed") === "true") ?? btns[0];
const html = (fig: HTMLElement, k: string, s: string) => {
  const el = q(fig, `[data-k="${k}"]`);
  if (el) el.innerHTML = s;
};
/** Wire a toggle group: pressing a button marks it and runs `update`. */
const group = (btns: HTMLButtonElement[], update: (b: HTMLButtonElement) => void) => {
  for (const b of btns)
    b.addEventListener("click", () => {
      press(btns, b);
      update(b);
    });
};

/* ------------------------------------------------------------- majority */

export function initMajority(fig: HTMLElement): void {
  const d = simData<Pick<MajoritySim, "presets">>(fig, ".dg-mj");
  const presets = qa<HTMLButtonElement>(fig, "button[data-n]");
  const nIn = input(fig, "n");
  const sideIn = input(fig, "side");
  const update = () => {
    const n = num(fig, "n");
    if (sideIn) sideIn.max = String(n - 1);
    const side = Math.min(n - 1, Math.max(1, num(fig, "side")));
    if (sideIn) sideIn.value = String(side);
    const v = majorityView(n, side);
    out(fig, "n-out", String(n));
    out(fig, "side-out", String(side));
    out(fig, "mj-rule", v.rule);
    html(fig, "mj-body", majorityBody(n, side));
    out(fig, "mj", v.readout);
    press(presets, presets.find((b) => Number(b.dataset.n) === n && Number(b.dataset.side) === side) ?? null);
    setCaption(fig, majorityCaption(d, n, side));
  };
  nIn?.addEventListener("input", update);
  sideIn?.addEventListener("input", update);
  group(presets, (b) => {
    if (nIn) nIn.value = b.dataset.n ?? nIn.value;
    if (sideIn) {
      sideIn.max = String(Number(b.dataset.n) - 1);
      sideIn.value = b.dataset.side ?? sideIn.value;
    }
    update();
  });
}

/* ------------------------------------------------------------- counters */

export function initCounter(fig: HTMLElement): void {
  const d = simData<Pick<CounterSim, "regions" | "seats" | "escrowA" | "captions">>(fig, ".dg-gc");
  const modes = qa<HTMLButtonElement>(fig, "button[data-gc-mode]");
  const merges = qa<HTMLButtonElement>(fig, "button[data-merge]");
  const limits = qa<HTMLButtonElement>(fig, "button[data-limit]");
  const panels = qa<HTMLElement>(fig, ".dg-gc-ctl");
  const update = () => {
    const mode = pressedIn(modes).dataset.gcMode === "seats" ? "seats" : "likes";
    for (const p of panels) p.hidden = p.dataset.panel !== mode;
    let v: { body: string; readout: string };
    let cap: string;
    if (mode === "likes") {
      const merge = (pressedIn(merges).dataset.merge ?? "crdt") as LikesMerge;
      const a = num(fig, "la");
      const b = num(fig, "lb");
      out(fig, "la-out", String(a));
      out(fig, "lb-out", String(b));
      v = likesView(d.regions, a, b, merge);
      cap = merge === "naive" ? d.captions.naive : merge === "repeat" ? d.captions.repeat : d.captions.merge;
    } else {
      const limit = (pressedIn(limits).dataset.limit ?? "none") as SeatLimit;
      const a = num(fig, "sa");
      const b = num(fig, "sb");
      out(fig, "sa-out", String(a));
      out(fig, "sb-out", String(b));
      v = seatsView(d, a, b, limit);
      cap = limit === "escrow" ? d.captions.escrow : d.captions.pn;
    }
    html(fig, "gc-body", v.body);
    out(fig, "gc", v.readout);
    setCaption(fig, cap);
  };
  for (const k of ["la", "lb", "sa", "sb"]) input(fig, k)?.addEventListener("input", update);
  group(modes, update);
  group(merges, update);
  group(limits, update);
}

/* --------------------------------------------------------- vector clocks */

export function initVClock(fig: HTMLElement): void {
  const d = simData<Pick<VClockSim, "writers" | "max" | "presets" | "captions">>(fig, ".dg-vc");
  const presets = qa<HTMLButtonElement>(fig, "button[data-a]");
  const p0 = d.presets[0];
  const state = { a: [...p0.a], b: [...p0.b] };
  const same = (x: number[], y: number[]) => x.length === y.length && x.every((n, i) => n === y[i]);
  const update = () => {
    const v = vclockView(d.writers, state.a, state.b);
    d.writers.forEach((_, i) => {
      const a = q(fig, `[data-vv="a${i}"]`);
      const b = q(fig, `[data-vv="b${i}"]`);
      const c = q(fig, `[data-vc="${i}"]`);
      if (a) a.textContent = String(state.a[i]);
      if (b) b.textContent = String(state.b[i]);
      if (c) c.textContent = v.cmp[i];
    });
    const chip = q(fig, '[data-k="vc-chip"]');
    if (chip) {
      chip.className = `dg-vc-chip is-${v.rel}`;
      chip.textContent = v.chip;
    }
    out(fig, "vc", v.readout);
    press(presets, presets.find((b) => same(nums(b.dataset.a), state.a) && same(nums(b.dataset.b), state.b)) ?? null);
    setCaption(fig, vclockCaption(d, state.a, state.b));
  };
  for (const b of qa<HTMLButtonElement>(fig, "button.dg-vc-b"))
    b.addEventListener("click", () => {
      const xs = b.dataset.vec === "b" ? state.b : state.a;
      const i = Number(b.dataset.i);
      xs[i] = Math.max(0, Math.min(d.max, xs[i] + Number(b.dataset.d)));
      update();
    });
  group(presets, (b) => {
    state.a = nums(b.dataset.a);
    state.b = nums(b.dataset.b);
    update();
  });
}

/* ---------------------------------------------------- consistency levels */

export function initCl(fig: HTMLElement): void {
  const d = simData<Pick<ClSim, "topologies" | "captions">>(fig, ".dg-cl");
  const topos = qa<HTMLButtonElement>(fig, "button[data-topo]");
  const wls = qa<HTMLButtonElement>(fig, "button[data-wl]");
  const rls = qa<HTMLButtonElement>(fig, "button[data-rl]");
  const rdcs = qa<HTMLButtonElement>(fig, "button[data-rdc]");
  const inBox = q<HTMLElement>(fig, ".dg-cl-in");
  const update = () => {
    const t = d.topologies.find((x) => x.id === pressedIn(topos).dataset.topo) ?? d.topologies[0];
    for (const b of rdcs) b.hidden = !t.readDcs.includes(b.dataset.rdc ?? "");
    if (inBox) inBox.hidden = t.readDcs.length < 2;
    let rb = rdcs.find((b) => b.getAttribute("aria-pressed") === "true" && !b.hidden);
    if (!rb) {
      rb = rdcs.find((b) => b.dataset.rdc === t.readDcs[t.readDcs.length - 1]);
      press(rdcs, rb ?? null);
    }
    const readDc = rb?.dataset.rdc ?? t.readDcs[0];
    const w = (pressedIn(wls).dataset.wl ?? "ONE") as ConsistencyLevel;
    const r = (pressedIn(rls).dataset.rl ?? "ONE") as ConsistencyLevel;
    const v = clView(t, w, r, readDc);
    out(fig, "cl-topo", t.caption);
    html(fig, "cl-body", clBody(t, w, r, readDc));
    const chip = q(fig, '[data-k="cl-chip"]');
    if (chip) {
      chip.className = `dg-cl-chip${v.guaranteed ? " is-ok" : ""}`;
      chip.textContent = v.guaranteed ? "Overlap guaranteed" : "Can miss the write";
    }
    out(fig, "cl", v.readout);
    setCaption(fig, v.guaranteed ? d.captions.overlap : d.captions.miss);
  };
  for (const g of [topos, wls, rls, rdcs]) group(g, update);
}

/* ------------------------------------------------------- new-old inversion */

export function initInversion(fig: HTMLElement): void {
  const d = simData<Pick<InversionSim, "steps" | "verdicts">>(fig, ".dg-inv");
  const steps = qa<HTMLButtonElement>(fig, "button[data-step]");
  const reps = qa<HTMLButtonElement>(fig, "button[data-repair]");
  const update = () => {
    const step = Number(pressedIn(steps).dataset.step) || 0;
    const repair = pressedIn(reps).dataset.repair === "1";
    html(fig, "inv-body", inversionBody(step, repair, d.verdicts));
    const s = d.steps[step];
    setCaption(fig, repair ? s?.repair : s?.plain);
  };
  group(steps, update);
  group(reps, update);
}

/* ----------------------------------------------------------- Merkle tree */

export function initMerkle(fig: HTMLElement): void {
  const box = q<HTMLElement>(fig, ".dg-mk");
  const d = simData<Pick<MerkleSim, "captions">>(fig, ".dg-mk");
  const leaves = Number(box?.dataset.leaves) || 8;
  const presets = qa<HTMLButtonElement>(fig, "button[data-diff]");
  const parse = (s: string | undefined) => (s ? nums(s) : []);
  let diff = parse(pressedIn(presets)?.dataset.diff);
  const update = (focusLeaf?: number) => {
    diff = [...new Set(diff)].sort((a, b) => a - b);
    const v = merkleView(leaves, diff);
    html(fig, "mk-body", merkleBody(leaves, diff));
    out(fig, "mk", v.readout);
    const key = diff.join(" ");
    press(presets, presets.find((b) => (b.dataset.diff ?? "") === key) ?? null);
    setCaption(fig, diff.length ? d.captions.diff : d.captions.same);
    if (focusLeaf !== undefined) q<HTMLButtonElement>(fig, `button[data-leaf="${focusLeaf}"]`)?.focus();
  };
  group(presets, (b) => {
    diff = parse(b.dataset.diff);
    update();
  });
  // Leaves are redrawn on every change, so listen on the tree and restore focus.
  q(fig, '[data-k="mk-body"]')?.addEventListener("click", (e) => {
    const leaf = (e.target as Element).closest<HTMLButtonElement>("button[data-leaf]");
    if (!leaf) return;
    const k = Number(leaf.dataset.leaf);
    diff = diff.includes(k) ? diff.filter((x) => x !== k) : [...diff, k];
    update(k);
  });
}

/* ------------------------------------------------------ session guarantees */

export function initSession(fig: HTMLElement): void {
  const d = simData<Pick<SessionSim, "replicas" | "guarantees">>(fig, ".dg-ss");
  const gs = qa<HTMLButtonElement>(fig, "button[data-g]");
  const routes = qa<HTMLButtonElement>(fig, "button[data-route]");
  const update = () => {
    const g = d.guarantees.find((x) => x.id === pressedIn(gs).dataset.g) ?? d.guarantees[0];
    for (const b of routes) b.hidden = !(b.dataset.route ?? "").startsWith(`${g.id}:`);
    let rb = routes.find((b) => !b.hidden && b.getAttribute("aria-pressed") === "true");
    if (!rb) {
      rb = routes.find((b) => !b.hidden);
      press(routes, rb ?? null);
    }
    const rid = (rb?.dataset.route ?? "").split(":")[1];
    const r = g.routes.find((x) => x.id === rid) ?? g.routes[0];
    html(fig, "ss-body", sessionBody(d.replicas, r));
    out(fig, "ss", r.text);
    setCaption(fig, g.caption);
  };
  group(gs, update);
  group(routes, update);
}
