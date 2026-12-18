/**
 * Caching simulations (topic 3, `caching-and-cdn`): hit ratio, eviction,
 * stampede, hot key, HTTP freshness and TTL jitter. Each renders its full
 * default state at build time; scripts/dg/cache.ts recomputes it from the
 * same pure math (sim/cache.ts) when the reader moves a control.
 *
 * Client contract: controls carry their inputs in `data-*` (named per sim
 * below); outputs are `[data-k=…]`; SVG plots carry `data-geom` so the client
 * can redraw both the wide and the narrow canvas.
 */
import { formatInt, formatNum } from "../math";
import type { EvictionSim, FreshnessSim, HitRatioSim, HotKeySim, JitterSim, StampedeSim } from "../schema";
import { average, freshness, hotKey, jitterPeak, missesAfterScan, replay, stampede, stampedeDots } from "../sim/cache";
import { buttonGroup, esc, frame } from "./frame";

const r1 = (n: number) => Math.round(n * 10) / 10;
const note = (s: string) => `<p class="dg-note">${esc(s)}</p>`;

/** Escape text for an uppercase label, keeping lowercase Greek symbols (λ, ρ, μ) lowercase. */
export const symLabel = (s: string) => esc(s).replace(/[α-ω]/g, (c) => `<span class="dg-sym-lc">${c}</span>`);

/** A labelled slider with its live output. */
export function slider(label: string, k: string, min: number, max: number, step: number, value: number, shown: string, extra = ""): string {
  return (
    `<div class="dg-group dg-rangebox"><label class="dg-range"><span class="dg-glabel">${symLabel(label)}</span>` +
    `<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-k="${k}"${extra}></label>` +
    `<output class="dg-mono" data-k="${k}-out">${esc(shown)}</output></div>`
  );
}

/* ------------------------------------------------------------ hit ratio */

export const ms = (n: number) => `${formatNum(n, 2)} ms`;
export const pct = (n: number) => `${formatNum(n * 100, 1)}%`;

/** Formula line and split bar for one (h, L_hit, L_miss). Shared with the client. */
export function hitRatioParts(h: number, hitMs: number, missMs: number) {
  const a = average(h, hitMs, missMs);
  return {
    ...a,
    missShare: a.avg > 0 ? a.missPart / a.avg : 0,
    formula: `${formatNum(h, 3)} × ${formatNum(hitMs, 2)} + ${formatNum(1 - h, 3)} × ${formatNum(missMs, 2)} = ${ms(a.avg)}`,
  };
}

export function renderHitRatio(spec: HitRatioSim): string {
  const p = spec.presets[0];
  const x = hitRatioParts(p.h, p.hitMs, p.missMs);
  const controls =
    buttonGroup(
      "Example",
      spec.presets.map((q, i) => ({
        text: q.label,
        pressed: i === 0,
        attrs: `data-preset="${esc(q.id)}" data-v="${q.h} ${q.hitMs} ${q.missMs}" data-caption="${esc(q.caption)}"`,
      })),
    ) +
    slider("Hit ratio", "h", 50, 100, 0.5, r1(p.h * 100), pct(p.h)) +
    slider("Hit latency", "hit", 0.1, 10, 0.1, p.hitMs, ms(p.hitMs)) +
    slider("Miss latency", "miss", 5, 200, 1, p.missMs, ms(p.missMs));
  const canvas =
    `<div class="dg-hr">` +
    `<p class="dg-hr-f"><span class="dg-eb">Average latency</span><span class="dg-mono" data-k="formula">${esc(x.formula)}</span></p>` +
    `<div class="dg-meter-row"><span class="dg-eb">Where the average comes from</span>` +
    `<div class="dg-meter" data-k="split" style="--ok:${(100 - x.missShare * 100).toFixed(1)}%"><span class="dg-meter-ok"></span><span class="dg-meter-no"></span></div>` +
    `<span class="dg-meter-v">hits <b data-k="hitpart">${ms(x.hitPart)}</b> · misses <b data-k="misspart">${ms(x.missPart)}</b>: ` +
    `<b data-k="missreq">${pct(1 - p.h)}</b> of requests make <b data-k="missshare">${pct(x.missShare)}</b> of the average</span></div>` +
    `</div>`;
  const text = [
    "Average latency = h × L_hit + (1 − h) × L_miss, where h is the hit ratio.",
    ...spec.presets.map((q) => `${q.label}: ${hitRatioParts(q.h, q.hitMs, q.missMs).formula}. ${q.caption}`),
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: p.caption, after: note(spec.note), text, attrs: `data-sim="hitratio"` });
}

