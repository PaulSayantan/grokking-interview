/**
 * study-shell.ts — the Command study page's behaviour (Task 1.3, CONTRACT.md §15.10).
 *
 * Vanilla, small, and bundled into the study page only. It drives:
 *  - the SCROLL-SPY: the current `## H2` (the route row gets `aria-current="location"`,
 *    the `Section nn / N` chip and the outline follow) and, inside it, the current
 *    `### H3` (one route tick per H3, filled as you pass it; the outline's marker);
 *  - the header's 2px progress line (`--hdr-progress` on <html>, a unitless 0-1) and
 *    the outline's `% read · min left`;
 *  - the route panel: status glyphs from the stores, the readiness meter, the filter,
 *    the All / Review / Saved views and the save stars (`toggleSaved`);
 *  - the outline's Outline / Notes panes, the notes (debounced `writeNote`, Copy, Export
 *    `.md`) and the "Section nn drill" card, which opens that section's quick check;
 *  - the two sheets below the panel breakpoints (native modal <dialog>s): a panel's
 *    inner node is MOVED into the dialog on open and back on close.
 *
 * STATUS VOCABULARY (spec §5, the honesty gate): `Interview ready` / `Shaky` /
 * `Needs review` come only from `ip:confidence:v1`, `Read` only from `ip:read:v1`, and
 * anything else is `Not marked`. Never "Unread". Readiness counts only `ready` marks on
 * sections that have a quick check. This module never imports the retrieval module
 * (`@lib/progress`): reading coverage must not reach mastery, SRS or the streak.
 *
 * RULES. Every document/window listener is bound ONCE per window (`__ipStudyShell`).
 * Page state is rebuilt on every `astro:page-load` from the page's build-time
 * `data-sp-*` attributes and the stores; it is never derived from rendered text or
 * read back from the DOM's own state. No key is bound anywhere (WCAG 2.1.4): every
 * control is a native button, link, input or textarea, and the sheets' Esc is the
 * <dialog>'s own.
 */
import { READ_KEY, readStore, sectionsFor } from "@lib/reading";
// The OS preference OR the reader's "Reduce motion & 3D" (html[data-motion]).
import { prefersReducedMotion } from "@lib/motion";
import {
  CONFIDENCE_KEY,
  NOTES_KEY,
  SAVED_KEY,
  readConfidence,
  readNote,
  readSaved,
  toggleSaved,
  writeNote,
  type Confidence,
} from "@lib/stores";

type Status = Confidence | "read" | "none";
type View = "all" | "review" | "saved";
type Pane = "outline" | "notes";
type SheetKind = "route" | "outline";

/** The words a row may say about a section (spec §5). Nothing else is ever printed. */
const STATUS_LABEL: Record<Status, string> = {
  ready: "Interview ready",
  shaky: "Shaky",
  review: "Needs review",
  read: "Read",
  none: "Not marked",
};

/** Mirrors `QC_MAX` in QuickCheck.tsx (asserted by study-surface.test.ts): the most
 *  questions one quick check serves, so the drill card never promises more. */
const QC_SERVED_MAX = 3;
/** The notes save after this long without a keystroke. */
const NOTE_DEBOUNCE_MS = 500;
/** How far below the header a heading must reach to count as "being read". */
const SPY_LINE_PX = 96;

interface Section {
  id: string;
  n: string;
  title: string;
  heading: HTMLElement;
  h3: HTMLElement[];
  row: HTMLElement | null;
  link: HTMLAnchorElement | null;
  glyph: SVGUseElement | null;
  statusOut: HTMLElement | null;
  star: HTMLButtonElement | null;
  ticks: HTMLElement[];
  olList: HTMLElement | null;
  olLinks: HTMLAnchorElement[];
  rateable: boolean;
  status: Status;
  saved: boolean;
}

