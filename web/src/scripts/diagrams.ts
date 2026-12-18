/**
 * Client wiring for hand-tailored diagram figures (CONTRACT §17).
 *
 * The static markup from src/diagrams/render/* is already the complete default
 * state, so this script only reacts to the controls. It reads everything it
 * needs from data-* attributes and imports no specs: only the shared pure
 * formulas, so the interactive figure computes exactly what the build drew.
 *
 * Idempotent across `astro:page-load` (ClientRouter swaps): a figure is wired
 * once and marked `data-dg-ready`.
 */
import {
  type Topology,
  availFormula,
  composeAvail,
  formatInt,
  formatNum,
  formatPct,
  littlesLaw,
  responseMultiplier,
  type SatGeom,
  satX,
  satY,
  waitingMultiplier,
} from "../diagrams/math";
import { SIMS } from "./dg/index";

type El = HTMLElement | SVGElement;

const qa = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T[] =>
  Array.from(root.querySelectorAll<T>(sel));
const q = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T | null => root.querySelector<T>(sel);

/** Mark one button of a group pressed (or none, when `on` is null). */
function press(group: Element[], on: Element | null): void {
  for (const b of group) b.setAttribute("aria-pressed", String(b === on));
}

function setCaption(fig: HTMLElement, text: string | undefined): void {
  const cap = q(fig, ".dg-cap");
  if (cap && text !== undefined) cap.textContent = text;
}

function lit(el: El, on: boolean): void {
  el.classList.toggle("is-on", on);
  el.classList.toggle("is-off", !on);
}

/* ---------------------------------------------------------------- flow */

/** Light the edges whose `data-e` index is in `on`, swapping each path's marker. */
function lightEdges(fig: HTMLElement, on: Set<string>): void {
  for (const e of qa<SVGElement>(fig, "[data-e]")) {
    const isOn = on.has(e.dataset.e ?? "");
    lit(e, isOn);
    // Wide and narrow SVGs each scope their own marker ids.
    const uid = e.closest("svg")?.getAttribute("data-uid");
    if (e.tagName.toLowerCase() === "path" && uid) e.setAttribute("marker-end", `url(#${uid}-a${isOn ? "-on" : ""})`);
  }
}

function initFlow(fig: HTMLElement): void {
  const buttons = qa<HTMLButtonElement>(fig, "button[data-mode]");
  for (const b of buttons) {
    b.addEventListener("click", () => {
      press(buttons, b);
      const on = new Set((b.dataset.on ?? "").split(" ").filter(Boolean));
      for (const n of qa<SVGGElement>(fig, ".dg-n[data-id]")) lit(n, on.has(n.dataset.id ?? ""));
      lightEdges(fig, new Set((b.dataset.edges ?? "").split(" ").filter(Boolean)));
      setCaption(fig, b.dataset.caption);
      fig.dataset.mode = b.dataset.mode ?? "";
      fig.dispatchEvent(new CustomEvent("dg:mode", { detail: b.dataset.mode }));
    });
  }
}

/* ------------------------------------------------------------ sequence */
const PLAY_MS = 1600;

function initSequence(fig: HTMLElement): void {
  const btn = (k: string) => q<HTMLButtonElement>(fig, `button[data-seq="${k}"]`);
  const prev = btn("prev");
  const next = btn("next");
  const play = btn("play");
  const all = btn("all");
  const count = q<HTMLOutputElement>(fig, 'output[data-k="step"]');
  const total = Number(count?.dataset.total ?? 0);
  const intro = q(fig, ".dg-cap")?.textContent ?? "";
  let cur = -1; // -1 = all steps
  let timer: number | undefined;

  const show = (i: number) => {
    cur = i;
    fig.dataset.step = i < 0 ? "all" : String(i);
    for (const r of qa<HTMLElement>(fig, ".dg-st[data-i]")) {
      const k = Number(r.dataset.i);
      r.classList.toggle("is-past", i >= 0 && k < i);
      r.classList.toggle("is-now", i >= 0 && k === i);
      r.classList.toggle("is-future", i >= 0 && k > i);
    }
    all?.setAttribute("aria-pressed", String(i < 0));
    if (count) count.textContent = i < 0 ? `All ${total} steps` : `Step ${i + 1} of ${total}`;
    if (prev) prev.disabled = i === 0;
    if (next) next.disabled = i === total - 1;
    setCaption(fig, i < 0 ? intro : (q<HTMLElement>(fig, `.dg-st[data-i="${i}"]`)?.dataset.caption ?? ""));
  };
  const stop = () => {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
    play?.setAttribute("aria-pressed", "false");
    if (play) play.textContent = "Play";
  };

  prev?.addEventListener("click", () => {
    stop();
    show(cur < 0 ? total - 1 : Math.max(0, cur - 1));
  });
  next?.addEventListener("click", () => {
    stop();
    show(cur < 0 ? 0 : Math.min(total - 1, cur + 1));
  });
  all?.addEventListener("click", () => {
    stop();
    show(-1);
  });
  play?.addEventListener("click", () => {
    if (timer !== undefined) return stop();
    if (cur < 0 || cur >= total - 1) show(0);
    play.setAttribute("aria-pressed", "true");
    play.textContent = "Pause";
    timer = window.setInterval(() => {
      // Stop when the figure leaves the page (ClientRouter swap) or the last step shows.
      if (!fig.isConnected || cur >= total - 1) return stop();
      show(cur + 1);
    }, PLAY_MS);
  });
}

