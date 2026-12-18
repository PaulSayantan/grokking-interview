/**
 * Messaging simulations (topic 6, `message-queues-and-async`): consumer-group
 * lag, retry amplification, stream capacity, event-time windows, ack timing and
 * visibility, repartitioning and hot keys, rebalance protocols, and queueing.
 * Same approach as render/sim-db.ts: HTML canvases, the full default state at
 * build time, and exported view functions the client (scripts/dg/mq.ts) calls to
 * redraw from the same pure math (sim/mq.ts).
 *
 * Sims with two or three views share one pattern: a "View" button group
 * (`data-mq-mode`) and one `.dg-mq-ctl[data-panel]` control wrapper and one
 * `[data-mq-panel]` canvas per view; the inactive ones are `hidden`.
 */
import { formatInt, formatNum } from "../math";
import type { AckSim, GroupSim, MqCapSim, QueueSim, RebalanceSim, RemapSim, RetryAmpSim, WindowsSim } from "../schema";
import {
  ackOutcome,
  amplification,
  capacity,
  clock,
  drain,
  little,
  meanAttempts,
  mm1Wait,
  moved,
  partitionOf,
  perSuffix,
  pollCheck,
  rebalance,
  retryLoad,
  runGroup,
  tumble,
  visibility,
  type AckOrder,
  type Crash,
  type Protocol,
} from "../sim/mq";
import { buttonGroup, esc, frame } from "./frame";
import { slider, symLabel } from "./sim-cache";

const note = (s: string) => `<p class="dg-note">${esc(s)}</p>`;
const data = (x: unknown) => ` data-sim-data="${esc(JSON.stringify(x))}"`;
const cx = (...xs: (string | false | undefined)[]) => xs.filter(Boolean).join(" ");
const n0 = formatInt;
const plural = (n: number, one: string, many = `${one}s`) => `${n0(n)} ${n === 1 ? one : many}`;
const pctW = (x: number) => `${Math.max(0, Math.min(100, x)).toFixed(2)}%`;

/** 1.5k · 12k · 1.2 M for bar labels. */
export function short(n: number): string {
  if (n >= 1e6) return `${formatNum(n / 1e6, 1)} M`;
  if (n >= 1e3) return `${formatNum(n / 1e3, n >= 1e4 ? 0 : 1)}k`;
  return n0(n);
}

/** The view switch plus one control wrapper per view (the first view is shown). */
function views(name: string, modes: { id: string; label: string; controls: string }[]): string {
  return (
    buttonGroup(
      name,
      modes.map((m, i) => ({ text: m.label, pressed: i === 0, attrs: `data-mq-mode="${m.id}"` })),
    ) + modes.map((m, i) => `<div class="dg-mq-ctl" data-panel="${m.id}"${i ? " hidden" : ""}>${m.controls}</div>`).join("")
  );
}
const panel = (id: string, first: boolean, html: string) => `<div class="dg-mq-panel" data-mq-panel="${id}"${first ? "" : " hidden"}>${html}</div>`;

/* --------------------------------------------------------- consumer group */

export const GROUP_DEFAULT = "Compare incoming and completed rates. A stable backlog can be healthy within its latency target; a growing backlog calls for diagnosis.";

type GroupParams = Pick<GroupSim, "partitions" | "arrival" | "perMember" | "seconds">;

export function groupView(spec: GroupParams, members: number, backlog: number, t: number) {
  const run = runGroup(spec.partitions, members, spec.arrival, spec.perMember, backlog, spec.seconds);
  const at = Math.max(0, Math.min(spec.seconds, Math.round(t)));
  const lag = run.lag[at];
  const peak = Math.max(1, ...run.lag.flat());
  const active = Math.min(members, spec.partitions);
  const idle = members - active;
  const inflow = spec.arrival / spec.partitions;
  const sizes = run.owners.map((o) => o.length).filter((n) => n > 0);
  const busiest = Math.max(...sizes);
  const lightest = Math.min(...sizes);
  const owner = new Map<number, number>();
  run.owners.forEach((parts, i) => parts.forEach((p) => owner.set(p, i)));
  const bars = lag
    .map((x, p) => {
      const m = owner.get(p) ?? 0;
      const behind = run.owners[m].length * inflow > spec.perMember || x > 0.5;
      return (
        `<div class="${cx("dg-gp-col", behind && "is-behind")}"><span class="dg-gp-v dg-mono">${short(x)}</span>` +
        `<span class="dg-gp-track"><span class="dg-gp-bar" style="--h:${pctW((x / peak) * 100)}"></span></span>` +
        `<span class="dg-gp-p dg-mono">P${p}</span><span class="dg-gp-m dg-mono">M${m + 1}</span></div>`
      );
    })
    .join("");
  const chips = run.owners
    .map((parts, i) => {
      const range = parts.length ? (parts.length === 1 ? `P${parts[0]}` : `P${parts[0]}–P${parts[parts.length - 1]}`) : "idle";
      return `<span class="${cx("dg-gp-chip", !parts.length && "is-idle")}"><b>M${i + 1}</b> ${range}</span>`;
    })
    .join("");
  const completed = run.owners.reduce((s, o) => s + Math.min(spec.perMember, o.length * inflow), 0);
  let readout: string;
  if (backlog > 0 && run.clearAt !== null)
    readout = `${plural(active, "member")} finish ${n0(active * spec.perMember)}/s while ${n0(spec.arrival)}/s arrive, so the ${n0(backlog)} queued records clear in about ${run.clearAt} s.`;
  else if (run.rate > 0.5)
    readout = `${plural(active, "active member")} finish ${n0(completed)}/s of the ${n0(spec.arrival)}/s arriving, so lag grows by about ${n0(run.rate)} records/s (${n0(run.total[at])} waiting at second ${at}).`;
  else readout = `${plural(active, "member")} keep up with all ${n0(spec.arrival)}/s; lag stays at ${n0(run.total[at])}.`;
  if (busiest !== lightest && busiest * inflow > spec.perMember && lightest * inflow <= spec.perMember)
    readout += ` Members with ${busiest} partitions fall behind while those with ${lightest} keep up.`;
  if (idle > 0) readout += ` ${plural(idle, "member")} sit idle: there are only ${spec.partitions} partitions to own.`;
  return { run, at, body: `<div class="dg-gp-bars">${bars}</div><div class="dg-gp-chips">${chips}</div>`, readout };
}