interface PageState {
  page: HTMLElement;
  topicKey: string;
  slug: string;
  title: string;
  minutes: number;
  prose: HTMLElement | null;
  sections: Section[];
  routeHome: HTMLElement | null;
  routeIn: HTMLElement | null;
  outlineHome: HTMLElement | null;
  outlineIn: HTMLElement | null;
  sheets: Record<SheetKind, HTMLDialogElement | null>;
  openers: Record<SheetKind, HTMLElement | null>;
  filter: HTMLInputElement | null;
  empty: HTMLElement | null;
  cur: number;
  curH3: number;
  pct: number;
  view: View;
  noteTimer: number | null;
  notePending: string | null;
}

interface ShellWindow extends Window {
  __ipStudyShell?: boolean;
}

let state: PageState | null = null;
let frame = 0;

const DESKTOP = "(min-width: 1024px)";
const WIDE = "(min-width: 1280px)";

const pad = (n: number) => String(n).padStart(2, "0");
const qs = <T extends Element = HTMLElement>(root: ParentNode, sel: string) =>
  root.querySelector<T>(sel);
const qsa = <T extends Element = HTMLElement>(root: ParentNode, sel: string) =>
  Array.from(root.querySelectorAll<T>(sel));

function headerHeight(): number {
  const h = document.querySelector<HTMLElement>("body > header.app-hdr");
  return h ? h.getBoundingClientRect().height : 56;
}

/** The one polite announcer the shell already owns (BaseLayout's `#tools-live`). */
function announce(msg: string): void {
  const live = document.getElementById("tools-live");
  if (!live) return;
  live.textContent = "";
  window.setTimeout(() => {
    live.textContent = msg;
  }, 60);
}

// --- building the page state ------------------------------------------------

function build(page: HTMLElement): PageState {
  const topicKey = page.dataset.topic ?? "";
  const sections: Section[] = [];
  for (const row of qsa(page, "[data-sp-row]")) {
    const id = row.dataset.spRow ?? "";
    const heading = id ? document.getElementById(id) : null;
    if (!heading) continue;
    const olList = qs(page, `[data-sp-ol="${CSS.escape(id)}"]`);
    const olLinks = olList ? qsa<HTMLAnchorElement>(olList, "a[data-sp-h3]") : [];
    const h3 = olLinks
      .map((a) => document.getElementById(a.dataset.spH3 ?? ""))
      .filter((el): el is HTMLElement => !!el);
    sections.push({
      id,
      n: olList?.dataset.spOlN ?? pad(sections.length + 1),
      title: olList?.dataset.spOlTitle ?? "",
      heading,
      h3,
      row,
      link: qs<HTMLAnchorElement>(row, ".rt-link"),
      glyph: qs<SVGUseElement>(row, "[data-sp-glyph]"),
      statusOut: qs(row, "[data-sp-status]"),
      star: qs<HTMLButtonElement>(row, "[data-sp-star]"),
      ticks: qsa(row, ".rt-ticks > i"),
      olList,
      olLinks,
      rateable: row.hasAttribute("data-sp-rateable"),
      status: "none",
      saved: false,
    });
  }
  return {
    page,
    topicKey,
    slug: page.dataset.spSlug ?? "topic",
    title: page.dataset.spTitle ?? "",
    minutes: Number(page.dataset.spMinutes ?? "0") || 0,
    prose: qs(page, ".study-prose"),
    sections,
    routeHome: qs(page, "[data-sp-route]"),
    routeIn: qs(page, "[data-sp-route-in]"),
    outlineHome: qs(page, "[data-sp-outline]"),
    outlineIn: qs(page, "[data-sp-outline-in]"),
    sheets: {
      route: qs<HTMLDialogElement>(page, 'dialog[data-sp-sheet="route"]'),
      outline: qs<HTMLDialogElement>(page, 'dialog[data-sp-sheet="outline"]'),
    },
    openers: { route: null, outline: null },
    filter: qs<HTMLInputElement>(page, "[data-sp-filter]"),
    empty: qs(page, "[data-sp-empty]"),
    cur: -1,
    curH3: -2,
    pct: -1,
    view: "all",
    noteTimer: null,
    notePending: null,
  };
}

