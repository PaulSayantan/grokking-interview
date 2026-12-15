/**
 * reader-panel.ts — the Aa Reader panel's controller (plan 2026-12-15 Phase 2,
 * Task B1; spec §7). BaseLayout loads it on every page; the markup is the static
 * `ReaderPanel.astro` (no hydration), mounted once per page by BaseLayout.
 *
 * PURE HELPERS (named exports, unit-tested in src/lib/reader-panel.test.ts):
 * `widthNote`, `presetFor`, `fillPercent`, `sizeLabel`, `estimateCpl`, plus the
 * `WIDTH_PRESETS` / `SIZE_LABELS` / `LEADING_OFFSET` tables the markup and the
 * palette actions (tools.ts) share.
 *
 * THE CONTROLLER (runs only where there is a `document`):
 *  - reflects `readReader()` into the form when the panel opens, on every
 *    `reader:change` (writeReader's event), on a `storage` write of `ip:reader:v1`
 *    from another tab, and when the OS colour scheme flips while the theme is
 *    System (which it also re-applies to <html>: spec D12);
 *  - turns every form `change` into one `writeReader(...)` (which persists,
 *    re-applies the <html> attributes and dispatches `reader:change`); the width
 *    slider's `input` only moves `--reader-cpl` on <html> live (no store write),
 *    and its `change` writes it;
 *  - shows the width readout "N chars · W px": W is the page's reading column
 *    (`#main .prose`) when there is one, else the computed `--measure` (a hidden
 *    probe in the panel), and N is `estimateCpl(W, pack cw, prose px)`, a cheap
 *    estimate (no per-character walk);
 *  - links every font pack's stylesheet the first time the panel opens, so each
 *    tile previews its real faces (a one-off cost, only for readers who open it;
 *    the pre-paint script carries the links across ClientRouter swaps);
 *  - opens on the header Aa button (a toggle) and on the `reader:open` document
 *    event (the ⌘K action and the rail/drawer item dispatch it); closes on ×,
 *    Escape (both return focus to the Aa button), the scrim (below 640px only;
 *    focus stays put) and `astro:before-preparation`. While open it sets
 *    `html[data-reader-open]`, which BaseLayout's dock CSS reads at >=1100px.
 *
 * KEYS: Escape only (closing a non-modal panel; not a character key, WCAG
 * 2.1.4), and only when no modal <dialog> is open to take it. Everything else is
 * native radios, checkboxes, a range and buttons.
 *
 * Document/window listeners bind once per window (`__ipReaderPanel`); the panel,
 * the button and the scrim bind once per element (`dataset.bound`) on
 * `astro:page-load`, so ClientRouter swaps never stack anything.
 */
import {
  CPL_MAX,
  CPL_MIN,
  READER_CHANGE_EVENT,
  READER_DEFAULTS,
  READER_KEY,
  applyToRoot,
  readReader,
  resolveTheme,
  systemPrefersLight,
  writeReader,
  type ReaderLeading,
  type ReaderPrefs,
  type ReaderSize,
} from "@lib/reader";
import { PACK_IDS, packStylesheetHref } from "@lib/reader-pack-ids";

// --- pure helpers -------------------------------------------------------------------

/** Reading-width presets (spec D7), in display order. */
export const WIDTH_PRESETS = Object.freeze([
  { id: "narrow", label: "Narrow", cpl: 60 },
  { id: "standard", label: "Standard", cpl: 77 },
  { id: "wide", label: "Wide", cpl: 95 },
  { id: "widest", label: "Widest", cpl: 130 },
] as const);
export type WidthPresetId = (typeof WIDTH_PRESETS)[number]["id"];

export const SIZE_LABELS: Readonly<Record<ReaderSize, string>> = Object.freeze({
  s: "Small",
  m: "Medium",
  l: "Large",
  xl: "X-large",
});

/** Spec D5: the 16 / 18 / 20 / 22px equivalents; a pack's M is its own `px`. */
const SIZE_EQUIV: Readonly<Record<ReaderSize, number>> = { s: 16, m: 18, l: 20, xl: 22 };

/** Spec D6: Tight / Normal / Loose = the pack's leading -0.14 / +-0 / +0.20. */
export const LEADING_OFFSET: Readonly<Record<ReaderLeading, number>> = Object.freeze({
  tight: -0.14,
  normal: 0,
  loose: 0.2,
});

export type WidthNote = "limited" | "long" | "short";

/**
 * Which note the width control shows: "limited" when the reading column holds
 * more than 3 characters fewer than asked (the window is too narrow), else the
 * comfort notes above 95 ("long") and below 55 ("short"), else none.
 */
export function widthNote(target: number, got: number): WidthNote | null {
  if (got < target - 3) return "limited";
  if (target > 95) return "long";
  if (target < 55) return "short";
  return null;
}

