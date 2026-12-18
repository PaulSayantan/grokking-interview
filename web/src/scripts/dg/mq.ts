/**
 * Messaging simulations (topic 6): consumer-group lag, retry amplification,
 * capacity, event-time windows, ack timing, repartitioning, rebalance and
 * queueing. Each init reads its inputs from the build markup
 * (render/sim-mq.ts) and redraws with the same view functions, so static and
 * live states agree.
 */
import { formatInt } from "../../diagrams/math";
import {
  ackView,
  capView,
  drainView,
  groupCaption,
  groupView,
  hotView,
  layersView,
  littleView,
  loadView,
  people,
  pollView,
  rebalanceView,
  remapView,
  visView,
  waitView,
  windowsView,
  type CapIdx,
} from "../../diagrams/render/sim-mq";
import type { AckSim, GroupSim, MqCapSim, QueueSim, RebalanceSim, RemapSim, RetryAmpSim, WindowsSim } from "../../diagrams/schema";
import type { AckOrder, Crash, Protocol } from "../../diagrams/sim/mq";
import { nums, out, press, q, qa, setCaption } from "./util";

const input = (root: ParentNode, k: string) => q<HTMLInputElement>(root, `input[data-k="${k}"]`);
const num = (root: ParentNode, k: string) => Number(input(root, k)?.value) || 0;
const simData = <T>(fig: HTMLElement, sel: string): T => JSON.parse(q<HTMLElement>(fig, sel)?.dataset.simData ?? "{}") as T;
const pressedIn = (btns: HTMLButtonElement[]) => btns.find((b) => b.getAttribute("aria-pressed") === "true") ?? btns[0];
const html = (fig: HTMLElement, k: string, s: string) => {
  const el = q(fig, `[data-k="${k}"]`);
  if (el) el.innerHTML = s;
};
const group = (btns: HTMLButtonElement[], update: (b: HTMLButtonElement) => void) => {
  for (const b of btns)
    b.addEventListener("click", () => {
      press(btns, b);
      update(b);
    });
};
const onInput = (fig: HTMLElement, keys: string[], update: () => void) => {
  for (const k of keys) input(fig, k)?.addEventListener("input", update);
};

/** The "View" switch: shows one control wrapper and one canvas panel, then redraws. */
function views(fig: HTMLElement, redraw: () => void): () => string {
  const btns = qa<HTMLButtonElement>(fig, "button[data-mq-mode]");
  const current = () => pressedIn(btns)?.dataset.mqMode ?? "";
  group(btns, () => {
    const id = current();
    for (const c of qa<HTMLElement>(fig, ".dg-mq-ctl")) c.hidden = c.dataset.panel !== id;
    for (const p of qa<HTMLElement>(fig, "[data-mq-panel]")) p.hidden = p.dataset.mqPanel !== id;
    redraw();
  });
  return current;
}

/* --------------------------------------------------------- consumer group */

export function initGroup(fig: HTMLElement): void {
  const box = q<HTMLElement>(fig, ".dg-gp");
  const d = simData<Pick<GroupSim, "partitions" | "arrival" | "perMember" | "seconds" | "presets">>(fig, ".dg-gp");
  const presets = qa<HTMLButtonElement>(fig, "button[data-members]");
  const mIn = input(fig, "m");
  const update = () => {
    const m = num(fig, "m");
    const t = num(fig, "t");
    const backlog = Number(box?.dataset.backlog ?? 0);
    const v = groupView(d, m, backlog, t);
    html(fig, "gp-body", v.body);
    out(fig, "gp", v.readout);
    out(fig, "m-out", String(m));
    out(fig, "t-out", `${t} s`);
    press(presets, presets.find((b) => Number(b.dataset.members) === m && Number(b.dataset.backlog) === backlog) ?? null);
    setCaption(fig, groupCaption(d, m, backlog));
    fig.dispatchEvent(new CustomEvent("dg:group"));
  };
  group(presets, (b) => {
    if (mIn) mIn.value = b.dataset.members ?? mIn.value;
    if (box) box.dataset.backlog = b.dataset.backlog ?? "0";
    update();
  });
  onInput(fig, ["m", "t"], update);
}

/* ----------------------------------------------------- retry amplification */