function init(): void {
  const page = document.querySelector<HTMLElement>(".study-page[data-topic]");
  if (!page) {
    state = null;
    return;
  }
  if (state?.page === page) return; // already hydrated (module eval + page-load)
  state = build(page);
  for (const kind of ["route", "outline"] as const) bindSheet(kind);
  paintStatus();
  hydrateNotes();
  setPane("outline");
  spy(true);
}

// --- statuses, readiness, views ----------------------------------------------

function paintStatus(): void {
  const s = state;
  if (!s) return;
  const conf = readConfidence(s.topicKey);
  const read = new Set(sectionsFor(readStore(READ_KEY), s.topicKey));
  const saved = new Set(readSaved(s.topicKey));
  let ready = 0;
  let rateable = 0;
  let review = 0;
  for (const sec of s.sections) {
    const c = conf[sec.id];
    sec.status = c ?? (read.has(sec.id) ? "read" : "none");
    sec.saved = saved.has(sec.id);
    if (sec.link) sec.link.dataset.status = sec.status;
    sec.glyph?.setAttribute("href", `#sp-g-${sec.status}`);
    if (sec.statusOut) sec.statusOut.textContent = `, ${STATUS_LABEL[sec.status]}`;
    if (sec.star) sec.star.setAttribute("aria-pressed", sec.saved ? "true" : "false");
    if (sec.rateable) {
      rateable += 1;
      if (c === "ready") ready += 1;
    }
    if (c === "shaky" || c === "review") review += 1;
  }
  const frac = rateable > 0 ? ready / rateable : 0;
  for (const el of qsa(s.page, "[data-sp-ready-n]")) el.textContent = String(ready);
  for (const el of qsa(s.page, "[data-sp-ready-pct]")) el.textContent = `${Math.round(frac * 100)}%`;
  for (const el of qsa(s.page, "[data-sp-ready-bar]")) el.style.setProperty("--sp-ready", frac.toFixed(4));
  const counts: Record<"review" | "saved", number> = { review, saved: saved.size };
  for (const el of qsa(s.page, "[data-sp-view-n]")) {
    const key = el.dataset.spViewN as "review" | "saved";
    // Saved ids are counted only for sections that exist on this page.
    const n = key === "saved" ? s.sections.filter((x) => x.saved).length : counts[key];
    el.textContent = n > 0 ? String(n) : "";
  }
  applyFilter();
}

function applyFilter(): void {
  const s = state;
  if (!s) return;
  const q = (s.filter?.value ?? "").trim().toLowerCase();
  let shown = 0;
  for (const sec of s.sections) {
    const row = sec.row;
    if (!row) continue;
    const text = row.dataset.spMatch ?? "";
    const inView =
      s.view === "all" ||
      (s.view === "review" && (sec.status === "shaky" || sec.status === "review")) ||
      (s.view === "saved" && sec.saved);
    const visible = inView && (!q || text.includes(q));
    row.hidden = !visible;
    if (visible) shown += 1;
  }
  if (s.empty) {
    s.empty.hidden = shown > 0;
    s.empty.textContent = q
      ? "No sections match."
      : s.view === "review"
        ? "Nothing to review. Rate a section in its quick check."
        : s.view === "saved"
          ? "Nothing saved yet. Use a row's star to keep a section here."
          : "No sections.";
  }
}

function setView(view: View): void {
  const s = state;
  if (!s) return;
  s.view = view;
  for (const b of qsa(s.page, "[data-sp-view]")) {
    b.setAttribute("aria-pressed", b.dataset.spView === view ? "true" : "false");
  }
  applyFilter();
}

