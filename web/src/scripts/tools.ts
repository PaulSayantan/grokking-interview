/**
 * tools.ts — the learner tools' shell script (Task 1.6, spec §5). Vanilla and
 * small; included once by BaseLayout. It:
 *
 *  - registers the palette actions (`@lib/actions`), replacing Phase 0's
 *    disabled placeholders: `flashcards` (enabled only when the page has a
 *    `[data-pool]` element, the study page's contract), `timer`, `calculator`,
 *    the reader actions (`reader-open` "Reader settings…", which dispatches
 *    `reader:open` for src/scripts/reader-panel.ts; `theme-system|dark|light|
 *    sepia|midnight`; `text-size-s|m|l|xl`; `width-narrow|standard|wide|widest`)
 *    and `zen`. The rail and drawer reach `flashcards`, `timer`, `calculator`
 *    and `reader-open` through the `ip:action` event, which palette-loader.ts
 *    already binds (`bindActionEvents`), so this file does not bind it again;
 *  - sets theme, text size and reading width through the reader store
 *    (`writeReader`, `ip:reader:v1`). It does NOT touch the reader's <html>
 *    attributes itself (BaseLayout's pre-paint script sets them before first
 *    paint and after every swap; writeReader on every change). Another tab's
 *    reader write is re-applied here on `storage`;
 *  - applies zen (`ip:prefs:v1.zen` -> `data-zen="on"`). BaseLayout's inline
 *    head script does it before first paint; this re-applies on
 *    `astro:after-swap` (a ClientRouter swap replaces <html>'s attributes) and
 *    owns every change;
 *  - drives the interview timer (`ip:timer:v1`): the header pill `#timer-pill`
 *    (>=1280px, persisted across navigations) and the `#timer-dialog` popover
 *    (below 1280px and in zen, where the pill is hidden). Remaining time is always
 *    `timerRemaining(state, Date.now())`, never a counter, so it cannot drift and
 *    it survives navigation and reload. `#tools-live` announces 5:00 and 0:00;
 *  - lazy-imports Flashcards.tsx and Calculator.tsx on first use (a pointer or
 *    focus on a tool button warms the import) and closes every tool dialog on
 *    `astro:before-preparation`;
 *  - exits zen on Escape when no dialog is open. That is the only key this file
 *    binds, and Escape is not a character key (WCAG 2.1.4 is about those).
 *
 * Every document-level listener is bound once per window (`__ipTools`), and every
 * re-run (`astro:page-load`) only re-registers and re-renders, so ClientRouter
 * swaps never stack anything.
 */
import { registerAction } from "@lib/actions";
import {
  PREFS_KEY,
  TIMER_KEY,
  readPrefs,
  readTimer,
  timerRemaining,
  writePrefs,
  writeTimer,
  type Prefs,
  type TimerState,
} from "@lib/stores";
import {
  READER_CHANGE_EVENT,
  READER_KEY,
  applyToRoot,
  readReader,
  systemPrefersLight,
  writeReader,
  type ReaderSize,
  type ThemePref,
} from "@lib/reader";
import { WIDTH_PRESETS } from "./reader-panel";
import {
  TIMER_ANNOUNCEMENTS,
  formatClock,
  msUntilNextTick,
  pauseTimer,
  resetTimer,
  spokenClock,
  startTimer,
  timerAnnouncement,
  timerStatus,
  timerTone,
  withPreset,
  type TimerPreset,
} from "@lib/tools";

type FlashModule = typeof import("../components/Flashcards.tsx");
type CalcModule = typeof import("../components/Calculator.tsx");

interface ToolsWindow extends Window {
  __ipTools?: boolean;
}

// --- lazy islands -------------------------------------------------------------

function lazy<T>(importer: () => Promise<T>) {
  let mod: T | null = null;
  let loading: Promise<T> | null = null;
  return {
    get: () => mod,
    load(): Promise<T> {
      loading ??= importer().then(
        (m) => (mod = m),
        (err) => {
          loading = null; // a failed chunk fetch (offline) may succeed next time
          throw err;
        },
      );
      return loading;
    },
  };
}

const flashcards = lazy<FlashModule>(() => import("../components/Flashcards.tsx"));
const calculator = lazy<CalcModule>(() => import("../components/Calculator.tsx"));

/** A child of the persisted `#tools-host` (one Preact root per tool). */
function subHost(id: string): HTMLElement {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    (document.getElementById("tools-host") ?? document.body).append(el);
  }
  return el;
}