export function groupCaption(spec: Pick<GroupSim, "presets">, members: number, backlog: number): string {
  return spec.presets.find((p) => p.members === members && p.backlog === backlog)?.caption ?? GROUP_DEFAULT;
}

export function renderGroup(spec: GroupSim): string {
  const p0 = spec.presets[0];
  const v = groupView(spec, p0.members, p0.backlog, spec.t0);
  const controls =
    buttonGroup(
      "Example",
      spec.presets.map((p, i) => ({ text: p.label, pressed: i === 0, attrs: `data-members="${p.members}" data-backlog="${p.backlog}"` })),
    ) +
    slider("Members", "m", 1, spec.maxMembers, 1, p0.members, String(p0.members)) +
    slider("Second", "t", 0, spec.seconds, 1, spec.t0, `${spec.t0} s`);
  const params = { partitions: spec.partitions, arrival: spec.arrival, perMember: spec.perMember, seconds: spec.seconds, presets: spec.presets };
  const canvas =
    `<div class="dg-gp" data-backlog="${p0.backlog}"${data(params)}>` +
    `<p class="dg-gp-head"><span class="dg-eb">Lag per partition · ${spec.partitions} partitions · ${n0(spec.arrival)}/s in · ${n0(spec.perMember)}/s per member</span></p>` +
    `<div data-k="gp-body">${v.body}</div></div>`;
  const readout = `<p class="dg-readout" data-k="gp">${esc(v.readout)}</p>`;
  const text = spec.presets.map((p) => `${p.label}: ${groupView(spec, p.members, p.backlog, spec.seconds).readout} ${p.caption}`);
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas,
    caption: groupCaption(spec, p0.members, p0.backlog),
    after: readout + note(spec.note),
    text,
    attrs: `data-sim="group"`,
    view3d: spec.view3d ? { family: "lag" } : undefined,
  });
}

/* ----------------------------------------------------- retry amplification */

export function layersView(layers: number, attempts: number) {
  const max = amplification(layers, attempts);
  const rows = Array.from({ length: layers }, (_, i) => {
    const n = amplification(i + 1, attempts);
    return (
      `<div class="dg-ra-row"><span class="dg-ra-l">Layer ${i + 1}</span>` +
      `<span class="dg-ra-track"><span class="dg-ra-bar${i === layers - 1 ? " is-deep" : ""}" style="--w:${pctW((n / max) * 100)}"></span></span>` +
      `<b class="dg-mono">${n0(n)}</b></div>`
    );
  }).join("");
  const expr = Array.from({ length: layers }, () => attempts).join(" × ");
  return {
    body: `<div class="dg-ra-rows">${rows}</div>`,
    readout:
      layers === 1
        ? `One layer with ${plural(attempts, "total attempt")} sends at most ${n0(max)} ${max === 1 ? "attempt" : "attempts"} per request.`
        : `If every layer retries the one below, the deepest service can see ${expr} = ${n0(max)} attempts for one original request.`,
  };
}

export function loadView(spec: Pick<RetryAmpSim, "attempts0" | "budget" | "capacity">, failure: number, originals: number, budgeted: boolean, slowed: boolean) {
  const a = spec.attempts0;
  const mean = meanAttempts(failure, a);
  const l = retryLoad(originals, failure, a, budgeted ? spec.budget : null);
  const terms = Array.from({ length: a }, (_, k) => formatNum(failure ** k, 3)).join(" + ");
  const max = Math.max(originals * mean, slowed ? spec.capacity : 0) * 1.08;
  const bar = (cls: string, x: number, label: string) =>
    `<div class="dg-ra-row"><span class="dg-ra-l">${label}</span><span class="dg-ra-track"><span class="dg-ra-bar ${cls}" style="--w:${pctW((x / max) * 100)}"></span>` +
    (slowed ? `<span class="dg-ra-cap" style="--x:${pctW((spec.capacity / max) * 100)}"></span>` : "") +
    `</span><b class="dg-mono">${n0(x)}/s</b></div>`;
  let readout = budgeted
    ? `A ${formatNum(spec.budget * 100)}% retry budget allows up to ${n0(spec.budget * originals)} retries/s, so ${n0(originals)} new requests make ${n0(l.total)} attempts/s.`
    : `Mean attempts ${terms} = ${formatNum(mean, 3)}, so ${n0(originals)} new requests make about ${n0(l.total)} attempts/s.`;
  const over = slowed && l.total > spec.capacity;
  if (slowed)
    readout += over
      ? ` The downstream finishes only ${n0(spec.capacity)}/s: ${n0(l.total - spec.capacity)} attempts/s too many.`
      : ` That fits the ${n0(spec.capacity)}/s the downstream can finish.`;
  return {
    over,
    body:
      `<div class="dg-ra-rows">${bar("is-orig", originals, "New requests")}${bar("is-retry", l.allowed, "Retries")}${bar(over ? "is-over" : "is-total", l.total, "Attempts")}</div>` +
      (slowed ? `<p class="dg-ra-key"><span class="dg-ra-cap-k"></span>downstream capacity ${n0(spec.capacity)}/s</p>` : ""),
    readout,
  };
}

