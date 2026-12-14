# Web redesign — Direction C "Command" (design spec)

**Date:** 2026-12-15 · **Status:** approved by the user for implementation · **Scope:** `web/` only.
Nothing under `topics/` is touched, and `sync-content.mjs` output does not change.

Visual source of truth: `docs/superpowers/specs/assets/2026-12-15-mock-c-command.html`
(a self-contained mock, rendered against real content; see that folder's README to view it).
It was chosen over three alternatives (A Workspace, B Editorial, D Atlas+). A side-by-side
scorecard against an external critique of the current site is in the conversation that
produced this spec. That critique asked for: layered zinc surfaces instead of a flat black
void, the syllabus on the left and "On this page" on the right, one glass header with a 2px
progress bar, a 65–72 character reading line, and active-recall checkpoints.

## 1. Decisions (all made by the user)

| # | Decision | Answer |
|---|---|---|
| D1 | Direction | **C · Command**: a pro-tool look in the style of Linear or Raycast: dense chrome, roomy prose, and a ⌘K palette at the centre. |
| D2 | Scope | **The whole site, in phases**: study and practice first, then /domain and /topic, then landing, /catalog and /progress. |
| D3 | `global.css` freeze | **Unlock and re-baseline**: change token values in place, update exact-value tests on purpose, then the freeze applies to the new values. |
| D4 | Learner tools | **All four groups**: section quick check; study aids (notes, save, self-rating, text size, zen); flashcards from MCQs; interview timer plus back-of-envelope calculator. |
| D5 | 3D depth layer | **Keep every primitive, restyled** in C tokens (`depth.css` and `depth.ts` stay; only their skin changes). |
| D6 | Reading measure | **Middle ground**: 18px body text, about 75–80 characters per line. |
| D7 | Build approach | **New shell, then page rebuilds per phase**. The site stays shippable after every phase. |
| D8 | Git | Work on `main`. **Commit with a descriptive message and push after every phase.** A push to `main` deploys production through `deploy.yml` once CI passes. |

**Prior decisions this overrides, on the user's authority.** CONTRACT §13.2 pinned the route
TOC flush to the right edge and rejected a left rail; C puts the route on the left and the
outline on the right. The §8 "byte-frozen `global.css`" rule is re-baselined (D3), not dropped.
CONTRACT §12's marketing "instrument" look and §13's "atlas" look are retired phase by phase.
**Prior decisions that stay:** §13.2 "never display state the app cannot compute", the
WCAG 2.1.4 rule (no single-character shortcuts), the serif rejection (C is all sans plus mono),
and the performance architecture (slim pools, lazy explanations, `client:idle`, preload).

## 2. Visual system

### 2.1 Tokens (`global.css`, existing names kept, values replaced)
Token **names** in CONTRACT §8 are a public contract and are kept. Values come from the mock.

| Token | Dark | Light |
|---|---|---|
| `--color-bg` | `#08090A` | `#F6F7F9` |
| `--color-surface` (panel) | `#101114` | `#FFFFFF` |
| `--color-surface-2` | `#16171B` | `#F3F4F7` |
| `--color-border` | `rgba(255,255,255,.075)` | `#E4E6EB` |
| `--color-text` | `#EDEEF0` | `#0C0E12` |
| `--color-text-muted` | `#B6BAC1` | `#3D424B` |
| `--color-primary` (text-safe orange) | `#FF7A1A` | `#C2410C` |
| `--color-primary-hover` | `#FF9A4D` | `#9A3412` |
| `--color-primary-contrast` (label on SOLID fills) | stays dark: `#0C0E12` | `#FFFFFF` (light solid fills are deep; near-black failed AA at 2.99–3.85) |
| `--color-on-grad` (new: label on `--grad-primary`) | `#0C0E12` | `#0C0E12` |
| `--color-accent` (amber) | `#FFB020` | `#B45309` |
| `--color-focus` | `#FF8A3D` | `#C2410C` |
| `--color-code-bg` | `rgba(255,255,255,.055)` | `#F1F2F5` |
| `--color-correct` / `--color-incorrect` | `#4ADE80` / `#F87171` | `#15803D` / `#B91C1C` |

New tokens (additive): `--color-bg-2`, `--color-border-2` (`.13` / `#D2D5DC`), `--color-text-faint`
(`#80858E` / `#626873`), `--color-sheen` (top-edge highlight), `--color-glass` (header fill),
`--color-glow` (the soft orange radial), `--color-accent-soft`, `--color-correct-soft`,
`--color-incorrect-soft`, `--color-warn`, `--grad-primary` (`#FF7A1A → #FFB020` dark,
`#F26B0F → #F5A300` light; filled buttons use it with `--color-primary-contrast` text),
`--shadow-lg`, and the layout tokens `--hdr-h`, `--rail-w` (56px), `--route-w` (288px), `--outline-w` (252px).
Light-theme orange **text** always uses `--color-primary` (`#C2410C`, AA on white). The bright
`#F26B0F` appears only as a fill.

Invariants kept (and their tests): no `background` on `body`; no `background-attachment: fixed`;
`--color-primary-contrast` stays dark; `a:hover` stays `:where(a):hover`.

### 2.2 Type and measure
- Inter var for UI and prose, JetBrains Mono for numbers, keycaps and micro labels (both are already installed via fontsource).
- Chrome is 13px; micro labels are 11–12px mono, uppercase, tracked.
- **Prose:** `--prose-body: 1.125rem` (18px), line-height about 1.7, `--measure` tuned so the
  **measured** median line is 75–80 characters at 1440px. The starting estimate is `65ch`, from the
  measured 12.49 px/ch at 19.8px that §8 history records. Verify by measurement; never assume
  (the measure has been mis-set twice before, see memory `web-redesign-instrument-atlas`). The
  `--measure-wide` floor and `--prose-bleed` mechanics for `pre`/`table` stay, and so does the
  `ch`-resolves-against-the-element's-own-font trap note.
- Headings: h1 is 32–40px/1.15, semibold, tight tracking. h2 gets a mono numbered badge (`01`), and h3
  a `1.1`-style badge (CSS counters only; ids and anchors are unchanged).

### 2.3 Surfaces and depth
Panels use a 1px hairline border plus an inset top-edge `--color-sheen`. Radii are 8/10/14/18px.
A soft `--color-glow` radial sits behind the header or the article top. Glass header:
`backdrop-filter: blur(12px) saturate(1.4)` over `--color-glass`.
**3D (D5):** every `d3-*` primitive and every current placement stays. Only colours, borders,
shadows and radii move to C tokens. The `check:marketing` location rule (3D transforms live in
`depth.css`, not in `index.astro`/`catalog.astro`) stays.

## 3. The shell (Phase 0, all pages)

- **Header** (sticky, glass, `--hdr-h` = 52px at ≥1024px and 56px below it, one row at every width):
  brand tile + wordmark (the wordmark is visually hidden below 400px but stays in the a11y tree; the brand link
  is at least 44px), breadcrumb (≥1024px), the **⌘K search trigger** (input-styled at ≥768px, an icon below),
  a Study/Practice segmented switch on topic surfaces (≥768px; below that it moves into the page),
  a timer pill (≥1024px), the theme toggle, and a topic readiness pill (`n/N ready`, topic surfaces only).
  A 2px progress line runs along the bottom edge: reading progress on `/study`, session progress
  on `/practice`, hidden elsewhere. **No horizontal overflow at 320–1440px** (a 360px overflow bug was
  fixed once; keep the guard).
- **Icon rail** (≥1024px, 56px, fixed left): Home, Catalog, Progress, then contextual Study/Practice
  for the current topic, then at the bottom Search (⌘K) and Tools (Flashcards, Timer, Calculator).
  Below 1024px, a menu button opens a left drawer with the same items (and, on `/study`, the route list).
- **⌘K command palette**: a Preact island **lazy-imported on first open** (it adds zero JS to page load).
  Groups: *Actions* (theme, zen, text size, start practice, flashcards, timer, calculator);
  *Go to* (every domain and topic, from a build-time `palette-index.json` endpoint generated
  from `catalog.json`); *This page* (headings from the DOM); *Full text* (Pagefind, debounced, loaded
  on open; dev builds show the existing "search is built at build time" notice). Cmd/Ctrl+K
  toggles it. Arrow keys move, Enter runs, Esc closes, focus is trapped while open and returned afterwards. It **replaces** the
  header Pagefind UI and the **`/` shortcut**, which removes a known WCAG 2.1.4 exposure.
- `ClientRouter` view transitions stay. All shell scripts must be idempotent across
  `astro:page-load` (lesson: never derive DOM state from DOM state).

## 4. Pages

### Phase 1 — `/study/[domain]/[slug]` and `/practice/*`
- **Study grid (≥1280px):** rail | route panel | article (measure) | outline rail. At 1024–1279px the
  outline becomes a button-opened sheet. Below 1024px the route is in the drawer and the outline in a bottom sheet.
- **Route panel**: header (`ROUTE · N sections · Q Qs`), a readiness bar (`n of N ready`), a filter
  input, tabs **All / Review / Saved**, and one row per H2: status glyph, mono number, a 2-line title,
  and the per-section question count from `@lib/manifest` (**the column is dropped when `counted === 0`**).
  The current row (scroll-spy) shows one tick per H3 of that section, filled by scroll position.
- **Article header**: breadcrumb chips, H1 (the topic title), chips (`Section nn / N` live, `~N min read`
  computed at build time from word count, `N questions`, readiness), **Practice this topic** (gradient CTA),
  and `Jump anywhere ⌘K`.
- **Prose** restyled as in the mock: numbered h2/h3 badges, think-prompts (§11 reveal UI) as the
  glowing hint panel, code blocks with a language bar and **Copy** button, tables with a sticky
  header and tabular numbers, mermaid figures as dot-grid panels, KaTeX unchanged.
- **Section quick check** (after every H2 section that has at least one question): a collapsed
  `Quick check · n questions` block, rendered as a fixed-height placeholder at build time (no CLS). It
  fetches nothing until opened. Opening it loads the topic's slim pool (+ `_explanations.json` lazily), keeps
  questions whose `ref` anchor is in that section (an H3 anchor belongs to the H2 above it, the same rule as
  `tallyStops`), shows up to 3 (single and multi), and records answers through the existing
  `recordAnswers` (`ip:answers:v1`). The footer has self-rating buttons **Needs review / Shaky /
  Interview ready**.
- **Outline rail**: tabs **Outline | Notes**. Outline = the H3s of the current section, with a glowing
  marker, `% read · min left`, and a "Section nn drill" card (scrolls to and opens that section's quick
  check) plus `Practice whole topic`. Notes = a per-topic textarea with Copy and Export `.md`.
- **Practice** (`PracticeSession.tsx`; logic, SRS, streaks and multi-select unchanged, markup and CSS restyled):
  a centred card, a segmented session bar (one cell per question), `Question n of N`, a difficulty badge,
  a source chip `From §nn · <section>` (section titles passed in at build time from the entry's
  headings), large options with 1–N keycaps, the explanation sliding in, and focus moving to Next.
  Existing 3D flip placements stay, restyled.

### Phase 2 — `/domain/[domain]` and `/topic/[domain]/[slug]`
Same shell and panels. `/domain`: the left panel lists the domain's groups with a filter, and the main area shows topic rows
(number, title, question count, a mastery glyph from `computeMastery()`), with a Continue CTA. `/topic`: the
section manifest with question counts, open questions, and Study / Practice / Flashcards CTAs.
The §13 honesty vocabulary is kept (an em dash, never a fake 0).

### Phase 3 — `/` (landing), `/catalog`, `/progress`
C-styled hero with a palette-style search showcase, domain panels with counts, the existing
`caching-and-cdn-031` demo question (rationale flip kept, restyled), and stats. `/catalog`: domain panels
by track with group lists. `/progress`: stat tiles, mastery grid, streak, review-missed.
**Removal:** after its phase, each retired namespace (`--atl-*`, then `--ins-*`) and its now-unused
components and tests are deleted, and their surviving invariants are re-asserted against the new markup.

## 5. Tools and data (D4)

All tools work without new content. **New stores** follow `reading.ts` conventions: the `ip:` namespace, a
version suffix, `normalize*()` that never throws, pruning to `MAX_TRACKED_TOPICS`, and no-ops when
`localStorage` is unavailable.

| Store | Shape | Written by |
|---|---|---|
| `ip:prefs:v1` | `{ v, textSize: "s"\|"m"\|"l", zen: bool, routeCollapsed: bool }` | header/palette |
| `ip:confidence:v1` | `{ v, t: { "<domain>/<slug>": { ts, s: { [h2Id]: "ready"\|"shaky"\|"review" } } } }` | quick check footer |
| `ip:saved:v1` | `{ v, t: { "<domain>/<slug>": { ts, s: [h2Id…] } } }` | route row star / article |
| `ip:notes:v1` | `{ v, t: { "<domain>/<slug>": { ts, text } } }` (capped at 20k chars per topic) | Notes tab |
| `ip:flash:v1` | `{ v, c: { [questionId]: { ok, again, last } } }` | flashcards (self-graded, **never** written to `ip:answers`) |
| `ip:timer:v1` | `{ v, preset: 45\|25, endsAt?: epochMs, pausedLeft?: ms }` | timer (survives navigation and reload) |

**Status glyph vocabulary (the honesty gate):** `Interview ready` / `Shaky` / `Needs review` come
from `ip:confidence:v1` (user-set). `Read` comes from `ip:read:v1` (instrumented topics only). Otherwise
**`Not marked`**, never "Unread". The header pill counts only `ready` marks.

- **Flashcards**: a modal launched from the rail, the palette or `/topic`; the deck is the current topic's slim pool
  (outside a topic, the action is disabled with a hint). The front is the question; the back is the correct
  option(s) + explanation (lazy), with the restyled `.d3-flip` (reduced motion means an instant swap). Got it /
  Again. Space flips only while the card has focus.
- **Interview timer**: a header pill with a 45m mock / 25m sprint preset, start/pause/reset, and remaining time
  computed from `endsAt` (no drift). `aria-live="polite"` announcements at 5:00 and 0:00, plus a visual
  state.
- **Back-of-envelope calculator**: a modal. Inputs are DAU (M), requests/user/day, peak multiplier,
  payload (KB), write %, and per-server QPS. Outputs are avg/peak QPS, bandwidth (MB/s, Gbps), storage per
  day and over 5 years, and linear server count. Pure functions in `src/lib/boe.ts`, unit-tested.
- **Text size** (17/18/20px via `--prose-body`), **zen mode** (hides the rail, route and outline; Esc
  exits), and **Save** are all persisted in the stores above.

## 6. Accessibility and performance

- WCAG AA contrast for every text-on-surface token pair in both themes, **asserted in a test**
  that computes ratios from the token values. A visible orange `:focus-visible` ring. `prefers-reduced-motion`
  turns off glows, slides and flips. Touch targets are at least 44px. Correct landmarks. Modals and drawers use dialog
  semantics with a focus trap, Esc, and focus return.
- **No single-character shortcuts.** Only Cmd/Ctrl+K globally, keys scoped inside an open palette or
  modal, and the pre-existing practice `1–N` (still scoped to the quiz). `/` is removed.
- Performance: no new runtime dependencies. The palette, flashcards, calculator, quick check and
  Pagefind load on demand. `PracticeSession` stays `client:idle`. The slim pool preload stays. Shell
  JS is vanilla and small. Placeholders reserve their height.

## 7. Testing and verification (every phase)

1. `npm test`: invariant tests are kept. Exact-value tests whose numbers D3/D6 change are re-baselined
   **deliberately**, and every re-baseline is named in that phase's commit message. New tests: `boe.ts`;
   each new store's normalize/prune; quick-check ref→H2 attribution (fixture); palette ranking; timer
   remaining-time math; token contrast; no single-character key handlers in shell scripts.
2. `npm run check` (astro check, 0 errors), `npm run check:marketing`, `npm run build` (+ Pagefind).
3. Browser verification in Chromium at 390, 1024 and 1440px, dark and light: no horizontal overflow, no
   console errors, palette keyboard flow, every tool opened once, reduced-motion pass.
4. Then commit (descriptive message) → `git push origin main` (D8). Stage only `web/`, `docs/` and
   repo docs; **never `topics/`** (another session edits content on `main` concurrently).

## 8. Docs to update

CONTRACT.md §7 (shell props), §8 (new tokens, re-baselined values), §12/§13 (marked as superseded per
phase), a new §15 "Command design system"; ENHANCE-CONTRACT.md §1 token table; ROADMAP.md and Claude
memory at the end of each session.

## 9. Known issue, not in scope

Explanations in `questions.yaml` sometimes count options from zero ("Options 0, 1, and 3") while the UI
labels them from one. This is a content fix (out of scope here). It is flagged for the content effort.
