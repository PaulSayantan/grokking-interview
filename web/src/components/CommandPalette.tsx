/** @jsxImportSource preact */
import { render } from "preact";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";
import type { JSX } from "preact";
import { navigate } from "astro:transitions/client";
import {
  highlightSegments,
  rankItems,
  type HighlightSegment,
  type PaletteItem,
} from "@lib/palette";
import { actionIdOf, listActions, runAction } from "@lib/actions";

/**
 * CommandPalette — the ⌘K palette (Task 0.3, spec §3).
 *
 * Lazy-imported by `src/scripts/palette-loader.ts` on first open, so none of this
 * is in the initial page bundle. `mountPalette(host)` renders a native modal
 * `<dialog>` into the persisted `#palette-host` and returns an imperative
 * controller. The open state lives in the controller and is pushed in as props;
 * the body is keyed by an open counter, so every open starts from a clean query.
 *
 * Groups, in order: Actions (`@lib/actions` registry), Go to (the prerendered
 * `/palette-index.json`, fetched once and cached), This page (`main h2[id],
 * main h3[id]`, read from the DOM on open) and Full text (Pagefind, at 2+
 * characters). Every group but Full text is ranked by `rankItems`; Pagefind ranks
 * its own results.
 *
 * Keyboard (only while open; nothing here binds a global key): ↑/↓ move across
 * groups (wrapping), Enter runs, Esc closes, Tab is held inside. Focus returns to
 * the opener on close. Options use the combobox + aria-activedescendant pattern,
 * so the input keeps focus the whole time.
 *
 * Trust: nothing is injected as HTML. Titles render as JSX text, and Pagefind's
 * `excerpt` (entity-encoded, with `<mark>` tags) is parsed by an inert DOMParser
 * into text + mark runs that also render as JSX text.
 */

export interface PaletteOpenOptions {
  /** Pre-fill the input (the rail uses it to show a disabled tool's hint). */
  query?: string;
  /** Element to refocus on close. Defaults to the focused element at open time. */
  opener?: HTMLElement | null;
}

export interface PaletteController {
  open(opts?: PaletteOpenOptions): void;
  close(): void;
  toggle(): void;
  readonly isOpen: boolean;
}

// --- data sources ------------------------------------------------------------

const DEV_NOTICE = "Full-text search runs on the built site.";
const MIN_TEXT_CHARS = 2;
const TEXT_LIMIT = 6;

let indexPromise: Promise<PaletteItem[]> | null = null;
/** The Go to list. One fetch per page lifetime; a failure clears the cache so the next open retries. */
function loadIndex(): Promise<PaletteItem[]> {
  indexPromise ??= fetch("/palette-index.json")
    .then((r) => {
      if (!r.ok) throw new Error(`palette-index ${r.status}`);
      return r.json() as Promise<PaletteItem[]>;
    })
    .catch((err) => {
      indexPromise = null;
      throw err;
    });
  return indexPromise;
}

interface PagefindData {
  url: string;
  excerpt: string;
  meta?: { title?: string };
}
interface PagefindResult {
  id: string;
  data(): Promise<PagefindData>;
}
interface PagefindApi {
  debouncedSearch(
    term: string,
  ): Promise<{ results: PagefindResult[] } | null>;
}

let pagefindPromise: Promise<PagefindApi> | null = null;
/**
 * Pagefind's JS API. It only exists after `npm run build` (the postbuild
 * `pagefind --site dist` step), so dev rejects without a request, and any other
 * failure (preview without an index) rejects the same way.
 */
function loadPagefind(): Promise<PagefindApi> {
  if (import.meta.env.DEV) return Promise.reject(new Error("pagefind: dev"));
  // Built at runtime so Vite/Rollup never try to resolve the build-time bundle.
  const path = "/pagefind/" + "pagefind.js";
  pagefindPromise ??= import(/* @vite-ignore */ path) as Promise<PagefindApi>;
  return pagefindPromise;
}

/**
 * Pagefind excerpt → text/mark runs. DOMParser documents are inert (no script
 * runs, no resource loads); only text survives, flagged when inside a `<mark>`.
 */
function excerptSegments(excerpt: string): HighlightSegment[] {
  const body = new DOMParser().parseFromString(excerpt, "text/html").body;
  const out: HighlightSegment[] = [];
  const walk = (node: Node, inMark: boolean) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? "";
        if (text) out.push({ text, match: inMark });
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        walk(child, inMark || (child as Element).tagName === "MARK");
      }
    }
  };
  walk(body, false);
  return out;
}

const reduceMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Headings of the current page as palette items, numbered like the study badges. */
function collectHeadings(): PaletteItem[] {
  const out: PaletteItem[] = [];
  let h2 = 0;
  let h3 = 0;
  const pad = (n: number) => String(n).padStart(2, "0");
  for (const el of document.querySelectorAll<HTMLElement>(
    "main h2[id], main h3[id]",
  )) {
    if (el.closest("[hidden], [aria-hidden='true'], dialog")) continue;
    const title = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!title) continue;
    let hint: string;
    if (el.tagName === "H2") {
      h2 += 1;
      h3 = 0;
      hint = `§${pad(h2)}`;
    } else {
      h3 += 1;
      hint = `${pad(h2)}.${h3}`;
    }
    out.push({
      id: `heading:${el.id}`,
      kind: "heading",
      title,
      hint,
      href: `#${el.id}`,
    });
  }
  return out;
}

// --- icons -------------------------------------------------------------------

const ICONS: Record<string, JSX.Element> = {
  search: (
    <>
      <circle cx="11" cy="11" r="7.5" />
      <path d="m20.5 20.5-4.2-4.2" />
    </>
  ),
  hash: <path d="M4 9h16M4 15h16M10 3 8 21m8-18-2 18" />,
  book: (
    <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zm20 0h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" />
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  file: (
    <>
      <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />,
  chart: <path d="M3 3v18h18M18 17V9m-5 8V5m-5 12v-3" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <circle cx="12" cy="12" r="5.5" />
      <circle cx="12" cy="12" r="1.5" />
    </>
  ),
  cards: (
    <>
      <rect x="3" y="7" width="14" height="14" rx="2" />
      <path d="M7 3h12a2 2 0 0 1 2 2v12" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5M9 2h6" />
    </>
  ),
  calc: (
    <>
      <rect x="5" y="2.5" width="14" height="19" rx="2" />
      <path d="M8.5 6.5h7M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h.01M15.5 18h.01" />
    </>
  ),
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
};

const ACTION_ICONS: Record<string, string> = {
  catalog: "grid",
  progress: "chart",
  practice: "target",
  flashcards: "cards",
  timer: "clock",
  calculator: "calc",
};

function iconFor(item: PaletteItem): string {
  switch (item.kind) {
    case "domain":
      return "grid";
    case "topic":
      return "book";
    case "heading":
      return "hash";
    case "text":
      return "file";
    default: {
      const id = actionIdOf(item);
      if (id === "theme") {
        return document.documentElement.getAttribute("data-theme") === "light"
          ? "moon"
          : "sun";
      }
      return ACTION_ICONS[id] ?? "bolt";
    }
  }
}

function Icon({ name }: { name: string }) {
  return (
    <svg class="pal-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {ICONS[name] ?? ICONS.bolt}
    </svg>
  );
}

function Segments({ segs }: { segs: HighlightSegment[] }) {
  return (
    <>
      {segs.map((s, i) => (s.match ? <mark key={i}>{s.text}</mark> : s.text))}
    </>
  );
}

// --- the body (remounted on every open) ----------------------------------------

type TextRow = PaletteItem & { excerpt: HighlightSegment[] };

type TextState =
  | { status: "idle" }
  | { status: "loading"; items: TextRow[] }
  | { status: "ready"; items: TextRow[] }
  | { status: "unavailable" };

interface Group {
  key: string;
  label: string;
  items: PaletteItem[];
  notice?: string;
}

let goCache: PaletteItem[] | null = null;

function PaletteBody({
  initialQuery,
  onClose,
}: {
  initialQuery: string;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const [goItems, setGoItems] = useState<PaletteItem[] | null>(goCache);
  const [goFailed, setGoFailed] = useState(false);
  const [text, setText] = useState<TextState>({ status: "idle" });
  const actions = useMemo(() => listActions(), []);
  const headings = useMemo(() => collectHeadings(), []);
  const listRef = useRef<HTMLDivElement>(null);
  const scrollActive = useRef(false);
  const textSeq = useRef(0);

  // Go to: fetch once per page lifetime.
  useEffect(() => {
    if (goItems) return;
    let live = true;
    loadIndex()
      .then((items) => {
        goCache = items;
        if (live) setGoItems(items);
      })
      .catch(() => {
        if (live) setGoFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  // Full text: Pagefind's own debounce; a superseded search resolves to null.
  const q = query.trim();
  useEffect(() => {
    const seq = ++textSeq.current;
    if (q.length < MIN_TEXT_CHARS) {
      setText({ status: "idle" });
      return;
    }
    setText((prev) =>
      prev.status === "unavailable"
        ? prev
        : {
            status: "loading",
            items:
              prev.status === "ready" || prev.status === "loading"
                ? prev.items
                : [],
          },
    );
    loadPagefind()
      .then(async (pf) => {
        const search = await pf.debouncedSearch(q);
        if (!search || seq !== textSeq.current) return;
        const datas = await Promise.all(
          search.results.slice(0, TEXT_LIMIT).map((r) => r.data()),
        );
        if (seq !== textSeq.current) return;
        setText({
          status: "ready",
          items: datas.map((d) => ({
            id: `text:${d.url}`,
            kind: "text" as const,
            title: d.meta?.title || d.url,
            href: d.url,
            excerpt: excerptSegments(d.excerpt ?? ""),
          })),
        });
      })
      .catch(() => {
        if (seq === textSeq.current) setText({ status: "unavailable" });
      });
  }, [q]);

  const groups: Group[] = useMemo(() => {
    const out: Group[] = [
      { key: "actions", label: "Actions", items: rankItems(actions, q, 20) },
      {
        key: "goto",
        label: "Go to",
        items: goItems ? rankItems(goItems, q, q ? 12 : 8) : [],
        notice: goItems
          ? undefined
          : goFailed
            ? "Couldn’t load the topic list."
            : "Loading topics…",
      },
      {
        key: "page",
        label: "This page",
        items: rankItems(headings, q, q ? 12 : 10),
      },
    ];
    if (text.status === "unavailable") {
      out.push({ key: "text", label: "Full text", items: [], notice: DEV_NOTICE });
    } else if (text.status !== "idle") {
      out.push({
        key: "text",
        label: "Full text",
        items: text.items,
        notice: text.items.length
          ? undefined
          : text.status === "loading"
            ? "Searching…"
            : "No full-text matches.",
      });
    }
    return out;
  }, [actions, goItems, goFailed, headings, q, text]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const act = flat.length ? Math.min(active, flat.length - 1) : -1;
  const optId = (i: number) => `pal-o-${i}`;

  useEffect(() => {
    if (!scrollActive.current || act < 0) return;
    scrollActive.current = false;
    document.getElementById(optId(act))?.scrollIntoView({ block: "nearest" });
  }, [act]);

  function move(delta: number) {
    if (!flat.length) return;
    scrollActive.current = true;
    setActive((act + delta + flat.length) % flat.length);
  }

  function runItem(item: PaletteItem | undefined) {
    if (!item || item.disabled) return;
    onClose();
    if (item.kind === "action") {
      runAction(actionIdOf(item));
      return;
    }
    if (!item.href) return;
    if (item.kind === "heading" && reduceMotion()) {
      // ClientRouter's hash move is instant already; this keeps the jump explicit.
      const el = document.getElementById(item.href.slice(1));
      if (el) {
        el.scrollIntoView({ block: "start" });
        history.replaceState(history.state, "", item.href);
        return;
      }
    }
    void navigate(item.href);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.isComposing) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        move(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        move(-1);
        break;
      case "Enter":
        e.preventDefault();
        runItem(flat[act]);
        break;
      case "Escape":
        e.preventDefault();
        onClose();
        break;
      case "Tab":
        // The input is the only tab stop; options are reached with the arrows.
        e.preventDefault();
        break;
    }
  }

  let index = -1;
  const total = flat.length;

  return (
    <div class="pal-panel">
      <div class="pal-in">
        <Icon name="search" />
        <input
          id="pal-input"
          name="q"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="pal-list"
          aria-autocomplete="list"
          aria-activedescendant={act >= 0 ? optId(act) : undefined}
          aria-label="Search topics, headings and actions"
          placeholder="Search topics, headings, actions…"
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          enterKeyHint="go"
          autofocus
          value={query}
          onInput={(e) => {
            setQuery((e.currentTarget as HTMLInputElement).value);
            setActive(0);
            if (listRef.current) listRef.current.scrollTop = 0;
          }}
          onKeyDown={onKeyDown}
        />
        <kbd aria-hidden="true">Esc</kbd>
      </div>
      <div
        ref={listRef}
        class="pal-list"
        id="pal-list"
        role="listbox"
        aria-label="Results"
      >
        {groups.map((g) =>
          g.items.length || g.notice ? (
            <div key={g.key} role="group" aria-labelledby={`pal-g-${g.key}`}>
              <div class="pal-g" id={`pal-g-${g.key}`} role="presentation">
                {g.label}
              </div>
              {g.items.map((item) => {
                index += 1;
                const i = index;
                const isText = item.kind === "text";
                return (
                  <div
                    key={item.id}
                    id={optId(i)}
                    role="option"
                    aria-selected={i === act}
                    aria-disabled={item.disabled ? "true" : undefined}
                    class={`pal-o${i === act ? " is-active" : ""}${isText ? " is-text" : ""}`}
                    onMouseMove={() => {
                      if (i !== act) setActive(i);
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => runItem(item)}
                  >
                    <Icon name={iconFor(item)} />
                    {isText ? (
                      <span class="pal-tx">
                        <span class="pal-t">{item.title}</span>
                        <span class="pal-x">
                          <Segments segs={(item as TextRow).excerpt} />
                        </span>
                      </span>
                    ) : (
                      <span class="pal-t">
                        <Segments segs={highlightSegments(item.title, q)} />
                      </span>
                    )}
                    {item.hint ? <span class="pal-m">{item.hint}</span> : null}
                    <kbd aria-hidden="true">↵</kbd>
                  </div>
                );
              })}
              {g.notice ? (
                <p class="pal-note" role="presentation">
                  {g.notice}
                </p>
              ) : null}
            </div>
          ) : null,
        )}
        {!total && groups.every((g) => !g.notice) ? (
          <p class="pal-empty" role="presentation">
            No results for “{query}”
          </p>
        ) : null}
      </div>
      <div class="pal-foot">
        <span aria-hidden="true">
          <kbd>↑</kbd>
          <kbd>↓</kbd> navigate
        </span>
        <span aria-hidden="true">
          <kbd>↵</kbd> open
        </span>
        <span aria-hidden="true">
          <kbd>Esc</kbd> close
        </span>
        <span class="pal-count" aria-live="polite">
          {total} result{total === 1 ? "" : "s"}
        </span>
      </div>
    </div>
  );
}

// --- the dialog shell (mounted once per host) ----------------------------------

function Palette({
  open,
  seed,
  initialQuery,
  onClose,
}: {
  open: boolean;
  seed: number;
  initialQuery: string;
  onClose: () => void;
}) {
  const dlg = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    if (open) d.querySelector<HTMLInputElement>(".pal-in input")?.focus();
  }, [open, seed]);

  return (
    <dialog
      ref={dlg}
      class="pal"
      aria-label="Command menu"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        // The dialog box fills the viewport; a click outside the panel lands on it.
        if (e.target === dlg.current) onClose();
      }}
    >
      <style>{PALETTE_CSS}</style>
      {open ? (
        <PaletteBody key={seed} initialQuery={initialQuery} onClose={onClose} />
      ) : null}
    </dialog>
  );
}

interface PaletteHostEl extends HTMLElement {
  __ipPalette?: PaletteController;
}

/** Mount (once per host element) and return the palette controller. */
export function mountPalette(host: HTMLElement): PaletteController {
  const h = host as PaletteHostEl;
  if (h.__ipPalette) return h.__ipPalette;

  let isOpen = false;
  let seed = 0;
  let initialQuery = "";
  let opener: HTMLElement | null = null;

  const paint = () =>
    render(
      <Palette
        open={isOpen}
        seed={seed}
        initialQuery={initialQuery}
        onClose={() => ctl.close()}
      />,
      host,
    );

  const ctl: PaletteController = {
    get isOpen() {
      return isOpen;
    },
    open(opts: PaletteOpenOptions = {}) {
      if (!isOpen) {
        const focused = document.activeElement;
        opener =
          opts.opener ??
          (focused instanceof HTMLElement && focused !== document.body
            ? focused
            : null);
      } else if (opts.query === undefined) {
        return;
      }
      isOpen = true;
      seed += 1;
      initialQuery = opts.query ?? "";
      paint();
    },
    close() {
      if (!isOpen) return;
      isOpen = false;
      paint();
      const back = opener;
      opener = null;
      if (back && back.isConnected) back.focus({ preventScroll: true });
    },
    toggle() {
      if (isOpen) ctl.close();
      else ctl.open();
    },
  };

  h.__ipPalette = ctl;
  paint();
  return ctl;
}

// --- styles (mock C `.cmd*`, on the global tokens) ---------------------------

const PALETTE_CSS = `
.pal {
  --pal-mono: "JetBrains Mono Variable", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 12vh 12px 12px;
  border: 0;
  background: transparent;
  color: var(--color-text);
  overflow: hidden;
}
.pal[open] { display: flex; justify-content: center; align-items: flex-start; }
.pal::backdrop { background: rgb(0 0 0 / 0.55); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); }
[data-theme="light"] .pal::backdrop { background: rgb(15 18 25 / 0.32); }
.pal-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(640px, 100%);
  max-height: 100%;
  overflow: hidden;
  border-radius: var(--radius-lg, 0.875rem);
  border: 1px solid var(--color-border-2, var(--color-border));
  background: var(--color-glass, var(--color-surface));
  backdrop-filter: blur(22px) saturate(160%);
  -webkit-backdrop-filter: blur(22px) saturate(160%);
  box-shadow:
    var(--shadow-lg, 0 30px 80px -20px rgb(0 0 0 / 0.6)),
    0 0 70px -24px var(--color-primary),
    inset 0 1px 0 var(--color-sheen, transparent);
  font-size: 13px;
  line-height: 1.5;
  transition: border-color 0.15s;
}
.pal-panel:focus-within { border-color: color-mix(in srgb, var(--color-primary) 50%, var(--color-border-2, var(--color-border))); }
.pal-i {
  width: 16px;
  height: 16px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.pal kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border: 1px solid var(--color-border-2, var(--color-border));
  border-bottom-width: 2px;
  border-radius: 5px;
  background: var(--color-surface);
  color: var(--color-text-muted);
  font: 500 11px/1 var(--pal-mono);
}
.pal-in {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 54px;
  flex: none;
  padding: 0 14px;
  border-bottom: 1px solid var(--color-border);
}
.pal-in .pal-i { width: 18px; height: 18px; color: var(--color-primary); }
.pal-in input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: none;
  color: var(--color-text);
  font: inherit;
  font-size: 15px;
}
.pal-in input::placeholder { color: var(--color-text-faint, var(--color-text-muted)); opacity: 1; }
.pal-list {
  flex: 1 1 auto;
  min-height: 0;
  max-height: min(400px, 56vh);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 6px;
}
.pal-g {
  padding: 10px 10px 6px;
  font: 600 10.5px/1 var(--pal-mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-faint, var(--color-text-muted));
}
.pal-o {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 38px;
  padding: 6px 10px;
  border-radius: var(--radius-md, 0.625rem);
  color: var(--color-text-muted);
  font-size: 13.5px;
  cursor: pointer;
}
.pal-o .pal-i { color: var(--color-text-faint, var(--color-text-muted)); }
.pal-t { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pal-t mark, .pal-x mark { background: none; color: var(--color-primary); font-weight: 600; }
.pal-m {
  flex: none;
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: 11px/1.2 var(--pal-mono);
  color: var(--color-text-faint, var(--color-text-muted));
}
.pal-o kbd { visibility: hidden; }
.pal-o.is-active { background: color-mix(in srgb, var(--color-text) 7%, transparent); color: var(--color-text); }
.pal-o.is-active::before {
  content: "";
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 2px;
  border-radius: 2px;
  background: var(--grad-primary, var(--color-primary));
}
.pal-o.is-active .pal-i { color: var(--color-primary); }
.pal-o.is-active kbd { visibility: visible; }
.pal-o[aria-disabled="true"] { cursor: default; color: var(--color-text-faint, var(--color-text-muted)); }
.pal-o[aria-disabled="true"] kbd { visibility: hidden; }
.pal-o.is-text { align-items: flex-start; padding-top: 9px; padding-bottom: 9px; }
.pal-o.is-text .pal-i { margin-top: 2px; }
.pal-tx { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.pal-x {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--color-text-muted);
}
.pal-note, .pal-empty { margin: 0; color: var(--color-text-faint, var(--color-text-muted)); }
.pal-note { padding: 6px 10px 8px; font-size: 12.5px; }
.pal-empty { padding: 28px; text-align: center; }
.pal-foot {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: none;
  padding: 9px 14px;
  border-top: 1px solid var(--color-border);
  font-size: 12px;
  color: var(--color-text-faint, var(--color-text-muted));
  background: color-mix(in srgb, var(--color-bg) 35%, transparent);
}
.pal-foot span { display: inline-flex; align-items: center; gap: 4px; }
.pal-count { margin-left: auto; font: 11px var(--pal-mono); }
@media (pointer: coarse) {
  .pal-o { min-height: 44px; }
  .pal-in input { font-size: 16px; }
}
@media (max-width: 719px) {
  .pal { padding-top: 10px; }
  .pal-foot span:not(.pal-count) { display: none; }
  .pal-t {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    white-space: normal;
    line-height: 1.35;
  }
  .pal-m { max-width: 34%; }
}
@media (prefers-reduced-motion: no-preference) {
  .pal[open] .pal-panel { animation: pal-in 0.2s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
  .pal[open]::backdrop { animation: pal-fade 0.16s ease both; }
}
@keyframes pal-in { from { opacity: 0; transform: translateY(-6px) scale(0.985); } }
@keyframes pal-fade { from { opacity: 0; } }
`;