/** The preset a width is exactly, or null. */
export function presetFor(cpl: number): WidthPresetId | null {
  return WIDTH_PRESETS.find((p) => p.cpl === cpl)?.id ?? null;
}

/** The slider track's filled share, 0..100, for a width in CPL_MIN..CPL_MAX. */
export function fillPercent(cpl: number): number {
  const pct = ((cpl - CPL_MIN) / (CPL_MAX - CPL_MIN)) * 100;
  return Math.min(100, Math.max(0, pct));
}

/** "Medium · 18.5px": the size's name and the pack's body px at it (0.1px). */
export function sizeLabel(size: ReaderSize, packPx: number): string {
  const px = Math.round(((packPx * SIZE_EQUIV[size]) / 18) * 10) / 10;
  return `${SIZE_LABELS[size]} · ${px}px`;
}

/**
 * Characters per line a column of `widthPx` holds, from the pack's measured
 * em-width per character (`cw`) at a `prosePx` body. 0 for a degenerate input.
 */
export function estimateCpl(widthPx: number, cw: number, prosePx: number): number {
  const per = cw * prosePx;
  if (!(widthPx > 0) || !(per > 0)) return 0;
  return Math.round(widthPx / per);
}

// --- the controller -----------------------------------------------------------------

interface PanelWindow extends Window {
  __ipReaderPanel?: boolean;
}

type Patch = Parameters<typeof writeReader>[0];

/** The bottom-sheet breakpoint: below it the panel is a sheet over a scrim. */
const SHEET = "(max-width: 639px)";
const RADIO_NAMES = ["font", "size", "lh", "theme", "accent", "corners"] as const;

const NOTE_LONG =
  "Very long lines are harder to track back to the start of the next line; ~60–95 is the comfortable range.";
const NOTE_SHORT = "Short lines suit large text and phones; eyes jump lines more often.";

/** The width being dragged (not yet written), or null. */
let liveCpl: number | null = null;
let widthFrame = 0;

function panelEl(): HTMLElement | null {
  return document.getElementById("reader-panel");
}
function formEl(panel: HTMLElement): HTMLFormElement | null {
  return panel.querySelector<HTMLFormElement>("form[data-reader-form]");
}
function buttonEl(): HTMLElement | null {
  return document.getElementById("reader-btn");
}
function scrimEl(): HTMLElement | null {
  return document.getElementById("reader-scrim");
}
const isOpen = (panel: HTMLElement | null): boolean => !!panel && !panel.hidden;

function checkedFont(panel: HTMLElement): DOMStringMap {
  return panel.querySelector<HTMLInputElement>('input[name="font"]:checked')?.dataset ?? {};
}

function setOut(panel: HTMLElement, key: string, text: string): void {
  const el = panel.querySelector(`[data-reader-out="${key}"]`);
  if (el && el.textContent !== text) el.textContent = text;
}

function reflectSlider(panel: HTMLElement, cpl: number): void {
  const range = panel.querySelector<HTMLInputElement>('input[name="cpl"]');
  if (range) {
    if (range.value !== String(cpl)) range.value = String(cpl);
    range.style.setProperty("--rp-fill", `${fillPercent(cpl)}%`);
    range.setAttribute("aria-valuetext", `${cpl} characters per line`);
  }
  const preset = presetFor(cpl);
  panel.querySelectorAll<HTMLButtonElement>("button[data-preset]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.preset === preset));
  });
}

function reflectFontNote(panel: HTMLElement, d: DOMStringMap): void {
  const note = panel.querySelector("[data-reader-font-note]");
  if (!note) return;
  const b = document.createElement("b");
  b.textContent = `${d.name ?? ""}${d.current ? " (today’s site)" : ""}.`;
  note.replaceChildren(b, ` ${[d.tagline, d.best].filter(Boolean).join(" ")}`);
}

/** Put the stored prefs into every control and output. Cheap; safe while closed. */
function reflect(p: ReaderPrefs = readReader()): void {
  const panel = panelEl();
  const form = panel && formEl(panel);
  if (!panel || !form) return;

  for (const name of RADIO_NAMES) {
    const value = String(p[name]);
    form.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${name}"]`).forEach((input) => {
      input.checked = input.value === value;
    });
  }
  const flags: Record<string, boolean> = {
    compact: p.compact,
    ligatures: p.ligatures,
    motion: p.motion === "reduced",
  };
  for (const [name, on] of Object.entries(flags)) {
    const box = form.querySelector<HTMLInputElement>(`input[type="checkbox"][name="${name}"]`);
    if (box) box.checked = on;
  }

  liveCpl = null;
  reflectSlider(panel, p.cpl);

  const font = checkedFont(panel);
  setOut(panel, "font", font.label ?? "");
  setOut(panel, "size", sizeLabel(p.size, Number(font.px) || 18));
  setOut(panel, "lh", `${((Number(font.lh) || 1.7) + LEADING_OFFSET[p.lh]).toFixed(2)}×`);
  setOut(
    panel,
    "theme",
    p.theme === "system" ? `System (${resolveTheme("system", systemPrefersLight())} now)` : "",
  );
  setOut(
    panel,
    "accent",
    form.querySelector<HTMLInputElement>('input[name="accent"]:checked')?.dataset.name ?? "",
  );
  reflectFontNote(panel, font);

  if (isOpen(panel)) scheduleWidth();
}

