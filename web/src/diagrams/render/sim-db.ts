/**
 * Database simulations (topic 4, `databases-sql-nosql-sharding-replication`):
 * quorum overlap, isolation anomalies, write sharding, B+tree depth, page-write
 * amplification, N+1 round trips, replication acknowledgement, feed fan-out and
 * TrueTime commit-wait. Each renders its full default state at build time;
 * scripts/dg/db.ts recomputes it from the same pure math (sim/db.ts).
 *
 * All canvases are HTML (flex rows, bars sized by a CSS custom property), so
 * they reflow on phones without a separate narrow layout. Outputs are
 * `[data-k=…]`; per-figure data the client needs sits in `data-*` or a JSON
 * `data-sim-data` attribute.
 */
import { formatInt, formatNum } from "../math";
import type {
  BtreeSim,
  FanoutSim,
  IsolationSim,
  IsolationVerdict,
  NPlusOneSim,
  PageWriteSim,
  QuorumSim,
  ReplagSim,
  TrueTimeSim,
  WriteShardSim,
} from "../schema";
import { btreeLevels, commitWaitUntil, feedWrites, nPlusOne, pageAmp, quorum, trueTime, writeShard } from "../sim/db";
import { buttonGroup, esc, frame } from "./frame";
import { slider } from "./sim-cache";

const note = (s: string) => `<p class="dg-note">${esc(s)}</p>`;
const data = (x: unknown) => ` data-sim-data="${esc(JSON.stringify(x))}"`;
const pctW = (x: number) => `${Math.max(0, Math.min(100, x)).toFixed(2)}%`;

/** 1,000 · 1 M · 300 M · 1 B, as the prose writes large counts. */
export function compact(n: number): string {
  if (n >= 1e9) return `${formatNum(n / 1e9, 1)} B`;
  if (n >= 1e6) return `${formatNum(n / 1e6, 1)} M`;
  return formatInt(n);
}

/** "A", "A and B", "A, B and C". */
export function list(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/* --------------------------------------------------------------- quorum */

export function quorumView(spec: Pick<QuorumSim, "replicas" | "substitute" | "before" | "after">, w: number, r: number, sloppy: boolean) {
  const n = spec.replicas.length;
  const s = quorum(spec.replicas, spec.substitute, w, r, sloppy);
  const rule = s.rule ? `W + R = ${w + r} > N = ${n}` : `W + R = ${w + r}, not > N = ${n}`;
  const result = s.both.length
    ? `Read ${list(s.read)}: ${list(s.both)} ${s.both.length === 1 ? "holds" : "hold"} ${spec.after}, so the read can expose it with version comparison.`
    : `Read ${list(s.read)}: no replica in the read set holds ${spec.after}, so the read returns ${spec.before}.`;
  return { ...s, ruleText: rule, result };
}

function quorumCaption(spec: QuorumSim, sloppy: boolean, overlap: boolean): string {
  return sloppy ? spec.captions.sloppy : overlap ? spec.captions.overlap : spec.captions.miss;
}

export function renderQuorum(spec: QuorumSim): string {
  const n = spec.replicas.length;
  const v = quorumView(spec, spec.w0, spec.r0, false);
  const nums = (k: string, x0: number) =>
    Array.from({ length: n }, (_, i) => ({ text: String(i + 1), pressed: i + 1 === x0, attrs: `data-${k}="${i + 1}"` }));
  const controls =
    buttonGroup("Write acks W", nums("w", spec.w0)) +
    buttonGroup("Read set R", nums("r", spec.r0)) +
    buttonGroup("Write placement", [
      { text: "Normal replicas", pressed: true, attrs: `data-sloppy="0"` },
      { text: `Sloppy: substitute ${spec.substitute}`, pressed: false, attrs: `data-sloppy="1"` },
    ]);
  const card = (id: string, sub: boolean) => {
    const w = v.write.includes(id);
    const r = v.read.includes(id);
    const cls = ["dg-qr-n", sub ? "is-sub" : "", w ? "is-w" : "", r ? "is-r" : "", w && r ? "is-both" : ""].filter(Boolean).join(" ");
    const val = w ? spec.after : sub ? "—" : spec.before;
    return (
      `<div class="${cls}" data-id="${esc(id)}"><span class="dg-eb">${sub ? "Substitute" : "Replica"} ${esc(id)}</span>` +
      `<b class="dg-qr-v" data-v>${esc(val)}</b>` +
      `<span class="dg-qr-tags"><span class="dg-qr-t t-w">write ack</span><span class="dg-qr-t t-r">read</span></span></div>`
    );
  };
  const canvas =
    `<div class="dg-qr"${data({ replicas: spec.replicas, substitute: spec.substitute, before: spec.before, after: spec.after, captions: spec.captions })}>` +
    `<p class="dg-qr-rule"><span class="dg-eb">Order ${esc(spec.record)}</span> <b class="dg-mono" data-k="rule">${esc(v.ruleText)}</b></p>` +
    `<div class="dg-qr-row">${spec.replicas.map((id) => card(id, false)).join("")}${card(spec.substitute, true)}</div>` +
    `</div>`;
  const readout = `<p class="dg-readout" data-k="qr">${esc(v.result)}</p>`;
  const text = [
    `N = ${n} replicas (${list(spec.replicas)}); the write lands on the first W, the read consults the last R.`,
    ...[1, 2, 3].flatMap((w) => [1, 2, 3].filter((r) => r <= n && w <= n).map((r) => `W = ${w}, R = ${r}: ${quorumView(spec, w, r, false).result}`)),
    `Sloppy write with W = ${spec.w0}, R = ${spec.r0}: ${quorumView(spec, spec.w0, spec.r0, true).result} ${spec.captions.sloppy}`,
  ];
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas,
    caption: quorumCaption(spec, false, v.both.length > 0),
    after: readout + note(spec.note),
    text,
    attrs: `data-sim="quorum"`,
  });
}