export function renderRetryAmp(spec: RetryAmpSim): string {
  const lv = layersView(spec.layers0, spec.attempts0);
  const ld = loadView(spec, spec.failure0, spec.originals0, false, false);
  const controls = views("View", [
    {
      id: "layers",
      label: "Layers",
      controls: slider("Layers", "ly", 1, 4, 1, spec.layers0, String(spec.layers0)) + slider("Attempts per layer", "at", 1, 5, 1, spec.attempts0, String(spec.attempts0)),
    },
    {
      id: "load",
      label: "Load",
      controls:
        slider("Failure chance", "pf", 0, 90, 5, spec.failure0 * 100, `${formatNum(spec.failure0 * 100)}%`) +
        slider("New requests/s", "or", 2000, 12000, 500, spec.originals0, n0(spec.originals0)) +
        buttonGroup("Retries", [
          { text: "Unlimited", pressed: true, attrs: `data-budget="0"` },
          { text: `Budget ${formatNum(spec.budget * 100)}%`, pressed: false, attrs: `data-budget="1"` },
        ]) +
        buttonGroup("Downstream", [
          { text: "Healthy", pressed: true, attrs: `data-slow="0"` },
          { text: `Slowed to ${n0(spec.capacity)}/s`, pressed: false, attrs: `data-slow="1"` },
        ]),
    },
  ]);
  const canvas =
    `<div class="dg-ra"${data({ attempts0: spec.attempts0, budget: spec.budget, capacity: spec.capacity, captions: spec.captions })}>` +
    panel("layers", true, `<p class="dg-ra-head"><span class="dg-eb">Worst-case attempts reaching each layer, per original request</span></p><div data-k="ra-layers">${lv.body}</div>`) +
    panel("load", false, `<p class="dg-ra-head"><span class="dg-eb">One layer, ${spec.attempts0} total attempts</span></p><div data-k="ra-load">${ld.body}</div>`) +
    `</div>`;
  const readout = `<p class="dg-readout" data-k="ra">${esc(lv.readout)}</p>`;
  const text = [
    lv.readout,
    loadView(spec, spec.failure0, spec.originals0, false, false).readout,
    loadView(spec, spec.failure0, spec.originals0, true, false).readout,
    loadView(spec, spec.failure0, spec.originals0, true, true).readout,
    loadView(spec, spec.failure0, 7000, true, true).readout,
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.captions.layers, after: readout + note(spec.note), text, attrs: `data-sim="retryamp"` });
}

/* ------------------------------------------------------ capacity estimate */

export type CapIdx = MqCapSim["i0"];
type CapParams = Pick<MqCapSim, "users" | "eventsPerUser" | "bytes" | "peak" | "partitionMBs" | "days" | "copies" | "perConsumer">;
export const people = (n: number) => (n >= 1e9 ? `${formatNum(n / 1e9, 1)} billion` : `${formatNum(n / 1e6, 1)} million`);
const mb = (x: number) => `${formatNum(x, x >= 10 ? 0 : 1)} MB/s`;
const tb = (x: number) => `${formatNum(x, x >= 100 ? 0 : 1)} TB`;

