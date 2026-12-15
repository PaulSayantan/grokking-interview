# Reader settings + typography v2 — design

Date: 2026-12-15 · Status: approved prototype, spec awaiting review · Scope: `web/` only (no `topics/` edits)

## 1. Goal

Readers choose how the site reads: font style, text size, line spacing, reading width,
theme, accent colour and a few style options. The site default moves from Inter to the
**Red Hat** superfamily, and four font-independent typography refinements ship for everyone.

Prototypes (real content, Command theme) are versioned in `docs/superpowers/specs/assets/`:

| File | What it shows |
|---|---|
| `2026-12-15-typography-gallery.html` | the 12 font packs side by side + the refinements list |
| `2026-12-15-type-specimen.html` | one pack on the full article; size / theme / refinements switches |
| `2026-12-15-reader-settings.html` | the approved **Aa Reader** panel, fully working |
| `2026-12-15-type-packs.js` | the 12 pack definitions used by all three |

The prototypes load fonts from Google Fonts **for preview only**. Production self-hosts
(§6) because CSP is `font-src 'self' data:`.

## 2. Decisions

| # | Decision | Source |
|---|---|---|
| D1 | Default font pack: **Red Hat** (Display headings, Text body + UI, Mono code/labels) | user pick |
| D2 | Readers can choose any of the **12 packs** (§4) | user request |
| D3 | Refinements on for everyone: per-pack line length, dark-mode weight compensation, tabular + slashed-zero numerals, balanced headings / pretty paragraphs | user pick |
| D4 | Refinements **not** adopted as always-on: lede paragraph, phone hyphenation, `font-synthesis:none`. Literal code ships as the ligatures setting (default off) instead | user pick |
| D5 | Text size S / M / L / XL = 16 / 18 / 20 / 22 px equivalent, scaled per pack | prototype |
| D6 | Line spacing Tight / Normal / Loose = pack leading −0.14 / ±0 / +0.20 | prototype |
| D7 | Reading width is a **slider, 45–130 characters per line**, default 77, presets 60 / 77 / 95 / 130 | user request |
| D8 | Themes: **System** (default) · Dark · Light · Sepia · Midnight | prototype |
| D9 | Accents: Orange (Command, default) · Ocean · Forest · Grape · Rose · Graphite | prototype |
| D10 | Style: corners Sharp / Soft (default) / Round · Compact layout · Code ligatures (default off) · Reduce motion & 3D | prototype |
| D11 | The **Aa** header button opens the panel and **replaces the light/dark toggle**; one place for every reading preference | prototype, accepted |
| D12 | System theme keeps today's behaviour (follow the OS, dark when unknown) and now also tracks OS changes live | matches current init |

## 3. Reader preferences model

New store `ip:reader:v1` (in `src/lib/reader.ts`, same conventions as `stores.ts`: SSR-safe,
never throws, coerces anything invalid to the default on read):

```ts
interface ReaderPrefs {
  v: 1;
  font: PackId;                     // default "redhat"
  size: "s" | "m" | "l" | "xl";     // default "m"
  lh: "tight" | "normal" | "loose"; // default "normal"
  cpl: number;                      // 45..130 integer, default 77
  theme: "system" | "dark" | "light" | "sepia" | "midnight"; // default "system"
  accent: "orange" | "blue" | "green" | "violet" | "rose" | "mono"; // default "orange"
  corners: "sharp" | "soft" | "round"; // default "soft"
  compact: boolean;                 // default false
  ligatures: boolean;               // default false
  motion: "auto" | "reduced";       // default "auto" (= follow prefers-reduced-motion)
}
```

**Migration (one-time, on first read when `ip:reader:v1` is absent):**
- `ip:theme` `"light"|"dark"` → `theme` (an explicit choice stays explicit); absent → `"system"`.
- `ip:prefs:v1.textSize` `s|m|l` → `size` `s|m|l`.
- After writing `ip:reader:v1`, delete `ip:theme`. `ip:prefs:v1` keeps `zen` and
  `routeCollapsed`; `textSize` is no longer written there (readers of the old field tolerate it).

Backups need no change: `backup.ts` already round-trips every `ip:*` key.

## 4. Font packs