/* ------------------------------------------------------------- eviction */

export function evictionStream(spec: EvictionSim["replay"], policy: "lru" | "lfu" | "fifo", upto: number): string {
  const steps = replay(policy, spec);
  return steps
    .map((s, i) => {
      const cls = `dg-ev-a ph-${s.phase}${s.hit ? " is-hit" : " is-miss"}${i === upto - 1 ? " is-now" : ""}${i >= upto ? " is-future" : ""}`;
      return `<li class="${cls}" data-i="${i}">${esc(s.key)}</li>`;
    })
    .join("");
}

export function renderEviction(spec: EvictionSim): string {
  const v0 = spec.victims[0];
  const rows = spec.entries
    .map(
      (e) =>
        `<tr data-id="${esc(e.id)}"${e.id === v0.victim ? ' class="is-victim"' : ""}><th scope="row">${esc(e.id)}</th><td>${esc(e.inserted)}</td><td>${esc(e.lastUsed)}</td><td>${esc(e.uses)}</td></tr>`,
    )
    .join("");
  const controls = buttonGroup(
    "Policy",
    spec.victims.map((v, i) => ({
      text: v.label,
      pressed: i === 0,
      attrs: `data-pol="${v.policy}" data-victim="${esc(v.victim)}" data-caption="${esc(v.caption)}"`,
    })),
  );
  const canvas =
    `<table class="dg-ev-t"><thead><tr><th scope="col">Entry</th><th scope="col">Inserted</th><th scope="col">Last used</th><th scope="col">Requests</th></tr></thead><tbody>${rows}</tbody></table>`;

  const r = spec.replay;
  const steps = replay("lru", r);
  const n = steps.length;
  const last = steps[n - 1];
  const slots = Array.from({ length: r.capacity }, (_, i) => `<span class="dg-ev-slot" data-i="${i}">${esc(last.cache[i] ?? "")}</span>`).join("");
  const panel =
    `<div class="dg-sim-panel" data-panel="replay" data-cap="${r.capacity}" data-hot="${esc(r.hot.join(" "))}" data-rounds="${r.rounds}" data-scan="${r.scan}" data-after="${r.after}">` +
    `<span class="dg-eb">Replay: hot set, one-time scan of ${r.scan} keys, hot set</span>` +
    `<div class="dg-ev-ctl">` +
    buttonGroup("Policy", [
      { text: "LRU", pressed: true, attrs: `data-rpol="lru"` },
      { text: "LFU", pressed: false, attrs: `data-rpol="lfu"` },
      { text: "FIFO", pressed: false, attrs: `data-rpol="fifo"` },
    ]) +
    slider("Step", "t", 1, n, 1, n, `${n} of ${n}`) +
    `</div>` +
    `<div class="dg-ev-slots" aria-label="Cache slots">${slots}</div>` +
    `<ol class="dg-ev-stream" aria-label="Access stream">${evictionStream(r, "lru", n)}</ol>` +
    `<p class="dg-readout">Hot-set misses after the scan: <b data-k="after-miss">${missesAfterScan(steps)}</b> of ${r.hot.length * r.after} hot reads. ` +
    `<span class="dg-ev-key"><span class="dg-ev-a is-hit">hit</span> <span class="dg-ev-a is-miss">miss</span> <span class="dg-ev-a ph-scan is-miss">scan key</span></span></p>` +
    `</div>`;
  const text = [
    ...spec.entries.map((e) => `${e.id}: inserted ${e.inserted}; last used ${e.lastUsed}; requests: ${e.uses}.`),
    ...spec.victims.map((v) => `${v.label} evicts ${v.victim}. ${v.caption}`),
    ...(["lru", "lfu", "fifo"] as const).map(
      (p) => `Replay with ${p.toUpperCase()}: ${missesAfterScan(replay(p, r))} hot-set misses after the scan.`,
    ),
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: v0.caption, after: panel + note(spec.note), text, attrs: `data-sim="eviction"` });
}

