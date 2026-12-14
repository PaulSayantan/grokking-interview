/**
 * quickcheck-loader.ts — the only section-quick-check code in the study page's
 * initial bundle (Task 1.4, CONTRACT.md §15 "Section quick check").
 *
 * Tiny and vanilla. It:
 *  - imports `quickcheck.css` STATICALLY, so the build links that stylesheet in the
 *    page head and the build-time placeholders (`plugins/rehype-section-checks.mjs`)
 *    are styled, at their fixed collapsed height, before any script runs;
 *  - toggles a `.qc` on a click on its `.qc__open` (delegated on `document`, so
 *    placeholders swapped in by ClientRouter need no rebind). The FIRST open
 *    `import()`s `QuickCheck.tsx` and mounts it into that placeholder's `.qc__panel`;
 *    nothing is fetched before that (the island then fetches the pool, and the
 *    explanations only on the first answer);
 *  - paints each placeholder's saved self-rating chip from `ip:confidence:v1` on
 *    every `astro:page-load`, on `ip:confidence` and on a cross-tab `storage` event;
 *  - unmounts every mounted island on `astro:before-swap`.
 *
 * Page data comes from the study page's wrapper attributes, read with
 * `document.querySelector("[data-pool]")`: `data-topic` (`<domain>/<slug>`),
 * `data-pool` and `data-explanations` (CONTRACT §15, plan "Shared DOM contracts").
 *
 * Open/closed state lives in a WeakMap keyed by the element, never read back from
 * the DOM, so a page that ClientRouter swaps in starts closed, exactly as its
 * server HTML says (`aria-expanded="false"`, panel `hidden`). It binds no key
 * handler (WCAG 2.1.4): the toggle is a native button. Every binding is guarded by a
 * window flag, so re-running this module is a no-op.
 *
 * To open a check from elsewhere (the outline's "Section nn drill" card), click its
 * button when it is closed:
 *   `const b = qc.querySelector(".qc__open"); if (b?.getAttribute("aria-expanded") !== "true") b.click();`
 */
import "../styles/quickcheck.css";
import { CONFIDENCE_KEY, readConfidence, type Confidence } from "@lib/stores";
import type { QuickCheckHandle } from "../components/QuickCheck.tsx";

type IslandModule = typeof import("../components/QuickCheck.tsx");

interface LoaderWindow extends Window {
  __ipQuickCheck?: boolean;
}

/** Mirrors `RATINGS` in QuickCheck.tsx (kept here so the chip needs no island). */
const RATING_LABEL: Record<Confidence, string> = {
  review: "Needs review",
  shaky: "Shaky",
  ready: "Interview ready",
};

let mod: IslandModule | null = null;
let loading: Promise<IslandModule> | null = null;

function load(): Promise<IslandModule> {
  loading ??= import("../components/QuickCheck.tsx").then(
    (m) => (mod = m),
    (err) => {
      loading = null; // a failed chunk fetch (offline) may succeed next time
      throw err;
    },
  );
  return loading;
}

/** Per-placeholder state, keyed by element: a swapped-in page starts clean. */
const openState = new WeakMap<HTMLElement, boolean>();
const mounting = new WeakSet<HTMLElement>();
/** panel -> island. Strong refs on purpose: every entry is unmounted on swap. */
const mounted = new Map<HTMLElement, QuickCheckHandle>();

interface PageContext {
  topicKey: string;
  poolUrl: string;
  explanationsUrl: string;
}

function pageContext(): PageContext | null {
  const el = document.querySelector<HTMLElement>("[data-pool]");
  const topicKey = el?.dataset.topic;
  const poolUrl = el?.dataset.pool;
  const explanationsUrl = el?.dataset.explanations;
  if (!topicKey || !poolUrl || !explanationsUrl) return null;
  return { topicKey, poolUrl, explanationsUrl };
}

/**
 * The article's headings, in order: the placeholder's root-level siblings (the
 * plugin walks the same root-level children), for `sectionOwners`.
 */
function headingsAround(qc: HTMLElement): { depth: number; slug: string }[] {
  const out: { depth: number; slug: string }[] = [];
  for (const el of Array.from(qc.parentElement?.children ?? [])) {
    const m = el.tagName.match(/^H([1-6])$/);
    if (m && el.id) out.push({ depth: Number(m[1]), slug: el.id });
  }
  return out;
}

