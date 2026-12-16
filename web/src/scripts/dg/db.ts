/**
 * Database simulations (topic 4): quorum, isolation, write sharding, B+tree,
 * page writes, N+1, replication acknowledgement, feed fan-out and TrueTime.
 * Each init reads its inputs from the build markup (render/sim-db.ts) and
 * recomputes with the same pure math (sim/db.ts).
 */
import { formatInt } from "../../diagrams/math";
import {
  VERDICT,
  btreeReadout,
  btreeRows,
  bytesShort,
  compact,
  fanoutView,
  msLabel,
  nPlusOneLanes,
  pageFormula,
  quorumView,
  replagLanes,
  trueTimeView,
  writeShardReadout,
  wsKeys,
  wsScale,
} from "../../diagrams/render/sim-db";
import type { IsolationSim, QuorumSim, ReplagSim } from "../../diagrams/schema";
import { btreeLevels, writeShard } from "../../diagrams/sim/db";
import { nums, out, press, q, qa, setCaption } from "./util";

const input = (root: ParentNode, k: string) => q<HTMLInputElement>(root, `input[data-k="${k}"]`);
const num = (root: ParentNode, k: string) => Number(input(root, k)?.value) || 0;
const simData = <T>(fig: HTMLElement, sel: string): T => JSON.parse(q<HTMLElement>(fig, sel)?.dataset.simData ?? "{}") as T;
const pressedIn = (btns: HTMLButtonElement[]) => btns.find((b) => b.getAttribute("aria-pressed") === "true") ?? btns[0];
const setW = (el: HTMLElement | null, pct: number) => el?.style.setProperty("--w", `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`);

export function initQuorum(fig: HTMLElement): void {
  const d = simData<Pick<QuorumSim, "replicas" | "substitute" | "before" | "after" | "captions">>(fig, ".dg-qr");
  const ws = qa<HTMLButtonElement>(fig, "button[data-w]");
  const rs = qa<HTMLButtonElement>(fig, "button[data-r]");
  const sl = qa<HTMLButtonElement>(fig, "button[data-sloppy]");
  const update = () => {
    const w = Number(pressedIn(ws).dataset.w);
    const r = Number(pressedIn(rs).dataset.r);
    const sloppy = pressedIn(sl).dataset.sloppy === "1";
    const v = quorumView(d, w, r, sloppy);
    for (const card of qa<HTMLElement>(fig, ".dg-qr-n")) {
      const id = card.dataset.id ?? "";
      const inW = v.write.includes(id);
      const inR = v.read.includes(id);
      card.classList.toggle("is-w", inW);
      card.classList.toggle("is-r", inR);
      card.classList.toggle("is-both", inW && inR);
      const val = q(card, "[data-v]");
      if (val) val.textContent = inW ? d.after : card.classList.contains("is-sub") ? "—" : d.before;
    }
    out(fig, "rule", v.ruleText);
    out(fig, "qr", v.result);
    setCaption(fig, sloppy ? d.captions.sloppy : v.both.length ? d.captions.overlap : d.captions.miss);
  };
  for (const group of [ws, rs, sl])
    for (const b of group)
      b.addEventListener("click", () => {
        press(group, b);
        update();
      });
}

export function initIsolation(fig: HTMLElement): void {
  const d = simData<Pick<IsolationSim, "anomalies" | "levels">>(fig, ".dg-iso");
  const lvls = qa<HTMLButtonElement>(fig, "button[data-lvl]");
  const ans = qa<HTMLButtonElement>(fig, "button[data-an]");
  const update = () => {
    const lb = pressedIn(lvls);
    const lvl = d.levels.find((l) => l.id === lb.dataset.lvl) ?? d.levels[0];
    const ai = Math.max(0, d.anomalies.findIndex((a) => a.id === pressedIn(ans).dataset.an));
    const an = d.anomalies[ai];
    ans.forEach((b, i) => {
      b.className = `dg-iso-a is-${lvl.verdicts[i]}`;
      const vd = q(b, "[data-vd]");
      if (vd) vd.textContent = VERDICT[lvl.verdicts[i]];
    });
    out(fig, "an-label", an.label);
    out(fig, "an-def", an.definition);
    out(fig, "lvl-label", lvl.label);
    out(fig, "cell", lvl.cells[ai]);
    const box = q(fig, '[data-k="cellbox"]');
    if (box) box.className = `dg-iso-cell is-${lvl.verdicts[ai]}`;
    const ol = q(fig, '[data-k="steps"]');
    if (ol) {
      ol.replaceChildren(
        ...an.steps.map((s) => {
          const li = document.createElement("li");
          li.textContent = s;
          return li;
        }),
      );
    }
    setCaption(fig, lb.dataset.caption);
  };
  for (const group of [lvls, ans])
    for (const b of group)
      b.addEventListener("click", () => {
        press(group, b);
        update();
      });
}