One table in `src/lib/reader-packs.ts` (data only, unit-tested). Each pack names four roles:
`ui` (chrome, buttons, MCQ options), `body` (prose), `head` (h1–h3, stat numbers), `mono`
(code, micro-labels, badges), plus tuning: `px` (body px at M), `lh`, `bodyW`, `bodyWDark`,
`headW`, `h3W`, `track`, `h1/h2/h3` scale, `bodyFeat`, `headFeat`, `headVar`, and `cw`.

| id | Label | Head / Body / Mono | px | lh |
|---|---|---|---|---|
| `redhat` **default** | Red Hat | Red Hat Display / Red Hat Text / Red Hat Mono | 18.5 | 1.65 |
| `inter` | Inter (today's site) | Inter / Inter / JetBrains Mono | 18 | 1.70 |
| `inter-tuned` | Inter tuned | Inter (cv05 cv08 ss03) / same / JetBrains Mono | 18 | 1.68 |
| `geist` | Geist | Geist / Geist / Geist Mono | 18 | 1.68 |
| `plex` | IBM Plex | IBM Plex Sans / same / IBM Plex Mono | 18.5 | 1.65 |
| `editorial` | Newsreader | Newsreader / Source Serif 4 / JetBrains Mono (UI Inter) | 19 | 1.62 |
| `literata` | Literata | Inter / Literata / Fira Code (UI Inter) | 18 | 1.66 |
| `atkinson` | Atkinson | Atkinson Hyperlegible Next / same / Atkinson Hyperlegible Mono | 18.5 | 1.65 |
| `lexend` | Lexend | Lexend / Lexend / Fira Code | 17 | 1.72 |
| `grotesk` | Space Grotesk | Space Grotesk / Inter / Space Mono (UI Inter) | 18 | 1.70 |
| `fraunces` | Fraunces | Fraunces (SOFT 60) / Instrument Sans / JetBrains Mono | 18 | 1.66 |
| `terminal` | Mono heads | JetBrains Mono / Inter / JetBrains Mono (UI JetBrains Mono) | 18 | 1.70 |

Full tuning values are the ones in `assets/2026-12-15-type-packs.js`. Red Hat's dark body
weight is 380, so its faces load with the 300–900 / 300–700 weight ranges.

## 5. How settings become CSS

A pre-paint inline script in `BaseLayout` (replacing today's two theme/prefs scripts) reads
`ip:reader:v1` (or migrates), then sets attributes on `<html>`:

`data-theme` (resolved: dark|light|sepia|midnight) · `data-theme-pref` (incl. system) ·
`data-accent` · `data-font` · `data-text-size` (s|m|l|xl) · `data-lh` · `data-corners` ·
`data-density` (compact|comfortable) · `data-ligatures` (on|off) · `data-motion` (auto|reduced)
and one custom property, `--reader-cpl`. It also sets `meta[name=theme-color]` per theme and,
for a non-default pack, injects that pack's stylesheet + body-font preload (§6). It is
re-applied on `astro:after-swap` (ClientRouter replaces `<html>` attributes), as today.

All visual results are plain CSS keyed off those attributes, with no JS layout work at paint:

- **Fonts:** `html[data-font=…]` sets `--font-ui/-body/-head/-mono` and the tuning variables.
  Tailwind `fontFamily.sans/mono` become `var(--font-ui)` / `var(--font-mono)`; hard-coded
  `"Inter Variable"` literals (AppRail, BaseLayout) move to the variables.
- **Size:** keeps the single knob `--prose-body` = `pack px × {16,18,20,22}/18` (rem).
- **Leading:** `--prose-leading` = pack `lh` + offset.
- **Weight:** `--prose-weight` = `bodyWDark` when the resolved theme is dark or midnight.
- **Line length (refinement 1):** `--measure: calc(var(--reader-cpl) * var(--pack-cw) * var(--prose-body))`.
  `cw` is each pack's measured em-width per character on real prose (median *full* line,
  counted per character with Ranges). Prototype values at M: redhat .4612, inter .4877,
  inter-tuned .4820, geist .4762, plex .4703, editorial .4703, literata .5000, atkinson .4612,
  lexend .4943, grotesk .4820, fraunces .4762, terminal .4820. They are re-measured against
  the self-hosted files during implementation. Red Hat held 8.4–8.5 px/char from 60 to 130
  cpl, so one constant per pack is accurate to about ±1.5%.
- **Numerals (refinement 3):** `font-variant-numeric: tabular-nums slashed-zero` on stats,
  tables, badges, code, timer and progress numbers.
- **Headings (refinement 4):** `text-wrap: balance` (headings) / `pretty` (p, li) stay.
- **Themes:** `global.css` gains full `[data-theme="sepia"]` and `[data-theme="midnight"]`
  token blocks beside dark/light. Every themed token in the dark block must be overridden in
  each other theme (extends the existing `theme-css.test.ts` invariant).
- **Accents:** `[data-accent=…]` blocks override only the accent tokens (`--color-primary`,
  `-hover`, `--color-accent`, `--color-focus`, `--color-accent-soft`, `--color-glow`,
  `--grad-primary` stops, `--color-primary-contrast`, `--color-on-grad`) per scheme.
  Dark and midnight use the dark set; light uses the light set; sepia uses the light gradient
  with a darker text-safe accent. Values are the prototype's (all pairs AA-checked; violet's
  light gradient start was lightened to `#9470FF` to pass 5.54:1).