function setPane(pane: Pane): void {
  const s = state;
  if (!s) return;
  for (const b of qsa(s.page, "[data-sp-pane]")) {
    b.setAttribute("aria-pressed", b.dataset.spPane === pane ? "true" : "false");
  }
  for (const body of qsa(s.page, "[data-sp-pane-body]")) {
    body.hidden = body.dataset.spPaneBody !== pane;
  }
  if (pane === "outline") placeMarker();
}

// --- the scroll-spy ---------------------------------------------------------

function spy(force = false): void {
  const s = state;
  if (!s || !s.sections.length) return;
  const line = headerHeight() + SPY_LINE_PX;
  let idx = 0;
  for (let i = 0; i < s.sections.length; i++) {
    if (s.sections[i].heading.getBoundingClientRect().top <= line) idx = i;
    else break;
  }
  const doc = document.documentElement;
  if (window.innerHeight + window.scrollY >= doc.scrollHeight - 4) idx = s.sections.length - 1;
  const sec = s.sections[idx];
  let h3 = -1;
  for (let k = 0; k < sec.h3.length; k++) {
    if (sec.h3[k].getBoundingClientRect().top <= line) h3 = k;
    else break;
  }
  const moved = idx !== s.cur;
  if (moved || force) setCurrent(idx);
  if (moved || force || h3 !== s.curH3) setH3(h3);
  progress(line);
}

function setCurrent(idx: number): void {
  const s = state;
  if (!s) return;
  const prev = s.sections[s.cur];
  if (prev && s.cur !== idx) {
    prev.link?.removeAttribute("aria-current");
    for (const t of prev.ticks) t.classList.remove("is-on");
    if (prev.olList) prev.olList.hidden = true;
  }
  s.cur = idx;
  s.curH3 = -2;
  const sec = s.sections[idx];
  sec.link?.setAttribute("aria-current", "location");
  if (sec.olList) sec.olList.hidden = false;
  for (const el of qsa(s.page, "[data-sp-chip-sec]")) el.textContent = `Section ${sec.n}`;
  const olN = qs(s.page, "[data-sp-ol-n]");
  const olT = qs(s.page, "[data-sp-ol-t]");
  if (olN) olN.textContent = sec.n;
  if (olT) olT.textContent = sec.title;
  const none = qs(s.page, "[data-sp-ol-none]");
  if (none) none.hidden = sec.h3.length > 0;
  paintDrill(sec);
  keepRowInView(sec);
  // `ip:read:v1` may have gained the section just left: repaint the glyphs.
  paintStatus();
}

function setH3(h3: number): void {
  const s = state;
  if (!s) return;
  const sec = s.sections[s.cur];
  if (!sec) return;
  s.curH3 = h3;
  sec.ticks.forEach((t, k) => t.classList.toggle("is-on", k <= h3));
  sec.olLinks.forEach((a, k) => {
    const on = k === h3;
    a.classList.toggle("is-active", on);
    if (on) a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
  });
  placeMarker();
}

function placeMarker(): void {
  const s = state;
  if (!s) return;
  const marker = qs(s.page, "[data-sp-ol-marker]");
  if (!marker) return;
  const sec = s.sections[s.cur];
  const a = sec && s.curH3 >= 0 ? sec.olLinks[s.curH3] : undefined;
  if (!a || !a.offsetParent) {
    marker.classList.remove("is-on");
    return;
  }
  marker.style.setProperty("--sp-mk-y", `${a.offsetTop}px`);
  marker.style.setProperty("--sp-mk-h", `${a.offsetHeight}px`);
  marker.classList.add("is-on");
}

function progress(line: number): void {
  const s = state;
  if (!s || !s.prose) return;
  const r = s.prose.getBoundingClientRect();
  const span = Math.max(1, r.height - window.innerHeight + line);
  const p = Math.min(1, Math.max(0, (line - r.top) / span));
  document.documentElement.style.setProperty("--hdr-progress", p.toFixed(4));
  const pct = Math.round(p * 100);
  if (pct === s.pct) return;
  s.pct = pct;
  const bar = qs(s.page, "[data-sp-ol-bar]");
  bar?.style.setProperty("--sp-p", p.toFixed(4));
  const out = qs(s.page, "[data-sp-ol-pct]");
  if (out) {
    const left = Math.max(0, Math.ceil(s.minutes * (1 - p)));
    out.textContent = s.minutes > 0 ? `${pct}% read · ${left} min left` : `${pct}% read`;
  }
}