export function initWriteShard(fig: HTMLElement): void {
  const d = simData<{ rate: number; limit: number; key: string; captions: Record<string, string> }>(fig, ".dg-ws");
  const update = () => {
    const k = Math.max(1, num(fig, "k"));
    const x = writeShard(d.rate, d.limit, k);
    out(fig, "k-out", String(k));
    const fill = q<HTMLElement>(fig, '[data-k="fill"]');
    if (fill) fill.className = `dg-ws-fill is-${x.status}`;
    setW(fill, (x.per / wsScale(d.limit)) * 100);
    out(fig, "per", formatInt(x.per));
    const keys = q(fig, '[data-k="keys"]');
    if (keys) keys.innerHTML = wsKeys(k, x.status);
    out(fig, "range", `${d.key}#0 … ${d.key}#${k - 1}`);
    out(fig, "n", String(k));
    out(fig, "ws", writeShardReadout(d, k));
    setCaption(fig, d.captions[x.status]);
  };
  input(fig, "k")?.addEventListener("input", update);
}

export function initBtree(fig: HTMLElement): void {
  const ri = input(fig, "ri");
  const rows = nums(ri?.dataset.rows);
  const fans = qa<HTMLButtonElement>(fig, "button[data-fan]");
  const update = () => {
    const r = rows[Math.round(num(fig, "ri"))] ?? rows[0];
    const f = Number(pressedIn(fans).dataset.fan);
    out(fig, "ri-out", compact(r));
    const ol = q(fig, '[data-k="levels"]');
    if (ol) ol.innerHTML = btreeRows(btreeLevels(r, f));
    out(fig, "bt", btreeReadout(r, f));
  };
  ri?.addEventListener("input", update);
  for (const b of fans)
    b.addEventListener("click", () => {
      press(fans, b);
      update();
    });
}

export function initPageWrite(fig: HTMLElement): void {
  const b = input(fig, "b");
  const page = Number(b?.dataset.page) || 1;
  const spec = { pageBytes: page, pageLabel: b?.dataset.pageLabel ?? "" };
  const presets = qa<HTMLButtonElement>(fig, "button[data-bytes]");
  const update = () => {
    const bytes = Math.max(1, num(fig, "b"));
    out(fig, "b-out", bytesShort(bytes));
    setW(q<HTMLElement>(fig, '[data-k="chg"]'), (bytes / page) * 100);
    out(fig, "formula", pageFormula(spec, bytes));
    const hit = presets.find((p) => Number(p.dataset.bytes) === bytes) ?? null;
    press(presets, hit);
    if (hit) setCaption(fig, hit.dataset.caption);
  };
  b?.addEventListener("input", update);
  for (const p of presets)
    p.addEventListener("click", () => {
      if (b) b.value = p.dataset.bytes ?? b.value;
      update();
    });
}