export function capView(spec: CapParams, i: CapIdx) {
  const x = {
    users: spec.users[i.users],
    eventsPerUser: spec.eventsPerUser[i.eventsPerUser],
    bytes: spec.bytes[i.bytes],
    peak: spec.peak[i.peak],
    partitionMBs: spec.partitionMBs,
    days: spec.days,
    copies: spec.copies,
    perConsumer: spec.perConsumer,
  };
  const c = capacity(x);
  const about = (n: number) => (n >= 1e5 ? `about ${n0(Math.round(n / 1000) * 1000)}` : n0(n));
  const rows: [string, string, string][] = [
    ["Events per day", `${people(x.users)} × ${x.eventsPerUser}`, c.perDay >= 1e9 ? `${formatNum(c.perDay / 1e9, 2)} billion` : `${formatNum(c.perDay / 1e6, 1)} million`],
    ["Average rate", "per day ÷ 86,400 s", `${n0(c.avg)} events/s`],
    ["Peak rate", `average × ${x.peak}`, `${about(c.peak)} events/s`],
    ["Producer bandwidth", `${n0(x.bytes)} bytes × rate`, `${mb(c.avgMBs)} avg, ${mb(c.peakMBs)} peak`],
    ["Partitions by write rate", `peak ÷ ${x.partitionMBs} MB/s, rounded up`, plural(c.partitions, "partition")],
    ["Storage, one copy", `per day × ${n0(x.bytes)} bytes`, `${tb(c.dayTB)}/day`],
    [`${x.days} days, ${x.copies} copies`, `per day × ${x.days} × ${x.copies}`, tb(c.retainedTB)],
    ["Follower replication", `peak × ${x.copies - 1} followers`, mb(c.followerMBs)],
    ["Consumers at peak", `peak ÷ ${n0(x.perConsumer)}/s, rounded up`, plural(c.consumers, "consumer")],
  ];
  return {
    c,
    rows,
    body: rows
      .map(([k, f, v]) => `<div class="dg-mc-row"><span class="dg-mc-k">${esc(k)}</span><span class="dg-mc-f dg-mono">${esc(f)}</span><b class="dg-mc-v dg-mono">${esc(v)}</b></div>`)
      .join(""),
    readout: `At ${about(c.peak)} events/s, a classic group needs at least ${plural(c.consumers, "active consumer")}, and so at least that many usable partitions, even though ${plural(c.partitions, "partition")} carry the writes.`,
  };
}

export function renderMqCap(spec: MqCapSim): string {
  const v = capView(spec, spec.i0);
  const step = (label: string, k: keyof CapIdx, vals: number[], fmt: (n: number) => string) =>
    slider(label, `mc-${k}`, 0, vals.length - 1, 1, spec.i0[k], fmt(vals[spec.i0[k]]), ` data-vals="${vals.join(" ")}"`);
  const controls =
    step("Daily users", "users", spec.users, people) +
    step("Events per user", "eventsPerUser", spec.eventsPerUser, String) +
    step("Bytes per event", "bytes", spec.bytes, (n) => `${n0(n)} B`) +
    step("Peak multiplier", "peak", spec.peak, (n) => `× ${n}`);
  const params: CapParams = {
    users: spec.users,
    eventsPerUser: spec.eventsPerUser,
    bytes: spec.bytes,
    peak: spec.peak,
    partitionMBs: spec.partitionMBs,
    days: spec.days,
    copies: spec.copies,
    perConsumer: spec.perConsumer,
  };
  const canvas =
    `<div class="dg-mc"${data(params)}>` +
    `<p class="dg-mc-head"><span class="dg-eb">Decimal MB and TB · ${spec.partitionMBs} MB/s per partition · ${n0(spec.perConsumer)}/s per consumer</span></p>` +
    `<div class="dg-mc-rows" data-k="mc-body">${v.body}</div></div>`;
  const readout = `<p class="dg-readout" data-k="mc">${esc(v.readout)}</p>`;
  const text = [...v.rows.map(([k, f, val]) => `${k}: ${f} = ${val}`), v.readout];
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.caption, after: readout + note(spec.note), text, attrs: `data-sim="mqcap"` });
}

/* ---------------------------------------------------- event-time windows */

export function windowsView(spec: Pick<WindowsSim, "size" | "clicks" | "focus">, delay: number) {
  const r = tumble(spec.clicks, spec.size, delay);
  const mark = new Map(r.marks.map((m) => [m.id, m.watermark]));
  const order = spec.clicks.slice().sort((a, b) => a.arrival - b.arrival);
  const rows = order
    .map((c) => {
      const inWin = c.event < spec.size;
      const state = !inWin ? "later window" : r.late.includes(c.id) ? "late" : "counted";
      const wm = mark.get(c.id) ?? 0;
      const pub = r.publishedAt === c.arrival;
      return (
        `<div class="${cx("dg-wn-row", c.id === spec.focus && "is-focus", state === "late" && "is-late", !inWin && "is-next")}">` +
        `<b>${esc(c.id)}</b><span class="dg-mono">${clock(c.event)}</span><span class="dg-mono">${clock(c.arrival)}</span>` +
        `<span class="dg-mono">${wm < 0 ? "—" : clock(wm)}</span><span class="dg-wn-st">${pub ? "publishes" : state}</span></div>`
      );
    })
    .join("");
  const f = spec.clicks.find((c) => c.id === spec.focus)!;
  const focusLate = r.late.includes(f.id);
  const win = `${clock(0).slice(0, 5)}–${clock(spec.size).slice(0, 5)}`;
  const readout =
    r.publishedAt === null
      ? `With a ${delay} s delay the watermark never reaches ${clock(spec.size)} in this sample, so the ${win} window stays open and its result waits.`
      : `With a ${delay} s delay the ${win} window publishes at ${clock(r.publishedAt)} with ${plural(r.counted.length, "click")}. ${
          focusLate
            ? `Click ${f.id} (happened ${clock(f.event)}) arrives at ${clock(f.arrival)}, after the window closed, so it is late.`
            : `Click ${f.id} (happened ${clock(f.event)}, arrived ${clock(f.arrival)}) is counted in its window.`
        }`;
  const status: "ontime" | "late" | "pending" = r.publishedAt === null ? "pending" : focusLate ? "late" : "ontime";
  return {
    status,
    body: `<div class="dg-wn-row is-head"><span>Click</span><span>Happened</span><span>Arrives</span><span>Watermark</span><span>Result</span></div>${rows}`,
    readout,
  };
}