/** The route list scrolls on its own; keep the current row in its view (never the page's). */
function keepRowInView(sec: Section): void {
  const s = state;
  const row = sec.row;
  if (!s || !row || row.hidden) return;
  const list = row.closest<HTMLElement>("[data-sp-list]");
  if (!list || list.clientHeight === 0) return;
  const top = row.offsetTop - list.offsetTop;
  const bottom = top + row.offsetHeight;
  if (top < list.scrollTop + 8) list.scrollTop = Math.max(0, top - 8);
  else if (bottom > list.scrollTop + list.clientHeight - 8) {
    list.scrollTop = bottom - list.clientHeight + 8;
  }
}

function schedule(): void {
  if (frame) return;
  frame = window.requestAnimationFrame(() => {
    frame = 0;
    spy();
  });
}

// --- the drill card ---------------------------------------------------------

function quickCheckFor(sec: Section): HTMLElement | null {
  return state ? qs(state.page, `.qc[data-qc-section="${CSS.escape(sec.id)}"]`) : null;
}

function paintDrill(sec: Section): void {
  const s = state;
  if (!s) return;
  const card = qs(s.page, "[data-sp-drill]");
  if (!card) return;
  const qc = quickCheckFor(sec);
  const served = qc ? Math.min(Number(qc.dataset.qcCount ?? "0") || 0, QC_SERVED_MAX) : 0;
  card.hidden = served < 1;
  if (served < 1) return;
  const n = qs(card, "[data-sp-drill-n]");
  if (n) n.textContent = `Section ${sec.n}`;
  const txt = qs(card, "[data-sp-drill-txt]");
  if (txt) {
    txt.textContent = `${served} ${served === 1 ? "question" : "questions"} on this section. Locks in what you just read.`;
  }
}

function openDrill(): void {
  const s = state;
  if (!s) return;
  const sec = s.sections[s.cur];
  const qc = sec ? quickCheckFor(sec) : null;
  if (!qc) return;
  if (s.sheets.outline?.open) s.sheets.outline.close();
  const top = qc.getBoundingClientRect().top + window.scrollY - headerHeight() - 16;
  window.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  const btn = qs<HTMLButtonElement>(qc, ".qc__open");
  if (!btn) return;
  if (btn.getAttribute("aria-expanded") !== "true") btn.click();
  btn.focus({ preventScroll: true });
}

// --- notes ------------------------------------------------------------------

function notesEl(): HTMLTextAreaElement | null {
  return state ? qs<HTMLTextAreaElement>(state.page, "[data-sp-notes]") : null;
}

function syncNoteButtons(text: string): void {
  const s = state;
  if (!s) return;
  for (const b of qsa<HTMLButtonElement>(s.page, "[data-sp-notes-copy], [data-sp-notes-export]")) {
    b.disabled = text.length === 0;
  }
}

function noteStatus(msg: string): void {
  const out = state ? qs(state.page, "[data-sp-notes-status]") : null;
  if (out) out.textContent = msg;
}

function hydrateNotes(): void {
  const ta = notesEl();
  if (!ta || !state) return;
  const text = readNote(state.topicKey);
  ta.value = text;
  syncNoteButtons(text);
}

function queueNote(text: string): void {
  const s = state;
  if (!s) return;
  s.notePending = text;
  syncNoteButtons(text);
  noteStatus("Saving…");
  if (s.noteTimer !== null) window.clearTimeout(s.noteTimer);
  s.noteTimer = window.setTimeout(flushNote, NOTE_DEBOUNCE_MS);
}

