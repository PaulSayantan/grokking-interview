# Web redesign "Command" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.
> Spec: `docs/superpowers/specs/2026-12-15-web-redesign-command-design.md` (decisions D1–D8).
> Visual source of truth: `docs/superpowers/specs/assets/2026-12-15-mock-c-command.html`.

**Goal:** re-skin and re-lay-out the whole `web/` app in Direction C "Command", with the new learner tools, in four shippable phases.

**Architecture:** Phase 0 replaces the token values in `global.css`, rebuilds `BaseLayout` into the shared shell (glass header, icon rail, lazy ⌘K palette), and restyles `depth.css`. Phases 1–3 each rebuild one group of pages on that shell, add that phase's tools, and delete the styles they retire.

**Tech stack:** Astro 5 (static), Tailwind 3, Preact islands, vitest, Pagefind JS API (`/pagefind/pagefind.js`: `search()`, `debouncedSearch()`, `result.data()` → `{url, excerpt, meta.title, sub_results}`).

**Scale note (deviation from the skill's "complete code in every step"):** visual tasks are specified as exact files, behaviour, tokens and acceptance checks against the mock. Full code is given for the pure-logic units, where TDD applies.

## Global rules for every task
- Work in `web/`. **Never edit anything under `topics/`.** Never stage `topics/`, `.superpowers/` or `.claude/`.
- Keep token **names** from CONTRACT §8. Keep the invariants in `theme-css.test.ts` (no body background, no `background-attachment: fixed`, dark `--color-primary-contrast`, `:where(a):hover`).
- No single-character keyboard shortcuts (WCAG 2.1.4). Cmd/Ctrl+K globally; other keys only inside an open palette, modal or focused widget. Pre-existing practice `1–N` stays.
- Every script is idempotent across `astro:page-load` and ClientRouter swaps (guard with `dataset.bound` / a window flag). Never derive DOM state from DOM state.
- No new runtime dependencies. Tools and the palette are lazy-loaded.
- Re-baselining an exact-value test is allowed **only** where the spec changes that value. Name each re-baseline in the task report.
- Do not run `npm run build`, `npm run sync` or `npm run dev` from task agents (one shared dev server runs at http://localhost:4321, and the controller runs full builds). Run `npx vitest run <files>` and `npx astro check` (astro check is fine).
- Report: files changed, tests added or re-baselined, anything not done.

---

## Phase 0 — shell, tokens, palette, depth restyle

### Task 0.1 — Tokens and depth restyle
**Files:** modify `src/styles/global.css` (dark block `:root, [data-theme="dark"]` and light block `[data-theme="light"]`, plus `body::before`), `src/styles/depth.css` (colours, shadows, radii only); create `src/lib/tokens-contrast.test.ts`.
- [ ] Replace token values per spec §2.1 (dark and light). Add the new tokens: `--color-bg-2`, `--color-border-2`, `--color-text-faint`, `--color-sheen`, `--color-glass`, `--color-glow`, `--color-accent-soft`, `--color-correct-soft`, `--color-incorrect-soft`, `--color-warn`, `--grad-primary`, `--shadow-lg`, `--rail-w: 3.5rem`, `--route-w: 18rem`, `--outline-w: 15.75rem`. Radii: `--radius-sm .5rem`, `--radius-md .625rem`, `--radius-lg .875rem`, `--radius-xl 1.125rem`. Dark hexes that `theme-css.test.ts` parses (`--color-primary`, `--color-primary-hover`, `--color-correct`, `--color-incorrect`, `--color-primary-contrast`) MUST be 6-digit hex.
- [ ] Rewrite the header comment of the design-system block (it says "dark-only" and "FutureAGI"); describe the Command system instead.
- [ ] `body::before`: keep `position: fixed; z-index: -1; pointer-events: none`, with a `linear-gradient` present. Visual: a soft `--color-glow` radial at the top plus a very faint grid (`--grid-line` lowered to .035 in dark).
- [ ] `depth.css`: replace hardcoded colours with tokens (`--color-sheen`, `--color-border-2`, `--shadow-lg`). Keep every selector, transform and reduced-motion gate.
- [ ] Write `tokens-contrast.test.ts`. Parse both theme blocks and assert WCAG AA (≥4.5) for `--color-text`, `--color-text-muted` and `--color-primary` on `--color-bg`, `--color-surface` and `--color-surface-2`, in BOTH themes, plus `--color-text-faint` ≥ 4.5 on `--color-bg`. For rgba borders, skip. Use the same luminance helpers as `theme-css.test.ts`.
- [ ] `npx vitest run src/lib/theme-css.test.ts src/lib/tokens-contrast.test.ts src/lib/study-css.test.ts src/lib/atlas-css.test.ts` passes. **Acceptance:** every page in the dev server picks up the zinc/orange palette with no unreadable text in either theme.

### Task 0.2 — Shell: header, rail, drawer
**Files:** modify `src/layouts/BaseLayout.astro`; create `src/components/AppRail.astro`, `src/components/ShellIcons.astro` (inline SVG set); modify `src/lib/header-css.test.ts`, `src/pages/index.astro` and `src/pages/catalog.astro` (only the `var(--hdr-h, 4.3125rem)` fallback → `var(--hdr-h, 3.5rem)`), `src/pages/study/[domain]/[slug].astro` (only sticky offsets that assume 69px → `var(--hdr-h)`).
- [ ] New optional props on BaseLayout: `crumbs?: { label: string; href?: string }[]` and `topic?: { domain: string; slug: string; title: string }` (enables the contextual Study/Practice rail items). Plus a named slot `header-actions` (Phase 1 puts the Study/Practice switch there). Keep all existing props and behaviour (SEO, JSON-LD, preload, theme init, ClientRouter, skip link, footer rules).
- [ ] Header (spec §3): sticky, glass (`--color-glass` + `backdrop-filter: blur(12px) saturate(1.4)`), bottom hairline, a 2px progress line element `<div class="hdr-progress" aria-hidden="true">` whose fill width reads `--hdr-progress` (default 0, hidden when 0). Pages set it later. Row content: menu button (<1024px, opens the drawer), brand tile + wordmark (keep the `max-width: 399px` wordmark hide and the `line-height: 1.375` cap), breadcrumb from `crumbs` (≥1024px), the ⌘K trigger `button[data-palette-open]` (input-styled with a "Search…" label and a `⌘K` keycap span, **not** `<kbd>`, ≥768px; icon-only below), the `header-actions` slot, the progress link with the existing streak/mastery hydration, and the theme toggle. Keep `#theme-toggle` id and the theme logic.
- [ ] `--hdr-h: 3.5rem` declared exactly once (one value at every width; the header row is exactly 56px). Update `header-css.test.ts` to expect `["3.5rem"]` and the `3.5rem` fallback; keep its other assertions.
- [ ] `AppRail.astro`: fixed left at ≥1024px, `width: var(--rail-w)`, full height under the header. Items are icon buttons/links with tooltips (`title` + visually-hidden text): Home `/`, Catalog `/catalog`, Progress `/progress`; when `topic` is set, Study `/study/<d>/<s>` and Practice `/practice/<d>/<s>`; at the bottom, Search (`data-palette-open`) and Tools (buttons with `data-action="flashcards|timer|calculator"` that dispatch `document.dispatchEvent(new CustomEvent("ip:action", { detail: { id } }))`; until Phase 1 registers handlers, the palette shows them disabled). Active item from `activeNav` / the current path, with an orange left marker and `aria-current`. `body` gets `padding-left: var(--rail-w)` at ≥1024px; the header spans full width with its content offset by the rail.
- [ ] Mobile drawer (<1024px): native `<dialog id="app-drawer">` opened by the header menu button, holding the same items with labels. Esc/backdrop closes it, focus returns to the menu button, and it closes on `astro:before-preparation`.
- [ ] Remove the old Pagefind search dialog, its styles, the `/` shortcut and the PagefindUI loader. Add `<div id="palette-host" transition:persist></div>` and `<script src="../scripts/palette-loader.ts"></script>` (the file comes from Task 0.3).
- [ ] Update `contract.test.ts`: the "BaseLayout still owns `/`" expectation becomes "BaseLayout binds no single-character key (only Cmd/Ctrl+K)". Assert that the BaseLayout source contains no `e.key === "/"` and that every keydown handler in BaseLayout/palette-loader checks `metaKey || ctrlKey`.
- [ ] Sticky offsets: every `position: sticky` under the header uses `top: var(--hdr-h)` (fix the study page's 69px assumptions). **Acceptance:** at 320, 360, 390, 1024 and 1440px the header is one 56px row with no horizontal overflow (`document.documentElement.scrollWidth === clientWidth`); the rail shows at ≥1024px; the drawer works at 390px; both themes.

### Task 0.3 — ⌘K command palette
**Files:** create `src/lib/palette.ts`, `src/lib/palette.test.ts`, `src/lib/actions.ts`, `src/pages/palette-index.json.ts`, `src/components/CommandPalette.tsx`, `src/scripts/palette-loader.ts`.
- [ ] **TDD `palette.ts`.** Write the tests first, then the code:
```ts
// src/lib/palette.ts
export type PaletteKind = "action" | "domain" | "topic" | "heading" | "text";
export interface PaletteItem { id: string; kind: PaletteKind; title: string; hint?: string; href?: string; keywords?: string; disabled?: boolean; }
/** Score one item against a query: 0 = no match. Every whitespace token must match (AND). */
export function scoreItem(item: PaletteItem, query: string): number {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return 1;
  const title = item.title.toLowerCase();
  const hay = `${title} ${(item.hint ?? "").toLowerCase()} ${(item.keywords ?? "").toLowerCase()}`;
  let score = 0;
  for (const t of tokens) {
    if (title.startsWith(t)) score += 100;
    else if (new RegExp(`(^|[\\s/·(-])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(title)) score += 60;
    else if (title.includes(t)) score += 30;
    else if (hay.includes(t)) score += 10;
    else return 0;
  }
  return score - Math.min(title.length, 80) / 100; // shorter titles win ties
}
export function rankItems(items: PaletteItem[], query: string, limit = 50): PaletteItem[] {
  return items
    .map((item, i) => ({ item, i, s: scoreItem(item, query) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.item);
}
```
Tests: an empty query returns all items in their original order; a prefix beats a word-start, which beats a substring, which beats a keyword-only match; multi-token AND (`"load bal"` matches "Load balancing algorithms" but not "Load shedding"); a token that is a regex metacharacter (`"c++"`) does not throw; `limit` is honoured; ties keep the shorter title first.
- [ ] `actions.ts`: `registerAction(a: { id; title; hint?; keywords?; run: () => void; enabled?: () => boolean })`, `listActions(): PaletteItem[]` (disabled when `enabled()` is false), `runAction(id)`. Store on `window.__ipActions` (a Map) so ClientRouter swaps keep registrations; `registerAction` replaces an existing id. Built-ins registered by palette-loader: Toggle theme (reuses the `#theme-toggle` click), Go to Catalog, Go to Progress. Rail tool ids (`flashcards`, `timer`, `calculator`) are pre-listed as disabled with the hint "Available on topic pages" until Phase 1 registers them. A unit test covers register/replace/list/enabled.
- [ ] `palette-index.json.ts`: a static GET endpoint returning `[{ id, kind: "domain"|"topic", title, hint, href }]` from `@lib/catalog` (domain → `/domain/<d>`, topic → `/topic/<d>/<s>`, hint = domain title · group label). `export const prerender = true`.
- [ ] `palette-loader.ts` (vanilla, tiny): binds Cmd/Ctrl+K (toggle) and clicks on `[data-palette-open]` (delegated on document, bound once). On first open it `import("../components/CommandPalette.tsx")` and calls `mountPalette(document.getElementById("palette-host"))`, then `open()`. Registers the built-in actions. Closes the palette on `astro:before-preparation`.
- [ ] `CommandPalette.tsx` (Preact): `export function mountPalette(host): { open(): void; close(): void; toggle(): void }`. A native `<dialog>` modal, glass panel (mock C `.palette` styles), an input with `aria-controls`/`aria-activedescendant`, and a listbox grouped into **Actions**, **Go to** (lazy-fetch `/palette-index.json` on first open; cache it), **This page** (`main h2[id], main h3[id]` text → `#id`), and **Full text** (after ≥2 chars: `import("/pagefind/pagefind.js")` via a `@vite-ignore` path, `debouncedSearch(q)`, the first 6 results' `data()`; show `meta.title` + `excerpt` (safe innerHTML per Pagefind docs); on failure show "Full-text search runs on the built site."). Use `rankItems` per group. ↑/↓ move across groups, Enter runs/navigates, Esc closes, Tab stays inside, focus returns to the opener. Highlight matched tokens. Respect reduced motion. 44px rows on touch.
- [ ] **Acceptance:** Cmd+K opens in <100ms after first load; typing "cach" lists Caching and CDN under Go to; Enter navigates; Esc closes and restores focus; no console errors; the palette's JS is not in the initial page bundle (only the loader).

### Task 0.4 — Phase 0 verification, docs, commit, push (controller)
- [ ] `npm test`, `npm run check`, `npm run check:marketing`, `npm run build` all green.
- [ ] Browser: `/`, `/catalog`, `/domain/system-design`, `/topic/system-design/caching-and-cdn`, `/study/...`, `/practice/...`, `/progress` at 390 and 1440, both themes; header 56px with no overflow; palette keyboard flow.
- [ ] CONTRACT.md: §7 (new props, rail, palette), §8 (new tokens and values, re-baseline note), and a new §15 "Command design system" (shell, tokens, palette, the no-single-key rule, `--hdr-h: 3.5rem`).
- [ ] `git add` web/ + docs → commit `feat(web): Command shell — zinc/orange tokens, glass header, icon rail, lazy ⌘K palette (phase 0/3)` → `git push origin main`.

---

## Phase 1 — study + practice + tools

**Waves (revised at execution):** 1.1 has landed (in the phase 0 commit). Wave A = 1.2, 1.4, 1.5 and 1.6 in parallel. Wave B = 1.3 alone (the study page rebuild), then 1.7 (controller).
**File ownership in wave A:**
- 1.2: `global.css` (`.prose` and the reveal UI block), `study-css.test.ts`, `src/scripts/code-copy.ts`, and ONE include line on the study page.
- 1.4: `web/plugins/rehype-section-checks.mjs` (+ test), `astro.config.mjs`, `QuickCheck.tsx`, `quickcheck-loader.ts`, `src/styles/quickcheck.css` (imported by the loader), `pool.test.ts`, and ONE include line on the study page.
- 1.5: `PracticeSession.tsx` and the practice pages.
- 1.6: `Flashcards.tsx`, `Calculator.tsx`, `tools.ts` (+ tests), and `BaseLayout.astro`: the timer pill, the tools script include, and a new `layout?: "page" | "app"` prop (`app` = full-width `<main>` with no max-width and no horizontal padding, for the study page in 1.3).
- `src/lib/pool.ts` is written by the controller (`loadPool`, `loadExplanations`, `explanationFor`, cached promises; a failed fetch isn't cached).
- CONTRACT.md: each agent appends its own short §15 subsection and §5 entries. Edit only your own lines and re-read the file before editing.
**Shared DOM/attribute contracts (fixed here so wave-B agents never wait on each other):**
- `html[data-text-size="s|m|l"]` sets `--prose-body` to 17/18/20px (1.2 owns the CSS; 1.6 owns the toggle).
- `html[data-zen="on"]` hides `.app-rail`, `[data-zen-hide]` and the header progress pill; the article column stays (1.3 marks its panels `data-zen-hide`; 1.6 owns the toggle and Esc-to-exit).
- Quick-check placeholder: `<div class="qc" data-qc-section="<h2-id>" data-qc-count="<n>">` containing a real `<button class="qc__open" aria-expanded="false">Quick check · n questions</button>`, emitted at **build time** by 1.4's rehype plugin directly before the next H2 (and at the end of the article), only for sections with n ≥ 1. 1.4 also owns `src/scripts/quickcheck-loader.ts` (lazy-mounts on click), which 1.3 includes on the study page.
- The study page exposes `<main data-topic="<domain>/<slug>" data-pool="/questions/<d>/<s>.slim.json" data-explanations="/questions/<d>/_explanations.json">`. Flashcards and quick check read these attributes.
- The header timer pill mounts in BaseLayout at `<div id="timer-pill" data-zen-hide>` (1.6 owns it, ≥1024px only).

### Task 1.1 — Stores, BOE math, quick-check attribution (TDD, new files only)
**Files:** create `src/lib/stores.ts`, `src/lib/stores.test.ts`, `src/lib/boe.ts`, `src/lib/boe.test.ts`, `src/lib/quickcheck.ts`, `src/lib/quickcheck.test.ts`.
API (implement exactly; follow `reading.ts` conventions: never throw, no-op without `localStorage`, versioned keys, topic-keyed stores pruned to `MAX_TRACKED_TOPICS` by `ts`):
```ts
// stores.ts
export type TextSize = "s" | "m" | "l";
export interface Prefs { v: 1; textSize: TextSize; zen: boolean; routeCollapsed: boolean }
export const PREFS_KEY = "ip:prefs:v1";
export function readPrefs(): Prefs;                       // defaults { v:1, textSize:"m", zen:false, routeCollapsed:false }
export function writePrefs(p: Partial<Omit<Prefs, "v">>): Prefs;
export type Confidence = "ready" | "shaky" | "review";
export const CONFIDENCE_KEY = "ip:confidence:v1";
export function readConfidence(topicKey: string): Record<string, Confidence>;
export function setConfidence(topicKey: string, sectionId: string, c: Confidence | null): void; // null clears
export function readyCount(topicKey: string): number;
export const SAVED_KEY = "ip:saved:v1";
export function readSaved(topicKey: string): string[];
export function toggleSaved(topicKey: string, sectionId: string): boolean; // returns the new state
export const NOTES_KEY = "ip:notes:v1"; export const NOTES_MAX = 20_000;
export function readNote(topicKey: string): string;
export function writeNote(topicKey: string, text: string): void;           // truncates to NOTES_MAX; "" deletes
export const FLASH_KEY = "ip:flash:v1";
export function recordFlash(questionId: string, ok: boolean, now?: number): void;
export function readFlash(): Record<string, { ok: number; again: number; last: number }>;
export const TIMER_KEY = "ip:timer:v1";
export interface TimerState { v: 1; preset: 45 | 25; endsAt?: number; pausedLeft?: number }
export function readTimer(): TimerState;                   // default { v:1, preset:45 }
export function writeTimer(s: TimerState): void;
export function timerRemaining(s: TimerState, now: number): number; // ms ≥ 0: running → endsAt-now; paused → pausedLeft; idle → preset*60000
```
```ts
// boe.ts
export interface BoeInput { dauMillions: number; reqPerUserPerDay: number; peakMultiplier: number; payloadKb: number; writePct: number; serverQps: number }
export interface BoeOutput { dailyRequests: number; avgQps: number; peakQps: number; bandwidthMBps: number; bandwidthGbps: number; dailyStorageGB: number; fiveYearStorageTB: number; servers: number }
export function estimate(i: BoeInput): BoeOutput;
// dailyRequests = dau*1e6*req; avgQps = daily/86400; peakQps = avg*mult; bandwidthMBps = peak*payloadKb/1024;
// bandwidthGbps = MBps*8/1024; dailyStorageGB = daily*(writePct/100)*payloadKb/1024/1024;
// fiveYearStorageTB = dailyStorageGB*365*5/1024; servers = ceil(peak / max(1, serverQps)). Negative/NaN inputs clamp to 0.
```
Test fixture: `{200, 12, 3, 8, 10, 1270}` → daily 2.4e9, avgQps ≈ 27777.78, peakQps ≈ 83333.33, MBps ≈ 651.04, Gbps ≈ 5.086, dailyStorageGB ≈ 1831.05, fiveYearTB ≈ 3263.35, servers 66. A zero-input case → all 0 and servers 0.
```ts
// quickcheck.ts
import { REF_PREFIX } from "./manifest";
/** heading id → owning H2 id (an H2 owns itself; H3+ belong to the nearest preceding H2; headings before the first H2 own nothing). */
export function sectionOwners(headings: { depth: number; slug: string }[]): Map<string, string>;
export function questionsForSection<T extends { ref?: string }>(pool: T[], owners: Map<string, string>, h2: string): T[];
```
Tests: H3 under H2 attributed; an orphan H3 before any H2 ignored; refs without the prefix or with unknown anchors excluded; order preserved. Stores tests: corrupt JSON → defaults; prune at `MAX_TRACKED_TOPICS + 1`; notes truncation; toggleSaved twice → absent; the timer math in all three states.

### Task 1.2 — Prose re-baseline (`global.css` `.prose`, study-css tests)
- `--prose-body` 18px (`1.125rem`); the `[data-text-size]` contract; `--measure` set so the **measured** median line on `/study/system-design/scalability-and-load-balancing` at 1440px is 75–80 chars (measure with a script that counts characters per rendered line via `Range.getClientRects()`, and report the number). Line-height ~1.7. h2 numbered badge (`counter(h2)` → `01`, mono, chip) and h3 `1.1` badge via CSS counters on `.prose`; ids untouched. Code: Shiki blocks get a top bar showing the language (the `data-language` attr or the class Shiki emits) and a Copy button (a tiny vanilla script `src/scripts/code-copy.ts`, delegated, idempotent; included by BaseLayout). Tables: sticky header row inside the scroll wrapper, `tabular-nums`. Think-prompt rows (the §11 reveal UI block at the end of `global.css`) restyled as the mock's glowing hint panel, without changing their behaviour or the selectors the reveal tests assert. Mermaid `pre.mermaid` and figures: dot-grid panel.
- Re-baseline `study-css.test.ts` / `contract.test.ts` exact values that this changes (list each old → new). Keep the `max()` floor and right-only `--prose-bleed` mechanics.

### Task 1.3 — The study page on C
**Files:** `src/pages/study/[domain]/[slug].astro`; create `src/components/RoutePanel.astro` and `src/components/OutlineRail.astro`; `src/scripts/study-shell.ts` (scroll-spy, ticks, filters, saved stars, notes, readiness, progress line); update `study-surface.test.ts` / `reading.test.ts` / `topic-surface.test.ts` / `atlas-css.test.ts` assertions that pin the removed atlas markup, keeping every invariant that still applies (honesty vocabulary, no `<kbd>` on surfaces → the keycap is a span, idempotent hydration, `ip:read:v1` behaviour, reveal UI, cliffhanger, open questions).
- Layout per spec §4 Phase 1 (rail | route 18rem | article | outline 15.75rem at ≥1280px; the outline becomes a sheet at 1024–1279px; route in the drawer and outline in a bottom sheet below 1024px). BaseLayout gets `crumbs`, `topic` and a `layout="app"` prop (full-width main, no max-width) for this page.
- Route panel: counts from `sectionManifest()` (drop the column when `counted === 0`); status glyphs from `readConfidence` / `ip:read:v1` / else "Not marked"; All/Review/Saved tabs; filter; scroll-spy current row with H3 ticks; star toggles via `toggleSaved`.
- Article header chips, the gradient Practice CTA, `Jump anywhere ⌘K` (a `data-palette-open` button). Study/Practice switch in the `header-actions` slot. The header progress line driven by scroll (`--hdr-progress`).
- Outline rail: Outline/Notes tabs (Notes via `readNote`/`writeNote`, debounced; Copy; Export `.md` as a Blob download named `<slug>-notes.md`); the section drill card opens that section's `.qc`.
- The reading tracker, reveal UI, OpenQuestions and Cliffhanger keep working (their tests stay green).

### Task 1.4 — Section quick check
**Files:** create `web/plugins/rehype-section-checks.mjs` (registered in `astro.config.mjs` after the existing plugins; it reads `src/data/question-refs.json` and derives `<domain>/<slug>` from the vfile path; a heading-ownership walk equivalent to `sectionOwners`; emits the placeholder from the shared contract), `src/components/QuickCheck.tsx`, `src/scripts/quickcheck-loader.ts`, tests for the plugin (fixture markdown → placeholder positions and counts; no placeholder for 0; heading ids unchanged).
- On open: fetch `data-pool` once per page (shared with flashcards via a module-level promise in `src/lib/pool.ts`: `loadPool(url)`, `loadExplanations(url)`), use `questionsForSection`, render up to 3 (single + multi, matching PracticeSession grading), and record via `recordAnswers` (check its signature in `progress.ts`). Then a footer with Needs review / Shaky / Interview ready → `setConfidence` + dispatch `document` event `ip:confidence` so the route panel re-renders.

### Task 1.5 — Practice restyle
**Files:** `src/components/PracticeSession.tsx` (markup + `ANIM_CSS`/styles only; scoring, SRS, streaks, multi-select, keyboard `1–N` and lazy explanations untouched), `src/pages/practice/[domain]/[slug].astro`, `src/pages/practice/[domain].astro` (pass `sectionTitles: Record<anchor, string>` built from `render(entry).headings` with H3→H2 ownership, for the source chip; `topic`/`crumbs` to BaseLayout).
- Spec §4 Practice: centred card, segmented session bar (one cell per question in the session), `Question n of N`, difficulty badge, a source chip `From §nn · <section>`, large options with 1–N keycaps (spans, not `<kbd>`), the explanation sliding in, focus moving to Next. Existing 3D flips restyled, not removed. The header progress line shows session progress.

### Task 1.6 — Tools
**Files:** create `src/components/Flashcards.tsx`, `src/components/Calculator.tsx`, `src/scripts/tools.ts` (registers actions via `registerAction`: flashcards (enabled when `main[data-pool]` exists), timer, calculator, text size s/m/l, zen toggle, and binds `ip:action`); the timer pill (vanilla, in `tools.ts`, mounted at `#timer-pill` in BaseLayout, which this task adds to the header). Flashcards and Calculator are lazy-imported on first use.
- Spec §5 behaviours. Flashcards use the restyled `.d3-flip` and Space flips only while the card has focus. Got it/Again → `recordFlash`. The timer: preset toggle 45/25, start/pause/reset, `timerRemaining` each second, `aria-live` at 5:00 and 0:00, survives navigation (state in `ip:timer:v1`). The calculator: inputs and outputs from `boe.ts`, with presets.

### Task 1.7 — Phase 1 cleanup and ship (controller)
- Delete atlas CSS and components used only by study/practice (`StudyRoute.astro` if unused). Full `npm test`, `npm run check`, `npm run check:marketing`, `npm run build`. Browser pass (390/1024/1440, both themes, every tool once, reduced motion). CONTRACT §15 updated. Commit `feat(web): Command study + practice, quick checks, flashcards, timer, calculator (phase 1/3)` → push.

## Phase 2 — /domain + /topic
2.1 and 2.2 run in parallel. 2.3 is done by the controller.

### Task 2.1 — `/domain/[domain]` on C
**Files:** `src/pages/domain/[domain].astro`, `src/components/SubtopicCard.astro` (the leg row), `src/components/DomainSidebar.astro` (if used here), `domain-surface.test.ts` (+ the atlas/contract pins for this page), and CONTRACT §15 "Domain page".
- `layout="app"`, `crumbs` (Catalog / Domain), the rail active on Catalog. Left panel (`--route-w`, sticky, `data-zen-hide`): the domain title + blurb, groups (system-design has 7) as anchor links with topic counts, and the live filter (restyle and keep the existing one, with its status line and "no results"). Main: a hero (domain title, `domainBlurb`, chips: topics · questions · track) with a Continue CTA. Continue = the first topic in learning order whose `computeMastery()` level isn't `mastered`; if nothing is known, the first topic, labelled "Start". Then the topic rows grouped under group headings: mono number, title, question count, a mastery glyph from `computeMastery()` (none/attempted/familiar/mastered; a blank em dash where unknown, never a fake 0), and Study/Practice icon links. Then the "Practice the whole domain" CTA and the named route onward (next domain) restyled.
- Keep: the honesty vocabulary (§13.3), the filter behaviour and its tests, `getStaticPaths`, SEO, and idempotent hydration (build-time data attributes, never DOM-derived state).

### Task 2.2 — `/topic/[domain]/[slug]` on C
**Files:** `src/pages/topic/[domain]/[slug].astro`, `topic-surface.test.ts` (+ atlas/contract pins for this page), and CONTRACT §15 "Topic page".
- `layout="app"`, `crumbs`, `topic` (the rail shows Study/Practice), and the Study/Practice switch in `header-actions`. Hero: title, chips (sections · questions · ~min read), and three CTAs: Study (gradient), Practice, Flashcards (a `data-action="flashcards"`-style button that runs the flashcards action; this page must expose `data-pool`/`data-explanations` like the study page so the deck works). The section manifest as C rows: number, title, question count (`sectionManifest`; drop the column when `counted === 0`), the status glyph vocabulary from `ip:confidence:v1`/`ip:read:v1` ("Not marked" otherwise), and a link to `/study/…#anchor`. Open questions and the drill/onward blocks restyled. Keep the aria-label idempotency invariant (build from build-time facts).

### Task 2.3 — Phase 2 cleanup and ship (controller)
- Delete `AtlasFoundation.astro`, `src/lib/atlas.ts` (if unused) and its tests, every `--atl-*` rule, and `.atl` classes. Rewrite `atlas-css.test.ts` into a "no atlas residue" guard. Full gates, a browser pass, CONTRACT §13 marked fully superseded, then commit and push.

## Phase 3 — landing + /catalog + /progress
3.1, 3.2 and 3.3 run in parallel. 3.4 is done by the controller.

### Task 3.1 — Landing `/` on C
**Files:** `src/pages/index.astro`, `src/lib/sample.ts` only if needed, and the marketing pins in `contract.test.ts`/`header-css.test.ts`/`card-css.test.ts` for this page, plus CONTRACT §15 "Landing".
- A C hero: the headline and lede (keep the current copy's meaning), the primary CTA "Start learning" → /catalog (gradient), the secondary CTA "Search everything ⌘K" (`data-palette-open`), and a palette-style showcase panel (a static, non-interactive rendering of the palette with real domain names). Stats from `catalog.json` (keep the existing rounding rules in `@lib/figures` and the page-total rounding). Domain panels grouped by track (`@lib/channels`), each with its topic and question counts, linking to `/domain/…`. The existing demo question (`caching-and-cdn-031`, its rationale flip kept and restyled via `depth.css`). How-it-works / tools strip (study → quick check → practice → flashcards/timer/calculator). Footer CTA. The `welcome-back` CTA logic is kept.
- 3D stays in `depth.css` only (the `check:marketing` location rule: no `rotate|perspective(|translateZ|matrix3d|preserve-3d` in index/catalog). **Fix the 28px overflow at 390px** (the `.d3-stack` card offset): there must be no horizontal overflow at 320–1440px.

### Task 3.2 — `/catalog` on C
**Files:** `src/pages/catalog.astro`, `src/components/DomainCard.astro`, `card-css.test.ts` + the catalog pins, and CONTRACT §15 "Catalog".
- A hero with search (`data-palette-open`) and totals; track sections (sticky track head under `var(--hdr-h)`) with domain panels (title, blurb, topic/question counts, group chips for system-design, a mastery summary where computable, else an em dash). Keep any existing filter. No 3D transforms in the page source (the location rule).

### Task 3.3 — `/progress` on C
**Files:** `src/pages/progress.astro` (+ any progress-page test), and CONTRACT §15 "Progress".
- Stat tiles (streak, answered, accuracy, due, mastered topics; an em dash when unknown), a mastery grid per domain (`computeMastery`), the review-missed and due CTAs (existing logic), study-aid summaries from `stores.ts` (topics with notes, saved sections, sections rated ready/shaky/review: computable), and reset controls (existing `resetProgress`/`resetActivity` with their confirmations). Everything is hydrated client-side from the stores, never from DOM-derived state.

### Task 3.4 — Phase 3 cleanup and ship (controller)
- Delete every `--ins-*` token/rule, the dead marketing CSS and unused components; update `check:marketing` only if a path changed (keep the location rule); rewrite the marketing tests into "no instrument residue" plus the surviving invariants. Full gates, a browser pass of every page (390/1024/1440, both themes, reduced motion), CONTRACT §12 marked superseded, ROADMAP.md + memory updated, then commit and push.