export function renderWindows(spec: WindowsSim): string {
  const v = windowsView(spec, spec.delay0);
  const controls = buttonGroup(
    "Watermark delay",
    spec.delays.map((d) => ({ text: `${d} s`, pressed: d === spec.delay0, attrs: `data-delay="${d}"` })),
  );
  const canvas =
    `<div class="dg-wn"${data({ size: spec.size, clicks: spec.clicks, focus: spec.focus, captions: spec.captions })}>` +
    `<p class="dg-wn-head"><span class="dg-eb">Five-minute window 12:00–12:05</span></p>` +
    `<div class="dg-wn-rows" data-k="wn-body">${v.body}</div></div>`;
  const readout = `<p class="dg-readout" data-k="wn">${esc(v.readout)}</p>`;
  const text = spec.delays.map((d) => windowsView(spec, d).readout);
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.captions[v.status], after: readout + note(spec.note), text, attrs: `data-sim="windows"` });
}

/* ------------------------------------------------------ ack and visibility */

const STEPS: Record<AckOrder, [string, string]> = {
  "ack-first": ["Acknowledge the job", "Store the invoice"],
  "commit-first": ["Store the invoice", "Acknowledge the job"],
  idempotent: ["Store the invoice with its job ID", "Acknowledge the job"],
};

export function ackView(order: AckOrder, crash: Crash) {
  const o = ackOutcome(order, crash);
  const [a, b] = STEPS[order];
  const step = (n: number, s: string, done: boolean) => `<div class="${cx("dg-ak-step", done ? "is-done" : "is-skip")}"><span class="dg-eb">Step ${n}</span><b>${esc(s)}</b></div>`;
  const crashMark = crash === "between" ? `<span class="dg-ak-crash">crash</span>` : `<span class="dg-ak-ok" aria-hidden="true">→</span>`;
  const result =
    crash === "none"
      ? "One invoice stored and the job acknowledged."
      : order === "ack-first"
        ? "The broker considers the job done, but no invoice was stored: the job is lost."
        : order === "commit-first"
          ? "The invoice is stored but the acknowledgment never arrived: the broker redelivers and a second worker can store it again."
          : "The broker redelivers, and the sink recognizes the job ID, so the business effect applies once.";
  const chip = o.guarantee === "none needed" ? "No crash" : o.guarantee;
  return {
    body:
      `<div class="dg-ak-flow">${step(1, a, true)}${crashMark}${step(2, b, crash === "none")}</div>` +
      `<p class="dg-ak-st"><span class="${cx("dg-ak-chip", o.invoices === 1 ? "is-ok" : "is-bad")}">${esc(chip)} · ${plural(o.invoices, "invoice")}</span></p>`,
    readout: result,
  };
}

export function visView(timeout: number, job: number, extend: boolean, max: number) {
  const v = visibility(job, timeout, extend);
  const at = (s: number) => pctW((s / max) * 100);
  const lane = (label: string, run: string) =>
    `<div class="dg-ak-lane"><span class="dg-ak-l">${label}</span><span class="dg-ak-track">${run}<span class="dg-ak-to" style="--x:${at(timeout)}"></span></span></div>`;
  const run = (from: number, to: number, cls: string) => `<span class="dg-ak-run ${cls}" style="--x:${at(from)};--w:${at(Math.min(max, to) - from)}"></span>`;
  return {
    v,
    body:
      lane("Worker A", run(0, job, "is-a")) +
      lane("Worker B", v.overlap ? run(timeout, timeout + job, "is-b") : "") +
      `<p class="dg-ak-key"><span class="dg-ak-to-k"></span>visibility timeout at ${timeout} s</p>`,
    readout: v.overlap
      ? `Worker A needs ${job} s, but the message becomes visible again at second ${timeout}, so worker B can receive it while A is still running.`
      : extend
        ? `Worker A extends the visibility timeout while it works (ChangeMessageVisibility), so no one else receives the message during its ${job} s.`
        : `Worker A finishes in ${job} s, inside the ${timeout} s visibility timeout, and deletes the message before anyone else can receive it.`,
  };
}

export function renderAck(spec: AckSim): string {
  const o0 = spec.orders[0];
  const av = ackView(o0.id, "between");
  const vv = visView(spec.timeout0, spec.job0, false, spec.maxJob);
  const controls = views("View", [
    {
      id: "crash",
      label: "Crash",
      controls:
        buttonGroup(
          "Order",
          spec.orders.map((o, i) => ({ text: o.label, pressed: i === 0, attrs: `data-order="${o.id}"` })),
        ) +
        buttonGroup("Crash", [
          { text: "Between the steps", pressed: true, attrs: `data-crash="between"` },
          { text: "No crash", pressed: false, attrs: `data-crash="none"` },
        ]),
    },
    {
      id: "vis",
      label: "SQS visibility",
      controls:
        slider("Job takes", "job", 5, spec.maxJob, 5, spec.job0, `${spec.job0} s`) +
        slider("Visibility timeout", "vt", 10, spec.maxJob, 5, spec.timeout0, `${spec.timeout0} s`) +
        buttonGroup("While working", [
          { text: "Do nothing", pressed: true, attrs: `data-extend="0"` },
          { text: "Extend visibility", pressed: false, attrs: `data-extend="1"` },
        ]),
    },
  ]);
  const canvas =
    `<div class="dg-ak"${data({ orders: spec.orders, maxJob: spec.maxJob, captions: spec.captions })}>` +
    panel("crash", true, `<div data-k="ak-crash">${av.body}</div>`) +
    panel("vis", false, `<p class="dg-ak-head"><span class="dg-eb">Seconds since the receive</span></p><div data-k="ak-vis">${vv.body}</div>`) +
    `</div>`;
  const readout = `<p class="dg-readout" data-k="ak">${esc(av.readout)}</p>`;
  const text = [
    ...spec.orders.map((o) => `${o.label}, crash between the steps: ${ackView(o.id, "between").readout} ${o.caption}`),
    visView(spec.timeout0, spec.job0, false, spec.maxJob).readout,
    visView(spec.timeout0, spec.job0, true, spec.maxJob).readout,
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: o0.caption, after: readout + note(spec.note), text, attrs: `data-sim="ack"` });
}