/* ------------------------------------------------------------ isolation */

export const VERDICT: Record<IsolationVerdict, string> = { allowed: "Can occur", prevented: "Prevented", depends: "Depends" };

export function renderIsolation(spec: IsolationSim): string {
  const li = Math.max(0, spec.levels.findIndex((l) => l.id === spec.initialLevel));
  const ai = Math.max(0, spec.anomalies.findIndex((a) => a.id === spec.initialAnomaly));
  const lvl = spec.levels[li];
  const an = spec.anomalies[ai];
  const controls = buttonGroup(
    "Isolation level",
    spec.levels.map((l, i) => ({ text: l.label, pressed: i === li, attrs: `data-lvl="${esc(l.id)}" data-caption="${esc(l.caption)}"` })),
  );
  const chips = spec.anomalies
    .map(
      (a, i) =>
        `<button type="button" class="dg-iso-a is-${lvl.verdicts[i]}" data-an="${esc(a.id)}" aria-pressed="${i === ai}">` +
        `<span class="dg-iso-an">${esc(a.label)}</span><span class="dg-iso-vd" data-vd>${esc(VERDICT[lvl.verdicts[i]])}</span></button>`,
    )
    .join("");
  const canvas =
    `<div class="dg-iso"${data({ anomalies: spec.anomalies, levels: spec.levels })}>` +
    `<div class="dg-iso-row" role="group" aria-label="Anomaly">${chips}</div>` +
    `<div class="dg-iso-d">` +
    `<p class="dg-iso-def"><b data-k="an-label">${esc(an.label)}</b>: <span data-k="an-def">${esc(an.definition)}</span></p>` +
    `<ol class="dg-iso-steps" data-k="steps">${an.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` +
    `<p class="dg-iso-cell is-${lvl.verdicts[ai]}" data-k="cellbox"><span class="dg-eb" data-k="lvl-label">${esc(lvl.label)}</span> <b data-k="cell">${esc(lvl.cells[ai])}</b></p>` +
    `</div></div>`;
  const text = [
    ...spec.anomalies.map((a) => `${a.label}: ${a.definition} Example: ${a.steps.join(" ")}`),
    ...spec.levels.map((l) => `${l.label}: ${spec.anomalies.map((a, i) => `${a.label.toLowerCase()} ${l.cells[i]}`).join("; ")}. ${l.caption}`),
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: lvl.caption, after: note(spec.note), text, attrs: `data-sim="isolation"` });
}

/* ------------------------------------------------------- write sharding */

/** The per-key meter's full scale: twice the limit, so the limit line sits mid-way. */
export const wsScale = (limit: number) => limit * 2;

export function writeShardReadout(spec: Pick<WriteShardSim, "rate" | "limit">, keys: number): string {
  const x = writeShard(spec.rate, spec.limit, keys);
  const per = formatNum(x.per, x.per < 10 ? 1 : 0);
  const head = `${formatInt(spec.rate)} / ${keys} = ${per} increments/s per key`;
  if (x.status === "ok") return `${head}, below the assumed ${formatInt(spec.limit)}-unit limit. Reading the total sums all ${keys} counters.`;
  if (x.status === "edge") return `${head}: exactly the ${formatInt(spec.limit)}-unit limit, with no headroom.`;
  return `${head}: over the ${formatInt(spec.limit)}-unit limit. At least ${x.minKeys} keys are needed.`;
}

