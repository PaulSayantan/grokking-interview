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
function initFlow(fig: HTMLElement): void {
  const buttons = qa<HTMLButtonElement>(fig, "button[data-mode]");
  for (const b of buttons) {
    b.addEventListener("click", () => {
      press(buttons, b);
      const on = new Set((b.dataset.on ?? "").split(" ").filter(Boolean));
      for (const n of qa<SVGGElement>(fig, ".dg-n[data-id]")) lit(n, on.has(n.dataset.id ?? ""));
      for (const e of qa<SVGElement>(fig, "[data-from][data-to]")) {
        const isOn = on.has(e.dataset.from ?? "") && on.has(e.dataset.to ?? "");
        lit(e, isOn);
        // Wide and narrow SVGs each scope their own marker ids.
        const uid = e.closest("svg")?.getAttribute("data-uid");
        if (e.tagName.toLowerCase() === "path" && uid) e.setAttribute("marker-end", `url(#${uid}-a${isOn ? "-on" : ""})`);
      }
      setCaption(fig, b.dataset.caption);
    });
  }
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
  ladder: initLadder,
  nines: initNines,
  saturation: initSaturation,
};

function initAll(): void {
  for (const fig of qa<HTMLElement>(document, "figure.dg:not([data-dg-ready])")) {
    const init = INIT[fig.dataset.family ?? ""];
    if (!init) continue;
    fig.dataset.dgReady = "1";
    init(fig);
  }
}

document.addEventListener("astro:page-load", initAll);