/* ---------------------------------------------------- partitions and keys */

export function remapView(key: number, from: number, to: number) {
  const a = partitionOf(key, from);
  const b = partitionOf(key, to);
  const row = (n: number, hit: number, label: string) =>
    `<div class="dg-rm-row"><span class="dg-rm-l">${label}</span><span class="dg-rm-cells" style="--n:${n}">${Array.from({ length: n }, (_, i) => `<span class="${cx("dg-rm-c", i === hit && "is-hit")}">${i}</span>`).join("")}</span></div>`;
  const share = moved(from, to);
  return {
    body: row(from, a, `${from} partitions`) + row(to, b, `${to} partitions`),
    readout:
      a === b
        ? `${key} % ${from} = ${a} and ${key} % ${to} = ${b}: this key stays put, but about ${formatNum(share * 100, 0)}% of keys change partition going from ${from} to ${to}.`
        : `${key} % ${from} = ${a} but ${key} % ${to} = ${b}: an older edit can still wait in partition ${a} while a consumer reads the new deletion from partition ${b}. About ${formatNum(share * 100, 0)}% of keys move.`,
  };
}

export function hotView(rate: number, salts: number, maxSalts: number) {
  const each = perSuffix(rate, salts);
  const bars = Array.from({ length: salts }, (_, i) => `<div class="dg-rm-hot"><span class="dg-rm-track"><span class="dg-rm-hbar" style="--h:${pctW((each / rate) * 100)}"></span></span><span class="dg-mono">#${i}</span></div>`).join("");
  return {
    body: `<div class="dg-rm-hots" style="--n:${maxSalts}">${bars}</div><p class="dg-rm-each dg-mono">≈ ${n0(each)}/s per suffix</p>`,
    readout:
      salts === 1
        ? `One key keeps all ${n0(rate)} events/s on one partition, in one order.`
        : `${salts} suffixes split ${n0(rate)} independent events/s into about ${n0(each)}/s each if the split is even. That gives up the key's single order unless the application restores it.`,
  };
}

export function renderRemap(spec: RemapSim): string {
  const rv = remapView(spec.key0, spec.from0, spec.to0);
  const hv = hotView(spec.hotRate, spec.salts0, spec.maxSalts);
  const counts = (k: string, x0: number) => spec.counts.map((n) => ({ text: String(n), pressed: n === x0, attrs: `data-${k}="${n}"` }));
  const controls = views("View", [
    {
      id: "remap",
      label: "Repartition",
      controls:
        slider("Key hash", "key", 0, 99, 1, spec.key0, String(spec.key0)) + buttonGroup("Before", counts("from", spec.from0)) + buttonGroup("After", counts("to", spec.to0)),
    },
    { id: "hot", label: "Hot key", controls: slider("Salt suffixes", "salts", 1, spec.maxSalts, 1, spec.salts0, String(spec.salts0)) },
  ]);
  const canvas =
    `<div class="dg-rm"${data({ hotRate: spec.hotRate, maxSalts: spec.maxSalts, captions: spec.captions })}>` +
    panel("remap", true, `<p class="dg-rm-head"><span class="dg-eb">Partition = hash(key) % partitions</span></p><div data-k="rm-remap">${rv.body}</div>`) +
    panel("hot", false, `<p class="dg-rm-head"><span class="dg-eb">One hot key's ${n0(spec.hotRate)} events/s by suffix</span></p><div data-k="rm-hot">${hv.body}</div>`) +
    `</div>`;
  const readout = `<p class="dg-readout" data-k="rm">${esc(rv.readout)}</p>`;
  const text = [rv.readout, hv.readout, hotView(spec.hotRate, 1, spec.maxSalts).readout];
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.captions.remap, after: readout + note(spec.note), text, attrs: `data-sim="remap"` });
}

/* ------------------------------------------------------------- rebalance */