/**
 * Where focus returns when a tool closes: the focused element, or, when nothing
 * is focused (a tap on a drawer item that never took focus, the drawer then
 * closing), the visible menu button that opened the drawer.
 */
function focusedOpener(): HTMLElement | null {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el !== document.body) return el;
  const menu = document.getElementById("app-menu-btn");
  return menu && menu.getClientRects().length > 0 ? menu : null;
}

function announce(message: string): void {
  const live = document.getElementById("tools-live");
  if (!live) return;
  // Clear first so the same sentence twice is still spoken twice.
  live.textContent = "";
  window.setTimeout(() => {
    live.textContent = message;
  }, 60);
}

// --- prefs: text size (the reader store) and zen (ip:prefs:v1) -------------------

/** Spec D5: 16 / 18 / 20 / 22px equivalents, scaled per font pack. */
const TEXT_SIZES: { id: ReaderSize; label: string; title: string; px: string }[] = [
  { id: "s", label: "small", title: "Small", px: "16px" },
  { id: "m", label: "medium", title: "Medium", px: "18px" },
  { id: "l", label: "large", title: "Large", px: "20px" },
  { id: "xl", label: "extra large", title: "Extra large", px: "22px" },
];

/** Spec D8 / D12: System follows the OS (dark when unknown) and tracks it live. */
const THEMES: { id: ThemePref; label: string; hint: string }[] = [
  { id: "system", label: "System", hint: "Follow the device's light or dark setting" },
  { id: "dark", label: "Dark", hint: "Near-black canvas" },
  { id: "light", label: "Light", hint: "Bright canvas" },
  { id: "sepia", label: "Sepia", hint: "Warm paper tones" },
  { id: "midnight", label: "Midnight", hint: "Pure black, for OLED screens" },
];

function openReader(): void {
  document.dispatchEvent(new CustomEvent("reader:open"));
}

function setTheme(t: (typeof THEMES)[number]): void {
  writeReader({ theme: t.id });
  announce(`Theme ${t.label.toLowerCase()}.`);
}

function setWidth(w: (typeof WIDTH_PRESETS)[number]): void {
  writeReader({ cpl: w.cpl });
  announce(`Reading width ${w.label.toLowerCase()}, ${w.cpl} characters per line.`);
}

function applyZen(p: Prefs = readPrefs()): void {
  const root = document.documentElement;
  if (p.zen) root.setAttribute("data-zen", "on");
  else root.removeAttribute("data-zen");
}

function setTextSize(size: ReaderSize): void {
  // writeReader applies data-text-size and dispatches `reader:change`, which
  // re-registers the actions (their "Current" hint).
  writeReader({ size });
  const label = TEXT_SIZES.find((s) => s.id === size)?.label ?? size;
  announce(`Text size ${label}.`);
}

function setZen(on: boolean): void {
  const hadFocus = document.activeElement;
  applyZen(writePrefs({ zen: on }));
  registerTools();
  announce(on ? "Zen mode on. Press Escape to exit." : "Zen mode off.");
  // The exit button hides itself; give its focus somewhere visible.
  if (!on && hadFocus instanceof HTMLElement && hadFocus.id === "zen-exit") {
    document.querySelector<HTMLElement>("body > header [data-palette-open]")?.focus();
  }
}

const zenOn = () => document.documentElement.getAttribute("data-zen") === "on";

// --- the interview timer ---------------------------------------------------------

let tick: number | undefined;
/** Remaining ms at the last render while a run was live; null otherwise. */
let lastLive: number | null = null;

const PRESET_NAME: Record<TimerPreset, string> = { 45: "45-minute mock", 25: "25-minute sprint" };

function setTimer(next: TimerState, say?: string): void {
  writeTimer(next);
  renderTimer();
  scheduleTick();
  if (say) announce(say);
}

function toggleTimer(): void {
  const now = Date.now();
  const s = readTimer();
  const status = timerStatus(s, now);
  if (status === "running") {
    const next = pauseTimer(s, now);
    setTimer(next, `Timer paused, ${spokenClock(timerRemaining(next, now))} left.`);
    return;
  }
  const next = startTimer(s, now);
  const verb = status === "paused" ? "resumed" : "started";
  setTimer(next, `Timer ${verb}, ${spokenClock(timerRemaining(next, now))} left.`);
}