/* ------------------------------------------------------------- stampede */

export function stampedeDotsHtml(kinds: ("load" | "wait" | "reuse")[]): string {
  return kinds.map((k) => `<span class="dg-sp-d is-${k}"></span>`).join("");
}

export function stampedeReadout(rate: number, rebuildMs: number, mode: StampedeSim["initial"], processes: number): Record<string, string> {
  const r = stampede(rate, rebuildMs, mode, processes);
  const d = stampedeDots(r);
  return {
    arrivals: formatInt(r.arrivals),
    loads: r.exact ? formatInt(r.loads) : `about ${formatInt(r.loads)}`,
    waiting: formatInt(r.waiting),
    reuse: formatInt(r.reuse),
    per: d.per === 1 ? "1 request" : `${formatInt(d.per)} requests`,
  };
}

export function renderStampede(spec: StampedeSim): string {
  const m0 = spec.modes.find((m) => m.id === spec.initial)!;
  const r = stampede(spec.rate, spec.rebuildMs, spec.initial, spec.processes);
  const o = stampedeReadout(spec.rate, spec.rebuildMs, spec.initial, spec.processes);
  const controls =
    buttonGroup(
      "Protection",
      spec.modes.map((m) => ({ text: m.label, pressed: m.id === spec.initial, attrs: `data-mode="${m.id}" data-caption="${esc(m.caption)}"` })),
    ) +
    slider("Reads per second", "rate", 100, 5000, 100, spec.rate, formatInt(spec.rate), ` data-proc="${spec.processes}"`) +
    slider("Rebuild time", "rb", 50, 1000, 50, spec.rebuildMs, `${spec.rebuildMs} ms`);
  const canvas =
    `<div class="dg-sp" data-mode="${spec.initial}">` +
    `<div class="dg-sp-dots" data-k="dots" aria-hidden="true">${stampedeDotsHtml(stampedeDots(r).kinds)}</div>` +
    `<p class="dg-sp-legend"><span class="dg-sp-li"><span class="dg-sp-d is-load"></span> starts a database load</span> ` +
    `<span class="dg-sp-li"><span class="dg-sp-d is-wait"></span> waits for a load</span> ` +
    `<span class="dg-sp-li"><span class="dg-sp-d is-reuse"></span> served from a copy</span> ` +
    `<span class="dg-sp-li">one dot = <b data-k="per">${o.per}</b></span></p>` +
    `</div>`;
  const readout =
    `<p class="dg-readout"><b data-k="arrivals">${o.arrivals}</b> requests arrive during the rebuild · database loads <b data-k="loads">${o.loads}</b> · ` +
    `waiting <b data-k="waiting">${o.waiting}</b> · served from a copy <b data-k="reuse">${o.reuse}</b></p>`;
  const text = [
    `${formatInt(spec.rate)} reads per second during a ${spec.rebuildMs} ms rebuild: about ${formatInt(r.arrivals)} requests arrive before it finishes.`,
    ...spec.modes.map((m) => {
      const x = stampedeReadout(spec.rate, spec.rebuildMs, m.id, spec.processes);
      return `${m.label}: ${x.loads} database loads, ${x.waiting} waiting, ${x.reuse} served from a copy. ${m.caption}`;
    }),
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: m0.caption, after: readout + note(spec.note), text, attrs: `data-sim="stampede"` });
}