export function initRetryAmp(fig: HTMLElement): void {
  const d = simData<Pick<RetryAmpSim, "attempts0" | "budget" | "capacity" | "captions">>(fig, ".dg-ra");
  const budget = qa<HTMLButtonElement>(fig, "button[data-budget]");
  const slow = qa<HTMLButtonElement>(fig, "button[data-slow]");
  let mode = () => "layers";
  const update = () => {
    if (mode() === "layers") {
      const ly = num(fig, "ly");
      const at = num(fig, "at");
      const v = layersView(ly, at);
      out(fig, "ly-out", String(ly));
      out(fig, "at-out", String(at));
      html(fig, "ra-layers", v.body);
      out(fig, "ra", v.readout);
      setCaption(fig, d.captions.layers);
      return;
    }
    const pf = num(fig, "pf");
    const or = num(fig, "or");
    const b = pressedIn(budget).dataset.budget === "1";
    const s = pressedIn(slow).dataset.slow === "1";
    const v = loadView(d, pf / 100, or, b, s);
    out(fig, "pf-out", `${pf}%`);
    out(fig, "or-out", formatInt(or));
    html(fig, "ra-load", v.body);
    out(fig, "ra", v.readout);
    setCaption(fig, s ? d.captions.capacity : b ? d.captions.budget : d.captions.load);
  };
  mode = views(fig, update);
  onInput(fig, ["ly", "at", "pf", "or"], update);
  group(budget, update);
  group(slow, update);
}

/* ------------------------------------------------------ capacity estimate */

export function initMqCap(fig: HTMLElement): void {
  const d = simData<Pick<MqCapSim, "users" | "eventsPerUser" | "bytes" | "peak" | "partitionMBs" | "days" | "copies" | "perConsumer">>(fig, ".dg-mc");
  const fmt: Record<keyof CapIdx, (n: number) => string> = {
    users: people,
    eventsPerUser: String,
    bytes: (n) => `${formatInt(n)} B`,
    peak: (n) => `× ${n}`,
  };
  const keys = Object.keys(fmt) as (keyof CapIdx)[];
  const update = () => {
    const i = Object.fromEntries(keys.map((k) => [k, num(fig, `mc-${k}`)])) as CapIdx;
    for (const k of keys) out(fig, `mc-${k}-out`, fmt[k](nums(input(fig, `mc-${k}`)?.dataset.vals)[i[k]]));
    const v = capView(d, i);
    html(fig, "mc-body", v.body);
    out(fig, "mc", v.readout);
  };
  onInput(
    fig,
    keys.map((k) => `mc-${k}`),
    update,
  );
}

/* ---------------------------------------------------- event-time windows */

export function initWindows(fig: HTMLElement): void {
  const d = simData<Pick<WindowsSim, "size" | "clicks" | "focus" | "captions">>(fig, ".dg-wn");
  const delays = qa<HTMLButtonElement>(fig, "button[data-delay]");
  group(delays, (b) => {
    const v = windowsView(d, Number(b.dataset.delay));
    html(fig, "wn-body", v.body);
    out(fig, "wn", v.readout);
    setCaption(fig, d.captions[v.status]);
  });
}

/* ------------------------------------------------------ ack and visibility */

export function initAck(fig: HTMLElement): void {
  const d = simData<Pick<AckSim, "orders" | "maxJob" | "captions">>(fig, ".dg-ak");
  const orders = qa<HTMLButtonElement>(fig, "button[data-order]");
  const crash = qa<HTMLButtonElement>(fig, "button[data-crash]");
  const extend = qa<HTMLButtonElement>(fig, "button[data-extend]");
  let mode = () => "crash";
  const update = () => {
    if (mode() === "crash") {
      const o = (pressedIn(orders).dataset.order ?? "ack-first") as AckOrder;
      const v = ackView(o, (pressedIn(crash).dataset.crash ?? "between") as Crash);
      html(fig, "ak-crash", v.body);
      out(fig, "ak", v.readout);
      setCaption(fig, d.orders.find((x) => x.id === o)?.caption);
      return;
    }
    const job = num(fig, "job");
    const vt = num(fig, "vt");
    const ext = pressedIn(extend).dataset.extend === "1";
    const v = visView(vt, job, ext, d.maxJob);
    out(fig, "job-out", `${job} s`);
    out(fig, "vt-out", `${vt} s`);
    html(fig, "ak-vis", v.body);
    out(fig, "ak", v.readout);
    setCaption(fig, v.v.overlap ? d.captions.overlap : ext ? d.captions.extend : d.captions.fits);
  };
  mode = views(fig, update);
  group(orders, update);
  group(crash, update);
  group(extend, update);
  onInput(fig, ["job", "vt"], update);
}