function statusText(s: TimerState, now: number): string {
  const status = timerStatus(s, now);
  const left = timerRemaining(s, now);
  switch (status) {
    case "running":
      return left <= 5 * 60_000 ? "Under 5 minutes left" : `Running · ${PRESET_NAME[s.preset]}`;
    case "paused":
      return `Paused · ${formatClock(left)} left`;
    case "done":
      return "Time is up";
    default:
      return `Ready · ${PRESET_NAME[s.preset]}`;
  }
}

/** Paint every `[data-timer-root]` (the pill and the dialog) from the stored state. */
function renderTimer(now: number = Date.now()): void {
  const s = readTimer();
  const status = timerStatus(s, now);
  const remaining = timerRemaining(s, now);
  const tone = timerTone(s, now);
  const clock = formatClock(remaining);
  const locked = status === "running" || status === "paused";
  const verb =
    status === "running" ? "Pause" : status === "paused" ? "Resume" : status === "done" ? "Restart" : "Start";
  const other: TimerPreset = s.preset === 45 ? 25 : 45;

  for (const root of document.querySelectorAll<HTMLElement>("[data-timer-root]")) {
    root.dataset.status = status;
    root.dataset.tone = tone;
    root.querySelectorAll<HTMLElement>("[data-timer-time]").forEach((el) => {
      if (el.textContent !== clock) el.textContent = clock;
    });
    root.querySelectorAll<HTMLElement>("[data-timer-status]").forEach((el) => {
      el.textContent = statusText(s, now);
    });
    root.querySelectorAll<HTMLButtonElement>("[data-timer-preset]").forEach((btn) => {
      btn.disabled = locked;
      btn.setAttribute(
        "aria-label",
        locked
          ? `${PRESET_NAME[s.preset]}. Reset to change the preset`
          : `${PRESET_NAME[s.preset]}. Switch to the ${PRESET_NAME[other]}`,
      );
      btn.title = locked ? "Reset to change the preset" : "Switch preset (45m mock / 25m sprint)";
      const label = btn.querySelector("[data-timer-preset-label]");
      if (label) label.textContent = `${s.preset}m`;
    });
    root.querySelectorAll<HTMLButtonElement>("[data-timer-set]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(Number(btn.dataset.timerSet) === s.preset));
      btn.disabled = locked;
    });
    root.querySelectorAll<HTMLButtonElement>("[data-timer-toggle]").forEach((btn) => {
      const label = btn.querySelector("[data-timer-toggle-label]");
      if (label) {
        label.textContent = verb; // visible text is the name (WCAG 2.5.3)
      } else {
        btn.setAttribute("aria-label", `${verb} timer`);
        btn.title = verb;
      }
    });
  }

  // The two aria-live marks: only on a live countdown crossing 5:00 or 0:00.
  if (status === "running" || status === "done") {
    const mark = lastLive === null ? null : timerAnnouncement(lastLive, remaining);
    if (mark) announce(TIMER_ANNOUNCEMENTS[mark]);
    lastLive = status === "done" ? null : remaining;
  } else if (status === "idle") {
    lastLive = null;
  }
}

function scheduleTick(): void {
  window.clearTimeout(tick);
  tick = undefined;
  const now = Date.now();
  const s = readTimer();
  if (timerStatus(s, now) !== "running") return;
  tick = window.setTimeout(() => {
    renderTimer();
    scheduleTick();
  }, msUntilNextTick(timerRemaining(s, now)));
}

function timerDialog(): HTMLDialogElement | null {
  return document.getElementById("timer-dialog") as HTMLDialogElement | null;
}

let timerOpener: HTMLElement | null = null;

function openTimerDialog(opener: HTMLElement | null): void {
  const dlg = timerDialog();
  if (!dlg || dlg.open) return;
  timerOpener = opener;
  renderTimer();
  dlg.showModal();
  dlg.querySelector<HTMLElement>("[data-timer-toggle]")?.focus();
}

function closeTimerDialog(): void {
  const dlg = timerDialog();
  if (dlg?.open) dlg.close();
}

/** The timer action: focus the header pill where it shows, else open the popover. */
function openTimer(): void {
  const opener = focusedOpener();
  const pill = document.getElementById("timer-pill");
  if (pill && pill.getClientRects().length > 0) {
    pill.querySelector<HTMLElement>("[data-timer-toggle]")?.focus();
    pill.dataset.attn = "1";
    window.setTimeout(() => delete pill.dataset.attn, 1200);
    return;
  }
  openTimerDialog(opener);
}