/* -------------------------------------------------------------- hot key */

interface BarGeom {
  w: number;
  h: number;
  x0: number;
  x1: number;
  yTop: number;
  yBot: number;
  narrow: boolean;
}
const HK_WIDE: BarGeom = { w: 690, h: 236, x0: 64, x1: 672, yTop: 24, yBot: 196, narrow: false };
const HK_NARROW: BarGeom = { w: 340, h: 236, x0: 46, x1: 332, yTop: 24, yBot: 196, narrow: true };

export function hotKeyLabels(mode: HotKeySim["modes"][number]["id"], n: number, narrow: boolean): string[] {
  if (mode === "l1") return [narrow ? "Shared" : "Shared cache"];
  if (mode === "owner") return [narrow ? "Node A" : "Node A (owner)"];
  return Array.from({ length: n }, (_, i) => (narrow ? `#${i}` : `hotkey:${i}`));
}

/** Bar boxes for `vals` (reads/s) in a plot: shared with the client. */
export function hotKeyBars(g: Pick<BarGeom, "x0" | "x1" | "yTop" | "yBot">, yMax: number, vals: number[]) {
  const slot = (g.x1 - g.x0) / vals.length;
  const bw = Math.min(72, slot * 0.62);
  return vals.map((v, i) => {
    const hgt = (Math.min(v, yMax) / yMax) * (g.yBot - g.yTop);
    const cx = g.x0 + slot * (i + 0.5);
    return { x: r1(cx - bw / 2), y: r1(g.yBot - Math.max(hgt, 1.5)), w: r1(bw), h: r1(Math.max(hgt, 1.5)), cx: r1(cx) };
  });
}

function hotKeyPlot(spec: HotKeySim, g: BarGeom): string {
  const yMax = spec.keyRate * 1.1;
  const Y = (v: number) => r1(g.yBot - (v / yMax) * (g.yBot - g.yTop));
  const vals = hotKey(spec.keyRate, "owner", 1, spec.servers, spec.l1TtlS);
  const bars = hotKeyBars(g, yMax, vals);
  const labels = hotKeyLabels("owner", 1, g.narrow);
  const ticks = [0, 10000, 20000]
    .map((v) => `<line class="dg-grid" x1="${g.x0}" x2="${g.x1}" y1="${Y(v)}" y2="${Y(v)}"/><text class="dg-tick" x="${g.x0 - 8}" y="${Y(v) + 4}" text-anchor="end">${v ? `${v / 1000}k` : "0"}</text>`)
    .join("");
  const slotsMarkup = Array.from({ length: spec.maxCopies }, (_, i) => {
    const b = bars[i];
    const over = b && vals[i] > spec.nodeCapacity ? " is-over" : "";
    const hidden = b ? "" : ' style="display:none"';
    return (
      `<g class="dg-hk-bar${over}" data-i="${i}"${hidden}>` +
      `<rect x="${b?.x ?? 0}" y="${b?.y ?? g.yBot}" width="${b?.w ?? 0}" height="${b?.h ?? 0}" rx="3"/>` +
      `<text class="dg-hk-v" x="${b?.cx ?? 0}" y="${(b?.y ?? g.yBot) - 6}" text-anchor="middle">${b ? formatInt(vals[i]) : ""}</text>` +
      `<text class="dg-hk-n" x="${b?.cx ?? 0}" y="${g.yBot + 17}" text-anchor="middle">${esc(labels[i] ?? "")}</text>` +
      `</g>`
    );
  }).join("");
  const cy = Y(spec.nodeCapacity);
  return (
    `<svg class="dg-svg ${g.narrow ? "dg-narrow" : "dg-wide"}" viewBox="0 0 ${g.w} ${g.h}" width="${g.w}" height="${g.h}" role="img" aria-label="${esc(spec.title)}" data-geom="${g.x0} ${g.x1} ${g.yTop} ${g.yBot} ${yMax}">` +
    ticks +
    slotsMarkup +
    `<line class="dg-budget" x1="${g.x0}" x2="${g.x1}" y1="${cy}" y2="${cy}"/>` +
    `<text class="dg-budget-l" x="${g.x1}" y="${cy - 6}" text-anchor="end">${g.narrow ? "Node capacity" : "One node's capacity"} ${formatInt(spec.nodeCapacity)}/s</text>` +
    `<text class="dg-eb" x="${g.x0}" y="${g.yTop - 10}">READS PER SECOND</text>` +
    `</svg>`
  );
}