/** The page's reading column: the first rendered `.prose` in <main>, if any. */
function readingColumn(): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>("#main .prose")) {
    if (el.getClientRects().length > 0) return el;
  }
  return null;
}

function showWidth(): void {
  const panel = panelEl();
  if (!panel || panel.hidden) return;
  const target = liveCpl ?? readReader().cpl;
  const cw = Number(checkedFont(panel).cw) || 0;
  // The prose when the page has one; else the probe, which is `--measure` wide at
  // `--prose-body` (both computed on :root from the live `--reader-cpl`).
  const column = readingColumn();
  const box = column ?? panel.querySelector<HTMLElement>("[data-reader-probe]");
  if (!box) return;
  let w = box.getBoundingClientRect().width;
  // The probe is `--measure` wide whatever the window: on a page with no article
  // (catalog, progress) cap it at the space <main> really has, so a phone still
  // reads as "limited" instead of claiming a 1000px column.
  if (!column) {
    const main = document.getElementById("main");
    if (main) {
      const cs = getComputedStyle(main);
      const avail =
        main.getBoundingClientRect().width -
        (parseFloat(cs.paddingLeft) || 0) -
        (parseFloat(cs.paddingRight) || 0);
      if (avail > 0) w = Math.min(w, avail);
    }
  }
  const px = parseFloat(getComputedStyle(box).fontSize);
  const got = estimateCpl(w, cw, px) || target;
  setOut(panel, "width", `${got} chars · ${Math.round(w)}px`);

  const note = panel.querySelector("[data-reader-width-note]");
  if (!note) return;
  const kind = widthNote(target, got);
  if (kind === "limited") {
    const b = document.createElement("b");
    b.textContent = "Limited by screen width.";
    note.replaceChildren(
      b,
      ` This window fits about ${got} characters; wider settings apply on larger screens.`,
    );
  } else {
    note.textContent = kind === "long" ? NOTE_LONG : kind === "short" ? NOTE_SHORT : "";
  }
}

/** Measure after the next layout, coalescing bursts (slider drags, resizes). */
function scheduleWidth(): void {
  if (widthFrame) cancelAnimationFrame(widthFrame);
  widthFrame = requestAnimationFrame(() => {
    widthFrame = 0;
    showWidth();
  });
}

/** Link every pack's stylesheet once, so each font tile previews its own faces. */
function linkAllPacks(): void {
  for (const id of PACK_IDS) {
    if (document.querySelector(`link[data-pack="${id}"]`)) continue;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = packStylesheetHref(id);
    link.dataset.pack = id;
    document.head.appendChild(link);
  }
}

/**
 * Move focus to the selected font tile. If a modal <dialog> is still open (the ⌘K
 * palette closes itself a frame AFTER running the action, and a modal dialog's
 * close returns focus to its opener), wait for its `close` so that restore does
 * not land after ours.
 */
function focusInto(panel: HTMLElement): void {
  const target =
    panel.querySelector<HTMLElement>("input:checked") ?? panel.querySelector<HTMLElement>("button");
  if (!target) return;
  const go = () => {
    if (isOpen(panel)) target.focus({ preventScroll: true });
  };
  const modal = document.querySelector<HTMLDialogElement>("dialog[open]");
  if (!modal) {
    go();
    return;
  }
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    go();
  };
  modal.addEventListener("close", () => window.setTimeout(once, 0), { once: true });
  window.setTimeout(once, 400);
}

function open(): void {
  const panel = panelEl();
  if (!panel) return;
  if (isOpen(panel)) {
    focusInto(panel);
    return;
  }
  linkAllPacks();
  reflect();
  panel.hidden = false;
  const scrim = scrimEl();
  if (scrim) scrim.hidden = !window.matchMedia(SHEET).matches;
  document.documentElement.setAttribute("data-reader-open", "");
  buttonEl()?.setAttribute("aria-expanded", "true");
  focusInto(panel);
  scheduleWidth();
}

