# Reader settings + typography v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the approved reader settings (12 font packs, size, leading, 45–130 cpl width slider, 5 themes, 6 accents, corners, compact, ligatures, motion) with Red Hat as the new default, self-hosted fonts, and no paint flash.

**Architecture:** One preference store (`ip:reader:v1`) is resolved by a generated pre-paint inline script into `<html>` attributes + one custom property. Everything visual is CSS keyed off those attributes. Pack tuning lives in one JSON table that feeds TypeScript and a font build script, which emits per-pack stylesheets (`@font-face` + `html[data-font=…]` variables) into `public/fonts/`. The panel is static Astro markup plus a small idempotent controller.

**Tech Stack:** Astro 5 (static) · Tailwind 3 · Preact (existing islands only) · vitest · fontsource (self-hosted woff2) · Netlify deploy on push to `main`.

**Spec:** `docs/superpowers/specs/2026-12-15-reader-settings-typography-design.md` (authoritative; this plan adds contracts and order).

**Standing rules (all tasks):** web-app files only; never edit or stage `topics/`, `.superpowers/`, `.claude/`, `ROADMAP.md` (another session edits it; Phase 3 touches it last with care); no single-character shortcuts; every script idempotent across `astro:page-load` / ClientRouter; task agents run only `npx vitest run <files>` and `npx astro check`; the controller alone runs `npm run build` / `npm run dev`. Re-baseline an exact-value test only where this plan changes that value, and name it in the report.

---

## Shared contracts (fixed before any task starts)

### C1. `<html>` attributes and property (set by the pre-paint script, re-applied on `astro:after-swap`)

| Attribute | Values | Meaning |
|---|---|---|
| `data-theme` | `dark` `light` `sepia` `midnight` | resolved theme (system already resolved) |
| `data-scheme` | `dark` `light` | dark for dark+midnight, light for light+sepia |
| `data-theme-pref` | `system` `dark` `light` `sepia` `midnight` | the stored choice |
| `data-accent` | `orange` `blue` `green` `violet` `rose` `mono` | |
| `data-font` | a pack id | |
| `data-text-size` | `s` `m` `l` `xl` | |
| `data-lh` | `tight` `normal` `loose` | |
| `data-corners` | `sharp` `soft` `round` | |
| `data-density` | `comfortable` `compact` | |
| `data-ligatures` | `off` `on` | |
| `data-motion` | `auto` `reduced` | |
| `style="--reader-cpl: N"` | 45…130 | unitless integer |

`data-zen` stays owned by `ip:prefs:v1` / tools.ts exactly as today.

### C2. CSS variables a pack stylesheet defines on `html[data-font="<id>"]`

`--font-ui` `--font-body` `--font-head` `--font-mono` (full stacks) · `--pack-px` (unitless px at M, e.g. `18.5`) · `--pack-lh` (e.g. `1.65`) · `--pack-bw` · `--pack-bw-dark` · `--pack-hw` · `--pack-h3w` · `--pack-track` (em) · `--pack-h2` · `--pack-h3` (ratio to body) · `--pack-bfeat` · `--pack-hfeat` · `--pack-hvar` · `--pack-cw` (em per char).

### C3. Files and URLs

- `src/data/reader-packs.json`: the pack table (shape in Task A1). Imported by `src/lib/reader-packs.ts`, read by `scripts/build-font-packs.mjs`.
- `src/data/font-faces.json`: family → fontsource package + woff2 files + weight range + style.
- Generated (gitignored): `public/fonts/<file>.woff2`, `public/fonts/<packId>.css`.
- `packStylesheetHref(id) = "/fonts/" + id + ".css"`; `packPreloadHrefs(id)` = the woff2 URLs of the pack's **body** and **head** families (deduped).

### C4. Store (spec §3) and module APIs