export function initNPlusOne(fig: HTMLElement): void {
  const update = () => {
    const o = Math.max(1, num(fig, "o"));
    const rtt = num(fig, "rtt") || 0.5;
    const v = nPlusOneLanes(o, rtt);
    out(fig, "o-out", formatInt(o));
    out(fig, "rtt-out", msLabel(rtt));
    const many = q<HTMLElement>(fig, '[data-k="many-bar"]');
    const batch = q<HTMLElement>(fig, '[data-k="batch-bar"]');
    setW(many, v.manyW);
    setW(batch, v.batchW);
    many?.style.setProperty("--n", String(v.perOrder.calls));
    batch?.style.setProperty("--n", String(v.batched.calls));
    out(fig, "many", v.many);
    out(fig, "batch", v.batch);
    out(fig, "n1", v.readout);
  };
  for (const k of ["o", "rtt"]) input(fig, k)?.addEventListener("input", update);
}

export function initReplag(fig: HTMLElement): void {
  const d = simData<ReplagSim>(fig, ".dg-rl");
  const pols = qa<HTMLButtonElement>(fig, "button[data-pol]");
  const evs = qa<HTMLButtonElement>(fig, "button[data-ev]");
  const update = () => {
    const pol = d.policies.find((p) => p.id === pressedIn(pols).dataset.pol) ?? d.policies[0];
    const ev = pressedIn(evs).dataset.ev === "fail" ? "fail" : "read";
    const lanes = q(fig, '[data-k="lanes"]');
    if (lanes) lanes.innerHTML = replagLanes(d, pol.id, ev);
    out(fig, "waits", pol.waits);
    out(fig, "rl", ev === "fail" ? pol.fail : pol.read);
  };
  for (const group of [pols, evs])
    for (const b of group)
      b.addEventListener("click", () => {
        press(group, b);
        update();
      });
}

export function initFanout(fig: HTMLElement): void {
  const fi = input(fig, "fi");
  const followers = nums(fi?.dataset.followers);
  const modes = qa<HTMLButtonElement>(fig, "button[data-mode-fo]");
  const update = () => {
    const mb = pressedIn(modes);
    const mode = mb.dataset.modeFo === "pull" ? "pull" : "push";
    const i = Math.round(num(fig, "fi"));
    const v = fanoutView(followers, i, mode);
    out(fig, "fi-out", compact(followers[i] ?? followers[0]));
    const bar = q<HTMLElement>(fig, '[data-k="bar"]');
    if (bar) bar.className = `dg-fo-bar is-${mode}`;
    setW(bar, v.w);
    out(fig, "writes", v.label);
    out(fig, "fo", v.readout);
    setCaption(fig, mb.dataset.caption);
  };
  fi?.addEventListener("input", update);
  for (const b of modes)
    b.addEventListener("click", () => {
      press(modes, b);
      update();
    });
}

export function initTrueTime(fig: HTMLElement): void {
  const t = input(fig, "t");
  const spec = { t0: Number(t?.dataset.t0) || 0, maxT: Number(t?.dataset.maxT) || 0, maxEps: Number(t?.dataset.maxEps) || 0 };
  const d = simData<{ captions: { wait: string; safe: string } }>(fig, ".dg-tt");
  const update = () => {
    const now = num(fig, "t");
    const eps = num(fig, "eps") || 1;
    const v = trueTimeView(spec, now, eps);
    const n = (x: number) => (x % 1 ? x.toFixed(1) : String(x));
    out(fig, "t-out", `${n(now)} ms`);
    out(fig, "eps-out", `±${n(eps)} ms`);
    const iv = q<HTMLElement>(fig, '[data-k="iv"]');
    iv?.style.setProperty("--x", `${v.left.toFixed(2)}%`);
    setW(iv, v.width);
    iv?.classList.toggle("is-safe", v.safe);
    q<HTMLElement>(fig, '[data-k="s"]')?.style.setProperty("--x", `${v.sAt.toFixed(2)}%`);
    out(fig, "s-label", `commit ${n(v.s)}`);
    const chip = q(fig, '[data-k="chip"]');
    if (chip) {
      chip.textContent = v.safe ? "Acknowledge" : "Wait";
      chip.classList.toggle("is-safe", v.safe);
    }
    out(fig, "tt", v.readout);
    setCaption(fig, v.safe ? d.captions.safe : d.captions.wait);
  };
  for (const k of ["t", "eps"]) input(fig, k)?.addEventListener("input", update);
}