export function wsKeys(n: number, status: string): string {
  return Array.from({ length: n }, (_, i) => `<span class="dg-ws-k is-${status}" title="#${i}"></span>`).join("");
}

export function renderWriteShard(spec: WriteShardSim): string {
  const x = writeShard(spec.rate, spec.limit, spec.keys0);
  const scale = wsScale(spec.limit);
  const controls = slider("Counter keys", "k", 1, spec.maxKeys, 1, spec.keys0, String(spec.keys0));
  const canvas =
    `<div class="dg-ws"${data({ rate: spec.rate, limit: spec.limit, key: spec.key, captions: spec.captions })}>` +
    `<div class="dg-ws-meter"><span class="dg-eb">Increments/s on each key</span>` +
    `<div class="dg-ws-bar"><span class="dg-ws-fill is-${x.status}" data-k="fill" style="--w:${pctW((x.per / scale) * 100)}"></span>` +
    `<span class="dg-ws-lim" style="--l:${pctW((spec.limit / scale) * 100)}"><span>limit ${formatInt(spec.limit)}</span></span></div>` +
    `<b class="dg-mono" data-k="per">${formatInt(x.per)}</b></div>` +
    `<div class="dg-ws-keys" data-k="keys" aria-hidden="true">${wsKeys(spec.keys0, x.status)}</div>` +
    `<p class="dg-ws-sum"><span class="dg-mono" data-k="range">${esc(`${spec.key}#0 … ${spec.key}#${spec.keys0 - 1}`)}</span> · ` +
    `a total read sums <b data-k="n">${spec.keys0}</b> partial counters</p>` +
    `</div>`;
  const readout = `<p class="dg-readout" data-k="ws">${esc(writeShardReadout(spec, spec.keys0))}</p>`;
  const text = [1, writeShard(spec.rate, spec.limit, 1).minKeys, spec.keys0].map((k) => writeShardReadout(spec, k));
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas,
    caption: spec.captions[x.status],
    after: readout + note(spec.note),
    text,
    attrs: `data-sim="writeshard"`,
  });
}

/* --------------------------------------------------------------- B+tree */

export function btreeRows(levels: number[]): string {
  const max = Math.log10(Math.max(...levels) + 1);
  return levels
    .map((p, i) => {
      const role = i === 0 ? "root" : i === levels.length - 1 ? "leaves" : "internal";
      return (
        `<li class="dg-bt-l is-${role}"><span class="dg-eb">Level ${i + 1} · ${role}</span>` +
        `<span class="dg-bt-bar" style="--w:${pctW(max ? (Math.log10(p + 1) / max) * 100 : 100)}"></span>` +
        `<b class="dg-mono">${compact(p)} ${p === 1 ? "page" : "pages"}</b></li>`
      );
    })
    .join("");
}

export const btreeReadout = (rows: number, fanout: number) => {
  const n = btreeLevels(rows, fanout).length;
  return `${compact(rows)} rows at ${formatInt(fanout)} entries per page: ${n} ${n === 1 ? "level" : "levels"} from root to leaf.`;
};

export function renderBtree(spec: BtreeSim): string {
  const rows = spec.rows[spec.rowsI0];
  const controls =
    slider("Rows", "ri", 0, spec.rows.length - 1, 1, spec.rowsI0, compact(rows), ` data-rows="${spec.rows.join(" ")}"`) +
    buttonGroup(
      "Entries per page",
      spec.fanouts.map((f) => ({ text: formatInt(f), pressed: f === spec.fanout0, attrs: `data-fan="${f}"` })),
    );
  const canvas = `<div class="dg-bt"><ol class="dg-bt-levels" data-k="levels">${btreeRows(btreeLevels(rows, spec.fanout0))}</ol></div>`;
  const readout = `<p class="dg-readout" data-k="bt">${esc(btreeReadout(rows, spec.fanout0))}</p>`;
  const text = spec.fanouts.map((f) => btreeReadout(rows, f));
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.caption, after: readout + note(spec.note), text, attrs: `data-sim="btree"` });
}

/* ---------------------------------------------------------- page writes */