/* --------------------------------------------------------------- state */
function initState(fig: HTMLElement): void {
  const events = qa<HTMLButtonElement>(fig, "button[data-t]");
  const reset = q<HTMLButtonElement>(fig, "button[data-reset]");
  const start = fig.dataset.state ?? "";
  const go = (state: string, via: string | null, caption: string | undefined) => {
    fig.dataset.state = state;
    for (const n of qa<SVGGElement>(fig, ".dg-n[data-id]")) lit(n, n.dataset.id === state);
    lightEdges(fig, new Set(via === null ? [] : [via]));
    for (const b of events) b.disabled = b.dataset.from !== state;
    setCaption(fig, caption);
  };
  for (const b of events) b.addEventListener("click", () => go(b.dataset.to ?? start, b.dataset.t ?? null, b.dataset.caption));
  reset?.addEventListener("click", () => go(start, null, reset.dataset.caption));
}

/* -------------------------------------------------------------- ladder */
function initLadder(fig: HTMLElement): void {
  const views = qa<HTMLButtonElement>(fig, "button[data-view]");
  const compares = qa<HTMLButtonElement>(fig, "button[data-cmp]");
  let compareCaption = compares.find((b) => b.getAttribute("aria-pressed") === "true")?.dataset.caption;

  for (const b of views) {
    b.addEventListener("click", () => {
      press(views, b);
      fig.dataset.view = b.dataset.view ?? "real";
      setCaption(fig, b.dataset.view === "human" ? b.dataset.caption : compareCaption);
    });
  }
  for (const b of compares) {
    b.addEventListener("click", () => {
      press(compares, b);
      const rows = new Set((b.dataset.rows ?? "").split(" "));
      for (const r of qa<SVGGElement>(fig, ".dg-row[data-i]")) r.classList.toggle("is-on", rows.has(r.dataset.i ?? ""));
      compareCaption = b.dataset.caption;
      setCaption(fig, compareCaption);
    });
  }
}

/* --------------------------------------------------------------- nines */
function initNines(fig: HTMLElement): void {
  const targets = qa<HTMLButtonElement>(fig, "button[data-i]");
  for (const b of targets) {
    b.addEventListener("click", () => {
      press(targets, b);
      for (const k of ["year", "month", "day"] as const) {
        const out = q(fig, `[data-k="${k}"]`);
        if (out) out.textContent = b.dataset[k] ?? "";
      }
      for (const r of qa<SVGGElement>(fig, ".dg-nrow[data-i]")) r.classList.toggle("is-on", r.dataset.i === b.dataset.i);
    });
  }

  const kinds = qa<HTMLButtonElement>(fig, "button[data-kind]:not([data-ex])");
  const examples = qa<HTMLButtonElement>(fig, "button[data-ex]");
  const nIn = q<HTMLInputElement>(fig, 'input[data-k="n"]');
  const aIn = q<HTMLSelectElement>(fig, 'select[data-k="a"]');
  const total = q(fig, '[data-k="total"]');
  const formula = q(fig, '[data-k="formula"]');
  if (!nIn || !aIn || !total || !formula) return;
  let kind = (kinds.find((b) => b.getAttribute("aria-pressed") === "true")?.dataset.kind ?? "series") as Topology;

  const recompute = () => {
    const n = Math.min(9, Math.max(1, Math.round(Number(nIn.value) || 1)));
    const a = Number(aIn.value);
    total.textContent = formatPct(composeAvail(kind, a, n));
    formula.textContent = availFormula(kind, a, n);
  };
  const custom = () => {
    press(examples, null);
    recompute();
    setCaption(fig, kinds.find((b) => b.dataset.kind === kind)?.dataset.caption);
  };

  for (const b of kinds) {
    b.addEventListener("click", () => {
      kind = (b.dataset.kind ?? "series") as Topology;
      press(kinds, b);
      custom();
    });
  }
  nIn.addEventListener("input", custom);
  aIn.addEventListener("change", custom);
  for (const b of examples) {
    b.addEventListener("click", () => {
      kind = (b.dataset.kind ?? "series") as Topology;
      press(kinds, kinds.find((k) => k.dataset.kind === kind) ?? null);
      nIn.value = b.dataset.n ?? "1";
      aIn.value = b.dataset.a ?? aIn.value;
      press(examples, b);
      recompute();
      setCaption(fig, b.dataset.caption);
    });
  }
}