export function rebalanceView(partitions: number, members: number, protocol: Protocol) {
  const r = rebalance(partitions, members, protocol);
  const gone = new Set(r.before[members - 1]);
  const rows = r.after
    .map((parts, i) => {
      const departed = i === members - 1;
      const cells = parts
        .map((p) => {
          const movedIn = !departed && gone.has(p);
          const cls = cx("dg-rb-c", movedIn && "is-moved", protocol === "eager" && !movedIn && "is-revoked", departed && protocol === "static-dead" && "is-idle");
          return `<span class="${cls}"></span>`;
        })
        .join("");
      const label = departed ? (protocol === "static-return" ? `M${i + 1} back` : `M${i + 1} gone`) : `M${i + 1}`;
      return `<div class="dg-rb-row"><span class="dg-rb-l">${label}</span><span class="dg-rb-cells">${cells}</span><b class="dg-mono">${parts.length}</b></div>`;
    })
    .join("");
  const departedRow = r.after.length < members ? `<div class="dg-rb-row is-gone"><span class="dg-rb-l">M${members} left</span><span class="dg-rb-cells"></span><b class="dg-mono">0</b></div>` : "";
  const sizes = r.after.map((p) => p.length);
  const tally = [...new Set(sizes)]
    .sort((a, b) => a - b)
    .map((n) => `${sizes.filter((x) => x === n).length} × ${n}`)
    .join(" + ");
  const readout =
    protocol === "static-return"
      ? `The member comes back with the same group.instance.id before its session times out: nothing is revoked and it resumes its ${plural(r.before[members - 1].length, "partition")}.`
      : protocol === "static-dead"
        ? `The static member does not return: its ${plural(r.idle, "partition")} stay idle until the session timeout expires, and only then move.`
        : `${protocol === "eager" ? `All ${partitions} partitions are revoked while the group rejoins;` : `Only the departed member's ${r.revoked} partitions are revoked;`} ${r.moved} move and the survivors end with ${tally}.`;
  return {
    stats: { revoked: r.revoked, moved: r.moved, idle: r.idle },
    body:
      `<div class="dg-rb-rows">${rows}${departedRow}</div>` +
      `<p class="dg-rb-stats"><span class="dg-rb-s"><b class="dg-mono">${r.revoked}</b> revoked</span><span class="dg-rb-s"><b class="dg-mono">${r.moved}</b> moved</span><span class="dg-rb-s"><b class="dg-mono">${r.idle}</b> idle</span></p>`,
    readout,
  };
}

export function pollView(records: number, ms: number, limitS: number) {
  const p = pollCheck(records, ms, limitS);
  const max = limitS * 2;
  return {
    p,
    body:
      `<div class="dg-rb-poll"><span class="dg-rb-track"><span class="${cx("dg-rb-bar", p.over && "is-over")}" style="--w:${pctW((p.seconds / max) * 100)}"></span>` +
      `<span class="dg-rb-lim" style="--x:${pctW((limitS / max) * 100)}"></span></span><b class="dg-mono">${formatNum(p.seconds, 1)} s</b></div>` +
      `<p class="dg-rb-key"><span class="dg-rb-lim-k"></span>max.poll.interval.ms, ${limitS / 60} minutes</p>`,
    readout: p.over
      ? `${n0(records)} records × ${formatNum(ms / 1000, 2)} s = ${formatNum(p.seconds, 1)} s, longer than the ${limitS} s poll interval: the member is treated as stalled and the group rebalances.`
      : `${n0(records)} records × ${formatNum(ms / 1000, 2)} s = ${formatNum(p.seconds, 1)} s, inside the ${limitS} s poll interval before overhead.`,
  };
}

export function renderRebalance(spec: RebalanceSim): string {
  const p0 = spec.protocols[0];
  const rv = rebalanceView(spec.partitions, spec.members, p0.id);
  const pv = pollView(spec.poll.records0, spec.poll.ms0, spec.poll.limitS);
  const controls = views("View", [
    {
      id: "proto",
      label: "Member leaves",
      controls: buttonGroup(
        "Protocol",
        spec.protocols.map((p, i) => ({ text: p.label, pressed: i === 0, attrs: `data-proto="${p.id}"` })),
      ),
    },
    {
      id: "poll",
      label: "Poll interval",
      controls:
        slider("Records per poll", "rec", 50, spec.poll.maxRecords, 50, spec.poll.records0, String(spec.poll.records0)) +
        slider("Time per record", "ms", 100, 1000, 50, spec.poll.ms0, `${spec.poll.ms0} ms`),
    },
  ]);
  const canvas =
    `<div class="dg-rb"${data({ partitions: spec.partitions, members: spec.members, protocols: spec.protocols, poll: spec.poll, captions: spec.captions })}>` +
    panel(
      "proto",
      true,
      `<p class="dg-rb-head"><span class="dg-eb">${spec.members} members, ${spec.partitions} partitions; M${spec.members} leaves</span>` +
        `<span class="dg-rb-key"><span class="dg-rb-li"><span class="dg-rb-c"></span>kept</span><span class="dg-rb-li"><span class="dg-rb-c is-moved"></span>moved in</span><span class="dg-rb-li"><span class="dg-rb-c is-revoked"></span>revoked and reassigned</span><span class="dg-rb-li"><span class="dg-rb-c is-idle"></span>idle</span></span></p>` +
        `<div data-k="rb-proto">${rv.body}</div>`,
    ) +
    panel("poll", false, `<p class="dg-rb-head"><span class="dg-eb">Serial handler time for one poll</span></p><div data-k="rb-poll">${pv.body}</div>`) +
    `</div>`;
  const readout = `<p class="dg-readout" data-k="rb">${esc(rv.readout)}</p>`;
  const text = [
    ...spec.protocols.map((p) => `${p.label}: ${rebalanceView(spec.partitions, spec.members, p.id).readout} ${p.caption}`),
    pv.readout,
    pollView(300, spec.poll.ms0, spec.poll.limitS).readout,
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: p0.caption, after: readout + note(spec.note), text, attrs: `data-sim="rebalance"` });
}