/** "200-byte" · "4 KB" (KB = 1,000 bytes, as the section's ≈ 80× implies). */
export const bytesLabel = (b: number) => (b < 1000 ? `${formatInt(b)}-byte` : `${formatNum(b / 1000, 1)} KB`);
/** The slider's own readout: "200 B" · "4 KB". */
export const bytesShort = (b: number) => (b < 1000 ? `${formatInt(b)} B` : `${formatNum(b / 1000, 1)} KB`);

export const pageFormula = (spec: Pick<PageWriteSim, "pageBytes" | "pageLabel">, bytes: number) => {
  const a = pageAmp(spec.pageBytes, bytes);
  return `${spec.pageLabel} page / ${bytesLabel(bytes)} change ≈ ${formatNum(a, Number.isInteger(a) || a >= 10 ? 0 : 1)}×`;
};

export function renderPageWrite(spec: PageWriteSim): string {
  const p0 = spec.presets[0];
  const controls =
    buttonGroup(
      "Example",
      spec.presets.map((p, i) => ({ text: p.label, pressed: i === 0, attrs: `data-bytes="${p.bytes}" data-caption="${esc(p.caption)}"` })),
    ) + slider("Changed bytes", "b", 50, spec.pageBytes, 50, p0.bytes, bytesShort(p0.bytes), ` data-page="${spec.pageBytes}" data-page-label="${esc(spec.pageLabel)}"`);
  const canvas =
    `<div class="dg-pw"><span class="dg-eb">One ${esc(spec.pageLabel)} page written for the change</span>` +
    `<div class="dg-pw-page"><span class="dg-pw-chg" data-k="chg" style="--w:${pctW((p0.bytes / spec.pageBytes) * 100)}"></span></div>` +
    `<p class="dg-pw-f dg-mono" data-k="formula">${esc(pageFormula(spec, p0.bytes))}</p></div>`;
  const text = ["Approximate page-write amplification = page_size / changed_row_size.", ...spec.presets.map((p) => `${pageFormula(spec, p.bytes)}. ${p.caption}`)];
  return frame(spec, { kind: "simulation", controls, canvas, caption: p0.caption, after: note(spec.note), text, attrs: `data-sim="pagewrite"` });
}

/* ------------------------------------------------------------------ N+1 */

export const msLabel = (n: number) => `${formatNum(n, n < 10 && n % 1 ? 1 : 0)} ms`;

export function nPlusOneLanes(orders: number, rtt: number) {
  const x = nPlusOne(orders, rtt);
  const max = x.perOrder.ms;
  return {
    ...x,
    manyW: 100,
    batchW: (x.batched.ms / max) * 100,
    many: `${formatInt(x.perOrder.calls)} queries · about ${msLabel(x.perOrder.ms)}`,
    batch: `${x.batched.calls} queries · about ${msLabel(x.batched.ms)}`,
    readout: `The ${formatInt(x.perOrder.calls)} calls spend about ${msLabel(x.perOrder.ms)} on round trips. One orders query plus one batched items query spends about ${msLabel(x.batched.ms)}.`,
  };
}

export function renderNPlusOne(spec: NPlusOneSim): string {
  const v = nPlusOneLanes(spec.orders0, spec.rttMs0);
  const controls =
    slider("Orders", "o", 1, spec.maxOrders, 1, spec.orders0, formatInt(spec.orders0)) +
    slider("Round trip", "rtt", 0.5, 10, 0.5, spec.rttMs0, msLabel(spec.rttMs0));
  const lane = (label: string, k: string, w: number, calls: number, tone: string, value: string) =>
    `<div class="dg-n1-lane"><span class="dg-eb">${esc(label)}</span>` +
    `<div class="dg-n1-track"><span class="dg-n1-bar is-${tone}" data-k="${k}-bar" style="--w:${pctW(w)};--n:${calls}"></span></div>` +
    `<b class="dg-mono" data-k="${k}">${esc(value)}</b></div>`;
  const canvas =
    `<div class="dg-n1"><span class="dg-eb">Round-trip time, one segment per query</span>` +
    lane("One call per order", "many", v.manyW, v.perOrder.calls, "bad", v.many) +
    lane("Batch or join", "batch", v.batchW, v.batched.calls, "ok", v.batch) +
    `</div>`;
  const readout = `<p class="dg-readout" data-k="n1">${esc(v.readout)}</p>`;
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.caption, after: readout + note(spec.note), text: [v.readout], attrs: `data-sim="nplusone"` });
}