function flushNote(): void {
  const s = state;
  if (!s) return;
  if (s.noteTimer !== null) window.clearTimeout(s.noteTimer);
  s.noteTimer = null;
  if (s.notePending === null) return;
  writeNote(s.topicKey, s.notePending);
  s.notePending = null;
  noteStatus("Saved in this browser.");
}

async function copyNotes(btn: HTMLButtonElement): Promise<void> {
  const ta = notesEl();
  if (!ta || !ta.value) return;
  const label = qs(btn, "[data-sp-notes-copy-label]");
  try {
    if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
    await navigator.clipboard.writeText(ta.value);
    if (label) {
      label.textContent = "Copied";
      window.setTimeout(() => {
        label.textContent = "Copy";
      }, 1600);
    }
    announce("Notes copied.");
  } catch {
    ta.focus();
    ta.select();
    announce("Copy is blocked here. The notes are selected: press Command C or Control C.");
  }
}

function exportNotes(): void {
  const s = state;
  const ta = notesEl();
  if (!s || !ta || !ta.value) return;
  flushNote();
  const body = `# ${s.title} · notes\n\n${ta.value.replace(/\s+$/, "")}\n`;
  const url = URL.createObjectURL(new Blob([body], { type: "text/markdown;charset=utf-8" }));
  const name = `${s.slug}-notes.md`;
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.hidden = true;
  // Keep ClientRouter's document-level link handler away from this click.
  a.addEventListener("click", (e) => e.stopPropagation());
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  announce(`Notes exported as ${name}.`);
}

// --- the sheets -------------------------------------------------------------

function bindSheet(kind: SheetKind): void {
  const dlg = state?.sheets[kind];
  if (!dlg || dlg.dataset.bound) return;
  dlg.dataset.bound = "1";
  dlg.addEventListener("close", () => {
    const s = state;
    if (!s || s.sheets[kind] !== dlg) return;
    const inner = kind === "route" ? s.routeIn : s.outlineIn;
    const home = kind === "route" ? s.routeHome : s.outlineHome;
    if (inner && home && inner.parentElement !== home) home.append(inner);
    s.openers[kind]?.setAttribute("aria-expanded", "false");
    s.openers[kind] = null;
    window.requestAnimationFrame(() => spy(true));
  });
  dlg.addEventListener("click", (e) => {
    // The panel fills the dialog, so a click ON the dialog landed on the backdrop.
    if (e.target === dlg) dlg.close();
  });
}

function openSheet(kind: SheetKind, opener: HTMLElement): void {
  const s = state;
  if (!s) return;
  const dlg = s.sheets[kind];
  const inner = kind === "route" ? s.routeIn : s.outlineIn;
  if (!dlg || !inner || dlg.open) return;
  const other = s.sheets[kind === "route" ? "outline" : "route"];
  if (other?.open) other.close();
  dlg.append(inner);
  s.openers[kind] = opener;
  opener.setAttribute("aria-expanded", "true");
  dlg.showModal();
  if (kind === "outline") placeMarker();
  else if (s.sections[s.cur]) keepRowInView(s.sections[s.cur]);
  qs(dlg, "[data-sp-sheet-close]")?.focus();
}

function closeSheets(): void {
  const s = state;
  if (!s) return;
  for (const kind of ["route", "outline"] as const) {
    const dlg = s.sheets[kind];
    if (dlg?.open) dlg.close();
  }
}

/** A heading link inside an open sheet: close the sheet first, then let the hash move. */
function jumpFromSheet(a: HTMLAnchorElement, dlg: HTMLDialogElement): void {
  const id = decodeURIComponent((a.getAttribute("href") ?? "").slice(1));
  const target = id ? document.getElementById(id) : null;
  dlg.close();
  if (!target) return;
  if (location.hash === `#${id}`) {
    const top = target.getBoundingClientRect().top + window.scrollY - headerHeight() - 24;
    window.scrollTo({ top, behavior: "auto" });
  } else {
    location.hash = id;
  }
}