```ts
// src/lib/reader-packs.ts
export type PackId = "redhat"|"inter"|"inter-tuned"|"geist"|"plex"|"editorial"|"literata"|"atkinson"|"lexend"|"grotesk"|"fraunces"|"terminal";
export interface Pack { id: PackId; label: string; kind: string; name: string; tagline: string; best: string;
  roles: { ui: string; body: string; head: string; mono: string };   // family names (no fallbacks)
  px: number; lh: number; bodyW: number; bodyWDark: number; headW: number; h3W: number;
  track: string; h2: number; h3: number; bodyFeat: string; headFeat: string; headVar: string; cw: number; current?: boolean }
export const PACKS: readonly Pack[];          // display order: redhat first, then gallery order
export const DEFAULT_PACK: PackId;            // "redhat"
export function getPack(id: string): Pack | undefined;
export function packStylesheetHref(id: PackId): string;
export function packPreloadHrefs(id: PackId): string[];
export function fontStack(role: "ui"|"body"|"head"|"mono", family: string): string; // family + role fallbacks

// src/lib/reader.ts
export const READER_KEY = "ip:reader:v1";
export const CPL_MIN = 45, CPL_MAX = 130, CPL_DEFAULT = 77;
export interface ReaderPrefs { /* spec §3 */ }
export const READER_DEFAULTS: ReaderPrefs;
export function coerceReader(raw: unknown): ReaderPrefs;
export function migrateLegacy(get: (k: string) => string | null): ReaderPrefs; // from ip:theme + ip:prefs:v1
export function readReader(): ReaderPrefs;                // SSR-safe; migrates once (writes ip:reader:v1, removes ip:theme)
export function writeReader(p: Partial<Omit<ReaderPrefs,"v">>): ReaderPrefs; // merge + coerce + persist + apply + dispatch "reader:change"
export function resolveTheme(pref: ReaderPrefs["theme"], prefersLight: boolean): "dark"|"light"|"sepia"|"midnight";
export function schemeOf(theme: "dark"|"light"|"sepia"|"midnight"): "dark"|"light";
export function htmlState(p: ReaderPrefs, prefersLight: boolean): { attrs: Record<string,string>; cpl: number; themeColor: string };
export function applyToRoot(root: HTMLElement, p: ReaderPrefs, prefersLight: boolean): void; // sets C1 + theme-color meta + pack stylesheet if missing
export function buildPrePaintScript(opts: { packs: { id: string; href: string; preload: string[] }[]; defaultPack: string }): string;
export const THEME_COLOR: Record<"dark"|"light"|"sepia"|"midnight", string>; // #08090a #f6f7f9 #f4ecdc #000000
```

Event contract: `document` dispatches `CustomEvent("reader:change", { detail: ReaderPrefs })` after every write; `document` listens for `CustomEvent("reader:open")` (Phase 2 panel opens).

---

## Phase 1 — Foundation (site switches to Red Hat; no new UI)

Waves: **A1 ∥ A2** → **A3** → controller gate.

### Task A1: Font packs data, font build, self-hosted files

**Files:**
- Create: `web/src/data/reader-packs.json`, `web/src/data/font-faces.json`, `web/src/lib/reader-packs.ts`, `web/scripts/build-font-packs.mjs`
- Create: `web/src/lib/reader-packs.test.ts`, `web/src/lib/font-build.test.ts`
- Modify: `web/package.json` (deps + scripts), `web/package-lock.json` (via npm), `web/.gitignore` (add `public/fonts/`)