function bindTimerDialog(): void {
  const dlg = timerDialog();
  if (!dlg || dlg.dataset.bound) return;
  dlg.dataset.bound = "1";
  dlg.addEventListener("close", () => {
    const back = timerOpener;
    timerOpener = null;
    const active = document.activeElement;
    if (back && back.isConnected && (!active || active === document.body || dlg.contains(active))) {
      back.focus({ preventScroll: true });
    }
  });
}

// --- flashcards and the calculator ------------------------------------------------

function poolElement(): HTMLElement | null {
  const el = document.querySelector<HTMLElement>("[data-pool]");
  return el?.dataset.pool ? el : null;
}

const TOPIC_PATH = /^\/(?:study|topic|practice)\/([^/]+)\/([^/]+)\/?$/;

function openFlashcards(): void {
  const el = poolElement();
  if (!el) return;
  const poolUrl = el.dataset.pool as string;
  const m = location.pathname.match(TOPIC_PATH);
  const opts = {
    poolUrl,
    explanationsUrl: el.dataset.explanations || poolUrl.replace(/[^/]+$/, "_explanations.json"),
    topicKey: el.dataset.topic || (m ? `${m[1]}/${m[2]}` : poolUrl),
    title:
      (document.querySelector("main h1")?.textContent ?? "").replace(/\s+/g, " ").trim() ||
      "This topic",
    opener: focusedOpener(),
  };
  flashcards
    .load()
    .then((mod) => mod.mountFlashcards(subHost("flashcards-host")).open(opts))
    .catch(() => announce("Flashcards could not load. Check your connection and try again."));
}

function openCalculator(): void {
  const opener = focusedOpener();
  calculator
    .load()
    .then((mod) => mod.mountCalculator(subHost("calculator-host")).open({ opener }))
    .catch(() => announce("The calculator could not load. Check your connection and try again."));
}

function closeAllTools(): void {
  closeTimerDialog();
  const f = flashcards.get();
  if (f) f.mountFlashcards(subHost("flashcards-host")).close();
  const c = calculator.get();
  if (c) c.mountCalculator(subHost("calculator-host")).close();
}

// --- actions ----------------------------------------------------------------------

/** (Re-)register every tool action. Same ids replace in place (idempotent). */
function registerTools(): void {
  const prefs = readPrefs();
  const reader = readReader();
  const size = reader.size;
  registerAction({
    id: "flashcards",
    title: "Flashcards",
    hint: poolElement() ? "Recall this topic’s questions" : "Available on study pages",
    keywords: "flash cards deck recall review self test",
    enabled: () => Boolean(poolElement()),
    run: openFlashcards,
  });
  registerAction({
    id: "timer",
    title: "Interview timer",
    hint: "45m mock · 25m sprint",
    keywords: "clock countdown mock interview sprint stopwatch pomodoro",
    run: openTimer,
  });
  registerAction({
    id: "calculator",
    title: "Back-of-envelope calculator",
    hint: "QPS, bandwidth, storage, servers",
    keywords: "boe capacity estimate estimation math qps bandwidth storage servers",
    run: openCalculator,
  });
  registerAction({
    id: "zen",
    title: prefs.zen ? "Exit zen mode" : "Zen mode",
    hint: prefs.zen ? "Esc also exits" : "Hide the rail and side panels",
    keywords: "focus distraction free hide rail panels reading",
    run: () => setZen(!readPrefs().zen),
  });
  // The reader actions (spec §7). Registered after the tools and zen: with an
  // empty query the palette lists the first 20 actions, and these 18 + 3
  // built-ins are 21, so the one left to typing is the last width preset.
  registerAction({
    id: "reader-open",
    title: "Reader settings…",
    hint: "Font, size, spacing, width, theme, accent",
    keywords:
      "aa appearance typography font face typeface text size line spacing leading reading width " +
      "measure theme dark light sepia midnight accent colour color corners compact ligatures motion",
    run: openReader,
  });
  for (const t of THEMES) {
    registerAction({
      id: `theme-${t.id}`,
      title: `Theme: ${t.label}`,
      hint: reader.theme === t.id ? "Current" : t.hint,
      keywords: "appearance colour color scheme mode dark light sepia midnight system black",
      run: () => setTheme(t),
    });
  }
  for (const s of TEXT_SIZES) {
    registerAction({
      id: `text-size-${s.id}`,
      title: `Text size: ${s.title}`,
      hint: size === s.id ? "Current" : `${s.px}-equivalent reading text`,
      keywords: "font reading type bigger smaller zoom scale",
      run: () => setTextSize(s.id),
    });
  }
  for (const w of WIDTH_PRESETS) {
    registerAction({
      id: `width-${w.id}`,
      title: `Reading width: ${w.label} (${w.cpl})`,
      hint: reader.cpl === w.cpl ? "Current" : `${w.cpl} characters per line`,
      keywords: "line length measure column narrow standard wide widest characters cpl",
      run: () => setWidth(w),
    });
  }
}