/* ------------------------------------------------------------- replication */

export function replagLanes(spec: ReplagSim, policyId: string, ev: "read" | "fail"): string {
  const pol = spec.policies.find((p) => p.id === policyId) ?? spec.policies[0];
  return spec.replicas
    .map((id, i) => {
      const has = pol.has.includes(id);
      const leader = i === 0;
      const down = ev === "fail" && leader;
      const read = ev === "read" && id === spec.readFrom;
      const cls = ["dg-rl-lane", leader ? "is-leader" : "", has ? "has" : "behind", down ? "is-down" : "", read ? "is-read" : ""].filter(Boolean).join(" ");
      const tag = down ? "fails" : read ? (has ? `read: has ${spec.position}` : `read returns ${spec.seenOld}`) : "";
      return (
        `<div class="${cls}" data-id="${esc(id)}"><span class="dg-rl-name">${esc(id)}${leader ? " · leader" : ""}</span>` +
        `<span class="dg-rl-track"><span class="dg-rl-dot">${esc(has ? spec.position : spec.prior)}</span></span>` +
        `<span class="dg-rl-tag">${esc(tag)}</span></div>`
      );
    })
    .join("");
}

export function renderReplag(spec: ReplagSim): string {
  const pol = spec.policies.find((p) => p.id === spec.initialPolicy) ?? spec.policies[0];
  const controls =
    buttonGroup(
      "Acknowledgement",
      spec.policies.map((p) => ({ text: p.label, pressed: p.id === pol.id, attrs: `data-pol="${esc(p.id)}"` })),
    ) +
    buttonGroup("Then", [
      { text: `A read uses ${spec.readFrom}`, pressed: true, attrs: `data-ev="read"` },
      { text: `${spec.replicas[0]} fails ${spec.failMs} ms later`, pressed: false, attrs: `data-ev="fail"` },
    ]);
  const canvas =
    `<div class="dg-rl"${data({ replicas: spec.replicas, position: spec.position, prior: spec.prior, seenNew: spec.seenNew, seenOld: spec.seenOld, readFrom: spec.readFrom, policies: spec.policies })}>` +
    `<div class="dg-rl-head"><span class="dg-eb">Log position at the acknowledgement</span><span class="dg-rl-ack">${esc(spec.position)} is the checkout write</span></div>` +
    `<div class="dg-rl-lanes" data-k="lanes">${replagLanes(spec, pol.id, "read")}</div>` +
    `<p class="dg-rl-wait"><span class="dg-eb">Checkout waits for</span> <span data-k="waits">${esc(pol.waits)}</span></p>` +
    `</div>`;
  const readout = `<p class="dg-readout" data-k="rl">${esc(pol.read)}</p>`;
  const text = spec.policies.map((p) => `${p.label}: waits for ${p.waits} If a read uses ${spec.readFrom}: ${p.read} If ${spec.replicas[0]} fails ${spec.failMs} ms later: ${p.fail}`);
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.caption, after: readout + note(spec.note), text, attrs: `data-sim="replag"` });
}

/* ------------------------------------------------------------- fan-out */

export function fanoutView(followers: number[], i: number, mode: "push" | "pull") {
  const f = followers[i];
  const writes = feedWrites(f, mode);
  const max = Math.log10(Math.max(...followers));
  return {
    writes,
    w: max ? (Math.log10(Math.max(1, writes)) / max) * 100 : 0,
    label: `${compact(writes)} ${writes === 1 ? "write" : "writes"}`,
    readout:
      mode === "push"
        ? `With ${compact(f)} followers, one post creates ${compact(writes)} feed writes.`
        : `Stored once: 1 write at post time for ${compact(f)} followers; each feed read merges this account's posts.`,
  };
}

export function renderFanout(spec: FanoutSim): string {
  const m0 = spec.modes[0];
  const v = fanoutView(spec.followers, spec.followersI0, m0.id);
  const controls =
    buttonGroup(
      "Post path",
      spec.modes.map((m, i) => ({ text: m.label, pressed: i === 0, attrs: `data-mode-fo="${m.id}" data-caption="${esc(m.caption)}"` })),
    ) +
    slider("Followers", "fi", 0, spec.followers.length - 1, 1, spec.followersI0, compact(spec.followers[spec.followersI0]), ` data-followers="${spec.followers.join(" ")}"`);
  const canvas =
    `<div class="dg-fo"><span class="dg-eb">Feed writes at post time (log scale)</span>` +
    `<div class="dg-fo-track"><span class="dg-fo-bar is-${m0.id}" data-k="bar" style="--w:${pctW(v.w)}"></span></div>` +
    `<b class="dg-mono" data-k="writes">${esc(v.label)}</b></div>`;
  const readout = `<p class="dg-readout" data-k="fo">${esc(v.readout)}</p>`;
  const text = spec.modes.map((m) => `${m.label}: ${fanoutView(spec.followers, spec.followersI0, m.id).readout} ${m.caption}`);
  return frame(spec, { kind: "simulation", controls, canvas, caption: m0.caption, after: readout + note(spec.note), text, attrs: `data-sim="fanout"` });
}