/* ---------------------------------------------------- partitions and keys */

export function initRemap(fig: HTMLElement): void {
  const d = simData<Pick<RemapSim, "hotRate" | "maxSalts" | "captions">>(fig, ".dg-rm");
  const from = qa<HTMLButtonElement>(fig, "button[data-from]");
  const to = qa<HTMLButtonElement>(fig, "button[data-to]");
  let mode = () => "remap";
  const update = () => {
    if (mode() === "remap") {
      const key = num(fig, "key");
      const v = remapView(key, Number(pressedIn(from).dataset.from), Number(pressedIn(to).dataset.to));
      out(fig, "key-out", String(key));
      html(fig, "rm-remap", v.body);
      out(fig, "rm", v.readout);
      setCaption(fig, d.captions.remap);
      return;
    }
    const salts = num(fig, "salts");
    const v = hotView(d.hotRate, salts, d.maxSalts);
    out(fig, "salts-out", String(salts));
    html(fig, "rm-hot", v.body);
    out(fig, "rm", v.readout);
    setCaption(fig, d.captions.hot);
  };
  mode = views(fig, update);
  group(from, update);
  group(to, update);
  onInput(fig, ["key", "salts"], update);
}

/* ------------------------------------------------------------- rebalance */

export function initRebalance(fig: HTMLElement): void {
  const d = simData<Pick<RebalanceSim, "partitions" | "members" | "protocols" | "poll" | "captions">>(fig, ".dg-rb");
  const protos = qa<HTMLButtonElement>(fig, "button[data-proto]");
  let mode = () => "proto";
  const update = () => {
    if (mode() === "proto") {
      const id = (pressedIn(protos).dataset.proto ?? "eager") as Protocol;
      const v = rebalanceView(d.partitions, d.members, id);
      html(fig, "rb-proto", v.body);
      out(fig, "rb", v.readout);
      setCaption(fig, d.protocols.find((p) => p.id === id)?.caption);
      return;
    }
    const rec = num(fig, "rec");
    const ms = num(fig, "ms");
    const v = pollView(rec, ms, d.poll.limitS);
    out(fig, "rec-out", String(rec));
    out(fig, "ms-out", `${ms} ms`);
    html(fig, "rb-poll", v.body);
    out(fig, "rb", v.readout);
    setCaption(fig, v.p.over ? d.captions.over : d.captions.fits);
  };
  mode = views(fig, update);
  group(protos, update);
  onInput(fig, ["rec", "ms"], update);
}

/* ------------------------------------------------- Little's Law and queues */

export function initQueue(fig: HTMLElement): void {
  const d = simData<{ mu: number; captions: QueueSim["captions"] }>(fig, ".dg-qu");
  let mode = () => "little";
  const update = () => {
    const m = mode();
    if (m === "little") {
      const lam = num(fig, "lam");
      const w = num(fig, "w");
      const v = littleView(lam, w);
      out(fig, "lam-out", `${formatInt(lam)}/s`);
      out(fig, "w-out", `${Math.round(w * 100) / 100} s`);
      html(fig, "qu-little", v.body);
      out(fig, "qu", v.readout);
      setCaption(fig, d.captions.little);
    } else if (m === "wait") {
      const rho = num(fig, "rho");
      const v = waitView(rho / 100, d.mu);
      out(fig, "rho-out", `${rho}%`);
      html(fig, "qu-wait", v.body);
      out(fig, "qu", v.readout);
      setCaption(fig, d.captions.wait);
    } else {
      const bl = num(fig, "bl");
      const cp = num(fig, "cp");
      const ar = num(fig, "ar");
      const v = drainView(bl, cp, ar);
      out(fig, "bl-out", formatInt(bl));
      out(fig, "cp-out", formatInt(cp));
      out(fig, "ar-out", formatInt(ar));
      html(fig, "qu-drain", v.body);
      out(fig, "qu", v.readout);
      setCaption(fig, v.t === null ? d.captions.never : d.captions.drain);
    }
  };
  mode = views(fig, update);
  onInput(fig, ["lam", "w", "rho", "bl", "cp", "ar"], update);
}