function close(restoreFocus: boolean): void {
  const panel = panelEl();
  if (!panel || panel.hidden) return;
  // A drag that never reached `change` must not leave a live width behind.
  if (liveCpl !== null) {
    liveCpl = null;
    applyToRoot(document.documentElement, readReader(), systemPrefersLight());
  }
  panel.hidden = true;
  const scrim = scrimEl();
  if (scrim) scrim.hidden = true;
  document.documentElement.removeAttribute("data-reader-open");
  const btn = buttonEl();
  btn?.setAttribute("aria-expanded", "false");
  if (restoreFocus) btn?.focus({ preventScroll: true });
}

// --- per-element bindings -----------------------------------------------------------

function onFormChange(e: Event): void {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || !el.name) return;
  switch (el.name) {
    case "cpl":
      liveCpl = null;
      writeReader({ cpl: Number(el.value) });
      return;
    case "compact":
      writeReader({ compact: el.checked });
      return;
    case "ligatures":
      writeReader({ ligatures: el.checked });
      return;
    case "motion":
      writeReader({ motion: el.checked ? "reduced" : "auto" });
      return;
    default:
      if (el.type === "radio" && el.checked && (RADIO_NAMES as readonly string[]).includes(el.name)) {
        // writeReader coerces: an unknown value is ignored, never stored.
        const patch: Record<string, unknown> = { [el.name]: el.value };
        writeReader(patch as Patch);
      }
  }
}

/** The slider, live: move the column now, write on `change`. */
function onFormInput(e: Event): void {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || el.name !== "cpl") return;
  const panel = panelEl();
  if (!panel) return;
  const cpl = Math.min(CPL_MAX, Math.max(CPL_MIN, Math.round(Number(el.value)) || CPL_MIN));
  liveCpl = cpl;
  document.documentElement.style.setProperty("--reader-cpl", String(cpl));
  reflectSlider(panel, cpl);
  scheduleWidth();
}

function bindPanel(panel: HTMLElement): void {
  if (panel.dataset.bound) return;
  panel.dataset.bound = "1";
  const form = formEl(panel);
  form?.addEventListener("submit", (e) => e.preventDefault());
  form?.addEventListener("change", onFormChange);
  form?.addEventListener("input", onFormInput);
  panel.addEventListener("click", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    const preset = t.closest<HTMLButtonElement>("button[data-preset]");
    if (preset) {
      writeReader({ cpl: Number(preset.dataset.cpl) });
      return;
    }
    if (t.closest("[data-reader-close]")) {
      close(true);
      return;
    }
    if (t.closest("[data-reader-reset]")) writeReader(READER_DEFAULTS);
  });
}

function onPageLoad(): void {
  const panel = panelEl();
  if (panel) bindPanel(panel);
  const btn = buttonEl();
  if (btn && !btn.dataset.bound) {
    btn.dataset.bound = "1";
    btn.addEventListener("click", () => {
      if (isOpen(panelEl())) close(true);
      else open();
    });
  }
  const scrim = scrimEl();
  if (scrim && !scrim.dataset.bound) {
    scrim.dataset.bound = "1";
    scrim.addEventListener("click", () => close(false));
  }
  reflect();
}

// --- document / window listeners (once per window) ----------------------------------

/** Escape closes the open panel, unless a modal dialog (palette, drawer, a tool) owns it. */
function onKeyDown(e: KeyboardEvent): void {
  if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
  if (!isOpen(panelEl()) || document.querySelector("dialog[open]")) return;
  // Taken: tools.ts's zen exit checks defaultPrevented, so one Escape does one thing.
  e.preventDefault();
  close(true);
}

function bind(): void {
  const w = window as PanelWindow;
  if (w.__ipReaderPanel) return;
  w.__ipReaderPanel = true;

  // Capture, so this runs before tools.ts's bubbling zen-exit handler.
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("reader:open", open);
  document.addEventListener(READER_CHANGE_EVENT, (e) => {
    const detail = (e as CustomEvent<ReaderPrefs>).detail;
    reflect(detail && typeof detail === "object" ? detail : undefined);
  });
  document.addEventListener("astro:before-preparation", () => close(false));
  document.addEventListener("astro:page-load", onPageLoad);
  window.addEventListener("storage", (e) => {
    // tools.ts re-applies <html>; this keeps an open (or later opened) form in step.
    if (e.key === READER_KEY || e.key === null) reflect();
  });
  window.addEventListener("resize", () => {
    if (isOpen(panelEl())) scheduleWidth();
  });
  window.matchMedia(SHEET).addEventListener("change", (e) => {
    const scrim = scrimEl();
    if (scrim && isOpen(panelEl())) scrim.hidden = !e.matches;
  });
  // Spec D12: the System theme follows the OS live, not only at the next load.
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    const p = readReader();
    if (p.theme !== "system") return;
    applyToRoot(document.documentElement, p, systemPrefersLight());
    reflect(p);
  });

  onPageLoad();
}

if (typeof document !== "undefined" && typeof window !== "undefined") bind();