// --- one set of listeners per window -----------------------------------------

function onClick(e: MouseEvent): void {
  const s = state;
  if (!s) return;
  const t = e.target instanceof Element ? e.target : null;
  if (!t || !s.page.contains(t)) return;

  const sheetLink = t.closest<HTMLAnchorElement>('a[href^="#"]');
  const sheet = sheetLink?.closest<HTMLDialogElement>("dialog.sp-sheet[open]");
  if (sheetLink && sheet) {
    e.preventDefault();
    jumpFromSheet(sheetLink, sheet);
    return;
  }
  const star = t.closest<HTMLButtonElement>("[data-sp-star]");
  if (star) {
    toggleSaved(s.topicKey, star.dataset.spStar ?? "");
    paintStatus();
    return;
  }
  const view = t.closest<HTMLElement>("[data-sp-view]");
  if (view) {
    setView((view.dataset.spView as View) ?? "all");
    return;
  }
  const pane = t.closest<HTMLElement>("[data-sp-pane]");
  if (pane) {
    setPane((pane.dataset.spPane as Pane) ?? "outline");
    return;
  }
  const open = t.closest<HTMLElement>("[data-sp-open]");
  if (open) {
    openSheet(open.dataset.spOpen === "route" ? "route" : "outline", open);
    return;
  }
  if (t.closest("[data-sp-sheet-close]")) {
    t.closest<HTMLDialogElement>("dialog.sp-sheet")?.close();
    return;
  }
  if (t.closest("[data-sp-drill-open]")) {
    openDrill();
    return;
  }
  const copy = t.closest<HTMLButtonElement>("[data-sp-notes-copy]");
  if (copy) {
    void copyNotes(copy);
    return;
  }
  if (t.closest("[data-sp-notes-export]")) exportNotes();
}

function onInput(e: Event): void {
  const s = state;
  const t = e.target;
  if (!s || !(t instanceof HTMLElement) || !s.page.contains(t)) return;
  if (t.matches("[data-sp-filter]")) applyFilter();
  else if (t instanceof HTMLTextAreaElement && t.matches("[data-sp-notes]")) queueNote(t.value);
}

function onStorage(e: StorageEvent): void {
  if (!state) return;
  if (e.key === CONFIDENCE_KEY || e.key === SAVED_KEY || e.key === READ_KEY || e.key === null) {
    paintStatus();
  }
  if (e.key === NOTES_KEY) {
    const ta = notesEl();
    if (ta && document.activeElement !== ta && state.notePending === null) hydrateNotes();
  }
}

function teardown(): void {
  flushNote();
  closeSheets();
  document.documentElement.style.removeProperty("--hdr-progress");
  if (frame) window.cancelAnimationFrame(frame);
  frame = 0;
  state = null;
}

const w = window as ShellWindow;
if (!w.__ipStudyShell) {
  w.__ipStudyShell = true;
  document.addEventListener("astro:page-load", init);
  document.addEventListener("astro:before-preparation", closeSheets);
  document.addEventListener("astro:before-swap", teardown);
  document.addEventListener("click", onClick);
  document.addEventListener("input", onInput);
  document.addEventListener("ip:confidence", paintStatus);
  document.addEventListener("ip:read", paintStatus);
  window.addEventListener("storage", onStorage);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", () => {
    if (state) state.curH3 = -2;
    schedule();
  });
  window.addEventListener("pagehide", flushNote);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushNote();
  });
  // A sheet is a below-breakpoint surface: close it when the viewport grows past.
  window.matchMedia(DESKTOP).addEventListener("change", (e) => {
    if (e.matches && state?.sheets.route?.open) state.sheets.route.close();
  });
  window.matchMedia(WIDE).addEventListener("change", (e) => {
    if (e.matches && state?.sheets.outline?.open) state.sheets.outline.close();
  });
}
init();