export function hotKeyReadout(spec: Pick<HotKeySim, "keyRate" | "nodeCapacity" | "servers" | "l1TtlS">, mode: HotKeySim["modes"][number]["id"], copies: number): string {
  const vals = hotKey(spec.keyRate, mode, copies, spec.servers, spec.l1TtlS);
  if (mode === "l1")
    return `The shared cache receives about ${formatInt(vals[0])} reads/s: ${spec.servers} servers × one refresh per ${spec.l1TtlS} s.`;
  if (mode === "split") {
    const each = vals[0];
    const short = each - spec.nodeCapacity;
    return `${copies} ${copies === 1 ? "copy" : "copies"}: about ${formatInt(each)} reads/s each${short > 0 ? `, still ${formatInt(short)} over one node's capacity` : ", within one node's capacity"}.`;
  }
  return `One owner serves ${formatInt(spec.keyRate)} reads/s against a capacity of ${formatInt(spec.nodeCapacity)}: ${formatInt(spec.keyRate - spec.nodeCapacity)} short.`;
}

export function renderHotKey(spec: HotKeySim): string {
  const m0 = spec.modes[0];
  const controls =
    buttonGroup(
      "Approach",
      spec.modes.map((m, i) => ({ text: m.label, pressed: i === 0, attrs: `data-mode="${m.id}" data-caption="${esc(m.caption)}"` })),
    ) +
    slider(
      "Copies",
      "copies",
      1,
      spec.maxCopies,
      1,
      spec.copies0,
      String(spec.copies0),
      ` disabled data-rate="${spec.keyRate}" data-capacity="${spec.nodeCapacity}" data-servers="${spec.servers}" data-ttl="${spec.l1TtlS}"`,
    );
  const canvas = hotKeyPlot(spec, HK_WIDE) + hotKeyPlot(spec, HK_NARROW);
  const readout = `<p class="dg-readout" data-k="hk">${esc(hotKeyReadout(spec, "owner", spec.copies0))}</p>`;
  const text = [
    hotKeyReadout(spec, "owner", 1),
    hotKeyReadout(spec, "split", 4),
    hotKeyReadout(spec, "l1", 1),
    ...spec.modes.map((m) => `${m.label}: ${m.caption}`),
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: m0.caption, after: readout + note(spec.note), text, minWidth: HK_WIDE.w, attrs: `data-sim="hotkey"` });
}

/* ------------------------------------------------------------ freshness */

export const FRESH_STATE: Record<"fresh" | "swr" | "stale", string> = {
  fresh: "Fresh: reuse without asking",
  swr: "Stale, inside the grace: serve it and revalidate in the background",
  stale: "Stale: revalidate before reuse",
};