const panelOf = (qc: HTMLElement) => qc.querySelector<HTMLElement>(":scope > .qc__panel");

function setOpen(qc: HTMLElement, btn: HTMLElement, panel: HTMLElement, open: boolean): void {
  openState.set(qc, open);
  btn.setAttribute("aria-expanded", open ? "true" : "false");
  panel.hidden = !open;
  qc.toggleAttribute("data-qc-open", open);
}

/** A plain message in the panel (before the island exists, or when it cannot load). */
function message(panel: HTMLElement, text: string, retry?: () => void): void {
  const p = document.createElement("p");
  p.className = "qc-isl__msg";
  p.setAttribute("role", retry ? "alert" : "status");
  p.textContent = text;
  if (retry) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "qc-btn";
    b.textContent = "Try again";
    b.addEventListener("click", retry, { once: true });
    p.append(" ", b);
  }
  const wrap = document.createElement("div");
  wrap.className = "qc-isl";
  wrap.append(p);
  panel.replaceChildren(wrap);
}

async function mount(qc: HTMLElement, btn: HTMLElement, panel: HTMLElement): Promise<void> {
  if (mounted.has(panel) || mounting.has(panel)) return;
  const ctx = pageContext();
  const sectionId = qc.dataset.qcSection;
  if (!ctx || !sectionId) {
    message(panel, "Quick check isn’t available on this page.");
    return;
  }
  mounting.add(panel);
  if (!mod) message(panel, "Loading quick check…");
  try {
    const m = await load();
    if (!panel.isConnected) return;
    mounted.set(
      panel,
      m.mountQuickCheck(panel, { ...ctx, sectionId, headings: headingsAround(qc), opener: btn }),
    );
  } catch {
    if (panel.isConnected) {
      message(panel, "Couldn’t load the quick check.", () => void mount(qc, btn, panel));
    }
  } finally {
    mounting.delete(panel);
  }
}

function onClick(e: MouseEvent): void {
  const btn = (e.target as Element | null)?.closest?.<HTMLElement>(".qc > .qc__open");
  if (!btn) return;
  const qc = btn.parentElement;
  const panel = qc ? panelOf(qc) : null;
  if (!qc || !panel) return;
  const open = !(openState.get(qc) ?? false);
  setOpen(qc, btn, panel, open);
  if (open) void mount(qc, btn, panel);
}

/** The saved self-rating, as a chip on the collapsed row. Derived from the store. */
function paintRatings(): void {
  const qcs = document.querySelectorAll<HTMLElement>(".qc[data-qc-section]");
  if (!qcs.length) return;
  const ctx = pageContext();
  const marks = ctx ? readConfidence(ctx.topicKey) : {};
  for (const qc of Array.from(qcs)) {
    const value = marks[qc.dataset.qcSection ?? ""];
    let chip = qc.querySelector<HTMLElement>(":scope > .qc__rating");
    if (!value) {
      chip?.remove();
      qc.removeAttribute("data-qc-rating");
      continue;
    }
    if (!chip) {
      chip = document.createElement("span");
      chip.className = "qc__rating";
      qc.insertBefore(chip, panelOf(qc));
    }
    const sr = document.createElement("span");
    sr.className = "qc-sr";
    sr.textContent = "Your rating: ";
    const dot = document.createElement("span");
    dot.className = "qc__rating-dot";
    dot.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.className = "qc__rating-label";
    label.textContent = RATING_LABEL[value];
    chip.replaceChildren(sr, dot, label);
    chip.dataset.value = value;
    qc.dataset.qcRating = value;
  }
}

function unmountAll(): void {
  for (const handle of mounted.values()) handle.unmount();
  mounted.clear();
}

function bind(): void {
  const w = window as LoaderWindow;
  if (w.__ipQuickCheck) return;
  w.__ipQuickCheck = true;

  document.addEventListener("click", onClick);
  document.addEventListener("astro:page-load", paintRatings);
  document.addEventListener("astro:before-swap", unmountAll);
  document.addEventListener("ip:confidence", paintRatings);
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key === CONFIDENCE_KEY) paintRatings();
  });
}

bind();
// The first `astro:page-load` may already have fired before this module ran.
paintRatings();