- **Corners:** `data-corners` scales `--radius-sm/md/lg/xl` (sharp ≈ ×0.4, soft ×1,
  round ≈ ×1.4). The ~100 hard-coded micro radii (≤9px on chips, kbd, dots) stay.
- **Compact:** tightens prose rhythm (paragraph, list and heading gaps ×0.75) and the header
  (`--hdr-h` 3.5rem → 3.125rem). Panels keep their padding.
- **Ligatures:** `--code-features: "calt" 0, "liga" 0` unless `data-ligatures=on`.
- **Motion:** `data-motion=reduced` disables every motion rule in `depth.css` and the
  `depth.ts` tilt exactly as `prefers-reduced-motion: reduce` does today (same selectors,
  OR-ed), so the setting and the OS preference are interchangeable.

## 6. Self-hosted font delivery

- Fontsource packages, **latin subset only**: `@fontsource-variable/` red-hat-display,
  red-hat-text, red-hat-mono, geist, geist-mono, ibm-plex-sans, newsreader, source-serif-4,
  literata, fira-code, atkinson-hyperlegible-next, atkinson-hyperlegible-mono, lexend,
  space-grotesk, fraunces, instrument-sans (+ existing inter, jetbrains-mono); static
  `@fontsource/` ibm-plex-mono (400/500/600) and space-mono (400/700). All verified on npm.
- A prebuild step (`scripts/build-font-packs.mjs`, run by `sync` / `build`) copies only the
  needed woff2 files to `public/fonts/` (gitignored, like other generated artifacts) and
  writes one stable `public/fonts/<pack>.css` per pack with its `@font-face` rules.
- The **default pack** (Red Hat) is linked, and its body and heading faces preloaded, in
  `BaseLayout`. The other packs cost nothing until chosen: the pre-paint script injects the
  chosen pack's `<link rel=stylesheet>` + body-face preload before first paint; choosing a
  new pack in the panel injects it live (`font-display: swap`; a brief swap is acceptable).
- Inter + JetBrains Mono move from the `global.css` `@import` to their packs (`inter`,
  `inter-tuned`, `editorial`, `literata`, `grotesk`, `fraunces`, `terminal` reference them).
- CSP and `gen-csp-headers.mjs` are unchanged (`font-src 'self' data:` already covers it).

## 7. The panel

- **Entry points:** the header **Aa Reader** button (replaces `#theme-toggle`), the rail /
  drawer item that hosts text size today (becomes "Reader settings"), and ⌘K palette
  actions: "Reader settings…", "Theme: …" (5), "Text size: S/M/L/XL", "Reading width:
  Narrow/Standard/Wide/Widest". Existing `text-size-*` action ids keep working (mapped).
