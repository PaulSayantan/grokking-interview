/**
 * palette-loader.ts — the only ⌘K palette code in the initial page bundle (Task 0.3).
 *
 * Tiny and vanilla. It:
 *  - binds Cmd/Ctrl+K (toggle) on `document`. That is the ONLY global key: no
 *    single-character shortcut is ever bound (WCAG 2.1.4, spec §6);
 *  - opens the palette on any click on `[data-palette-open]` (delegated on
 *    `document`, so header/rail/drawer triggers rendered after a ClientRouter
 *    swap need no rebind);
 *  - registers the built-in actions (Toggle theme, Go to Catalog, Go to
 *    Progress, Practice this topic) and pre-lists the rail tools as disabled;
 *  - runs `"ip:action"` events from the rail, opening the palette on the
 *    disabled row (and its hint) when the tool is not available yet;
 *  - closes the palette on `astro:before-preparation`, so an open modal never
 *    survives onto the next page inside the persisted `#palette-host`.
 *
 * The island (`CommandPalette.tsx`, Preact) is `import()`ed on first open; a
 * pointer or focus on a trigger warms that import a moment early. Every binding
 * is guarded by a window flag, so re-running this module is a no-op.
 */
import { navigate } from "astro:transitions/client";
import {
  bindActionEvents,
  getAction,
  registerAction,
  registerToolPlaceholders,
} from "@lib/actions";
import type {
  PaletteController,
  PaletteOpenOptions,
} from "../components/CommandPalette.tsx";

type PaletteModule = typeof import("../components/CommandPalette.tsx");

interface LoaderWindow extends Window {
  __ipPaletteLoader?: boolean;
}

let mod: PaletteModule | null = null;
let loading: Promise<PaletteModule> | null = null;

function load(): Promise<PaletteModule> {
  loading ??= import("../components/CommandPalette.tsx").then(
    (m) => (mod = m),
    (err) => {
      loading = null; // a failed chunk fetch (offline) may succeed next time
      throw err;
    },
  );
  return loading;
}

function host(): HTMLElement {
  let el = document.getElementById("palette-host");
  if (!el) {
    // BaseLayout provides a persisted host; this only covers a page without it.
    el = document.createElement("div");
    el.id = "palette-host";
    document.body.append(el);
  }
  return el;
}

/** Run `fn` with the controller: synchronously once the island has loaded. */
function withPalette(fn: (ctl: PaletteController) => void): void {
  if (mod) {
    fn(mod.mountPalette(host()));
    return;
  }
  load()
    .then((m) => fn(m.mountPalette(host())))
    .catch(() => {});
}

const TOPIC_PATH = /^\/(?:study|topic|practice)\/([^/]+)\/([^/]+)\/?$/;

function currentTopic(): { domain: string; slug: string } | null {
  const m = location.pathname.match(TOPIC_PATH);
  return m ? { domain: m[1], slug: m[2] } : null;
}

const onPracticePage = () => location.pathname.startsWith("/practice/");

/** (Re-)register the built-ins. Re-run before every open so hints match the page. */
function registerBuiltins(): void {
  const dark = document.documentElement.getAttribute("data-scheme") !== "light";
  registerAction({
    id: "theme",
    title: "Toggle theme",
    hint: dark ? "Switch to light" : "Switch to dark",
    keywords: "dark light mode appearance colour color scheme",
    run: () => document.getElementById("theme-toggle")?.click(),
    enabled: () => Boolean(document.getElementById("theme-toggle")),
  });
  registerAction({
    id: "catalog",
    title: "Go to Catalog",
    hint: "All domains",
    keywords: "browse topics domains library",
    run: () => void navigate("/catalog"),
  });
  registerAction({
    id: "progress",
    title: "Go to Progress",
    hint: "Mastery and streak",
    keywords: "stats mastery streak review missed",
    run: () => void navigate("/progress"),
  });
  const topicHere = Boolean(currentTopic()) && !onPracticePage();
  registerAction({
    id: "practice",
    title: "Practice this topic",
    hint: topicHere ? "Start a quiz" : "Available on topic pages",
    keywords: "start practice quiz mcq questions drill",
    run: () => {
      const t = currentTopic();
      if (t) void navigate(`/practice/${t.domain}/${t.slug}`);
    },
    enabled: () => Boolean(currentTopic()) && !onPracticePage(),
  });
  registerToolPlaceholders();
}

function open(opts?: PaletteOpenOptions): void {
  registerBuiltins();
  withPalette((ctl) => ctl.open(opts));
}

function onKeyDown(e: KeyboardEvent): void {
  // Cmd/Ctrl+K only. Nothing else is bound globally.
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
  if (e.key !== "k" && e.key !== "K") return;
  e.preventDefault();
  if (e.repeat) return;
  if (mod && mod.mountPalette(host()).isOpen) {
    mod.mountPalette(host()).close();
    return;
  }
  open();
}

function triggerOf(e: Event): HTMLElement | null {
  const t = e.target as Element | null;
  return (t?.closest?.("[data-palette-open]") as HTMLElement | null) ?? null;
}

function onClick(e: MouseEvent): void {
  const trigger = triggerOf(e);
  if (!trigger) return;
  e.preventDefault();
  open({ opener: trigger });
}

function warm(e: Event): void {
  if (!mod && triggerOf(e)) void load().catch(() => {});
}

function bind(): void {
  const w = window as LoaderWindow;
  if (w.__ipPaletteLoader) return;
  w.__ipPaletteLoader = true;

  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("click", onClick);
  document.addEventListener("pointerover", warm, { passive: true });
  document.addEventListener("focusin", warm);
  document.addEventListener("astro:before-preparation", () => {
    if (mod) mod.mountPalette(host()).close();
  });

  registerBuiltins();
  bindActionEvents(document, (id) => {
    const focused = document.activeElement;
    const opener =
      focused instanceof HTMLElement && focused !== document.body
        ? focused
        : null;
    open({ query: getAction(id)?.title ?? id, opener });
  });
}

bind();