// --- events -----------------------------------------------------------------------

function onClick(e: MouseEvent): void {
  const t = e.target instanceof Element ? e.target : null;
  if (!t) return;
  if (t.closest("#zen-exit")) {
    setZen(false);
    return;
  }
  const root = t.closest<HTMLElement>("[data-timer-root]");
  if (!root) return;
  if (t === root && root instanceof HTMLDialogElement) {
    // The dialog box fills the viewport; a click on it landed on the backdrop.
    root.close();
    return;
  }
  if (t.closest("[data-tool-close]")) {
    closeTimerDialog();
    return;
  }
  if (t.closest("[data-timer-toggle]")) {
    toggleTimer();
    return;
  }
  if (t.closest("[data-timer-reset]")) {
    const s = readTimer();
    if (timerStatus(s, Date.now()) !== "idle") {
      setTimer(resetTimer(s), `Timer reset to ${spokenClock(timerRemaining(resetTimer(s), 0))}.`);
    }
    return;
  }
  const flipPreset = t.closest<HTMLButtonElement>("[data-timer-preset]");
  if (flipPreset) {
    const s = readTimer();
    const next = withPreset(s.preset === 45 ? 25 : 45);
    setTimer(next, `Preset: ${PRESET_NAME[next.preset]}.`);
    return;
  }
  const set = t.closest<HTMLButtonElement>("[data-timer-set]");
  if (set) {
    const preset: TimerPreset = set.dataset.timerSet === "25" ? 25 : 45;
    if (readTimer().preset !== preset) setTimer(withPreset(preset), `Preset: ${PRESET_NAME[preset]}.`);
  }
}

/** Escape leaves zen, unless a dialog (palette, drawer, a tool) is open to take it. */
function onKeyDown(e: KeyboardEvent): void {
  if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
  if (!zenOn() || document.querySelector("dialog[open]")) return;
  setZen(false);
}

/** Warm a tool's chunk a moment before the click lands. */
function onWarm(e: Event): void {
  const t = e.target instanceof Element ? e.target : null;
  const id = t?.closest<HTMLElement>("[data-app-nav] [data-action]")?.dataset.action;
  if (id === "flashcards" && poolElement()) void flashcards.load().catch(() => {});
  if (id === "calculator") void calculator.load().catch(() => {});
}

function onStorage(e: StorageEvent): void {
  if (e.key === TIMER_KEY || e.key === null) {
    renderTimer();
    scheduleTick();
  }
  if (e.key === PREFS_KEY || e.key === null) {
    applyZen();
    registerTools();
  }
  if (e.key === READER_KEY || e.key === null) {
    // Another tab changed a reader setting.
    applyToRoot(document.documentElement, readReader(), systemPrefersLight());
    registerTools();
  }
}

function onPageLoad(): void {
  applyZen();
  registerTools();
  bindTimerDialog();
  renderTimer();
  scheduleTick();
}

function bind(): void {
  const w = window as ToolsWindow;
  if (w.__ipTools) return;
  w.__ipTools = true;

  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("pointerover", onWarm, { passive: true });
  document.addEventListener("focusin", onWarm);
  // Before paint on every swap: the new <html> arrived without zen. (The reader
  // attributes are re-applied by BaseLayout's pre-paint script.)
  document.addEventListener("astro:after-swap", () => {
    applyZen();
    renderTimer();
  });
  document.addEventListener(READER_CHANGE_EVENT, registerTools);
  document.addEventListener("astro:before-preparation", closeAllTools);
  document.addEventListener("astro:page-load", onPageLoad);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      renderTimer();
      scheduleTick();
    }
  });
  window.addEventListener("storage", onStorage);

  // Paint now; register the actions on `astro:page-load` (which also fires on the
  // first load, after every module script has run). Registering then, not here,
  // keeps the palette's Actions order stable: palette-loader's built-ins and
  // tool placeholders first, these replacing the placeholders in place.
  applyZen();
  bindTimerDialog();
  renderTimer();
  scheduleTick();
}

bind();