- **Layout:**
  - Font style: 12 tiles ("Aa" in the pack's heading face, name in its body face, kind
    label). Red Hat comes first with a Default tag; Inter is tagged "Today's site"; a
    one-line description of the selected pack sits below.
  - Text size · Line spacing.
  - Reading width: slider + 4 presets + live "N chars · W px" readout. Notes: "Limited by
    screen width…" when the window cannot fit the setting; a comfort note above 95 and below 55.
  - Theme (5 mini previews) · Accent (6 swatches).
  - Style: corners, compact, ligatures with a live sample, reduce motion.
  - Footer: "Saved on this device" + Reset to defaults.
- **Behaviour:** every change applies instantly and persists; the slider resizes the column
  live while dragging. At ≥1100px it is a non-modal right-hand panel and the reading column
  stays fully visible (the layout reserves the panel width while it is open). Below 640px it
  is a bottom sheet with a scrim. Esc and × close and return focus to the button; the scrim
  closes without moving focus. Settings sync across tabs (`storage` event). The System theme
  follows OS changes live.
- **Accessibility:** native radio groups and checkboxes (arrow keys, labels), the slider has
  `aria-valuetext="N characters per line"`, visible focus rings, AA contrast everywhere, no
  single-character shortcuts (WCAG 2.1.4). Only ⌘K stays global.
- **Implementation shape:** `ReaderPanel.astro` (static markup, no hydration) +
  `src/scripts/reader.ts` (controller; bind once, idempotent across `astro:page-load` and
  ClientRouter swaps) + `src/lib/reader.ts` (pure: types, defaults, coerce, migrate,
  resolve theme, derive attributes) + `src/lib/reader-packs.ts` (data).

## 8. Testing

- `reader.test.ts`: coercion of every field (bad values → defaults, cpl clamped and rounded),
  migration from `ip:theme` + `ip:prefs:v1`, system theme resolution, attribute derivation.
- `reader-packs.test.ts`: 12 packs, unique ids, every role names a family the font build
  emits, every pack has `cw`, `bodyWDark ≤ bodyW`, default is `redhat`.
- `tokens-contrast.test.ts` extended to the **theme × accent matrix** (4 resolved themes ×
  6 accents): accent text on bg and surface ≥ 4.5, `--color-on-grad` on both gradient stops
  ≥ 4.5, `--color-primary-contrast` on the solid fill ≥ 4.5; body/prose/muted/faint text in
  sepia and midnight.
- `theme-css.test.ts`: sepia and midnight override every themed token; one accent block per
  accent per scheme.
- Font build test: every `public/fonts/<pack>.css` references only files that exist.
- Browser verification (controller, not CI): 12 packs × M at 1440 keep the median full line
  within ±2 of the target cpl; no horizontal overflow at 390 / 768 / 1440 in all 4 themes;
  no theme or font flash on reload with a non-default pack.
- Existing gates stay green: vitest, `astro check`, `npm run build` (CSP), `check:marketing`.

## 9. Delivery (one commit + push per phase)

1. **Foundation:** `reader.ts` + `reader-packs.ts` + store migration; font build + Red Hat
   default; CSS variable wiring (fonts, size, leading, weight, measure, numerals); sepia +
   midnight + accent token blocks; pre-paint script; motion/ligature/corner/compact hooks;
   tests. The site switches to Red Hat with no UI change yet.
2. **Panel:** `ReaderPanel.astro` + `reader.ts` controller, Aa button replaces the theme
   toggle, rail/drawer/palette entry points, docking + bottom sheet, live slider.
3. **Polish + docs:** browser verification sweep, remaining `Inter` literals, CONTRACT.md
   §16 "Reader settings + typography" (and §8 token notes), ROADMAP + memory.

## 10. Non-goals

Account or cross-device sync; per-page settings; a free colour picker; user-uploaded or
system fonts; OpenDyslexic or other packs not in §4; changes to `topics/` content.

## 11. Risks

- **Payload:** the default pack is ~3 variable latin woff2 files (≈100 KB, preloaded); other
  packs download only when chosen.
- **Measure drift:** if fontsource updates change metrics, `cw` drifts. The browser check in
  §8 catches it; the constants live in one table.
- **Very wide lines (≥100 cpl):** allowed by design (user request), with an in-panel comfort note.
- **Theme growth:** two new full token blocks raise the cost of future token additions; the
  "every token overridden" test makes omissions fail loudly.