- [ ] **Step 1: Install fonts.** `cd web && npm install @fontsource-variable/red-hat-display @fontsource-variable/red-hat-text @fontsource-variable/red-hat-mono @fontsource-variable/geist @fontsource-variable/geist-mono @fontsource-variable/ibm-plex-sans @fontsource-variable/newsreader @fontsource-variable/source-serif-4 @fontsource-variable/literata @fontsource-variable/fira-code @fontsource-variable/atkinson-hyperlegible-next @fontsource-variable/atkinson-hyperlegible-mono @fontsource-variable/lexend @fontsource-variable/space-grotesk @fontsource-variable/fraunces @fontsource-variable/instrument-sans @fontsource/ibm-plex-mono @fontsource/space-mono`. Keep the existing inter + jetbrains-mono packages.
- [ ] **Step 2: Write `font-faces.json`** by reading each package's `files/` directory: latin subset only, `normal` style only, variable `wght` file where it exists (Fraunces: a file that contains the SOFT axis so `"SOFT" 60` works; if none ships, use wght, set the pack's `headVar` to `normal` and say so in the report). Static packages: IBM Plex Mono 400/500/600, Space Mono 400/700. Shape:
  ```json
  { "Red Hat Text": { "package": "@fontsource-variable/red-hat-text",
      "faces": [{ "file": "red-hat-text-latin-wght-normal.woff2", "weight": "300 700", "style": "normal" }] } }
  ```
  Families needed: Red Hat Display, Red Hat Text, Red Hat Mono, Inter, JetBrains Mono, Geist, Geist Mono, IBM Plex Sans, IBM Plex Mono, Newsreader, Source Serif 4, Literata, Fira Code, Atkinson Hyperlegible Next, Atkinson Hyperlegible Mono, Lexend, Space Grotesk, Space Mono, Fraunces, Instrument Sans. Use the **real** weight range of each file (read it from the package's own CSS, e.g. `node_modules/@fontsource-variable/red-hat-text/wght.css`).
- [ ] **Step 3: Write `reader-packs.json`**: an array in display order (redhat first, then inter, inter-tuned, geist, plex, editorial, literata, atkinson, lexend, grotesk, fraunces, terminal). Values come from `docs/superpowers/specs/assets/2026-12-15-type-packs.js` (`px`, `lh`, `bodyW`, `bodyWDark`, `headW`, `h3W`, `track`, `h2`, `h3`, `bodyFeat`, `headFeat`, `headVar` (default `"normal"`), `name`, `tagline`, `best`, `current`) plus:
  - `label`: `{redhat:"Red Hat", inter:"Inter", "inter-tuned":"Inter tuned", geist:"Geist", plex:"IBM Plex", editorial:"Newsreader", literata:"Literata", atkinson:"Atkinson", lexend:"Lexend", grotesk:"Space Grotesk", fraunces:"Fraunces", terminal:"Mono heads"}`
  - `kind`: `{redhat:"Superfamily", inter:"Today's site", "inter-tuned":"Sans", geist:"Sans", plex:"Sans", editorial:"Serif", literata:"Serif body", atkinson:"Hyperlegible", lexend:"Accessible", grotesk:"Display", fraunces:"Display serif", terminal:"Mono-forward"}`
  - `roles`: family names from the spec §4 table (Red Hat: ui Red Hat Text, body Red Hat Text, head Red Hat Display, mono Red Hat Mono; editorial / literata / grotesk use ui Inter; terminal uses ui JetBrains Mono)
  - `cw`: `{redhat:.4612, inter:.4877, "inter-tuned":.482, geist:.4762, plex:.4703, editorial:.4703, literata:.5, atkinson:.4612, lexend:.4943, grotesk:.482, fraunces:.4762, terminal:.482}` (provisional; the controller re-measures)
  - Red Hat: `bodyWDark: 380`.
- [ ] **Step 4: Write the failing tests.**
  - `reader-packs.test.ts`: 12 packs; ids unique and equal to the `PackId` union; `PACKS[0].id === "redhat" === DEFAULT_PACK`; every role family exists in `font-faces.json`; `bodyWDark <= bodyW`; `0.4 < cw < 0.56`; `packStylesheetHref("lexend") === "/fonts/lexend.css"`; `packPreloadHrefs("redhat")` returns the Red Hat Text and Red Hat Display woff2 URLs (2 entries, both `/fonts/*.woff2`); `fontStack("mono","Red Hat Mono")` starts with `"Red Hat Mono"` and ends with `monospace`; serif bodies (Source Serif 4, Literata) get a serif fallback.
  - `font-build.test.ts`: run the build into a temp dir (`buildFontPacks({ outDir })`, exported from the .mjs) and assert one CSS per pack, every `url(...)` in each CSS exists in the out dir, `redhat.css` contains `html[data-font="redhat"]` with all C2 variables, and every `@font-face` has `font-display: swap`.
- [ ] **Step 5: Run** `npx vitest run src/lib/reader-packs.test.ts src/lib/font-build.test.ts`. Expect FAIL (modules missing).
- [ ] **Step 6: Implement `reader-packs.ts`**: a typed wrapper over the JSON. Fallbacks: sans `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`; serif `ui-serif, Georgia, "Times New Roman", serif` for Source Serif 4, Literata, Newsreader, Fraunces; mono `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`.
- [ ] **Step 7: Implement `build-font-packs.mjs`**: export `buildFontPacks({ outDir = "public/fonts" })`.
  - Copy each needed woff2 from `node_modules/<package>/files/<file>`.
  - Write `<id>.css` with the `@font-face` rules of the pack's distinct role families: `font-family: "<Family>"; src: url("/fonts/<file>") format("woff2"); font-weight: <range>; font-style: normal; font-display: swap; unicode-range:` (the latin range copied from the package CSS).
  - Add one `html[data-font="<id>"] { …C2 variables… }` block, with stacks built by the same fallback rules as `fontStack`.
  - Run as a CLI when invoked directly.
  - Wire into `package.json`: `"fonts": "node scripts/build-font-packs.mjs"`; prepend `node scripts/build-font-packs.mjs &&` to `dev`, `build` and `check` (after sync).
  - Add `public/fonts/` to `web/.gitignore`.
- [ ] **Step 8: Run** the two test files: PASS. Run `node scripts/build-font-packs.mjs` and list `public/fonts/` (expect 12 CSS + the woff2 set). `npx astro check`: 0 errors.
- [ ] **Step 9: Report** the file list, woff2 count + total KB, Red Hat default payload KB, and any pack whose `headVar` was dropped.

### Task A2: Themes, accents, scheme selectors, CSS wiring

**Files:**
- Modify: `web/src/styles/global.css`, `web/src/styles/depth.css`, `web/src/styles/quickcheck.css`, `web/tailwind.config.*` (whichever exists)
- Modify tests: `web/src/lib/theme-css.test.ts`, `web/src/lib/tokens-contrast.test.ts`

- [ ] **Step 1: Failing tests first.**
  - `theme-css.test.ts`:
    - (a) `[data-theme="sepia"]` and `[data-theme="midnight"]` blocks exist and override every themed token the dark block declares (extend the existing dark→light check to all three).
    - (b) For each accent in `blue green violet rose mono`, blocks `[data-scheme="dark"][data-accent="X"]`, `[data-scheme="light"][data-accent="X"]` and `[data-theme="sepia"][data-accent="X"]` exist, and each declares the 9 accent tokens: `--color-primary --color-primary-hover --color-primary-contrast --color-accent --color-accent-soft --color-focus --color-glow --grad-primary --color-on-grad`.
    - (c) No `[data-theme="light"]` selector remains outside the light token block in `global.css`, `depth.css` or `quickcheck.css`.
  - `tokens-contrast.test.ts`:
    - Extend the text-on-ground checks to sepia (grounds `--color-bg --color-bg-2 --color-surface --color-surface-2`) and midnight.
    - Add the theme × accent matrix, 4 themes × 6 accents (orange = the theme block itself): `--color-primary` and `--color-accent` ≥ 4.5 on all four grounds; `--color-primary-contrast` on `--color-primary` ≥ 4.5; `--color-on-grad` on both `--grad-primary` stops ≥ 4.5.
  - Run them: FAIL.
- [ ] **Step 2: Sepia + midnight token blocks**, placed right after the light block. Copy the full light block → sepia and the full dark block → midnight, then set the values below. Adjust soft/shadow/grid tokens to stay coherent (sepia shadows warm, midnight borders stronger).
  - **Sepia:** bg `#F4ECDC`, bg-2 `#F8F2E6`, surface `#FBF6EC`, surface-2 `#F1E8D6`, border `#E3D6BD`, border-2 `#D3C3A5`, glass `rgba(244,236,220,.85)`, text `#2B2218`, text-muted `#54473A`, text-faint `#6E604F`, code-bg `#EFE5D1`, correct `#2F6B2A`, incorrect `#A12A1E`, warn `#7A4E00`, primary `#A63C08`, primary-hover `#86300A`, accent `#8F4A06` (the orange accent set).
  - **Midnight:** bg `#000000`, bg-2 `#050505`, surface `#0B0B0C`, surface-2 `#141416`, border `rgba(255,255,255,.16)`, border-2 `rgba(255,255,255,.28)`, glass `rgba(0,0,0,.86)`, text `#FFFFFF`, text-muted `#D6D8DC`, text-faint `#A3A7AE`, code-bg `rgba(255,255,255,.09)`, correct `#5EF08F`, incorrect `#FF8A8A`, warn `#FFD166`; keep the dark orange accent values.
- [ ] **Step 3: Accent blocks** (after the theme blocks), exact values:

  | accent | scheme | primary | hover | accent | grad stops | primary-contrast | on-grad |
  |---|---|---|---|---|---|---|---|
  | blue | dark | #4C9DFF | #7AB6FF | #38D6FF | #2F8CFF → #38D6FF | #0C0E12 | #0C0E12 |
  | blue | light | #1A5CC8 | #154A9F | #0E6F8A | #2F7BF5 → #22C5EE | #FFFFFF | #0C0E12 |
  | blue | sepia | #1A55B5 | #154590 | #0D6178 | #2F7BF5 → #22C5EE | #FFFFFF | #0C0E12 |
  | green | dark | #34C77F | #5DDB9C | #9BE15D | #1FBF75 → #9BE15D | #0C0E12 | #0C0E12 |
  | green | light | #11713A | #0C5A2E | #4D7C0F | #16A34A → #84CC16 | #FFFFFF | #0C0E12 |
  | green | sepia | #0F6A35 | #0B5229 | #476F0D | #16A34A → #84CC16 | #FFFFFF | #0C0E12 |
  | violet | dark | #A285FF | #BBA6FF | #D16BFF | #9470FF → #D16BFF | #0C0E12 | #0C0E12 |
  | violet | light | #6236D6 | #4E2BAB | #9333B8 | #9470FF → #D48CFF | #FFFFFF | #0C0E12 |
  | violet | sepia | #5A31C4 | #47279B | #842EA6 | #9470FF → #D48CFF | #FFFFFF | #0C0E12 |
  | rose | dark | #FF5C8A | #FF85A6 | #FF9F6B | #FF4D7D → #FF9F6B | #0C0E12 | #0C0E12 |
  | rose | light | #BE1855 | #991344 | #B4400F | #F43F72 → #FF8A5C | #FFFFFF | #0C0E12 |
  | rose | sepia | #AE1650 | #8C1240 | #A23A0D | #F43F72 → #FF8A5C | #FFFFFF | #0C0E12 |
  | mono | dark | #E6E8EB | #FFFFFF | #B6BAC1 | #F2F3F5 → #A9AEB6 | #0C0E12 | #0C0E12 |
  | mono | light | #1F2329 | #000000 | #4A505A | #2A2E35 → #6B717C | #FFFFFF | #FFFFFF |
  | mono | sepia | #2B2218 | #000000 | #54473A | #2A2E35 → #6B717C | #FFFFFF | #FFFFFF |

  - Derived tokens: `--color-accent-soft` = primary at ~11% alpha (light ~9%); `--color-glow` = grad start at 15% (light 10%); `--color-focus` = primary.
  - Every row was checked ≥ 4.5:1 on all four grounds of its theme (midnight uses the dark rows).
  - Selector specificity: `[data-scheme][data-accent]` (0,2,0) beats the theme blocks. The sepia rows use `[data-theme="sepia"][data-accent]` and come after the light rows.
- [ ] **Step 4: Scheme selectors.** In these three CSS files, replace every non-token `[data-theme="light"]` selector with `[data-scheme="light"]`: Shiki light code colours (global.css ~1349), quickcheck.css ~554, depth.css ~37. The light token block's selector stays `[data-theme="light"]`.
- [ ] **Step 5: Reader wiring in `global.css`:**
  - `:root` fallbacks (used only if a pack sheet fails): `--font-ui/-body/-head: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; --font-mono: ui-monospace, SFMono-Regular, Menlo, monospace; --pack-px: 18; --pack-lh: 1.7; --pack-bw: 400; --pack-bw-dark: 400; --pack-hw: 650; --pack-h3w: 620; --pack-track: -0.018em; --pack-h2: 1.444; --pack-h3: 1.111; --pack-bfeat: normal; --pack-hfeat: normal; --pack-hvar: normal; --pack-cw: 0.4877; --reader-cpl: 77; --size-k: 1; --lh-offset: 0; --gap-k: 1; --code-features: "calt" 0, "liga" 0;`
  - Remove `@import '@fontsource-variable/inter'` and `'@fontsource-variable/jetbrains-mono'` (the packs own fonts now).
  - **Text size:** replace the three `html[data-text-size]` rules with `--size-k` 0.8889 / 1 / 1.1111 / 1.2222 for s/m/l/xl, and set `--prose-body: calc(var(--pack-px) * var(--size-k) / 16 * 1rem)` on `:root`. Update the TEXT-SIZE CONTRACT comment (16/18/20/22 equivalents, scaled per pack).
  - **Leading:** `[data-lh="tight"]{--lh-offset:-0.14} [data-lh="loose"]{--lh-offset:0.2}`. `.prose` gets `line-height: calc(var(--pack-lh) + var(--lh-offset))`, and list items keep their relative offset (today li is 1.5 at 1.7, so `calc(var(--pack-lh) + var(--lh-offset) - 0.2)`).
  - **Weight:** `.prose{font-weight:var(--pack-bw)} [data-scheme="dark"] .prose{font-weight:var(--pack-bw-dark)}`; `<strong>` stays 650.
  - **Families:**
    - `body` / Tailwind sans → `var(--font-ui)`.
    - `.prose`: `font-family: var(--font-body); font-feature-settings: var(--pack-bfeat)`.
    - `.prose h2`, `.prose h3` and the topic/study `h1` class: `font-family: var(--font-head); font-feature-settings: var(--pack-hfeat); font-variation-settings: var(--pack-hvar)`.
    - `.prose h2`: weight `var(--pack-hw)`, size `calc(1em * var(--pack-h2))`, tracking `var(--pack-track)`.
    - `.prose h3`: weight `var(--pack-h3w)`, size `calc(1em * var(--pack-h3))`, tracking `calc(var(--pack-track) * .55)`.
    - Replace every `theme("fontFamily.mono")` with `var(--font-mono)`.
  - **Measure:** `--measure: calc(var(--reader-cpl) * var(--pack-cw) * var(--prose-body))` on `:root`. Keep `--measure-wide/-narrow` as they are, and wherever `--measure` was combined with `--measure-wide` (the `max()` floor), keep that combination working.
  - **Numerals:** `font-variant-numeric: tabular-nums slashed-zero` on `.prose table, .prose pre, .prose code, kbd, .num, [data-num]`. The existing tabular-nums sites keep theirs and add `slashed-zero`.
  - **Ligatures:** `pre, code, kbd, .font-mono { font-feature-settings: var(--code-features) } [data-ligatures="on"]{ --code-features: normal }`.
  - **Corners:** `[data-corners="sharp"]{--radius-sm:.1875rem;--radius-md:.25rem;--radius-lg:.375rem;--radius-xl:.5rem} [data-corners="round"]{--radius-sm:.7rem;--radius-md:.875rem;--radius-lg:1.25rem;--radius-xl:1.5rem}`.
  - **Compact:** `[data-density="compact"]{--gap-k:.75}`; multiply the `.prose` paragraph / list / heading margins by `var(--gap-k)`. (Header height in compact is done in A3, where `--hdr-h` lives.)
- [ ] **Step 6: Motion.** In `depth.css`, prefix the selectors of every rule inside `@media (prefers-reduced-motion: no-preference)` with `:root:not([data-motion="reduced"]) `, so either the setting or the OS preference switches motion off. Any reduced-motion fallback rules outside those blocks must also apply under `[data-motion="reduced"]` (duplicate their selector list with `:root[data-motion="reduced"]`). Keep the existing reduced-motion flip fix.
- [ ] **Step 7: Tailwind:** `fontFamily.sans: ["var(--font-ui)"]`, `mono: ["var(--font-mono)"]`.
- [ ] **Step 8: Run** `npx vitest run src/lib/theme-css.test.ts src/lib/tokens-contrast.test.ts` (PASS), then `npx vitest run` (full) and `npx astro check`. Report every re-baselined assertion by name.

### Task A3 (after A1): reader store, pre-paint script, layout + script wiring

**Files:**
- Create: `web/src/lib/reader.ts`, `web/src/lib/reader.test.ts`
- Modify: `web/src/layouts/BaseLayout.astro`, `web/src/scripts/tools.ts`, `web/src/scripts/depth.ts`, `web/src/lib/stores.ts` (comment only), `web/src/components/AppRail.astro`, `web/src/components/CommandPalette.tsx`, `web/src/components/PracticeSession.tsx`, `web/src/scripts/palette-loader.ts`, `web/src/pages/study/[domain]/[slug].astro`, `web/src/pages/progress.astro`, related tests

- [ ] **Step 1: Failing tests** (`reader.test.ts`):
  - `coerceReader`: every field invalid → its default; `cpl` 200 → 130, 10 → 45, 77.6 → 78, "x" → 77; unknown font → "redhat".
  - `migrateLegacy`: `ip:theme="light"` → theme light; absent → system; `ip:prefs:v1 {textSize:"l"}` → size l; garbage → defaults.
  - `readReader` with a fake `localStorage`: the first read migrates, writes `ip:reader:v1` and removes `ip:theme`; the second read does not migrate again.
  - `resolveTheme("system", true) === "light"`, `("system", false) === "dark"`; explicit values pass through. `schemeOf` mapping.
  - `htmlState` returns all C1 attributes and the right `themeColor`.
  - `buildPrePaintScript`: evaluate the returned source in `vm` with a fake `document` (documentElement with setAttribute/style.setProperty, querySelector for the theme-color meta, readyState "loading", a `write` recorder), a fake `localStorage` and a fake `matchMedia`:
    - It sets the same attributes as `htmlState` for (a) empty storage, (b) a stored lexend + sepia + xl + cpl 110, (c) corrupt JSON.
    - For a non-default pack it `document.write`s `<link rel="stylesheet" href="/fonts/lexend.css">` and one `<link rel="preload" as="font" type="font/woff2" crossorigin …>` per preload href; for redhat it writes nothing.
    - It registers exactly one `astro:after-swap` listener, even if run twice.
  - Run: FAIL.
- [ ] **Step 2: Implement `reader.ts`** per C4.
  - `writeReader` merges, coerces, persists, calls `applyToRoot(document.documentElement, …)` and dispatches `reader:change`.
  - `applyToRoot` sets C1 and the theme-color meta, and appends the pack stylesheet `<link data-pack="<id>">` if `document.querySelector('link[data-pack="<id>"]')` is missing (live switch).
  - `buildPrePaintScript` returns a self-contained ES5 IIFE string that embeds the constants (ids, defaults, hrefs) as JSON and mirrors `coerceReader` / `migrateLegacy` / `resolveTheme`. It stores its apply function on `window.__readerApply` and binds `astro:after-swap` once (guard `window.__readerBound`). System theme uses `matchMedia("(prefers-color-scheme: light)")`.
- [ ] **Step 3: BaseLayout.**
  - Replace the two inline pre-paint scripts (theme init, prefs init) with `<script is:inline set:html={prePaint} />`, where `prePaint = buildPrePaintScript({ packs: PACKS.map(p => ({ id: p.id, href: packStylesheetHref(p.id), preload: packPreloadHrefs(p.id) })), defaultPack: DEFAULT_PACK })`. Keep the zen part (`ip:prefs:v1.zen` → `data-zen`) in a small inline script, or fold it in; either way `data-zen` behaviour is unchanged.
  - Fonts: delete the Inter / JetBrains preload imports. Add `<link rel="stylesheet" href="/fonts/redhat.css" data-pack="redhat">` plus a `<link rel="preload" … crossorigin="anonymous">` for each `packPreloadHrefs("redhat")`, placed **before** the pre-paint script.
  - The theme toggle keeps working in Phase 1: a click calls `writeReader({ theme: scheme === "light" ? "dark" : "light" })` (import from `reader.ts` in a bundled `<script>`). Delete the old inline toggle script and its `ip:theme` writes. Toggle icons switch on `[data-scheme="light"]`.
  - Header compact: `[data-density="compact"]{--hdr-h:3.125rem}` next to the single `--hdr-h` declaration. Re-baseline the "declared once" test only if it fails, and name it.
  - Every scheme-dependent selector in BaseLayout styles: `[data-theme="light"]` → `[data-scheme="light"]`.
  - The `"Inter Variable"` literal → `var(--font-ui)`; same in `AppRail.astro`.
- [ ] **Step 4: JS scheme checks.**
  - `getAttribute("data-theme") === "light"` / `!== "light"` → `data-scheme` in `CommandPalette.tsx`, `palette-loader.ts` and the study-page mermaid code (also add `"data-scheme"` to its MutationObserver `attributeFilter`).
  - CSS `[data-theme="light"]` → `[data-scheme="light"]` in `progress.astro`, the study page, `CommandPalette.tsx` and `PracticeSession.tsx`.
- [ ] **Step 5: tools.ts text size.**
  - `TEXT_SIZES` becomes s/m/l/xl (labels small / medium / large / extra large, hints 16/18/20/22 px equivalent). Setting a size calls `writeReader({ size })` instead of `writePrefs({ textSize })`.
  - tools.ts stops setting `data-text-size` itself (the reader owns it) but keeps zen.
  - `stores.ts` keeps reading the old `textSize` without breaking (no shape change). Update its header comment to say textSize is legacy, migrated into `ip:reader:v1`.
  - `depth.ts`: the tilt gate also requires `document.documentElement.dataset.motion !== "reduced"`.
- [ ] **Step 6: Run** `npx vitest run` (full) and `npx astro check`: PASS / 0 errors. Report re-baselines by name.

### Controller gate — Phase 1

- [ ] `cd web && npm run build` exits 0 (the fonts step runs; CSP is unchanged). `npm run check:marketing` diffs global.css against HEAD, so run it after committing and before pushing.
- [ ] Dev server: a default load shows Red Hat everywhere (UI, prose, headings, mono labels); no FOUT on reload; the theme toggle works; `localStorage` holds `ip:reader:v1` and no `ip:theme`; an existing `ip:theme=light` migrates to light.
- [ ] Re-measure `cw` per pack against the self-hosted files. In the browser on a topic page at 1440, set `data-font` and `--reader-cpl:77`, take the median full-line count, and update `reader-packs.json` wherever it is off by more than 1 character. Target: ±2 at 60 / 77 / 110.
- [ ] Overflow sweep: 390 / 768 / 1440 × dark / light / sepia / midnight on `/`, `/catalog`, `/progress`, a topic, a study page and a practice page (set the attributes by hand; there is no panel yet).
- [ ] Commit `feat(web): reader foundation — Red Hat default, self-hosted font packs, themes + accents (phase 1/3)`; push; watch CI + Deploy; confirm production serves `/fonts/redhat.css`.

---

## Phase 2 — The Aa Reader panel

### Task B1: Panel, controller, header, entry points

**Files:**
- Create: `web/src/components/ReaderPanel.astro`, `web/src/scripts/reader-panel.ts`, `web/src/lib/reader-panel.test.ts` (pure helpers only)
- Modify: `web/src/layouts/BaseLayout.astro` (button swap, mount panel, docking CSS), `web/src/scripts/tools.ts` + `web/src/lib/actions.ts` (palette actions), `web/src/components/AppRail.astro` (rail entry)

- [ ] **Step 1: Pure helpers + tests** (`reader-panel.test.ts`):
  - `widthNote(target, got)` → `"limited"` when `got < target - 3`, `"long"` when `target > 95`, `"short"` when `target < 55`, else `null`.
  - `presetFor(cpl)` → the preset id or null.
  - `fillPercent(cpl)` → `(cpl-45)/(130-45)*100`.
  - `sizeLabel(size, pack)` → `"Medium · 18.5px"`.
  - Write the tests, see them fail, implement them in `reader-panel.ts` as named exports, pass.
- [ ] **Step 2: Markup** (`ReaderPanel.astro`), matching `docs/superpowers/specs/assets/2026-12-15-reader-settings.html`.
  - `role="dialog" aria-modal="false" aria-labelledby`.
  - Fieldsets, in this order:
    - Font style: 12 radio tiles rendered at build time from `PACKS`. Each has "Aa" with `style="font-family:…"` of the head stack, the name in the body stack, and the kind label; a Default tag on redhat; "Today's site" comes from `kind`. Plus a `<p>` description.
    - Text size (4).
    - Line spacing (3).
    - Reading width: `<input type=range min=45 max=130 step=1>` + presets 60/77/95/130 + `<output>` + note.
    - Theme (5 mini previews).
    - Accent (6 swatches, `aria-label` = full name).
    - Style: 3 corner radios; compact / ligatures / reduce-motion checkboxes, with a live ligature sample.
  - Footer: "Saved on this device" + Reset.
  - All colours via tokens; tiles use `--radius-*` so the corner setting previews itself.
  - Tile previews of non-default packs need their faces: the panel lazy-adds every pack stylesheet the **first time it opens** (a one-off cost, only for users who open the panel).
- [ ] **Step 3: Controller** (`reader-panel.ts`):
  - Bind once per page (`dataset.bound` guard) on `astro:page-load`. Reflect `readReader()` into the form on open and on `reader:change`.
  - Form `change` → `writeReader(...)`.
  - Slider `input` → live `--reader-cpl` on `<html>` (no store write) + readout from `fillPercent`. Slider `change` → `writeReader({ cpl })`. Presets → `writeReader({ cpl })`.
  - Readout text: `"<median> chars · <w>px"`, where the median is a cheap estimate `w / (cw × prose px)` (no per-character walk in production); the note comes from `widthNote`.
  - Reset → `writeReader(READER_DEFAULTS)`.
  - A `storage` event on `READER_KEY` re-applies; a `matchMedia` change re-applies when the theme is system.
  - Open/close: the header button toggles; Esc / × close and restore focus to the button; the scrim only exists below 640px; the `reader:open` event opens the panel (used by the palette and rail).
- [ ] **Step 4: Layout.**
  - Header: replace `#theme-toggle` with `<button id="reader-btn" aria-haspopup="dialog" aria-expanded aria-controls>` showing "Aa" + a "Reader" label (label hidden below 760px).
  - Mount `<ReaderPanel />` once in BaseLayout.
  - Docking at ≥1100px: while `html[data-reader-open]` is set, the app content area reserves `min(400px, 32vw)` on the right (padding on the main content wrapper every page uses; the right outline rail is hidden while open), so the reading column stays visible.
  - Below 640px: bottom sheet (`max-height: 82vh`, scrim, safe-area padding).
- [ ] **Step 5: Entry points.**
  - ⌘K actions: `reader-open` ("Reader settings…"), `theme-system|dark|light|sepia|midnight`, `text-size-s|m|l|xl` (the existing s/m/l ids keep working), `width-narrow|standard|wide|widest`.
  - Rail/drawer: the item that hosted text size becomes "Reader settings" and dispatches `reader:open`.
- [ ] **Step 6: Run** `npx vitest run` + `npx astro check`. Report.

### Controller gate — Phase 2

- [ ] Build, then check in the browser:
  - Every control changes the page live and persists across reload and ClientRouter navigation.
  - The panel at 1440 (docked, column fully visible), 768 and 390 (sheet).
  - Keyboard only: Tab, arrows inside groups, Esc returns focus.
  - Two tabs stay in sync; System follows an emulated `prefers-color-scheme`.
  - Reduce motion stops tilt and flips; the ligatures sample toggles.
  - The slider moves the column smoothly from 45 to 130, with a correct readout and notes.
  - No overflow at 390/768/1440 × 4 themes.
- [ ] Commit `feat(web): Aa Reader panel — fonts, size, spacing, width slider, themes, accents, style (phase 2/3)`; push; watch CI + Deploy; smoke-test production.

---

## Phase 3 — Polish + docs (controller)

- [ ] Remove dead code: old theme-toggle CSS, unused Inter/JetBrains imports, and any remaining `ip:theme` reads (the grep must be empty outside the `reader.ts` migration and its test).
- [ ] `web/CONTRACT.md`: a new **§16 Reader settings + typography** (C1–C4, the pack table, the theme × accent matrix, the pre-paint flow, panel behaviour, entry points). Amend §8 (tokens: sepia/midnight/accent blocks, `data-scheme`) and the §15 text-size note (16/18/20/22, per pack).
- [ ] `ROADMAP.md` session entry: read the file fresh first, because another session edits it, and change only the new entry. Memory: update `web-redesign-command.md` (theme toggle → Aa panel, Red Hat default, `data-scheme`), add `reader-settings.md`, and add its `MEMORY.md` index line.
- [ ] Full gates (vitest, astro check, build, check:marketing). Commit `docs(web): reader settings contract + roadmap (phase 3/3)`; push; watch CI + Deploy. Final production smoke test: Red Hat by default; switch to Lexend + Sepia + 110 cpl; a reload shows no flash.
- [ ] Stop the brainstorm server and delete `.superpowers/` (it is not gitignored).