export function renderFreshness(spec: FreshnessSim): string {
  const W = (s: number) => `${((s / spec.maxAge) * 100).toFixed(2)}%`;
  const lanes = spec.lanes
    .map((l) => {
      const st = freshness(spec.age0, l.freshS, 0);
      return (
        `<div class="dg-fr-lane is-${st}" data-lane="${esc(l.id)}" data-fresh="${l.freshS}">` +
        `<span class="dg-fr-l">${esc(l.label)} <span class="dg-mono">${esc(l.directive)}</span></span>` +
        `<div class="dg-fr-track"><span class="dg-fr-fresh" style="width:${W(l.freshS)}"></span>` +
        `<span class="dg-fr-swr" style="left:${W(l.freshS)};width:${W(Math.min(spec.swrS, spec.maxAge - l.freshS))}"></span>` +
        `<span class="dg-fr-age" style="left:${W(spec.age0)}"></span></div>` +
        `<span class="dg-fr-state" data-k="st-${esc(l.id)}">${esc(FRESH_STATE[st])}</span>` +
        `</div>`
      );
    })
    .join("");
  const controls =
    slider("Age", "age", 0, spec.maxAge, 5, spec.age0, `${spec.age0} s`, ` data-max="${spec.maxAge}" data-swr-s="${spec.swrS}"`) +
    buttonGroup("stale-while-revalidate", [
      { text: "Off", pressed: true, attrs: `data-swr="0"` },
      { text: `On (${spec.swrS} s)`, pressed: false, attrs: `data-swr="1"` },
    ]);
  const canvas =
    `<div class="dg-fr" data-swr="0" data-c-fresh="${esc(spec.captions.fresh)}" data-c-stale="${esc(spec.captions.stale)}" data-c-swr="${esc(spec.captions.swr)}">` +
    `<p class="dg-fr-h dg-mono">${esc(spec.header)}</p>${lanes}` +
    `<p class="dg-fr-axis"><span>0 s</span><span>${spec.maxAge} s</span></p></div>`;
  const first = spec.lanes[0];
  const caption = freshness(spec.age0, first.freshS, 0) === "fresh" ? spec.captions.fresh : spec.captions.stale;
  const text = [
    spec.header,
    ...spec.lanes.map((l) => `${l.label} (${l.directive}): fresh for ${l.freshS} s of age, then stale.`),
    `With stale-while-revalidate=${spec.swrS}, a stale copy can be served for ${spec.swrS} s more while it revalidates.`,
    spec.captions.fresh,
    spec.captions.stale,
    spec.captions.swr,
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption, after: note(spec.note), text, attrs: `data-sim="freshness"` });
}

/* --------------------------------------------------------------- jitter */

const JT_WIDE: BarGeom = { w: 690, h: 220, x0: 64, x1: 672, yTop: 22, yBot: 184, narrow: false };
const JT_NARROW: BarGeom = { w: 340, h: 220, x0: 46, x1: 332, yTop: 22, yBot: 184, narrow: true };
/** Log scale for expiries per second: 1,000 at the floor. */
const JT_FLOOR = 1000;

/** Expiries in each one-second bucket from `from` to `to` (inclusive) for a given jitter. */
export function jitterBuckets(keys: number, maxTtl: number, jitter: number, from: number, to: number): number[] {
  const j = Math.max(0, Math.round(jitter));
  const per = jitterPeak(keys, j);
  return Array.from({ length: to - from + 1 }, (_, i) => {
    const s = from + i;
    if (j === 0) return s === maxTtl ? keys : 0;
    return s >= maxTtl - j && s < maxTtl ? per : 0;
  });
}

export const jitterY = (v: number, keys: number, yTop: number, yBot: number): number => {
  if (v <= 0) return yBot;
  const t = (Math.log10(Math.max(v, JT_FLOOR)) - Math.log10(JT_FLOOR)) / (Math.log10(keys) - Math.log10(JT_FLOOR));
  return yBot - Math.max(0.02, t) * (yBot - yTop);
};