/* ------------------------------------------------------------ TrueTime */

/** Axis range for the TrueTime strip, in ms. */
export const ttAxis = (spec: Pick<TrueTimeSim, "t0" | "maxT" | "maxEps">) => ({ lo: spec.t0 - spec.maxEps - 5, hi: spec.maxT + spec.maxEps + 5 });

export function trueTimeView(spec: Pick<TrueTimeSim, "t0" | "maxT" | "maxEps">, t: number, eps: number) {
  const s = spec.t0 + eps;
  const x = trueTime(t, eps, s);
  const until = commitWaitUntil(spec.t0, eps, s, 0.5);
  const ax = ttAxis(spec);
  const at = (v: number) => ((v - ax.lo) / (ax.hi - ax.lo)) * 100;
  const n = (v: number) => formatNum(v, v % 1 ? 1 : 0);
  return {
    ...x,
    s,
    until,
    left: at(x.earliest),
    width: at(x.latest) - at(x.earliest),
    sAt: at(s),
    readout: x.safe
      ? `Clock reads ${n(t)} ms: true time lies between ${n(x.earliest)} and ${n(x.latest)} ms, definitely past the ${n(s)} ms timestamp. Acknowledge the commit.`
      : `Clock reads ${n(t)} ms: true time lies between ${n(x.earliest)} and ${n(x.latest)} ms, so it may not be past the ${n(s)} ms timestamp yet. Wait until a reading of ${n(until)} ms.`,
  };
}

export function ttTicks(spec: Pick<TrueTimeSim, "t0" | "maxT" | "maxEps">): string {
  const ax = ttAxis(spec);
  const out: string[] = [];
  for (let v = Math.ceil(ax.lo / 10) * 10; v <= ax.hi; v += 10) out.push(`<span class="dg-tt-tick" style="--x:${pctW(((v - ax.lo) / (ax.hi - ax.lo)) * 100)}">${v}</span>`);
  return out.join("");
}

export function renderTrueTime(spec: TrueTimeSim): string {
  const v = trueTimeView(spec, spec.t0, spec.eps0);
  const controls =
    slider("Clock reading", "t", spec.t0, spec.maxT, 0.5, spec.t0, `${spec.t0} ms`, ` data-t0="${spec.t0}" data-max-t="${spec.maxT}" data-max-eps="${spec.maxEps}"`) +
    slider("Uncertainty ±", "eps", 1, spec.maxEps, 0.5, spec.eps0, `±${spec.eps0} ms`);
  const canvas =
    `<div class="dg-tt"${data({ captions: spec.captions })}><span class="dg-eb">TrueTime interval and commit timestamp (ms)</span>` +
    `<div class="dg-tt-axis">` +
    `<span class="dg-tt-iv${v.safe ? " is-safe" : ""}" data-k="iv" style="--x:${pctW(v.left)};--w:${pctW(v.width)}"></span>` +
    `<span class="dg-tt-s" data-k="s" style="--x:${pctW(v.sAt)}"><span data-k="s-label">commit ${formatNum(v.s, v.s % 1 ? 1 : 0)}</span></span>` +
    `${ttTicks(spec)}</div>` +
    `<p class="dg-tt-st"><span class="dg-tt-chip${v.safe ? " is-safe" : ""}" data-k="chip">${v.safe ? "Acknowledge" : "Wait"}</span></p></div>`;
  const readout = `<p class="dg-readout" data-k="tt">${esc(v.readout)}</p>`;
  const text = [trueTimeView(spec, spec.t0, spec.eps0).readout, trueTimeView(spec, v.until, spec.eps0).readout];
  return frame(spec, {
    kind: "simulation",
    controls,
    canvas,
    caption: v.safe ? spec.captions.safe : spec.captions.wait,
    after: readout + note(spec.note),
    text,
    attrs: `data-sim="truetime"`,
  });
}
