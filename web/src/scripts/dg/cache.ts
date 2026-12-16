/**
 * Caching simulations (topic 3): hit ratio, eviction, stampede, hot key, HTTP
 * freshness and TTL jitter. Each init reads its inputs from the build markup
 * (render/sim-cache.ts) and recomputes with the same pure math.
 */
import {
  FRESH_STATE,
  evictionStream,
  hitRatioParts,
  hotKeyBars,
  hotKeyLabels,
  hotKeyReadout,
  jitterBuckets,
  jitterReadout,
  jitterY,
  ms,
  pct,
  stampedeDotsHtml,
  stampedeReadout,
} from "../../diagrams/render/sim-cache";
import type { StampedeMode } from "../../diagrams/schema";
import { freshness, hotKey, missesAfterScan, replay, stampede, stampedeDots, type Policy } from "../../diagrams/sim/cache";
import { formatInt } from "../../diagrams/math";
import { nums, out, press, q, qa, setCaption } from "./util";

const input = (root: ParentNode, k: string) => q<HTMLInputElement>(root, `input[data-k="${k}"]`);
const num = (root: ParentNode, k: string) => Number(input(root, k)?.value) || 0;

export function initHitRatio(fig: HTMLElement): void {
  const presets = qa<HTMLButtonElement>(fig, "button[data-preset]");
  const update = () => {
    const h = num(fig, "h") / 100;
    const hit = num(fig, "hit");
    const miss = Math.max(hit, num(fig, "miss"));
    const x = hitRatioParts(h, hit, miss);
    out(fig, "h-out", pct(h));
    out(fig, "hit-out", ms(hit));
    out(fig, "miss-out", ms(miss));
    out(fig, "formula", x.formula);
    out(fig, "hitpart", ms(x.hitPart));
    out(fig, "misspart", ms(x.missPart));
    out(fig, "missreq", pct(1 - h));
    out(fig, "missshare", pct(x.missShare));
    q<HTMLElement>(fig, '[data-k="split"]')?.style.setProperty("--ok", `${(100 - x.missShare * 100).toFixed(1)}%`);
  };
  for (const b of presets) {
    b.addEventListener("click", () => {
      const [h, hit, miss] = nums(b.dataset.v);
      const set = (k: string, v: number) => {
        const el = input(fig, k);
        if (el) el.value = String(v);
      };
      set("h", Math.round(h * 1000) / 10);
      set("hit", hit);
      set("miss", miss);
      press(presets, b);
      setCaption(fig, b.dataset.caption);
      update();
    });
  }
  for (const k of ["h", "hit", "miss"]) input(fig, k)?.addEventListener("input", () => (press(presets, null), update()));
}

export function initEviction(fig: HTMLElement): void {
  const pols = qa<HTMLButtonElement>(fig, "button[data-pol]");
  for (const b of pols) {
    b.addEventListener("click", () => {
      press(pols, b);
      for (const tr of qa<HTMLTableRowElement>(fig, ".dg-ev-t tbody tr")) tr.classList.toggle("is-victim", tr.dataset.id === b.dataset.victim);
      setCaption(fig, b.dataset.caption);
    });
  }
  const panel = q<HTMLElement>(fig, '[data-panel="replay"]');
  if (!panel) return;
  const r = {
    capacity: Number(panel.dataset.cap),
    hot: (panel.dataset.hot ?? "").split(" ").filter(Boolean),
    rounds: Number(panel.dataset.rounds),
    scan: Number(panel.dataset.scan),
    after: Number(panel.dataset.after),
  };
  const rpols = qa<HTMLButtonElement>(panel, "button[data-rpol]");
  const range = input(panel, "t");
  let pol: Policy = "lru";
  const update = () => {
    const steps = replay(pol, r);
    const t = Math.min(steps.length, Math.max(1, Number(range?.value) || steps.length));
    const stream = q(panel, ".dg-ev-stream");
    if (stream) stream.innerHTML = evictionStream(r, pol, t);
    const cache = steps[t - 1].cache;
    for (const s of qa<HTMLElement>(panel, ".dg-ev-slot")) s.textContent = cache[Number(s.dataset.i)] ?? "";
    out(panel, "t-out", `${t} of ${steps.length}`);
    out(panel, "after-miss", String(missesAfterScan(steps)));
  };
  for (const b of rpols) {
    b.addEventListener("click", () => {
      pol = (b.dataset.rpol ?? "lru") as Policy;
      press(rpols, b);
      update();
    });
  }
  range?.addEventListener("input", update);
}

export function initStampede(fig: HTMLElement): void {
  const modes = qa<HTMLButtonElement>(fig, "button[data-mode]");
  const proc = Number(input(fig, "rate")?.dataset.proc) || 1;
  let mode = (modes.find((b) => b.getAttribute("aria-pressed") === "true")?.dataset.mode ?? "none") as StampedeMode;
  const update = () => {
    const rate = num(fig, "rate");
    const rb = num(fig, "rb");
    const o = stampedeReadout(rate, rb, mode, proc);
    for (const k of ["arrivals", "loads", "waiting", "reuse", "per"] as const) out(fig, k, o[k]);
    out(fig, "rate-out", formatInt(rate));
    out(fig, "rb-out", `${rb} ms`);
    const dots = q(fig, '[data-k="dots"]');
    if (dots) dots.innerHTML = stampedeDotsHtml(stampedeDots(stampede(rate, rb, mode, proc)).kinds);
    const st = q<HTMLElement>(fig, ".dg-sp");
    if (st) st.dataset.mode = mode;
  };
  for (const b of modes) {
    b.addEventListener("click", () => {
      mode = (b.dataset.mode ?? "none") as StampedeMode;
      press(modes, b);
      setCaption(fig, b.dataset.caption);
      update();
    });
  }
  for (const k of ["rate", "rb"]) input(fig, k)?.addEventListener("input", update);
}