function jitterPlot(spec: JitterSim, g: BarGeom): string {
  const from = spec.maxTtlS - spec.maxJitter - 2;
  const to = spec.maxTtlS + 1;
  const vals = jitterBuckets(spec.keys, spec.maxTtlS, spec.jitter0, from, to);
  const slot = (g.x1 - g.x0) / vals.length;
  const bars = vals
    .map((v, i) => {
      const y = r1(jitterY(v, spec.keys, g.yTop, g.yBot));
      return `<rect class="dg-jt-b" data-s="${from + i}" x="${r1(g.x0 + i * slot + 1)}" y="${y}" width="${r1(slot - 2)}" height="${r1(g.yBot - y)}" rx="1.5"/>`;
    })
    .join("");
  const X = (s: number) => r1(g.x0 + (s - from + 0.5) * slot);
  const ticks = [30, 40, 50, 60]
    .filter((s) => s >= from && s <= to)
    .map((s) => `<text class="dg-tick" x="${X(s)}" y="${g.yBot + 18}" text-anchor="middle">${s} s</text>`)
    .join("");
  const yt = [1e3, 1e4, 1e5, 1e6]
    .filter((v) => v <= spec.keys)
    .map((v) => {
      const y = r1(jitterY(v, spec.keys, g.yTop, g.yBot));
      return `<line class="dg-grid" x1="${g.x0}" x2="${g.x1}" y1="${y}" y2="${y}"/><text class="dg-tick" x="${g.x0 - 8}" y="${y + 4}" text-anchor="end">${v >= 1e6 ? `${v / 1e6}M` : `${v / 1e3}k`}</text>`;
    })
    .join("");
  const lx = r1(g.x0 + (spec.maxTtlS - from + 1) * slot);
  return (
    `<svg class="dg-svg ${g.narrow ? "dg-narrow" : "dg-wide"}" viewBox="0 0 ${g.w} ${g.h}" width="${g.w}" height="${g.h}" role="img" aria-label="${esc(spec.title)}" data-geom="${g.yTop} ${g.yBot} ${spec.keys}">` +
    yt +
    bars +
    `<line class="dg-budget" x1="${lx}" x2="${lx}" y1="${g.yTop - 6}" y2="${g.yBot}"/>` +
    `<text class="dg-budget-l" x="${lx - 4}" y="${g.yTop - 8}" text-anchor="end">TTL limit ${spec.maxTtlS} s</text>` +
    `<text class="dg-eb" x="${g.x0}" y="${g.yTop - 8}">${g.narrow ? "EXPIRIES / S (LOG)" : "EXPIRIES PER SECOND (LOG SCALE)"}</text>` +
    ticks +
    `</svg>`
  );
}

export function jitterReadout(keys: number, jitter: number): string {
  const j = Math.round(jitter);
  return j === 0
    ? `All ${formatInt(keys)} keys expire in the same second.`
    : `About ${formatInt(jitterPeak(keys, j))} keys expire per second, spread over ${j} s.`;
}

export function renderJitter(spec: JitterSim): string {
  const controls = slider("Jitter", "j", 0, spec.maxJitter, 1, spec.jitter0, `${spec.jitter0} s`, ` data-keys="${spec.keys}" data-ttl="${spec.maxTtlS}"`);
  const canvas = jitterPlot(spec, JT_WIDE) + jitterPlot(spec, JT_NARROW);
  const readout = `<p class="dg-readout" data-k="jt">${esc(jitterReadout(spec.keys, spec.jitter0))}</p>`;
  const text = [
    `${formatInt(spec.keys)} keys written together with the same ${spec.maxTtlS} s TTL all expire together.`,
    `With each TTL chosen at random between ${spec.maxTtlS - spec.maxJitter} s and ${spec.maxTtlS} s, about ${formatInt(jitterPeak(spec.keys, spec.maxJitter))} expire per second.`,
    spec.caption,
  ];
  return frame(spec, { kind: "simulation", controls, canvas, caption: spec.caption, after: readout + note(spec.note), text, minWidth: JT_WIDE.w, attrs: `data-sim="jitter"` });
}