/* ------------------------------------------------- Little's Law and queues */

export function littleView(throughput: number, seconds: number) {
  const L = little(throughput, seconds);
  return {
    body: `<p class="dg-qu-eq dg-mono">L = λ × W = ${n0(throughput)}/s × ${formatNum(seconds, 2)} s = <b>${n0(L)}</b></p>`,
    readout: `On average ${plural(L, "message")} ${L === 1 ? "is" : "are"} in the measured system at any time.`,
  };
}

export function waitView(rho: number, mu: number) {
  const w = mm1Wait(rho, mu) * 1000;
  const base = mm1Wait(0.5, mu) * 1000;
  const max = mm1Wait(0.99, mu) * 1000;
  const ms = (x: number) => `${formatNum(x, x < 10 ? 1 : 0)} ms`;
  return {
    body:
      `<div class="dg-qu-meter"><span class="dg-qu-track"><span class="${cx("dg-qu-bar", rho >= 0.9 && "is-hot")}" style="--w:${pctW((Math.log10(1 + w) / Math.log10(1 + max)) * 100)}"></span></span><b class="dg-mono">${ms(w)}</b></div>` +
      `<p class="dg-qu-eq dg-mono">ρ / (μ (1 − ρ)) = ${formatNum(rho, 2)} / (${mu} × ${formatNum(1 - rho, 2)})</p>`,
    readout:
      `At ${formatNum(rho * 100, 0)}% utilization a worker capable of ${mu} messages/s gives a ${ms(w)} mean wait in line` +
      (Math.abs(rho - 0.5) < 0.005 ? "." : rho < 0.5 ? `, less than the ${ms(base)} at 50%.` : `, ${formatNum(w / base, 1)} times the wait at 50%.`),
  };
}

export function drainView(size: number, completion: number, arrival: number) {
  const t = drain(size, completion, arrival);
  return {
    t,
    body: `<p class="dg-qu-eq dg-mono">${n0(size)} ÷ (${n0(completion)} − ${n0(arrival)}) = <b>${t === null ? "never" : `${formatNum(t, 0)} s`}</b></p>`,
    readout:
      t === null
        ? `Arrivals of ${n0(arrival)}/s match or beat the ${n0(completion)}/s completion rate, so the ${n0(size)}-message backlog never drains; a larger queue only postpones the limit.`
        : `Draining at ${n0(completion)}/s while ${n0(arrival)}/s arrive, the backlog shrinks by ${n0(completion - arrival)}/s and catches up in about ${formatNum(t, 0)} s.`,
  };
}

export function renderQueue(spec: QueueSim): string {
  const lv = littleView(spec.little.throughput, spec.little.seconds);
  const wv = waitView(spec.mm1.rho0, spec.mm1.mu);
  const dv = drainView(spec.backlog.size, spec.backlog.completion, spec.backlog.arrival);
  const controls = views("View", [
    {
      id: "little",
      label: "Little's Law",
      controls:
        slider("Throughput λ", "lam", 500, 5000, 250, spec.little.throughput, `${n0(spec.little.throughput)}/s`) +
        slider("Time in system W", "w", 0.05, 1, 0.05, spec.little.seconds, `${spec.little.seconds} s`),
    },
    { id: "wait", label: "Wait vs utilization", controls: slider("Utilization ρ", "rho", 10, 99, 1, spec.mm1.rho0 * 100, `${spec.mm1.rho0 * 100}%`) },
    {
      id: "drain",
      label: "Backlog drain",
      controls:
        slider("Backlog", "bl", 10000, 120000, 10000, spec.backlog.size, n0(spec.backlog.size)) +
        slider("Completions/s", "cp", 1000, 4000, 250, spec.backlog.completion, n0(spec.backlog.completion)) +
        slider("Arrivals/s", "ar", 1000, 4000, 250, spec.backlog.arrival, n0(spec.backlog.arrival)),
    },
  ]);
  const canvas =
    `<div class="dg-qu"${data({ mu: spec.mm1.mu, captions: spec.captions })}>` +
    panel("little", true, `<div data-k="qu-little">${lv.body}</div>`) +
    panel("wait", false, `<p class="dg-qu-head"><span class="dg-eb">${symLabel(`M/M/1 mean wait in line (log scale), μ = ${spec.mm1.mu}/s`)}</span></p><div data-k="qu-wait">${wv.body}</div>`) +
    panel("drain", false, `<div data-k="qu-drain">${dv.body}</div>`) +
    `</div>`;
  const readout = `<p class="dg-readout" data-k="qu">${esc(lv.readout)}</p>`;
  const text = [lv.readout, waitView(0.5, spec.mm1.mu).readout, waitView(0.95, spec.mm1.mu).readout, dv.readout];
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.captions.little, after: readout + note(spec.note), text, attrs: `data-sim="queue"` });
}