/* ---------------------------------------------------------- saturation */
function initSaturation(fig: HTMLElement): void {
  const range = q<HTMLInputElement>(fig, 'input[data-k="rho"]');
  // Each plot (wide and narrow) carries its own box in data-geom="x0 x1 yTop yBot".
  const plots = qa<SVGSVGElement>(fig, "svg[data-geom]").flatMap((svg) => {
    const [x0, x1, yTop, yBot] = (svg.dataset.geom ?? "").split(" ").map(Number);
    const dot = q<SVGCircleElement>(svg, ".dg-dot");
    const guide = q<SVGLineElement>(svg, ".dg-guide");
    return dot && guide ? [{ g: { x0, x1, yTop, yBot } as SatGeom, dot, guide }] : [];
  });
  if (range && plots.length) {
    const [b0, b1] = (range.dataset.band ?? "0 0").split(" ").map(Number);
    const out = (k: string, v: string) => {
      const el = q(fig, `[data-k="${k}"]`);
      if (el) el.textContent = v;
    };
    const update = () => {
      const pct = Number(range.value);
      const rho = pct / 100;
      for (const { g, dot, guide } of plots) {
        const x = satX(rho, g).toFixed(1);
        const y = satY(responseMultiplier(rho), g).toFixed(1);
        dot.setAttribute("cx", x);
        dot.setAttribute("cy", y);
        guide.setAttribute("x1", x);
        guide.setAttribute("x2", x);
        guide.setAttribute("y1", y);
      }
      out("rho-out", `${pct}%`);
      out("mult", `×${formatNum(responseMultiplier(rho))}`);
      out("wait", `×${formatNum(waitingMultiplier(rho))}`);
      setCaption(fig, rho >= b0 && rho <= b1 ? range.dataset.capBand : range.dataset.capCurve);
    };
    range.addEventListener("input", update);
  }

  const tp = q<HTMLInputElement>(fig, 'input[data-k="tp"]');
  const lat = q<HTMLInputElement>(fig, 'input[data-k="lat"]');
  const inflight = q(fig, '[data-k="inflight"]');
  if (tp && lat && inflight) {
    const updateLittle = () => {
      inflight.textContent = formatInt(littlesLaw(Math.max(0, Number(tp.value) || 0), Math.max(0, Number(lat.value) || 0)));
    };
    tp.addEventListener("input", updateLittle);
    lat.addEventListener("input", updateLittle);
  }
}

const INIT: Record<string, (fig: HTMLElement) => void> = {
  flow: initFlow,
  sequence: initSequence,
  state: initState,
  ladder: initLadder,
  nines: initNines,
  saturation: initSaturation,
};

/* ------------------------------------------------------------ 3D views */
/**
 * The 2D / 3D toggle (spec §3.4): three.js loads only when a reader asks for
 * 3D, the device has WebGL, and Save-Data is off. Otherwise the 2D figure
 * stays, with the reason in the caption's place.
 */
function webgl(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function init3d(fig: HTMLElement): void {
  const buttons = qa<HTMLButtonElement>(fig, "button[data-view3d]");
  const host = q<HTMLElement>(fig, ".dg-3d");
  if (!buttons.length || !host) return;
  let mounted = false;
  for (const b of buttons) {
    b.addEventListener("click", async () => {
      const want = b.dataset.view3d === "3d";
      if (want && !mounted) {
        const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
        if (!webgl() || saveData) {
          b.disabled = true;
          b.title = saveData ? "3D is off while Data Saver is on" : "3D needs WebGL, which this browser does not offer";
          return;
        }
        const kind = host.dataset.family3d;
        const mod = kind === "globe" ? await import("./dg/globe") : kind === "lag" ? await import("./dg/lag3d") : await import("./dg/bars3d");
        mod.mount(fig, host);
        mounted = true;
      }
      press(buttons, b);
      fig.dataset.view = want ? "3d" : "2d";
      host.hidden = !want;
      fig.dispatchEvent(new CustomEvent("dg:view", { detail: want ? "3d" : "2d" }));
    });
  }
}

function initAll(): void {
  for (const fig of qa<HTMLElement>(document, "figure.dg:not([data-dg-ready])")) {
    if (q(fig, "button[data-view3d]")) init3d(fig);
    if (fig.dataset.family === "sim") {
      const load = SIMS[fig.dataset.sim ?? ""];
      if (!load) continue;
      fig.dataset.dgReady = "1";
      void load().then((init) => init(fig));
      continue;
    }
    const init = INIT[fig.dataset.family ?? ""];
    if (!init) continue;
    fig.dataset.dgReady = "1";
    init(fig);
  }
}

document.addEventListener("astro:page-load", initAll);