export function initHotKey(fig: HTMLElement): void {
  const modes = qa<HTMLButtonElement>(fig, "button[data-mode]");
  const range = input(fig, "copies");
  if (!range) return;
  const spec = {
    keyRate: Number(range.dataset.rate),
    nodeCapacity: Number(range.dataset.capacity),
    servers: Number(range.dataset.servers),
    l1TtlS: Number(range.dataset.ttl),
  };
  let mode: "owner" | "split" | "l1" = "owner";
  const update = () => {
    const copies = Number(range.value) || 1;
    out(fig, "copies-out", String(copies));
    const vals = hotKey(spec.keyRate, mode, copies, spec.servers, spec.l1TtlS);
    for (const svg of qa<SVGSVGElement>(fig, "svg[data-geom]")) {
      const [x0, x1, yTop, yBot, yMax] = nums(svg.dataset.geom);
      const bars = hotKeyBars({ x0, x1, yTop, yBot }, yMax, vals);
      const labels = hotKeyLabels(mode, vals.length, svg.classList.contains("dg-narrow"));
      for (const g of qa<SVGGElement>(svg, ".dg-hk-bar")) {
        const i = Number(g.dataset.i);
        const b = bars[i];
        g.style.display = b ? "" : "none";
        if (!b) continue;
        g.classList.toggle("is-over", vals[i] > spec.nodeCapacity);
        const rect = q<SVGRectElement>(g, "rect");
        rect?.setAttribute("x", String(b.x));
        rect?.setAttribute("y", String(b.y));
        rect?.setAttribute("width", String(b.w));
        rect?.setAttribute("height", String(b.h));
        const v = q<SVGTextElement>(g, ".dg-hk-v");
        const n = q<SVGTextElement>(g, ".dg-hk-n");
        v?.setAttribute("x", String(b.cx));
        v?.setAttribute("y", String(b.y - 6));
        n?.setAttribute("x", String(b.cx));
        if (v) v.textContent = formatInt(vals[i]);
        if (n) n.textContent = labels[i] ?? "";
      }
    }
    out(fig, "hk", hotKeyReadout(spec, mode, copies));
  };
  for (const b of modes) {
    b.addEventListener("click", () => {
      mode = (b.dataset.mode ?? "owner") as typeof mode;
      press(modes, b);
      range.disabled = mode !== "split";
      setCaption(fig, b.dataset.caption);
      update();
    });
  }
  range.addEventListener("input", update);
}

export function initFreshness(fig: HTMLElement): void {
  const range = input(fig, "age");
  const box = q<HTMLElement>(fig, ".dg-fr");
  if (!range || !box) return;
  const max = Number(range.dataset.max);
  const swrS = Number(range.dataset.swrS);
  const swrButtons = qa<HTMLButtonElement>(fig, "button[data-swr]");
  let swr = false;
  const update = () => {
    const age = Number(range.value);
    out(fig, "age-out", `${age} s`);
    const states: string[] = [];
    for (const lane of qa<HTMLElement>(box, ".dg-fr-lane")) {
      const st = freshness(age, Number(lane.dataset.fresh), swr ? swrS : 0);
      states.push(st);
      lane.classList.remove("is-fresh", "is-swr", "is-stale");
      lane.classList.add(`is-${st}`);
      q<HTMLElement>(lane, ".dg-fr-age")?.style.setProperty("left", `${((age / max) * 100).toFixed(2)}%`);
      out(lane, `st-${lane.dataset.lane}`, FRESH_STATE[st]);
    }
    box.dataset.swr = swr ? "1" : "0";
    const cap = states.includes("swr") ? box.dataset.cSwr : states[0] === "fresh" ? box.dataset.cFresh : box.dataset.cStale;
    setCaption(fig, cap);
  };
  for (const b of swrButtons) {
    b.addEventListener("click", () => {
      swr = b.dataset.swr === "1";
      press(swrButtons, b);
      update();
    });
  }
  range.addEventListener("input", update);
}

export function initJitter(fig: HTMLElement): void {
  const range = input(fig, "j");
  if (!range) return;
  const keys = Number(range.dataset.keys);
  const ttl = Number(range.dataset.ttl);
  const update = () => {
    const j = Number(range.value);
    out(fig, "j-out", `${j} s`);
    out(fig, "jt", jitterReadout(keys, j));
    for (const svg of qa<SVGSVGElement>(fig, "svg[data-geom]")) {
      const [yTop, yBot] = nums(svg.dataset.geom);
      const rects = qa<SVGRectElement>(svg, ".dg-jt-b");
      if (!rects.length) continue;
      const from = Number(rects[0].dataset.s);
      const vals = jitterBuckets(keys, ttl, j, from, from + rects.length - 1);
      rects.forEach((r, i) => {
        const y = jitterY(vals[i], keys, yTop, yBot);
        r.setAttribute("y", y.toFixed(1));
        r.setAttribute("height", (yBot - y).toFixed(1));
      });
    }
  };
  range.addEventListener("input", update);
}
