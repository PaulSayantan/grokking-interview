# Foundation Contract — interview-prep web

<!-- markdownlint-disable MD029 -->
<!-- Rule lists deliberately continue numbering across paragraphs (§12 rules 4–6, §13 rules 7–10) so reviews can cite "§12 rule 5". -->

This document is the **frozen contract** for feature agents building pages on top of the
Foundation scaffold. The toolchain, data shapes, shared components, helpers, and route
map below are stable. Do not change generated-data shapes, the `concepts` collection API,
`BaseLayout` props, or the global CSS token/class names without a Foundation-phase
sign-off. All paths are relative to the repo's `web/` directory unless
stated otherwise.

## 1. Tech stack (frozen)

- **Astro 5** (latest), `output: "static"` — no SSR adapter. Prerender everything.
- **Tailwind CSS 3** via `@astrojs/tailwind` (with `applyBaseStyles: false`; base styles
  live in `src/styles/global.css`). Dark mode = `darkMode: ["selector", '[data-scheme="dark"]']`,
  so `dark:` utilities cover dark **and** midnight (§16.2). *(Superseded: until the reader
  settings it was `'[data-theme="dark"]'`.)* `fontFamily.sans` / `mono` are
  `var(--font-ui)` / `var(--font-mono)`, the active font pack's faces (§16.3).
- **Preact** via `@astrojs/preact` — use islands **only** for the interactive practice quiz
  (`client:load` / `client:visible`). Everything else is static Astro/HTML.
- **TypeScript** (strict). Path aliases: `@/*` -> `src/*`, `@lib/*` -> `src/lib/*`.
- Markdown pipeline (configured in `astro.config.mjs`). **Frozen. The clarity effort's two
  approved plugins are now LANDED** (they were the one pending amendment; the sign-off is the
  "frozen-pipeline sign-offs" decision in the clarity plan). The list below is complete again —
  do not add anything else without a fresh sign-off.
  - `remark-gfm` — GFM tables in `concepts.md` comparison sections.
  - `remark-mermaid` (`plugins/rehype-mermaid.mjs` — misnamed, it is a **remark** plugin) —
    rewrites ` ```mermaid ` fences to `<pre class="mermaid">` **before** Shiki sees them. On
    system-design pages it first swaps in hand-tailored diagram figures and inserts the
    heading-anchored ones (§17); this is the same plugin, not a new one.
  - `remark-katex` (`plugins/remark-katex.mjs`) — renders math to KaTeX HTML at **build time**
    (no client JS), before Shiki. Syntax is GitHub's: a ` ```math ` fence for display math and
    `` $`...`$ `` for inline math. Bare `$...$` is deliberately unsupported because ~136 prose
    lines use `$` for money. A TeX error fails the build with the file path. Styles come from
    `katex/dist/katex.min.css` (imported in BaseLayout, fonts self-hosted, CSP-clean); the
    `.math-display` scroll rule lives in the study page's own block, not in frozen global.css.
    `katex-math.test.ts` tests the transform. **Fourth approved addition** — signed off by the
    owner on 2026-12-14.
  - `rehype-slug` — GitHub-slugger-compatible heading ids (matches `ref` anchors).
  - `rehype-autolink-headings` (`behavior: "wrap"`, class `heading-anchor`) — anchor affordance.
  - `rehype-callouts` — the four `> [!TYPE]` callout boxes.
  - `rehype-lede` — marks each section's first paragraph (`.pd-lede`) and each tier-3 seam
    heading (`.pd-seam`). Runs **after** slug/autolink (it needs the ids) and **before**
    `rehype-prompts` (so it never sees an injected prompt row as prose). §11.
  - `rehype-prompts` — injects the think-prompt rows from the topic's `prompts.yaml` sidecar,
    read via `file.data.astro.frontmatter.prompts`. A no-op on topics with no sidecar. §11.
  - `rehype-section-checks` (`plugins/rehype-section-checks.mjs`, Phase 1, §15.6) — emits the
    build-time section quick-check placeholder (`div.qc` with a real `button.qc__open`) before each
    next H2 (and at the end) for every section that owns ≥1 question in `question-refs.json`.
    Registered immediately **before** `rehype-plates` (plates stays last); heading ids untouched.
  - `rehype-plates` — GRAFT 2 (§13.1): wraps every **root-level** code fence and table in
    `<figure class="atl-plate">` with a `Plate NN · <language>` caption. Registered **last**, and
    it must stay last: it reads the `data-language` Shiki emitted (Astro runs Shiki *before* every
    user rehype plugin) and numbers the final tree. It walks `tree.children` only, so a fence
    inside a callout or inside an injected prompt row is left alone. **The third approved
    addition** — signed off with the atlas refresh. The list is complete again at three, and the
    "nothing else without a fresh sign-off" rule above still holds. `contract.test.ts` asserts the
    registration and the last-position, because `plates.test.ts` tests the transform in isolation
    and would stay green if the plugin were unwired.
  - Shiki built-in highlighting (`github-light` / `github-dark`, `wrap: true`).
- Sync script is Node ESM (`scripts/sync-content.mjs`), parses YAML with the `yaml` lib.

## 2. Directory layout

```
web/
  astro.config.mjs         Astro + integrations + markdown pipeline
  tailwind.config.mjs      Tailwind (selector dark mode, fonts, prose max-width)
  tsconfig.json            strict + @/ and @lib/ aliases
  public/vercel.json       the site's response headers (CSP added post-build); see §9 Deploy
  package.json             scripts: sync | dev | build | preview
  .gitignore               ignores all generated artifacts (see §9)
  CONTRACT.md              this file
  scripts/
    sync-content.mjs       reads ../topics -> generates all data (§3)
    build-font-packs.mjs   self-hosts the reader font packs into public/fonts/ (§16.7)
    gen-csp-headers.mjs    post-build: hashes inline scripts into the CSP in dist/vercel.json
    vercel-output.mjs      deploy: packages dist/ as Vercel's Build Output API (§9 Deploy)
    deploy-decision.sh     deploy: the opt-in `Deploy: production` trailer rule (CI + git hooks, §9)
  plugins/                 markdown pipeline plugins, registered in astro.config.mjs (§1)
    rehype-mermaid.mjs  rehype-callouts.mjs  rehype-lede.mjs  rehype-prompts.mjs
    rehype-section-checks.mjs   the quick-check placeholders (§15.6)
    remark-katex.mjs       build-time KaTeX math (§1)
    rehype-plates.mjs      GRAFT 2 — the numbered plates, `figure.atl-plate` (§13.1, §15.10)
  src/
    diagrams/              hand-tailored system-design diagram figures (§17): schema, hash,
                           math, registry, render/<family>.ts, system-design/<topic>/<spec>.ts
    content.config.ts      'concepts' collection definition (§6)
    layouts/BaseLayout.astro   shared shell (§7)
    styles/global.css      Tailwind entry + tokens + .prose (§8) — byte-frozen at the
                           D3 re-baseline values, see §8 and §13.6
    styles/depth.css       the 3D layer (§14), plus the practice and landing depth recipes
    styles/quickcheck.css  the section quick check's styles (§15.6)
    styles/diagrams.css    the diagram figures, "Instrument" look (§17)
    components/
      AppRail.astro            the shell's icon rail + the drawer's nav list (§7, §15)
      ShellIcons.astro         the shell's inline SVG sprite (`#si-*` symbols, §15)
      BrandMark.astro          the brand "G" tile in the header
      CommandPalette.tsx       the ⌘K palette (Preact), import()ed on first open (§15)
      RoutePanel.astro         the study page's route column / sheet (§15.10)
      OutlineRail.astro        the study page's outline + notes column / sheet (§15.10)
      SurfaceSwitch.astro      the Study / Practice switch in `header-actions` (§15.9, §15.10, §15.12)
      OpenQuestions.astro  Cliffhanger.astro   the study page's reveal UI (§11)
      QuickCheck.tsx           the section quick check island (§15.6)
      Flashcards.tsx  Calculator.tsx   the learner tools' islands (§15.7)
      PracticeSession.tsx      the practice quiz island (§15.9)
      DomainSidebar.astro      the practice page's learning-order list (§15.9)
      SubtopicCard.astro       one /domain topic row, a `.d3-shelf__row` (§15.11)
      DomainCard.astro         one /catalog domain panel (§15.14)
      CatalogDrawer.astro      the /catalog syllabus slide-over <dialog> (§15.14)
      CatalogIcons.astro       inline SVG sprite: one icon per catalog domain (§15.14)
      ReaderPanel.astro        the Aa Reader panel, static markup (§16.6)
    scripts/
      palette-loader.ts        Cmd/Ctrl+K + `[data-palette-open]`; loads the palette (§15)
      tools.ts                 the learner tools' shell script (§15.7)
      depth.ts                 the 3D layer's delegated listeners (§14)
      code-copy.ts             the `.prose` code language bar + Copy button (§15.8)
      study-shell.ts           the study page's scroll-spy, panels, notes, sheets (§15.10)
      quickcheck-loader.ts     the quick check's loader (§15.6)
      reader-panel.ts          the Aa Reader panel's controller (§16.6)
      diagrams.ts              the diagram figures' controls, wired from data-* attributes (§17)
    lib/                   shared TS types + helpers, one entry each in §5; `*.test.ts`
                           beside them (vitest). The legacy-residue guards are
                           `atlas-css.test.ts` (§13) and `marketing-residue.test.ts` (§12)
    pages/
      index.astro          the landing page (§15.13)
      catalog.astro        the library (§15.14)
      progress.astro       the progress dashboard (§15.15)
      domain/[domain].astro           (§15.11)
      topic/[domain]/[slug].astro     (§15.12)
      study/[domain]/[slug].astro     (§15.10)
      practice/[domain].astro  practice/[domain]/[slug].astro   (§15.9)
      palette-index.json.ts    prerendered "Go to" list for the palette (§15)
    data/
      catalog.json         GENERATED manifest (§4)
      question-refs.json   GENERATED per-section question tally (§4.2.1)
      reader-packs.json    the 12 font packs, display order (§16.3); committed source
      font-faces.json      family -> fontsource package + latin woff2 files (§16.7); committed
    content/
      concepts/<domain>/<slug>.md   GENERATED collection entries (§6)
  public/
    favicon.svg            brand "G" mark, modern tabs (source of the PNG set)
    favicon-32.png         PNG tab fallback
    apple-touch-icon.png   iOS home screen
    icon-192.png           manifest icon (Android/Chrome home screen)
    icon-512.png           manifest icon (splash / high-DPI)
    manifest.webmanifest   installable web-app manifest (CSP: manifest-src 'self')
    og-default.svg         editable source for the social card
    og-default.png         og:image — social platforms do not render SVG
    robots.txt
    fonts/                 GENERATED reader font packs: <pack>.css + latin woff2 (§16.7),
                           plus the committed Symbols Nerd Font subset and its README.
                           (Was "self-hosted Inter + mono woff2" before the reader settings.)
    questions/             GENERATED question pools (§4)
      <domain>/<slug>.slim.json         per-subtopic pool (slim: no explanation/tags/difficulty)
      <domain>/_all.slim.json           domain-level pool (slim)
      <domain>/_explanations.json       { question_id -> explanation } (lazy-loaded)
      system-design/_group-{core,advanced,patterns,architecture,ccp,aws,cdp}.slim.json
```

## 3. Content sync (`npm run sync`)

`scripts/sync-content.mjs` reads the **read-only** source at
the repo's `topics/` directory and regenerates everything below. It is
**idempotent** — it deletes its output dirs first, so re-running always mirrors source.
Wired into `dev` and `build` (both run sync first). Never edit generated files by hand;
never modify anything under `topics/`.

**All 20 domains are authored and browsable.** The list is the hardcoded
`AUTHORED_DOMAINS` array at `scripts/sync-content.mjs:45` — a domain folder alone is
invisible to the site, so adding one means editing that array. `COMING_SOON_DOMAINS`
(`:48`) is now `[]`; the `authored:false` render path still exists but nothing uses it.
Domain display titles come from the first `# H1` of `topics/<domain>/README.md`, and
learning order within a domain comes from that README's **table row order**.

**Current generated volume: 20 domains, 460 subtopics, 28,064 questions.** Per domain:

| Domain | Sub | Questions | | Domain | Sub | Questions |
| --- | --: | --: | --- | --- | --: | --: |
| `system-design` | 94 | 6,611 | | `devops-cicd` | 21 | 1,065 |
| `lld-and-ood` | 33 | 1,671 | | `messaging-databases` | 20 | 1,086 |
| `java-jvm` | 25 | 1,555 | | `kubernetes` | 19 | 981 |
| `system-design-case-studies` | 23 | 230 | | `observability` | 17 | 844 |
| `rest-api-design` | 20 | 1,633 | | `grpc` | 16 | 806 |
| `dsa-coding` | 20 | 456 | | `docker` | 16 | 794 |
| `spring-core` | 19 | 1,511 | | `interview-craft` | 16 | 793 |
| `spring-boot` | 18 | 1,851 | | `testing` | 16 | 784 |
| `hibernate-jpa` | 18 | 1,401 | | `security` | 17 | 1,341 |
| `networking` | 16 | 1,372 | | `reliability-ops` | 16 | 1,279 |

> Do not hand-maintain these numbers. **`docs/corpus-stats.md` is authoritative**;
> regenerate with `python3 scripts/corpus_stats.py`. Verified 2026-08-23.

## 4. Generated data shapes

### 4.1 `src/data/catalog.json` — the manifest pages render from

Shape: `{ domains: CatalogDomain[] }`. Import it via `@lib/catalog` helpers (§5), not by
reading the file directly. Real excerpt (trimmed to one domain and one group):

```json
{
  "domains": [
    {
      "slug": "system-design",
      "title": "System Design",
      "authored": true,
      "subtopicCount": 94,
      "questionCount": 6611,
      "groups": [
        {
          "key": "core",
          "label": "Core Topics",
          "subtopics": [
            { "slug": "caching-and-cdn", "title": "Caching and CDN", "questionCount": 80 }
          ]
        }
      ]
    }
  ]
}
```

> An unauthored domain would carry `"authored": false`, `"subtopicCount": 0`,
> `"questionCount": 0` and `"groups": []`. No domain is in that state today — the earlier
> version of this document used `docker` as the example, which now has 16 subtopics and
> 794 questions.

- **Domain order** in `domains[]` follows the `AUTHORED_DOMAINS` array
  (`scripts/sync-content.mjs:45`), then coming-soon — currently empty.
- **Groups:** `system-design` has **7** groups, in this order:

  | Key | Label | Subtopics | Rule |
  | --- | --- | --: | --- |
  | `core` | Core Topics | 27 | fallback — anything unmatched below |
  | `advanced` | Advanced & Expert Deep-Dives | 8 | membership in the `SD_ADVANCED` set |
  | `patterns` | Design Patterns | 7 | slug prefix `dp-` |
  | `architecture` | Architectural Patterns | 6 | slug prefix `arch-` |
  | `ccp` | Cloud Computing Patterns | 8 | slug prefix `ccp-` |
  | `aws` | AWS System Design | 31 | slug prefix `aws-` |
  | `cdp` | AWS Cloud Design Patterns | 7 | slug prefix `aws-cdp-` |

  **Prefix order in `sdGroupKey()` (`:165`) is load-bearing:** `ccp-`, then `aws-cdp-`,
  then `aws-`. `aws-cdp-` must be tested before `aws-` because it is itself an `aws-`
  prefix — get it wrong and all 7 CDP topics land in the AWS group.

  All other domains have a **single** group `{ key: "all", label: "", subtopics: [...] }`.
- Subtopics within a group are ordered by their **README table row order** (the domain's
  learning order), not alphabetically. A topic missing from its README table falls back to
  a sentinel and its position is undefined — `sync-content.mjs` warns loudly when this
  happens, because it silently mis-ordered a whole domain once already.
- Subtopic `title` comes from the `topic` field of its `questions.yaml` (fallback: concepts.md H1).
- Coming-soon domains would have `groups: []` and zero counts and render as **disabled,
  non-clickable "Coming soon"** cards. This path is currently unexercised.

### 4.2 Question JSON — `public/questions/...`

Served as static files under the site root at URL `/questions/...` (fetch at runtime from
the Preact island, or import at build time). Each file is a **flat array of questions**.

Only the **slim** twin of each pool is emitted (`.slim.json`): the light payload the island
fetches (question + options + answer + ref, but no explanation/tags/difficulty). Explanations
are lazy-loaded per domain from `_explanations.json` keyed by question id. (The full `_all.json`
/ `<slug>.json` pools were removed — nothing at runtime fetched them and a single `_all.json`
was the most convenient bulk-scrape target. See the header comment in `sync-content.mjs`.)

| File | Contents |
| --- | --- |
| `public/questions/<domain>/<slug>.slim.json` | one subtopic's questions (slim) |
| `public/questions/<domain>/_all.slim.json` | every question in the domain, slim (parent-level practice) |
| `public/questions/<domain>/_explanations.json` | `{ question_id -> explanation }`, lazy-loaded on answer |
| `public/questions/system-design/_group-<key>.slim.json` | one system-design group pool (slim) — 7 of them: `core`, `advanced`, `patterns`, `architecture`, `ccp`, `aws`, `cdp` |

### 4.2.1 `src/data/question-refs.json` — the per-section question tally

Shape: `{ "<domain>/<slug>": { "concepts.md#<anchor>": count } }`, one entry per authored
subtopic, unindented (~380 KB). Emitted by sync from the same normalised `outQuestions` the
pools are written from, so it can never disagree with what ships. Read it through
`@lib/manifest` (§5), never directly; `/topic`'s section manifest is its only consumer.

**Why it is a module under `src/data/` and not a build-time read of `public/questions/`.** The
first implementation read the pools back with `node:fs` relative to `import.meta.url`, which is
correct under vitest and under `astro dev` and **wrong under `astro build`**: Vite inlines a lib
into the page chunk, so the base became `dist/pages/topic/_domain_/_slug_.astro.mjs`, every read
threw `ENOENT`, the question column silently vanished from all 460 pages — and the build still
exited 0. Imported the way `catalog.json` is, it cannot miss. `manifest.test.ts` asserts the
import form and the absence of `node:fs` / `import.meta.url` for exactly that reason.

**The anchor is deliberately NOT resolved in sync.** Mapping `concepts.md#foo` onto the heading
that owns it needs rehype-slug's own slugs, which exist only after the markdown is rendered
(see §5's slugify note). So the file stays a faithful projection of what was authored and
`@lib/manifest` maps it against `render(entry).headings`. Sync's summary line prints the ref
total beside the question total (`28064 questions (28064 with a section ref)`), so a gap between
them shows up at sync time rather than as a short column on a page.

Each question object (matches the `Question` type in `@lib/types`):

```json
{
  "id": "caching-and-cdn-001",
  "difficulty": "beginner",
  "tags": ["fundamentals", "latency", "motivation"],
  "question": "What is the primary reason a Content Delivery Network ...",
  "options": ["...", "...", "...", "..."],
  "answer": 0,
  "explanation": "...",
  "ref": "concepts.md#latency-numbers-and-why-we-cache",
  "domain": "system-design",
  "topic_slug": "caching-and-cdn"
}
```

- `answer` is a **0-based** index into `options` (3–5 options).
- **Question type (`type`).** Default `single` (the shape above). A `type: "multi"`
  question is select-all-that-apply: it carries `answers: [i, j, …]` (0-based indices of
  **all** correct options) **instead of** `answer`. Both `type` and the correct-answer key
  survive into the slim pool (the quiz needs them). Grading is **all-or-nothing** — the
  chosen set must exactly equal `answers` — so a multi question is still a binary
  correct/incorrect for streaks, mastery, and spaced-repetition. The practice island renders
  multi options as a checkbox group with a Submit step (single stays tap-to-lock).
- `ref` is optional. `domain` and `topic_slug` are **injected by sync** (not in source YAML)
  so a standalone question knows its origin for the "Learn more" link.
- **Learn-more link:** given a question with `ref: "concepts.md#<anchor>"`, build
  `/study/${q.domain}/${q.topic_slug}#${anchor}` (strip the `concepts.md#` prefix). The
  `<anchor>` already equals the rendered heading id — verified against source refs.

## 5. Shared lib (`src/lib`)

Import via aliases: `import { pickN } from "@lib/sample"`, `import type { Question } from
"@lib/types"`, `import { getDomain } from "@lib/catalog"`, or the barrel `@lib/index`.

- **`types.ts`** — `Difficulty`, `Question`, `CatalogSubtopic`, `CatalogGroup`,
  `CatalogDomain`, `Catalog`. These match §4 exactly.
- **`catalog.ts`** — imports `catalog.json` and exposes:
  - `catalog: Catalog`
  - `getDomains(): CatalogDomain[]` (all, incl. coming-soon)
  - `getAuthoredDomains(): CatalogDomain[]`
  - `getDomain(slug): CatalogDomain | undefined`
  - `getGroup(domainSlug, groupKey): CatalogGroup | undefined`
  - `getAllSubtopicRefs(): { domain, slug }[]` — flat list for `getStaticPaths`.
- **`sample.ts`** — quiz sampling:
  - `DEFAULT_SAMPLE_SIZE = 25`
  - `pickN(pool, n=25, seed?)` — sample without replacement (seeded => deterministic).
  - `seededShuffle(items, seed?)` — Fisher-Yates, returns a new array.
  - `mulberry32(seed)`, `hashSeed(string)` — PRNG + string->seed for stable per-topic seeds.
- **`manifest.ts`** — `/topic`'s section manifest, over `question-refs.json` (§4.2.1):
  - `tallyStops(headings, refCounts): { stops, counted }` — pure. `stops` are the `depth === 2`
    headings in document order with their text **verbatim**; a ref pointing at an H3 is
    attributed to the H2 above it (6 do, corpus-wide), and a ref matching no heading is counted
    **nowhere** rather than guessed at.
  - `topicRefCounts(domain, slug)` — the raw tally, or `null`.
  - `sectionManifest(domain, slug, headings)` — the composition callers use.
  - `counted === 0` means "no tally" and the caller must **drop** the count column. A `0 q`
    beside a section that has nine is the one failure the whole module is built to avoid.
  - `REF_PREFIX` (`"concepts.md#"`) is **re-exported** here, not declared here. It lives in
    `ref-prefix.ts` because `manifest.ts` statically imports the ~380 KB `question-refs.json`:
    client code that needs only the prefix imports `ref-prefix.ts` and keeps that JSON out of
    its bundle. Server-side callers may keep importing it from `@lib/manifest`.
- **`ref-prefix.ts`** — `REF_PREFIX = "concepts.md#"`, the prefix of every authored question
  `ref`. Import-free on purpose (see `manifest.ts` above).
- **`reflow.ts`** — display text for authored questions (Task 1.5, §15.9). Import-free, so client
  islands can use it. `reflowText(text)` un-wraps the YAML hard line breaks inside prose
  paragraphs (about two thirds of stems and nearly every explanation are hard-wrapped near 75
  columns, which `white-space: pre-wrap` printed as a ragged staircase) and keeps everything
  else verbatim: blank lines, fenced code, indented lines, list items, and lines ending in
  `:` `;` `{` `}` (unfenced code keeps its breaks). `optionText(option)` turns an option that
  YAML parsed as a one-key mapping (an unquoted `Set Cache-Control: no-store …`; 26 options
  corpus-wide) back into `key: value` text; rendering the object crashed the island. Both are
  display only: grading compares indices and never reads text. `PracticeSession.tsx` uses both;
  `QuickCheck.tsx` and `Flashcards.tsx` use `reflowText` (any surface that renders an option
  should use `optionText` too). `reflow.test.ts` pins both. **Keep the API stable.**
- **`palette.ts`** — the ⌘K palette's pure logic (§15), no DOM and no fetch:
  - `PaletteKind` (`"action" | "domain" | "topic" | "heading" | "text"`) and `PaletteItem`
    (`{ id, kind, title, hint?, href?, keywords?, disabled? }`).
  - `scoreItem(item, query)` — every whitespace token must match (AND). Per token: title
    prefix 100, word start 60, title substring 30, hint/keywords only 10, else the item scores
    0. Shorter titles win ties. A regex metacharacter in the query is escaped, never thrown.
  - `rankItems(items, query, limit = 50)` — drops 0 scores, sorts stably (an empty query keeps
    the original order), and slices to `limit`.
  - `highlightSegments(title, query)` — `HighlightSegment[]` (`{ text, match }`) runs that the
    island renders as JSX text, so a title is never injected as HTML.
- **`actions.ts`** — the palette's action registry (§15). `registerAction(a: PaletteAction)`
  (`{ id, title, hint?, keywords?, run, enabled? }`; the same id replaces in place, so a page
  script that re-runs on `astro:page-load` stays idempotent), `listActions()` (→ `PaletteItem[]`,
  `disabled` when `enabled()` is false or throws), `runAction(id)` (false when unknown or
  disabled), `getAction(id)`, `actionIdOf(item)` and `ACTION_ITEM_PREFIX` (`"action:"`).
  `registerToolPlaceholders()` pre-lists `TOOL_ACTION_IDS` (`flashcards`, `timer`, `calculator`)
  as disabled with `TOOL_PLACEHOLDER_HINT` ("Available on topic pages") and never overwrites a
  real registration. `bindActionEvents(doc, onUnavailable?)` is the once-per-window listener for
  the `ip:action` event (§7). The registry is a Map on `window.__ipActions`, so it survives
  ClientRouter swaps.
- **`stores.ts`** — the six learner-tool stores of spec §5 (wired in Phase 1: the study
  page, the tools, `/topic`; read by `/progress` in Phase 3): `readPrefs` / `writePrefs` (`ip:prefs:v1`:
  `textSize` `s|m|l`, `zen`, `routeCollapsed`; **`textSize` is legacy since the reader settings**:
  the size lives in `ip:reader:v1`, which migrates it once, and nothing writes it here any more,
  §16.1); `readConfidence` / `setConfidence` /
  `readyCount` (`ip:confidence:v1`, per section `ready|shaky|review`, `null` clears);
  `readSaved` / `toggleSaved` (`ip:saved:v1`); `readNote` / `writeNote` (`ip:notes:v1`, capped at
  `NOTES_MAX` = 20,000 characters, `""` deletes); `recordFlash` / `readFlash` (`ip:flash:v1`);
  `readTimer` / `writeTimer` / `timerRemaining(state, now)` (`ip:timer:v1`). **The one
  enumerator** (Task 3.4): `listTopics(store)` with `store` a `TopicStoreName`
  (`"confidence" | "saved" | "notes"`) returns `StoredTopic[]` (`{ key, ts }`, the
  `<domain>/<slug>` key and the record's last-write time, `0` when corrupt), most recently
  touched first. It lists only records whose payload survives the store's own coercion, so
  each key reads back non-empty through its accessor; it writes nothing and returns `[]`
  without storage. `/progress` uses it instead of parsing the raw stores (§15.15). It returns
  `ts` and not bare keys because the page sorts by it and prints a note's edit date. Each store's key is
  exported as a `*_KEY` constant, plus the `TextSize`, `Prefs`, `Confidence` and `TimerState`
  types. It follows `reading.ts`: it never throws, it does nothing without `localStorage`, it
  coerces corrupt values to defaults, and it prunes the three topic-keyed stores to
  `MAX_TRACKED_TOPICS` by `ts`. **The code is authoritative on shapes:** a topic record keeps its
  payload under `d`, and the flash map is `q`. Spec §5's table writes `s`, `text` and `c`. It does
  not import `progress.ts` (`stores.test.ts` asserts that), because a self-rating or a flashcard
  "Got it" is the learner's opinion, not retrieval evidence.
- **`reader.ts`** — the reader settings store (`ip:reader:v1`, plan
  2026-12-15-reader-settings-typography C1/C4): `readReader` / `writeReader` (merge, coerce,
  persist, apply, dispatch `reader:change`), the one-time migration from `ip:theme` and
  `ip:prefs:v1.textSize`, `htmlState` / `applyToRoot` (the `<html>` attributes and
  `--reader-cpl`), and `buildPrePaintScript`, the inline `<head>` script BaseLayout runs before
  first paint. It ships in every page's bundle (via `src/scripts/tools.ts`), so it imports only
  `reader-pack-ids.ts`, never the pack table (`reader.test.ts` asserts that). The full contract
  is §16.
- **`reader-packs.ts`** — the font pack table, typed over `src/data/reader-packs.json` +
  `font-faces.json`: `PACKS`, `getPack`, `packPreloadHrefs`, `fontStack`, and a re-export of
  `reader-pack-ids.ts`. Build-time and server-side only (BaseLayout's frontmatter,
  `scripts/build-font-packs.mjs`).
- **`reader-pack-ids.ts`** — import-free: `PACK_IDS` (display order, Red Hat first), `PackId`,
  `DEFAULT_PACK` (`"redhat"`), `isPackId` and `packStylesheetHref(id)` (`/fonts/<id>.css`).
  `reader-packs.test.ts` asserts `PACKS.map(p => p.id)` equals `PACK_IDS`.
- **`motion.ts`** — import-free `prefersReducedMotion()`: true for the OS `prefers-reduced-motion:
  reduce` OR the reader's "Reduce motion & 3D" (`html[data-motion="reduced"]`). Every JS motion
  check (study-shell's smooth `scrollTo`, the palette's heading jump, PracticeSession's
  `scrollIntoView`, the landing demo's flip stagger) asks it; `motion.test.ts` asserts none calls
  `matchMedia` itself.
- **`boe.ts`** — wired by `Calculator.tsx` (Task 1.6, §15.7). The back-of-envelope calculator's
  math: `estimate(i: BoeInput): BoeOutput`. Inputs are DAU in millions, requests per user per
  day, the peak multiplier, payload KB, write % and per-server QPS. Outputs are daily requests,
  average and peak QPS, MB/s and Gbps, daily GB and 5-year TB, and `servers`, which is
  `ceil(peak / max(1, serverQps))`. Units are binary (1 KB = 1024 B). Negative, NaN and infinite
  inputs clamp to 0.
- **`tools.ts`** — the learner tools' pure helpers (Task 1.6, §15.7), no DOM, no storage, no
  fetch. Timer: `TIMER_WARN_MS` (5:00), `timerStatus(state, now)` (`idle | running | paused |
  done`), the transitions `startTimer` / `pauseTimer` / `resetTimer` / `withPreset(25|45)` (a
  preset change is a reset), `formatClock(ms)` (`mm:ss`, rounded **up** so a fresh run reads
  `45:00`), `spokenClock(ms)`, `timerTone` (`idle | live | warn | done`), `msUntilNextTick` and
  `timerAnnouncement(prevMs, nextMs)`, which reports a **crossing** of 5:00 or 0:00 (0 wins), so a
  throttled tab still announces and a reload past a mark never re-announces it, plus
  `TIMER_ANNOUNCEMENTS`. Flashcards: `correctIndices(q)` and `buildDeck(pool, seed)` (drops
  ungradable cards, `seededShuffle`). Calculator: `formatCompact` (k/M/B/T, three significant
  figures), `formatAmount` (grouped, fixed unit), `BOE_PRESETS` (the first is `boe.test.ts`'s
  worked example) and `matchPreset`. `tools.test.ts` pins all of it. Not to be confused with
  `src/scripts/tools.ts`, the shell script that uses it.
- **`quickcheck.ts`** — **Wired in Phase 1** (QuickCheck.tsx, the practice source chip). The section quick check's
  attribution: `sectionOwners(headings)` (heading id → owning H2 id; an H2 owns itself, an H3 or
  deeper belongs to the nearest H2 above it, and headings before the first H2 own nothing) and
  `questionsForSection(pool, owners, h2)` (the pool's own objects, in pool order). This is the
  rule `tallyStops` uses, so a section's count and its quick check cannot disagree
  (`quickcheck.test.ts` asserts that). It imports `REF_PREFIX` from `ref-prefix.ts`, never from
  `manifest.ts`, because it runs in the browser.
- **`pool.ts`** — the study-page tools' shared, cached client loaders (quick check now,
  flashcards next). `loadPool(url)` → `Promise<Question[]>` and `loadExplanations(url)` →
  `Promise<ExplanationMap>` (`id → explanation`, plus `id:r → rationales[]`) keep one promise per
  URL in two separate module-level caches, so a page never fetches the same JSON twice. A failed
  fetch (HTTP error or network) is **not** cached: the next call retries. `explanationFor(map, id)`
  returns the explanation string or `""`, never the `:r` array. `__resetPoolCache()` is a test
  hook. URLs come from the study page's `[data-pool]` / `[data-explanations]` attributes (§15,
  "Section quick check"). `pool.test.ts` covers caching, the no-cache-on-failure rule and
  `explanationFor`.
- **`channels.ts`** — the seven marketing/learning **tracks**: `TRACKS` (`key`, `label`,
  `blurb`, member `domains`), `trackFor(slug)`, and `trackCoverageErrors()` /
  `assertTrackCoverage()` so a newly authored domain cannot silently fall out of every track.
  **A track carries no colour.** Its `token` field (a `var(--accent-*)`, or `var(--ins-brand)`
  for Design, which resolved only inside the instrument's `.ins` wrapper) was the §12
  hairline colour; Direction C has one orange (§15.2), nothing read it after Phase 3's page
  rebuilds, and Task 3.4 deleted it (`channels.test.ts` "carries no colour",
  `marketing-residue.test.ts`). Consumers: the landing page, `/catalog` and `@lib/atlas`.
- **`atlas.ts`** — a domain's place in its track, and the named route onward. `atlasTrackPosition(slug)`
  gives `{ index, total, label, href }` within the track's AUTHORED domains (the /domain hero's
  `<Track> · domain nn of NN` chip, §15.11); `atlasNextDomain(slug)` gives the next authored domain
  in the track, else the first of the next track, wrapping (`sameTrack` says which), for the named
  route onward on /domain, /topic and /study. Build-time only — nothing here ships to the client.
  The name is history: the module was the `.atl` foundation's build-time half (§13 rule 8) until
  Phase 2 deleted the foundation and its channel helpers (`atlasChannel`, `atlasChannelStyle`,
  `atlasChannelLabel`, `ATLAS_CHANNEL_FALLBACK`); renaming it would churn three page imports for
  no gain. `atlas-css.test.ts` asserts it exports exactly the two helpers.
- **`domain-title.ts`** — `cardTitle(slug, title)`: the SHORT domain title (cap 36 chars) the
  spine waypoints take, with the full title kept as the `title` attribute. A 55-character domain
  name in a `nowrap` waypoint overflows 360px; this is one of the two guards (§13.4).
- **`domain-blurbs.ts`** — `DOMAIN_BLURBS` and `domainBlurb(slug, subtopicCount?)`: the one-to-two
  line description per domain (≤ ~160 chars), used by the landing page and the `/domain` hero, with
  a count-built fallback for an unlisted domain.
- **`figures.ts`** — `rowCount()` / `fmtRow()`, the per-row inventory rounding for the marketing
  pages, and `EXACT_ROW_COUNTS` (the sign-off flag). Two rounding policies coexist deliberately:
  per-row is two significant figures, page totals are 5,000-increments in `index.astro`.
- **`insights.ts`** — the honest metrics of the /catalog + /progress v2 spec (2026-12-15, §2).
  Pure: callers pass `readAnswers()`, `computeMastery()`, `catalog` and `now`; it reads no
  storage and no clock. `domainBreakdown` / `catalogBreakdown` (`LevelCounts`), `learningOrder`
  (groups in catalog order, subtopics in array order, 1-based `index`), `topicActivity` /
  `recentActivity`, `upNext` (`continue | next | start | done`), `weakestDomain` (≥ 10 domain
  answers, ≥ 3 topic answers; accuracy compared exactly, then more answers, then catalog order),
  `practisedWithin` (both edges inclusive; "practised this week", never "velocity"),
  `overallAccuracy`, `coverage`, `dueSummary` and `relativeTime`. "Catalog topics" are authored
  domains' subtopics: a record for any other topic never counts toward coverage, recency, Up
  next or the weakest domain. The three functions that take no catalog count every well-formed
  record, and `dueSummary` reads `due` through `srsOf()`, so its total equals the `dueIds()`
  review pool. `upNext`'s reason has no relative time because it takes no `now`; append
  `relativeTime(topicActivity(…).get(key).last, now)` if you need one. `relativeTime` uses
  local dates in fixed English month names, adds the year for another calendar year, and
  returns `"unknown"` for a missing `ts`. `insights.test.ts` pins every branch and boundary.
- **`backup.ts`** — export and import of every `ip:*` key (spec §3.5), against a `Storage`
  passed in. `collectBackup(storage, now?)` → `Backup` (`{ app: "grokking-interview", v: 1,
  exportedAt, data }`, raw strings, keys sorted; a key that fails `BACKUP_KEY_PATTERN` is left
  out so an export always re-imports). `validateBackup(input)` and `parseBackup(text)` never
  throw and return `{ ok: true, backup, keys } | { ok: false, error }`, with `error` a sentence
  for the learner (render it as text). They check app, `v === 1`, the export date, the key
  pattern, string values, `BACKUP_MAX_BYTES` (5,000,000 UTF-8 bytes, keys included), and that a
  value starting with `{`, `[` or `"` parses. They also refuse an **empty** backup, which
  restores nothing and would wipe progress in replace mode. `applyBackup(backup, storage,
  mode = "replace")` returns `{ written, removed }`, where `removed` counts the `ip:` keys that
  are gone afterwards. It writes only pattern-matching keys, never touches a non-`ip:` key, and
  is all-or-nothing: a failed write rolls storage back to its snapshot, then throws.
  `backupFilename(now?)` → `grokking-interview-progress-YYYY-MM-DD.json` (local day).
- **`bento.ts`** — /catalog's zero-orphan bento (§15.14). Pure. `bentoSpans(n)` gives each
  of `n` cards a column span out of `BENTO_COLS` (6, the grid at ≥1024px): 1 card is the full
  row, 2 are halves, 3 are thirds, 4 are two rows of halves, otherwise rows of three thirds with a
  remainder of two in halves and a remainder of one as the full row (5 → 3 + 2, 7 → 3 + 3 + 1).
  `bentoSpansMd(n)` does the same out of `BENTO_COLS_MD` (2, from 640px): pairs, a last odd card
  full. `bentoLayout(n)` pairs them per card as `{ l, m }`. The page calls it at build time for
  each track's full count (so the no-script page is orphan-free) and in the browser for the
  cards a filter leaves visible. `bento.test.ts` proves every row is exactly full for 1–30 cards.
- **`catalog-filters.ts`** — /catalog's filter state (§15.14). Pure, import-free (it ships to
  the browser). `CatalogFilters` (`{ q, status, track, view }`), `STATUSES` (`all |
  in-progress | no-record | mastered`), `VIEWS` (`grouped | flat`), `DEFAULT_FILTERS` and
  `MAX_QUERY` (80). `parseFilters(search, trackKeys)` reads `?q=&status=&track=&view=` field by
  field and falls back to the default for any unknown value; `serializeFilters(f)` writes only
  the non-default fields (`""` for none) and round-trips through `parseFilters`;
  `sameFilters`, `normalizeQuery` (trim, collapse whitespace, cap). `domainStatus(levelCounts)`
  maps `@lib/insights`' `domainBreakdown` to `mastered` (every topic), `in-progress` (any
  touched) or `no-record` (never "not started", §13.2), and `statusMatches(filter, status)`.
  `searchDomain(doc, q)` matches a `SearchDoc` (`title`, `blurb`, `groups`, `topics`): every
  term must appear somewhere in the domain (`hit`), and `topics` lists the indices of the topic
  titles that hold every term. Text is folded by `foldText` (lowercase, accents stripped,
  punctuation as spaces) and `queryTerms` lightly stems words of five or more letters (`cache`
  finds `Caching`). `catalog-filters.test.ts` pins the URL junk paths and the round trip.
- **`progress-view.ts`** — /progress's view helpers (§15.15). Pure apart from the two prefs
  accessors, and it imports only types, so it ships to the browser without `catalog.json` (the
  page passes rows built from its build-time `data-*` facts). Filter and sort: `DomainRow`
  (counts by level, `seen` / `correct`, `last`, `order`), `matchesQuery` (every token, in the
  title or track label, case- and accent-folded), `filterDomains(rows, track, query)`
  (`ALL_TRACKS` = `"all"`), `sortDomains(rows, sort)` with `SortKey` `order | most | least |
  recent | az` and `SORT_OPTIONS` (the select's labels; progress compared exactly as mastered,
  then familiar, then attempted share; a never-practised domain sorts last by recency; ties in
  learning order), `viewDomains` (filter, then sort) and `activityByDomain` (per-domain `seen`,
  `correct`, `last` from `topicActivity()`). Numbers: `percentOf` (`null` with nothing to divide
  by), `segmentWidths`, `pillTone`, `heatColumns(n)` (`ceil(n / 2)`: one cell per topic in a
  fixed two-row footprint) and `topDue(byTopic, order, limit = 3)` (catalog topics only). Levels:
  `LEVEL_LABEL` (`No record`, never "not started"), `LEVEL_FILTERS`, `levelOf`, `countByLevel`,
  `filterByLevel` and `cellLabel(title, level, pct)` (`"<title>: Mastered, 92%"`, no % for No
  record). The one stored value is a VIEW preference, never learner evidence: `UI_KEY`
  (`ip:ui:v1`), `ProgressViewPrefs` (`sort`, `view` `grid | list`, `track`),
  `DEFAULT_VIEW_PREFS`, `coerceViewPrefs(raw, tracks)` (field by field; a stale track reads as
  `all`), `readViewPrefs(tracks, storage?)` and `writeViewPrefs(p, storage?)`, which replaces
  only the `progress` sub-object and keeps any other page's fields. Both never throw.
  `progress-view.test.ts` pins all of it.
- **`reading.ts`** (§11) and **`progress.ts`** (§11, `ip:answers:v1`) are the only two durable
  stores that pages read today (`stores.ts` adds six more in Phase 1), and §13.2 governs what a
  learning surface may claim from them.
- **`index.ts`** — barrel. It re-exports `types`, `sample` and `catalog` only. Import every
  other module above by its own `@lib/<name>` path.
- **Slugify note:** heading anchors are produced by `rehype-slug` (github-slugger) at render
  time. Do **not** hand-roll a slugify for anchors; source `ref` fields already use that same
  algorithm, so Learn-more links line up automatically.

## 6. `concepts` content collection (`src/content.config.ts`)

Astro 5 glob-loader collection named **`concepts`**, `type: content`. Entry **id is
`"<domain>/<slug>"`** (custom `generateId`), which keeps entries unique even when two domains
share a subtopic slug (e.g. `spring-boot/configuration-profiles-properties` vs
`spring-core/configuration-profiles-properties`).

Frontmatter schema (validated by Zod): `{ title: string, domain: string, slug: string,
group: string }`. `group` is the group key (`"all" | "core" | "advanced" | "aws"`).

**Body:** the original leading `# H1` line from `concepts.md` is **stripped** by sync (study
pages show the title from frontmatter/header). The rest of the Markdown is verbatim, so `## H2`
sections and their anchors are intact.

Usage in a study page:

```astro
---
import { getEntry, render } from "astro:content";
const { domain, slug } = Astro.params;
const entry = await getEntry("concepts", `${domain}/${slug}`);
if (!entry) return Astro.redirect("/404");
const { Content, headings } = await render(entry);   // headings[].slug === anchor ids
---
<h1>{entry.data.title}</h1>
{/* build a TOC from `headings` (depth/slug/text) */}
<div class="prose"><Content /></div>
```

`getCollection("concepts")` returns all 119 entries; filter by `entry.data.domain` /
`entry.data.group` as needed.

## 7. `BaseLayout.astro`

`import BaseLayout from "@/layouts/BaseLayout.astro"`. Props:

| prop | type | notes |
| --- | --- | --- |
| `title` | `string` (required) | document title; rendered as `"<title> · Grokking Interview"` (or just the site name on home). |
| `description` | `string?` | meta description (and the OG/Twitter description). |
| `activeNav` | `"home" \| "catalog" \| "progress"` (optional) | the active rail/drawer item when the path alone does not name one (`/domain/*` and `/topic/*` pass `"catalog"`). `"home"` also hides the progress pill and the footer. |
| `crumbs` | `{ label: string; href?: string }[]` (optional, default `[]`) | **New (Command shell).** The header breadcrumb, shown at ≥1024px only. The last crumb is the current page (`aria-current="page"`, never a link). |
| `topic` | `{ domain: string; slug: string; title: string }` (optional) | **New (Command shell).** Turns on the contextual **Study** (`/study/<d>/<s>`) and **Practice** (`/practice/<d>/<s>`) items in the rail and the drawer. |
| `layout` | `"page" \| "app"` (optional, default `"page"`) | **New (Task 1.6).** `"page"` is the centred column below. `"app"` renders `<main id="main" class="w-full min-w-0 flex-1" data-layout="app">`: full width, **no max-width and no padding at all**, for a page that lays out its own grid (the Phase 1 study page). `width` is ignored with it. `<main>` always carries `data-layout`. |
| `width` | `"default" \| "wide"` (optional) | `<main>` max width with `layout="page"`: `max-w-5xl` or `max-w-6xl`. |
| `preloadUrls` | `string[]` (optional) | each becomes `<link rel="preload" as="fetch" crossorigin>` (the practice pool preload). |
| `ogImage` / `ogType` / `jsonLd` | optional | social card, `og:type` (`"website"` default, `"article"`), and JSON-LD block(s). |

**Slots.** The default slot is the page. `head` injects into `<head>` (the reveal UI's
`PD_FLAG_SCRIPT` uses it, §11.2). **`header-actions` (new)** renders inside the header row after
the search trigger and before the progress pill. Phase 1 puts the study/practice switch there.

**What it provides — the Command shell (Phase 0, spec §3; anatomy in §15):**

- **One glass header**, `<header class="app-hdr">`, sticky at `top: 0`, `z-index: 40`. It is a
  single row at every width, from 320px up. Left to right: the menu button (<1024px), the brand
  (tile + wordmark; the wordmark is visually hidden below 400px but stays the link's accessible
  name, and the link is at least 44px), the breadcrumb (≥1024px), the ⌘K search trigger
  (`button[data-palette-open]`, input-styled at ≥768px and an icon below that), the
  `header-actions` slot, the **interview-timer pill** (`<div id="timer-pill" data-zen-hide
  transition:persist="timer-pill">`, ≥1024px only, driven by `tools.ts`, §15.7), the progress pill
  (`#progress-link`, with the streak and mastery stats
  hydrated from `@lib/progress` as before; hidden on home), and the **Aa Reader button**
  (`button#reader-btn`, §16.6). *(Superseded 2026-12-15: the last item was the light/dark theme
  toggle, `#theme-toggle`. The Aa button replaced it, and the theme is now one of the reader
  settings.)* The fill is `--color-glass` under
  `backdrop-filter: blur(12px) saturate(1.4)`, with a 1px `--color-border` bottom hairline.
- **`--hdr-h: 3.5rem` (56px), declared once**, in BaseLayout's own `<style is:global>` on
  `:root`. The value is the same at every width and includes the hairline (border-box).
  Everything that sticks below the header reads `top: var(--hdr-h)` and keeps no copy of the
  number: the rail, the study locator through `--st-header-h` (§13.5), and `/catalog`'s
  sticky track heads (`.catalog-page .cg-trackhead`, §15.14) through `var(--hdr-h, 3.5rem)`.
  Since Phase 3 that is the only sticky track head: the landing page has none (§15.13).
  `header-css.test.ts` asserts that it is declared once, that the fallback is `3.5rem`, that
  any sticky rule on `/` or `/catalog` reads it, and that no page keeps a literal copy. Spec §3
  proposed a 52px row at ≥1024px. It was not adopted, because one value is what keeps every
  consumer correct. **The one exception is a reader setting:** under the Compact layout
  (`html[data-density="compact"]`, §16.4) the same property drops to `3.125rem` (50px), declared
  on the line after it, so every consumer follows with no copy of its own.
- **The progress line**, `<div class="hdr-progress" aria-hidden="true">`, a 2px
  `--grad-primary` line on the header's bottom edge. Its fill is
  `transform: scaleX(var(--hdr-progress, 0))`. A page drives it by setting the **unitless 0–1**
  custom property `--hdr-progress` on `<html>`. At the default 0 it scales to nothing, so it is
  hidden. Its 120ms transition runs only under `prefers-reduced-motion: no-preference`. No page
  sets it in Phase 0. Phase 1 drives it from reading progress on `/study` and from session
  progress on `/practice`.
- **The icon rail** (`AppRail.astro`, `variant="rail"`, `<nav class="app-rail" aria-label="Primary"
  data-app-nav>`). It shows at ≥1024px only, fixed to the left edge from `top: var(--hdr-h)` to
  the bottom, `width: var(--rail-w)` (3.5rem = 56px), `z-index: 30`. Items: Home, Catalog,
  Progress; then Study and Practice when `topic` is set; then, at the bottom, Search
  (`data-palette-open`) and the Tools group (`button[data-action="flashcards|timer|calculator"]`).
  Each item has a `title` tooltip plus visually hidden text. The active item gets `aria-current`
  (`"page"` on an exact path match, `"true"` on a section match from `activeNav`) and a 2px
  orange left marker. **At ≥1024px `body` gets `padding-left: var(--rail-w)`.** The header pulls
  itself back over the rail column (`margin-left: calc(-1 * var(--rail-w))`), so it still spans
  the full viewport.
- **The mobile drawer**, `<dialog id="app-drawer" class="app-drawer" aria-label="Menu">`, opened
  by `#app-menu-btn` below 1024px. It holds the same items with visible labels
  (`AppRail variant="drawer"`). It is a native modal `<dialog>`, so Esc, the focus trap and the
  inert background come from the platform. It closes on Esc, the backdrop, its close button, any
  tool button inside it, a resize past 1024px and `astro:before-preparation`, and focus returns
  to the menu button. Its Search item closes the drawer and re-issues the click from the
  header's visible search trigger, so the palette has a visible opener to return focus to.
- **The palette host and its lazy loader.** `<div id="palette-host" transition:persist>` is
  where `CommandPalette.tsx` mounts, and it persists across ClientRouter navigations.
  `<script src="../scripts/palette-loader.ts">` is in `<head>`. It is the only palette code in
  the initial bundle, and it `import()`s the island on first open (§15).
- **The `ip:action` event.** A click on any `[data-app-nav] button[data-action]` (a rail or
  drawer tool) dispatches `document.dispatchEvent(new CustomEvent("ip:action", { detail: { id } }))`.
  `@lib/actions`' `bindActionEvents` (bound by the loader) runs the registered action if it is
  enabled. Otherwise the loader opens the palette pre-filled with that action's title, which shows
  the disabled row and its hint. Phase 1's `tools.ts` registers the real tools (§15.7); only
  Flashcards can still be disabled (outside a page with `[data-pool]`).
- **The learner tools (Task 1.6, §15.7).** `<script src="../scripts/tools.ts">` in `<head>`; a
  second pre-paint inline script that applies `ip:prefs:v1.zen` (`html[data-zen="on"]`; *superseded
  in part: it also set `html[data-text-size="s|m|l"]` until the reader settings, whose pre-paint
  script now owns `data-text-size`, §16.2*); the zen rules (`--rail-w: 0px`, and `.app-rail`, `[data-zen-hide]` and
  `#progress-link` hidden); and, after `#palette-host`: `<div id="tools-host"
  transition:persist="tools-host">` (Flashcards and Calculator mount in child hosts there), the
  timer popover `<dialog id="timer-dialog" class="tool-dlg">`, the zen exit button
  `#zen-exit` (shown only in zen) and the polite announcer `#tools-live`. The shared tool-dialog
  skin (`.tool-dlg`, `.tool-panel`, `.tool-head`, `.tool-title`, `.tool-x`, `.tool-body`,
  `.tool-foot`, `.tool-btn`, `.tool-btn--primary`, `.tool-seg`, `.tool-row`) lives in BaseLayout's
  global style.
- **Removed:** the Pagefind modal (`#site-search-dialog`, its `PagefindUI` loader and all its
  styles) and the **`/` search shortcut**. Full-text search now lives in the palette (§15). With
  `/` gone, BaseLayout binds **no single-character key**. Its own scripts bind no `keydown` at
  all (Esc belongs to the `<dialog>`), and the one global key, Cmd/Ctrl+K, belongs to
  `palette-loader.ts`. `contract.test.ts` asserts both.
- Unchanged: `<ClientRouter />` view transitions, the skip link,
  `<main id="main" class="mx-auto w-full flex-1 px-4 py-8 max-w-5xl|max-w-6xl">` with
  `layout="page"` (the default; see the `layout` prop for `"app"`), the footer
  (hidden on home), SEO/OG/JSON-LD, and `depth.ts`.
- **The reader settings (2026-12-15, §16).** The default font pack's stylesheet
  (`<link rel="stylesheet" href="/fonts/redhat.css" data-pack="redhat">`) and preloads of its body
  and heading faces come first, then the generated pre-paint script (`<script is:inline
  set:html={prePaint}>`, §16.2) that sets every reader attribute on `<html>` before first paint and
  re-applies them across ClientRouter swaps (**no flash of wrong theme or font**). The `theme-color`
  meta follows each theme's `--color-bg` (`#08090a` / `#f6f7f9` / `#f4ecdc` / `#000000`).
  `<script src="../scripts/reader-panel.ts">` is in `<head>`, `<ReaderPanel />` is mounted once
  after the tools, and the dock CSS (`--reader-panel-w`, `--reader-dock`) lives in the global style.
  *(Superseded: the theme toggle persisted to `localStorage["ip:theme"]`, respected
  `prefers-color-scheme`, and applied the theme in its own pre-paint script; the Inter and
  JetBrains Mono preloads went with it. `ip:theme` is now read once, by the migration, §16.1.)*

Every shell script is idempotent across `astro:page-load`: per-element binds use
`dataset.bound`, and document-level listeners are bound once per window (`__ipShell`,
`__ipPaletteLoader`, `__ipActionEventsBound`). Page content goes in the default slot:

```astro
<BaseLayout
  title="Caching and CDN"
  description="..."
  activeNav="catalog"
  crumbs={[{ label: "Catalog", href: "/catalog" }, { label: "System Design", href: "/domain/system-design" }, { label: "Caching and CDN" }]}
  topic={{ domain: "system-design", slug: "caching-and-cdn", title: "Caching and CDN" }}
>
  <Fragment slot="header-actions">…</Fragment>
  <h1>...</h1>
</BaseLayout>
```

## 8. Global CSS (`src/styles/global.css`)

Imported by `BaseLayout` — every page gets it. Tailwind layers + design tokens + a
hand-rolled `.prose` ruleset. Do not rename tokens/classes below.

> **LANDED (clarity effort), was the approved pending amendment:** seven `.prose` typography
> rules changed — `line-height` 1.7 → 1.63; paragraph gap `1em` → `1.15em`; `h2`
> `margin-top` 2em → 2.75em plus `margin-bottom: 0.75em`; per-block leading (`li` 1.5 with
> `0.4em` between, `td`/`th` 1.45, `pre` 1.55); `--measure-wide` (80ch) reaching
> `pre`/`table`/`pre.mermaid` at ≥1024px; mobile `overscroll-behavior-x: contain` on
> `pre`/`table` plus `tabular-nums` and `tab-size: 2`; and `text-wrap: pretty` on `p`/`li`
> while headings keep `balance`. **`--measure` stays 68ch. No token or class was renamed.**
> Every one of the seven numbers is asserted in `src/lib/study-css.test.ts`.
>
> **Two traps that were measured, not reasoned about, and must not be re-introduced:**
> `ch` resolves against the font of the element that *uses* it, so `width: var(--measure-wide)`
> on a `<pre>` (0.9rem mono) is **narrower** than 68ch of body Inter and made code blocks
> shrink — the token is therefore a floor inside `max()`, and a right-only `--prose-bleed`
> does the widening. A *symmetric* bleed is impossible: `main`'s gutter is 16px at exactly
> 1024px, and a negative `margin-inline-start` there pushed code blocks 36px off the left
> edge of the viewport, where nothing can scroll them back.
>
> Four invariants in this file are guarded by `src/lib/theme-css.test.ts` and fail silently
> in a browser if regressed: no `background` on `body`, no `background-attachment: fixed`,
> `--color-primary-contrast` stays dark, and `a:hover` stays de-escalated to
> `:where(a):hover`. Run `npm test` after touching them.
>
> The reveal UI (§11) adds a `CLARITY REVEAL UI` block at the end of this file whose own
> silent-failure invariants live in `src/lib/study-css.test.ts`.

> **D3 re-baseline (2026-12-15, Command redesign, spec D3).** The user unlocked the byte-freeze
> on `global.css` for this redesign, with one condition: **re-baseline, do not drop it.** Token
> values change in place. Token **names** stay the public contract, and every existing name
> keeps its meaning. New tokens are additive. Exact-value tests are re-baselined **only** where
> the spec changes the value, and each re-baseline is named in that phase's commit message. When
> a phase lands, the freeze applies again at the new values. **`check:marketing` still runs
> `git diff --quiet HEAD -- src/styles/global.css`.** So while a phase's `global.css` edits are
> uncommitted, that gate fails, as it should. The phase commit makes the new bytes `HEAD`, and
> from then on the gate guards them. Phase 0 edited no assertion in the two frozen test files
> (`study-css.test.ts`, `theme-css.test.ts`). The four `theme-css.test.ts` invariants above still
> hold: no `background` on `body`, no `background-attachment: fixed`, a **dark-theme**
> `--color-primary-contrast` that stays dark, and `:where(a):hover`. Phase 1's prose
> re-baseline (18px body, a re-measured `--measure`) is the first one planned to touch
> `study-css.test.ts`.

> **Phase 1 prose re-baseline (2026-12-15, Task 1.2, spec §2.2 and §4 "Prose").** Three reading
> numbers moved, because the spec moved them. Old → new:
>
> | What | Was | Now |
> | --- | --- | --- |
> | body size | no `--prose-body` in global.css (`.prose` fell back to `clamp(1.03rem, 0.98rem + 0.25vw, 1.1rem)`; the study page's `.atl` raised it to a 17.2 → 19.8px clamp, §13.1 GRAFT 1) | `--prose-body: 1.125rem` (18px) on `:root, html[data-text-size="m"]`; `html[data-text-size="s"]` `--prose-body: 1.0625rem` (17px); `html[data-text-size="l"]` `--prose-body: 1.25rem` (20px). The atlas declaration is gone |
> | body leading | `.prose` `line-height: 1.63` (clarity change 1 of 7) | `1.7` (also `.pd-panel`, `.pd-cliff`, `.pd-cliff__hook`) |
> | measure | `--measure: 68ch`, and the study page's `--measure: 79ch` override at ≥1024px | `--measure: 66ch`, at every width. The study page override is removed |
>
> **`--measure` was measured, not reasoned** (the measure was mis-set twice before). On
> `/study/system-design/scalability-and-load-balancing` at 1440px in Chromium, at the 18px body:
> every visible `.prose p`, a `Range` per character, characters grouped into visual lines by
> their rect's vertical centre, then the median over **all** lines (each paragraph's ragged last
> line included). 64ch → 74, 65ch → 76, **66ch → 77**, 67ch → 77. 66ch is 749px, inside the
> 956px article column the current study grid gives it at 1440px. Over 1,236 lines the p90 is 86 and the
> maximum 94. Root-level paragraphs alone give 79, and dropping each paragraph's last line gives 82.
> The spec's starting estimate (65ch) was one ch short of the band's centre.
>
> **What did not move:** the paragraph gap 1.15em; h2 `margin-top: 2.75em` / `margin-bottom:
> 0.75em`; `li` 1.5 with 0.4em between; `td`/`th` 1.45; `pre` 1.55; `tab-size: 2`;
> `tabular-nums`; `text-wrap: pretty`; `--measure-wide: 80ch` as the floor inside `max()`; the
> right-only `--prose-bleed: 4rem`; and the `ch` trap above (now 672px of 0.875rem mono against
> ~750px of 18px Inter, the same inversion). **Re-baselined assertions:** `study-css.test.ts`
> "1. body leading" (1.63 → 1.7) and "5. … --measure" (68ch → 66ch); `atlas-css.test.ts` "the
> reading contract is still intact" (global 68ch → 66ch; page `--measure: 79ch` → no page
> `--measure`), the GRAFT 1 block (the `--atl-prose-body` clamp and its 100–105 cpl band →
> the foundation declares no `--prose-body`, global.css declares `1.125rem`) and "never reduces
> leading" (1.63 → 1.7); `study-surface.test.ts` "caps the desktop measure at … 79ch" → "declares
> no measure of its own" (`["79ch"]` → `[]`, global 68ch → 66ch); `contract.test.ts` "GRAFT 1's
> raised body clamp" → "the prose body and its text-size contract are quoted verbatim", and the
> frozen-figures list drops `--measure: 79ch` for global.css's `--measure: 66ch`. The new prose
> rules are §15.8.

> **Reader settings re-baseline (2026-12-15, plan `2026-12-15-reader-settings-typography`, Task
> A2; the contract is §16).** The prose numbers above stopped being constants and became the
> active font pack's. Old → new:
>
> | What | Was | Now |
> | --- | --- | --- |
> | body size | `--prose-body` 1.0625 / 1.125 / 1.25rem by `html[data-text-size]` `s` / `m` / `l` | one declaration on `:root`, the pack's M size times a step: `--prose-body: calc(var(--pack-px) * var(--size-k) / 16 * 1rem)`; `data-text-size` now picks `--size-k` (s / m / l / xl, §16.4) |
> | body leading | `1.7` | `calc(var(--pack-lh) + var(--lh-offset))`; the `:root` fallback is still 1.7 (Inter's), Red Hat's is 1.65 |
> | measure | `--measure: 66ch` (the measured 77-character line at Inter's 18px) | `--measure: calc(var(--reader-cpl) * var(--pack-cw) * var(--prose-body))`, a plain length: `--reader-cpl` characters (default 77) of the pack's measured em-width per character, so the `ch` trap above no longer applies to it |
> | text faces | `@import` of `@fontsource-variable/inter` and `jetbrains-mono` at the top of the file | **no font import**: each pack's generated sheet defines `--font-ui/-body/-head/-mono`, and `:root` keeps system fallbacks (§16.3) |
> | themes | dark (`:root, [data-theme="dark"]`) and light | plus full `[data-theme="sepia"]` and `[data-theme="midnight"]` blocks, and 15 accent blocks (§16.5) |
> | scheme selectors | `[data-theme="light"] …` wherever a rule depended on light vs dark | **`[data-scheme="light"]` / `[data-scheme="dark"]`**. `[data-theme="light"]` survives only as the light token block's own selector (`theme-css.test.ts` asserts it for global.css, depth.css and quickcheck.css) |
>
> The ratios between the numbers did not move: the paragraph gap is still 1.15em, h2 still opens
> 2.75em above and closes 0.75em below, `li` still sits 0.2 under the paragraph leading, `td`/`th`
> 1.45, `pre` 1.55, and the `--measure-wide` (80ch) floor and right-only `--prose-bleed` (4rem) are
> unchanged. The prose gaps now scale by `--gap-k` (1, or 0.75 under Compact). **Re-baselined
> assertions:** `study-css.test.ts` "1. body leading…", "2. the paragraph gap…", "3. h2 opens…",
> "4. per-block leading…", "5. --measure-wide reaches pre and table; --measure is --reader-cpl
> characters" and "the body is the pack's px x --size-k…"; `study-surface.test.ts` "declares no
> measure of its own…" and "keeps the desktop leading and block gap at the reader's 1.68 /
> 1.35em"; `atlas-css.test.ts` "the study recipes are keyed on `.study-page`…" and
> `marketing-residue.test.ts`' two `.d3-flip` gate tests (the gated selectors now open with the
> `data-motion` guard, §16.4); `header-css.test.ts` "publishes --hdr-h once, plus the reader's
> compact-density override beside it"; and `contract.test.ts`' prose-body, measure and leading
> checks, whose doc halves were suspended in Phase 1 and are restored against §16.4.

**Phase 0 replaced these values** (dark block `:root, [data-theme="dark"]`, light block
`[data-theme="light"]`, old value in parentheses):

| Token | Dark | Light |
| --- | --- | --- |
| `--color-bg` | `#08090A` (`#000000`) | `#F6F7F9` (`#ffffff`) |
| `--color-surface` | `#101114` (`#0a0a0a`) | `#FFFFFF` (`#f6f8fa`) |
| `--color-surface-2` | `#16171B` (`#141414`) | `#F3F4F7` (`#eaeef2`) |
| `--color-border` | `rgba(255, 255, 255, 0.075)` (`#222222`) | `#E4E6EB` (`#d0d7de`) |
| `--color-text` | `#EDEEF0` (`#ffffff`) | `#0C0E12` (`#1f2328`) |
| `--color-text-muted` | `#B6BAC1` (`#999999`) | `#3D424B` (`#636c76`) |
| `--color-primary` | `#FF7A1A` (`#FF6B00`) | `#C2410C` (`#0969da`) |
| `--color-primary-hover` | `#FF9A4D` (`#FF8533`) | `#9A3412` (`#0550ae`) |
| `--color-primary-contrast` | `#0C0E12` (`#0a0a0a`) | `#FFFFFF` (unchanged) |
| `--color-accent` | `#FFB020` (`#FF6B00`) | `#B45309` (`#0969da`) |
| `--color-focus` | `#FF8A3D` (`#FF6B00`) | `#C2410C` (`#0969da`) |
| `--color-code-bg` | `rgba(255, 255, 255, 0.055)` (`#0a0a0a`) | `#F1F2F5` (`#f6f8fa`) |
| `--color-correct` | `#4ADE80` (`#10B981`) | `#15803D` (`#1a7f37`) |
| `--color-incorrect` | `#F87171` (`#EF4444`) | `#B91C1C` (`#cf222e`) |
| `--grid-line` | `rgb(255 255 255 / 0.035)` (`0.05`) | `rgb(16 24 40 / 0.045)` (`rgb(31 35 40 / 0.06)`) |
| `--radius-sm` / `-md` / `-lg` / `-xl` | `0.5rem` / `0.625rem` / `0.875rem` / `1.125rem` (was `0.375` / `0.5` / `0.75` / `1.25rem`), on `:root` only | inherited |

**New tokens (additive):**

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--color-bg-2` | `#0B0C0E` | `#FBFBFC` | half a step above the canvas: rails, wells, the drawer |
| `--color-border-2` | `rgba(255, 255, 255, 0.13)` | `#D2D5DC` | the stronger hairline: inputs, options, keycaps |
| `--color-text-faint` | `#80858E` | `#626873` | micro labels. AA on `--color-bg` **only** |
| `--color-sheen` | `rgba(255, 255, 255, 0.06)` | `rgba(255, 255, 255, 0.9)` | the inset top-edge highlight on panels (`inset 0 1px 0`) |
| `--color-glass` | `rgba(17, 18, 22, 0.76)` | `rgba(255, 255, 255, 0.82)` | the header and palette fill, under a backdrop blur |
| `--color-glow` | `rgba(255, 122, 26, 0.15)` | `rgba(255, 122, 26, 0.1)` | the soft orange radial behind the top of the page |
| `--color-accent-soft` | `rgba(255, 122, 26, 0.11)` | `rgba(242, 107, 15, 0.09)` | the tint behind an active rail or drawer item |
| `--grad-primary` | `linear-gradient(90deg, #FF7A1A, #FFB020)` | `linear-gradient(90deg, #F26B0F, #F5A300)` | gradient fills: CTAs, the skip link, the progress line, the rail marker |
| `--color-on-grad` | `#0C0E12` | `#0C0E12` | the label on a `--grad-primary` fill |
| `--color-correct-soft` / `--color-incorrect-soft` | `rgba(74, 222, 128, 0.1)` / `rgba(248, 113, 113, 0.1)` | `rgba(21, 128, 61, 0.08)` / `rgba(185, 28, 28, 0.07)` | verdict washes |
| `--color-warn` | `#FBBF24` | `#B45309` | warnings |
| `--shadow-lg` | `0 24px 64px -24px rgba(0, 0, 0, 0.75)` | `0 20px 50px -24px rgba(16, 24, 40, 0.28)` | floating panels: the palette, lifted cards |
| `--rail-w` / `--route-w` / `--outline-w` | `3.5rem` / `18rem` / `15.75rem` (56 / 288 / 252px), on `:root` only | inherited | shell layout. Only `--rail-w` is consumed in Phase 0; the other two are for Phase 1's study columns |

Two shell properties are **not** in `global.css`. `--hdr-h: 3.5rem` is declared once in
BaseLayout, beside the header it measures (§7). `--hdr-progress` is declared nowhere: pages set
it on `<html>` as a unitless 0–1 fraction, and the header reads it with a `0` fallback.

**Why `--color-primary-contrast` and `--color-on-grad` are two tokens.** One label colour cannot
sit on both kinds of orange fill in the light theme:

- **Solid fills** (`--color-primary`, `--color-primary-hover`, `--color-correct`,
  `--color-incorrect`) use `--color-primary-contrast`. In **dark** these fills are bright, so the
  label stays near-black (`#0C0E12`: 7.41 / 9.18 / 11.08 / 6.98:1). In **light** they are deep
  (`#C2410C`, `#9A3412`, `#15803D`, `#B91C1C`), so near-black fails AA on all four (3.73 / 2.64 /
  3.85 / 2.99:1) and the label is **white** (5.18 / 7.31 / 5.02 / 6.47:1). Spec §2.1's first
  draft kept it near-black in both themes, and it was corrected to this before landing.
- **Gradient fills** (`--grad-primary`) use `--color-on-grad`. The light gradient's stops are the
  *bright* `#F26B0F` → `#F5A300`, where white fails (3.05 / 2.07:1) and near-black clears
  6.33 / 9.31:1. So the label is near-black in **both** themes.
- Orange **text** is always `--color-primary` (`#C2410C` in light: 5.18:1 on white). The bright
  light stops are fills only, never text.

`tokens-contrast.test.ts` computes all of it from the token hexes: text, muted and primary at
≥4.5:1 on bg, surface and surface-2 in both themes; faint at ≥4.5:1 on bg; `--color-on-grad` on
both stops of each gradient; `--color-primary-contrast` on the four solid fills in both themes;
every themed colour token declared in both blocks; and the layout tokens on `:root` only.
`theme-css.test.ts` keeps its dark-theme label assertions. **Since the reader settings both files
cover four themes and six accents**: the same text checks on sepia and midnight, and the theme ×
accent matrix (§16.5).

**Phase 0 also changed three rules.** `body::before` carries a `--color-glow` radial over the
(fainter) grid, and it is still `position: fixed; z-index: -1; pointer-events: none`. The skip
link is `--grad-primary` with `--color-on-grad`. `.prose a` gets `overflow-wrap: anywhere`,
because long bare URLs pushed `/study` 270–339px past a 320–390px viewport.

- **Design tokens** (CSS custom properties on `:root, [data-theme="dark"]`, with colour and
  elevation overrides on `[data-theme="light"]`, `[data-theme="sepia"]` and
  `[data-theme="midnight"]`, and the nine accent tokens re-coloured by the accent blocks, §16.5):
  `--color-bg`, `--color-surface`, `--color-surface-2`, `--color-border`, `--color-text`,
  `--color-text-muted`, `--color-primary`, `--color-primary-hover`, `--color-primary-contrast`,
  `--color-accent`, `--color-focus`, `--color-code-bg`, `--color-correct`, `--color-incorrect`,
  plus the Command additions in the table above; spacing `--space-1..8`; radius
  `--radius-sm|md|lg|xl` (rescaled by `data-corners`, §16.4); reading measure `--measure` and
  reading size `--prose-body`, both formulas over the active pack since the reader settings (§16.4;
  *superseded: 66ch, and 17 / 18 / 20px by `html[data-text-size]`*). Use them in inline `style` or
  arbitrary Tailwind values so every theme just works. **Scheme rule:** a rule that depends on
  light vs dark (Shiki's light colours, a backdrop tint, a keycap ground) keys on
  `[data-scheme="light"]` or `[data-scheme="dark"]`, never on `[data-theme]`, so sepia follows
  light and midnight follows dark with no extra selector. Only the four token blocks and the sepia
  accent rows name `data-theme`.
- **Component classes:** `.card` (surface + border + radius), `.skip-link`.
- **`.prose`** — wrap rendered concept HTML in `<div class="prose">…</div>`. Styles headings
  (with `scroll-margin-top` for sticky-header anchor offset), lists, inline code, Shiki code
  blocks (with a language bar and Copy, §15.8), **GFM tables** (their own scroll box with a
  sticky header row, zebra rows, tabular numerals), blockquotes, `hr`, mermaid diagrams (a
  dot-grid panel), numbered h2/h3 badges (CSS counters), and the `.heading-anchor` affordance
  (hover shows a `#`). Max width is the `--measure` reading measure (`--reader-cpl` characters,
  77 by default, §16.4; *was the measured 66ch*). Its faces are `--font-body` and, for headings,
  `--font-head` (§16.3).
- Accessibility: global `:focus-visible` outline uses `--color-focus`. Keep semantic HTML.

## 9. Build / deploy

- `npm run sync` — regenerate data only.
- `npm run fonts` — regenerate the reader font packs only (`scripts/build-font-packs.mjs`, §16.7).
- `npm run dev` — sync, fonts, then `astro dev`.
- `npm run build` — sync, fonts, then `astro build` -> static `dist/`. **Verified green.**
  (`npm run check` runs sync and fonts before `astro check` too.)
- `npm run preview` — serve `dist/`.
- **Deploy (Vercel, since 2026-12-16; Netlify retired):** deploys are **opt-in**. A push to `main`
  deploys only when a pushed commit carries the git trailer `Deploy: production`
  (`git commit --trailer "Deploy: production"`); every other push runs CI only, and "Run workflow"
  (workflow_dispatch) always deploys. The rule is one script, `scripts/deploy-decision.sh`, run by
  deploy.yml's `decide` job and by the repo hooks in `/.githooks` (`npm run hooks:install`:
  pre-push prints whether the push will deploy; commit-msg rejects a Deploy line git would not
  parse as the trailer). The installer writes `.git/hooks` wrappers and never sets
  `core.hooksPath`, which on Amazon machines points at Code Defender, which runs first and then
  chains to `.git/hooks`. On a deploy push, `.github/workflows/deploy.yml` runs the
  content + web gates, then `npm run build` → `node scripts/vercel-output.mjs` (packages `dist/`
  as the Build Output API in `web/.vercel/output`: static files + `config.json` routes carrying
  every header from `dist/vercel.json`, incl. the generated CSP; a trailing-slash 308; stamps
  `version.txt` with the commit) → `vercel deploy --prebuilt --prod --archive=tgz` → an anonymous
  smoke test of the production domain (serves this commit's `version.txt`, key pages 200,
  `/catalog` 308, unknown paths 404, security headers present) that runs `vercel rollback` on
  failure. Secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`; optional variable
  `PRODUCTION_URL`. The Vercel project's automatic Git deployments must stay OFF (they would skip
  the gates). `SITE_URL` env sets the canonical `site` (defaults to grokking-interview.vercel.app).
- **Gitignored (generated, never commit):** `src/content/concepts/`, `public/questions/`,
  `src/data/catalog.json`, `src/data/question-refs.json`, `public/fonts/*` (except the committed
  `README.md` and `SymbolsNerdFont-subset.woff2`, re-included with `!`), plus `node_modules/`,
  `dist/`, `.astro/`. CI/deploy regenerates them via the `build` script.
- **`patches/astro+5.18.2.patch` is load-bearing, never delete it.** It fixes a confirmed
  upstream race condition (withastro/astro#15453, fixed upstream by #15454 but not yet in any
  published 5.x release as of 5.18.2) in `MutableDataStore.writeToDisk()`: concurrent
  `store.set()` calls while markdown renders could silently drop a content-collection entry
  from the data store even though `catalog.json` still lists the route, crashing the build with
  `[study] No "concepts" entry for "<domain>/<slug>"...`. The fix adds a write-in-progress queue
  identical to the upstream patch. Applied automatically by `postinstall: "patch-package"` after
  every `npm ci`/`npm install` — if `npm run build` ever throws that exact error again, check
  first whether `npm install` actually ran (and thus `postinstall` fired) before assuming the
  patch failed. Remove this patch only after upgrading to an Astro release that already contains
  PR #15454's fix (check the installed `node_modules/astro/dist/content/mutable-data-store.js`
  for a `#writeInProgress` field before assuming a bump supersedes it).

## 10. Route map — pages feature agents must implement

Prerender all authored routes with `getStaticPaths` driven by `catalog.json`
(`getAllSubtopicRefs()` / `getAuthoredDomains()`).

| Route | Purpose | Data source |
| --- | --- | --- |
| `/` | landing page | `catalog.json` |
| `/catalog` | all domains: authored (grouped) + coming-soon (disabled cards) | `getDomains()` |
| `/domain/[domain]` | a domain's subtopics in grouped sections; client-side filter; per-group + whole-domain Practice buttons | `getDomain(domain)`; question pools under `/questions/<domain>/...` |
| `/topic/[domain]/[slug]` | subtopic hub: choose Study or Practice | `getGroup`/catalog lookup |
| `/study/[domain]/[slug]` | render `concepts.md` HTML + in-page TOC + heading anchors | `getEntry("concepts", "<domain>/<slug>")` + `render()` |
| `/practice/[domain]/[slug]` | subtopic practice (25 MCQs) | fetch `/questions/<domain>/<slug>.slim.json`, `pickN(pool, 25)` |
| `/practice/[domain]` | domain-level practice (25 MCQs) | fetch `/questions/<domain>/_all.slim.json` |

**System-design group practice (decided):** use the domain-level route with a `group` query
param — `/practice/system-design?group=core|advanced|aws` — and fetch the matching
`/questions/system-design/_group-<key>.slim.json` pool. (The route is still statically prerendered
for `system-design`; the group is read client-side from the query string. No separate route.)

- `getStaticPaths` for `[domain]` should use authored domains only; `[domain]/[slug]` should
  use `getAllSubtopicRefs()`. Coming-soon domains have no detail routes (cards are non-clickable).
- The practice quiz is the **only** Preact island; hydrate with `client:load`. Persist
  score/progress in `localStorage` (static site, no backend).

## 11. Reveal UI — think-prompts, open-questions panel, cliffhanger

The clarity effort's reading layer on `/study/[domain]/[slug]`. It renders **only** when the
topic carries a `prompts.yaml` sidecar (`entry.data.prompts`, shape frozen in
`src/content.config.ts`); the other ~460 topics render byte-identically to before except for
the seven `.prose` changes in §8 and `rehype-lede`'s `.pd-lede` class.

### 11.1 The design in one paragraph

Three states per H2 section. **LOCKED** (~95% of the page) is a hairline plus one muted,
non-interactive line — "2 open questions · keep reading". **ARMED** (the section has been
read) is the *same* line at the *same* height and baseline: colour and glyph change only, and
it becomes a real button. **REVEALED** (the reader tapped) grows **downward only**, so nothing
already read is displaced. **The heuristic ARMS; the tap OPENS — nothing auto-reveals.**
Permanent ink added per section: one hairline plus one line. Nothing else.

### 11.2 The inverted no-JS contract (the load-bearing decision)

**The static HTML ships every row OPEN and every panel item unlocked. JS only ever REMOVES
content, never adds it.** The collapse is pure CSS gated on `data-pd="on"`, set on `<html>` by
**one** inline head script (`PD_FLAG_SCRIPT`, injected through BaseLayout's `slot="head"`).
Consequences to preserve:

- No flash of open rows: the flag lands before the body parses.
- No fallback branch that can rot — with JS off, nothing below the gate ever matches.
- **`gen-csp-headers.mjs` gains exactly ONE hash.** The script is a single string constant
  with no per-page data, so all prompted pages share one digest. Verified: 11 → 12 hashes.
- The script also re-applies the flag on `astro:after-swap`, because ClientRouter resets
  `<html>`'s attributes from the incoming document and does not re-run head inline scripts on
  a study → study navigation (same reason BaseLayout's theme script does this).
- Deliberately **no watchdog** that strips the flag if the module script fails to load: it
  would be a second silent code path whose failure mode (everything flashing open mid-read on
  a slow phone) is worse than the risk it covers.

Everything else is a **bundled** `<script>` (no CSP hash, evaluated once per session) that
registers `astro:page-load` / `astro:before-swap`. It is **not** a second Preact island —
`PracticeSession.tsx` keeps that seat.

### 11.3 DOM contract

Injected into `.prose` by `rehype-prompts`, at the end of each H2 section that has prompts.
One row per **section**, not per prompt — the sidecar allows one prompt per *anchor*, and an
anchor may be an H3 seam, so a row collects every prompt whose ref anchor lives inside the
section. The row is placed before the next depth ≤ 2 heading, walking **back** over any
trailing `<hr>` so a section-separating rule keeps separating sections. **No sentinel nodes
are inserted** — `h2`/`h3` are siblings of their blocks, and the client derives sections from
root-level children.

```html
<h2 id="SECTION" data-pd-words="733">…</h2>          <!-- build-time word count -->
…section blocks…
<div class="pd-row" data-pd-row data-pd-sec="SECTION"
     data-pd-state="locked" data-pd-count="2" data-pagefind-ignore>
  <span class="pd-line pd-line--static"><span class="pd-glyph"></span>
    <span class="pd-label">2 open questions</span></span>          <!-- no JS at all -->
  <span class="pd-line pd-line--locked">… 2 open questions · keep reading</span>
  <button type="button" class="pd-line pd-line--armed"
          data-pd-toggle aria-expanded="false">… 2 open questions</button>
  <div class="pd-body" data-pd-body>
    <ol class="pd-list">
      <li class="pd-q" id="pd-<promptId>">
        <div class="pd-q__prompt">…authored Markdown, rendered…</div>
        <details class="pd-q__more"><summary>Hint</summary>…</details>
        <p class="pd-q__closure"><a class="pd-q__link" href="…">Where this gets answered →</a></p>
      </li>
    </ol>
  </div>
</div>
```

- **All three line variants ship in the HTML; CSS shows exactly one.** A `<span>` cannot become
  a `<button>` without JS creating a node, and LOCKED must make no interactive promise.
- **Height parity is the critical invariant.** `.pd-line` owns *every* box property; the state
  rules change only `display`, `color` and the `::before` glyph, and the glyph sits in a
  fixed-width slot so swapping it cannot move the label. Row height ≥ 44px. Measured:
  locked 45px, armed 45px, page shift 0px. `src/lib/study-css.test.ts` asserts no state
  variant declares a box property.
- **Prompt bodies are authored Markdown** and are rendered through a nested
  remark-parse + remark-gfm + remark-rehype pipeline in `rehype-prompts.mjs`, whose
  `renderPromptMarkdown()` export is the *same* renderer the two Astro components use.
- **Tier shapes:** A/B get a deep link ("Where this gets answered"), never the answer; C gets
  its mandatory `success_criterion` plus `search_hint` under "How you'll know you have it";
  D gets its mandatory `answer_shape` under "What a good answer prices". At most **one**
  `<details>` per prompt.
- A prompt whose ref anchor does not exist is dropped from the prose (the dangling ref is
  `scripts/validate_content.py`'s job to report) but still reaches the reader via the panel.

Other elements, all outside `.prose`, all inside the article:

| Selector | Component | Notes |
| --- | --- | --- |
| `.pd-resolves` | study page | one muted line closing the previous topic's loop (`prompts.resolves`) |
| `.pd-panel` `[data-pd-panel]` | `OpenQuestions.astro` | every prompt, progressively populated; items are `[data-pd-panel-item][data-pd-sec]` with `tabindex="-1"` |
| `.pd-unlock` `[data-pd-unlock]` | `OpenQuestions.astro` | "Unlock all"; `.pd-panel__note` + `.pd-panel__actions` are hidden until the flag appears (they do nothing without JS) |
| `.pd-cliff` | `Cliffhanger.astro` | never gated. Renders the eyebrow, hook and teasers only — **no next-topic link**, because the prev/next pager at the page bottom already goes there. `nextTopic`, `payoffHref` and `payoff.claim` are resolved and validated but **never rendered** |
| `[data-pd-live]` | study page | the page's **only** live region: empty `role="status"`, one sentence on the FIRST arming, then silent for good |
| `.pd-lede`, `h3.pd-seam` + `.pd-seam__eyebrow` / `.pd-seam__rest` | `rehype-lede` | tier marks |

Order at the end of the article: prose → **Open questions panel → cliffhanger** → live region
→ "Practice this topic" CTA → prev/next pager.

### 11.4 Tier marks

All three tiers share size, colour and measure. Tier 1 is the section's first paragraph at
`1.12em / 1.5`. A tier-3 seam gets a 2px accent left rule and a small eyebrow — and the
eyebrow is **the author's own seam prefix**, lifted out of the heading text ("Where it
breaks: what the keyword does not reach" → eyebrow `WHERE IT BREAKS`, heading `what the
keyword does not reach`). Never an invented "Advanced" / "Deep dive": the clarity standard
bans audience labels, and an invented label would rot.

**Heading ids are never touched** — six live MCQ refs target H3 anchors. Seam detection is an
allowlist of the standard's five seam prefixes (`SEAM_PREFIXES` in `rehype-lede.mjs`), matched
case-insensitively up to a colon. It matches **zero** of the 460 currently-authored topics, so
un-migrated content is visually unchanged; an unrecognised seam degrades to a plain H3.
Adding new seam vocabulary means adding it to that array.

### 11.5 Reading detection — what "read" means

Lives in `src/lib/reading.ts` (pure + testable; `reading.test.ts`). Three signals must ALL
hold for one section:

1. **Coverage** — ≥ 80% of the section's root-level blocks (`p, ul, ol, pre, table, h3,
   blockquote`) have exited the reading band **UPWARD**. `IntersectionObserver`,
   `rootMargin: "-88px 0px -25% 0px"`. Counting only upward exits is what stops a TOC jump
   *past* a section from crediting it.
2. **Dwell** — `clamp(words × 60ms, 3s, 20s)`, accrued on ONE 500ms interval. `words` is
   stamped at build time as `data-pd-words`, so the client never measures text.
3. **Departure** — the next `h2` has entered the band. The last section uses the
   Open-questions panel (or the outro CTA) — both real elements, not sentinels.

Four vetoes on dwell accrual: `document.hidden`; fling scrolling faster than ~0.9
viewport-heights per tick (so a phone fling accrues ≈ 0); a 700ms suspension armed by any
click on `a[href^="#"]` or a `hashchange`; and 60s idle. **No section may be marked read
within 1,500ms of `astro:page-load`.**

### 11.6 State

`ip:`-namespaced, versioned, pruned to the **200 most-recently-touched topics**, following the
`src/lib/progress.ts` conventions.

```
ip:read:v1     { v: 1, t: { "<domain>/<slug>": { ts, s: [sectionId, …] } } }
ip:reveal:v1   { v: 1, taught?: 1, t: { "<domain>/<slug>": { ts, s: [sectionId, …] } } }
```

- **Reading coverage stays OUT of `computeMastery()`, the SRS schedule and the streak.** Those
  are the site's only honest evidence of RETRIEVAL, and letting passive scrolling feed them
  corrupts the one signal that matters. The modules do not import each other and
  `reading.test.ts` asserts it in both directions.
- On load, previously-**read** sections arm immediately (colour + glyph inside a fixed-height
  line, so zero layout shift). Previously-**revealed** sections are deliberately **not**
  re-opened in the prose: auto-opening a row would move content the reader has already read
  and would shift an anchor landing. The reveal persists into the end-of-topic panel instead,
  which sits below everything and can grow harmlessly.
- Reveal is monotonic — closing a row again does not un-remember it, so the panel stays the
  reader's list of everything they have opened.
- "Unlock all" opens every row and populates the panel but does **not** write `ip:read:v1`:
  pressing a button is not evidence of reading.

### 11.7 Accessibility + motion

- `aria-expanded` on the control, never on the target. **`aria-controls` is omitted**
  deliberately (JAWS-only, and unnecessary when the body follows in source order).
- Exactly **one** live region per page, initially empty, one sentence on first arming, then
  silent (`taught` in `ip:reveal:v1` makes it once per browser). 15 announcements per topic is
  why people leave.
- Focus is **never** moved on arming or opening. **"Unlock all" DOES move focus** to the first
  revealed panel item — without it a keyboard user is stranded on a button. No modal, no focus
  trap, no `scrollIntoView`, no `pushState`: Back always means "previous page".
- Screen-reader / keyboard readers whose scroll pattern may never satisfy the heuristic always
  have "Unlock all".
- **Exactly one 150ms opacity fade**, inside `prefers-reduced-motion: no-preference`. **No
  height animation anywhere**, so a user stylesheet at 1.5 line-height reflows harmlessly.

### 11.8 Pagefind

The study page body is the site's **only** `data-pagefind-body`. Every prompt row, the panel,
the cliffhanger, the `.pd-resolves` line and the live region carry `data-pagefind-ignore`.
**Verified delta from this feature: 0 words, 0 fragments** (460 pages / 95,349 words before,
and a build with the sidecar removed but the same prose indexes identically). A search for
"volatile" must not surface a think-prompt.

---

## 12. The marketing pages (`index.astro`, `catalog.astro`) — the `.ins` discipline

> **FULLY SUPERSEDED (Phase 3, Task 3.4, 2026-12-15). This whole section is history, except
> the Guard paragraph at its end.** Both marketing pages are on the Command design: `/` is
> §15.13 and `/catalog` is §15.14 (and `/progress`, never an instrument page, is §15.15). The
> instrument system is deleted: no page wears the `.ins` wrapper or any `.ins-*` class, no
> source declares or reads an `--ins-*` token, the `--ins-track` timeline and the `.ins-bar`
> / `.ins-in` scroll effects are gone with the markup that used them, and `@lib/channels`'
> per-track `token` (the rule 5 hairline colour; Design's was `var(--ins-brand)`) is removed
> (§5). Task 3.4 also deleted depth.css's `.d3-tilt.card-interactive:hover, a.card.d3-tilt:hover`
> rule, which existed only to keep the old `DomainCard`'s `.card` hover lift off its tilt.
> Rules 1–6, the one-clock rule and the `.ins-in` note below describe code that no longer
> exists; the C pages follow §15.2 instead (one orange, global tokens only, every rule scoped
> to the page's own wrapper). **`marketing-residue.test.ts` is the no-instrument-residue
> guard** (§15.5): no `--ins-*` token, no `.ins` selector, no element wearing an `ins` /
> `ins-*` class and no `ins-` name anywhere in live `src/` or `plugins/` (comments may keep the
> history), plus the surviving invariants below. **Still live: the Guard paragraph.**
> `check:marketing` keeps both halves unchanged (the `global.css` freeze and the location-rule
> grep over `index.astro` and `catalog.astro`); `contract.test.ts` pins the script and that
> paragraph, and `marketing-residue.test.ts` runs the same grep in `npm test`.

> **Superseded for `/catalog` (Phase 3, Task 3.2).** `catalog.astro` and `DomainCard.astro`
> no longer wear `.ins` or read any `--ins-*` token: the page is on Direction C, and §15.14 is
> its contract. Everything below about `/catalog` (its copy of the foundation block, the
> `.ins-trackhead`, `.ins-readout` and `.domain-card` rules, rule 5's "2px card top rule on
> `/catalog`", the L12 `.ins-wide` column and `DomainCard`'s `--ins-ch` reads) is history.
> The **Guard** paragraph at the end of this section still applies to `catalog.astro`: the
> `check:marketing` location rule greps it, unchanged.

> **Superseded for `/` (Phase 3, Task 3.1).** `index.astro` no longer wears `.ins` or
> `.ins-landing`, keeps no copy of the foundation block, and reads no `--ins-*` token: the
> landing page is on Direction C, and §15.13 is its contract. Everything below about the
> landing is history: the hero readout and stack recipes, the `01 / Try one` to `05 / The loop`
> folios, the evidence rail, the feature matrix, the channel index with its `--ins-track`
> timeline and `.ins-bar` meters, its sticky `.ins-trackhead`, rule 4's mono-label counts on `/`,
> and rules 5 and 6 as applied there. The **Guard** paragraph at the end of this section still
> applies to `index.astro`, unchanged.

The landing page and `/catalog` are the site's only two marketing pages. They share a
page-scoped design system called `.ins` ("instrument"): every rule lives in a
`<style is:global>` block at the bottom of each page, never in `global.css`, and every rule is
written as a descendant of the `.ins` wrapper `<div>` that sits inside `BaseLayout`'s `<slot />`.

**Three discipline rules. These are not stylistic — each one prevents a class of bug.**

1. **Every new selector contains `.ins`.** Write the descendant form `.ins .ins-h1 { … }`, never
   `.ins-h1 { … }`. `(0,2,0)` beats any single Tailwind utility `(0,1,0)`, so the outcome never
   depends on bundler emit order — and a lingering stylesheet cannot restyle a study page after a
   `ClientRouter` navigation. The only exception is `html:has(.ins)` / `html:has(.ins-catalog)`.
2. **Never hardcode an accent hex.** Always `var(--accent-*)` / `var(--ins-brand)`, so the light
   theme's deepened accent values apply automatically. (`--accent-amber` is `#F59E0B` in dark —
   1.84:1 on white — and `#9a6700` in light. A hardcoded hex silently fails one theme.)
3. **Consuming a shared token is fine; mutating one is not.** New custom properties are declared
   on `.ins` and on `[data-theme="light"] .ins` — never on `:root`, never on `[data-theme="light"]`
   alone. A study page therefore resolves nothing new and inherits nothing.

**Three more discipline rules.** The three above govern the CSS; these three govern what the pages
may *say* and *show*. Same status — each is one careless line from collapsing this direction. They
continue the numbering (4–6) so a review comment can cite "§12 rule 5" unambiguously.

4. **Mono never sets prose.** `--ins-mono` is for labels, folios, figures, units, paths, IDs, keys,
   `·`-joined meta chains and source citations. The testable form: a mono string is a **label, not a
   clause** — no subject-verb clause, never a terminal full stop, each label unit ≤3 words
   (`Browse the full catalog` and `03 / What you get` are the measured ceiling). Measured in
   Chromium: 139 mono text nodes on `/` and 41 on `/catalog`, **zero** of them ending in a full
   stop; the longest is `20 DOMAINS · 400+ SUBTOPICS · 25,000+ QUESTIONS · ALWAYS FREE` — 11 words,
   but four label units, not a sentence. Prose takes the sans face and sentence case, where
   word-shape cues exist. This is why the two pre-refresh mono sentence-kickers ("A century of memory
   research agrees", 35 chars; "Don't take our word for it", 26 chars — one of which wrapped to two
   lines at 375px directly above a 33px headline) became the folios `02 / Evidence` and
   `01 / Try one`, with their prose moved into the section lead; and why the seven track-group blurbs
   keep `.ins-micro`'s 13px muted size but reset the face with
   `.ins .ins-micro.ins-trackblurb { font-family: inherit }`. That doubled class is `(0,3,0)` on
   purpose: **Astro emits a page's component `<style is:global>` block BEFORE its foundation block**,
   so overriding a foundation rule (`.ins .ins-micro`, `.ins .ins-fig-sm`) takes one class more than
   the rule being overridden, not the same. Three landing-page rules depend on this —
   `.ins-finding-fig`, `.ins-row-q`, `.ins-trackblurb`.
5. **A track colour is a hairline mark, never a field.** As built it is exactly six thin things and
   nothing else: the 3px inset row tick in the channel index (5px on hover/focus), the 2px card top
   rule on `/catalog`, the right-aligned question numeral, the 6px meter fill, the hover/focus
   border, and the 10×10px legend square in a track head. **Never a background wash, never a fill
   behind text, never prose, and never the only carrier of a distinction** — every row and card also
   names its track in words. So each value only has to clear 3:1 as a non-text graphic; the numeral
   is the single text use, and the light overrides clear 4.5:1 as text anyway (the deepest is
   `--accent-amber` → `#9a6700`, 4.87:1 on white; the audit's "amber is 1.84:1" is `#F59E0B`, the
   dark value — exactly why rule 2 is load-bearing rather than stylistic). A colour reaches a
   component as one custom property, `--ins-ch`, set from the markup, so every recipe stays
   accent-agnostic and reusable off these pages (`DomainCard` carries a `--color-primary` fallback on
   every `--ins-ch` read). The moment a channel colour becomes load-bearing for meaning or contrast,
   seven colours are a carnival *and* an accessibility problem.
6. **One animated object, or one named timeline — never two `view()`s on differently-sized
   elements.** Two independent `view()`s on a 78svh layer and a 400px block desync by hundreds of
   pixels; that was the whole critical tier of the 2026 motion audit in one sentence. The mechanism —
   and `timeline-scope`, for consumers that must cross a sibling boundary — is in the one-clock rule
   below. Corollary, same root cause: **never put `animation-timeline: view()` on a 1–2px
   pseudo-element or hairline** — an `entry` range's length is the subject's own height, so a 2px
   subject gets ~2px of scroll to play in and the animation snaps instead of animating. In force
   today: `--ins-track` is the only named timeline, `.ins-in` is the only other scroll-driven effect,
   and the hero deliberately has **no** scroll-driven exit — it scrolls away 1:1, and must not gain
   one.

**The one-clock rule.** When two elements of different heights must move together under a
scroll-driven animation, declare **ONE** named `view-timeline-name` on a common ancestor or
subject and have both consume it via `animation-timeline: <name>`. Never give them two separate
`view()`s: `view()` ranges are measured against each subject's own height, so two elements of
different heights get two different clocks and visibly desynchronise. This is the root cause of
the whole critical tier of the 2026 motion audit.

The one named timeline on either page is **`--ins-track`**, declared on each track group's
`<ol class="ins-rows">` in the landing page's channel index and consumed by that group's
`.ins-bar` meters (`entry 0% entry 55%`). Its granularity is deliberate: per-row would be twenty
clocks, and one clock on the whole ~1,400px section would need ~770px of scroll to finish, because
an `entry` range's length is the subject's own height. Scroll-driven animations ignore
`animation-delay`, so the intra-group stagger is four pre-declared `animation-range` offset classes
(`.ins-bar-o1…o4`, cycled `i % 5`), not a delay. Bar widths are build-time inline percentages, so
under reduced motion or without `animation-timeline` support every bar is already fully drawn.

**`.ins-in` is only for subjects well under one viewport tall.** Its range is `entry 0% entry 70%`,
whose length is the subject's own height. Never put it on a `<section>`.

**Guard.** `npm run check:marketing` fails if `src/styles/global.css` has moved, or if any of
`rotate`, `perspective(`, `translateZ`, `matrix3d`, `preserve-3d` reappears in either
marketing page's source file (`index.astro`, `catalog.astro`; the grep reads the raw file, so a
comment that names a token fails it too). That is no longer a ban on 3D — §14 lifted it on 2026-09-19 — it is a
*location* rule: every 3D transform lives in `src/styles/depth.css`, and a page only ever applies
the `d3-*` classes. The `git diff` half compares the working tree and index against `HEAD`, so it
catches an uncommitted or staged edit; a PR-level gate against the merge base belongs in CI.

---

## 13. The learning pages (`/domain/*`, `/topic/*`, `/study/*`) — the `.atl` foundation

> **FULLY SUPERSEDED (Phase 2, Task 2.3, 2026-12-15). This whole section is history.** All three
> learning pages are on the Command design: `/study` is §15.10, `/domain` is §15.11, `/topic` is
> §15.12. `AtlasFoundation.astro`, the `.atl` class, every `--atl-*` token and `@lib/atlas`'s
> channel helpers (`atlasChannel*`, rule 8) are deleted, so rules 7–10, the type ladder, the
> contrast audit and the 44px / 46px primitives below describe code that no longer exists.
> `atlas.ts` survives with only its two route helpers (§5). The one `atl-` name left is the
> numbered plate, `figure.atl-plate` (`__cap`, `__no`, `__kind`), which `rehype-plates.mjs`
> emits from the frozen pipeline (§1) and the study page styles (§15.10). `atlas-css.test.ts` is
> now the **no-atlas-residue guard** (§15.5) and allowlists exactly those four names. What
> outlives the foundation, re-asserted on the new markup: §13.1's GRAFT 3 withdrawal (WCAG
> 2.1.4), §13.2's honesty rule, GRAFT 2's plate bleed split, and the reading contract. The
> text below is kept for the method and the reasoning; where it disagrees with §15, §15 wins.
>
> **`/study` is SUPERSEDED (Phase 1, Task 1.3, 2026-12-15).** The study page left `.atl`: it
> no longer includes `AtlasFoundation.astro`, and its locator, route line, right-pinned spine,
> `Section NN` folios and `StudyRoute.astro` are deleted. §15.10 is its contract now. What
> follows still governs `/domain` and `/topic` until Phase 2. The study-page passages below
> (§13.1's measure figures, §13.2's first rule, all of §13.5) are kept as history and for the
> method; where they disagree with §15.10, §15.10 wins.

The three learning surfaces share a page-scoped design system called `.atl` ("atlas"), whose thesis
is **position**: a domain → subtopic → section spine the reader can always locate themselves on,
progress drawn as ground covered rather than a percentage, every page ending in a named route
onward — and **every orientation device placed outside the reading measure**.

`.atl` is a third `.ins` dialect, not a second design system. **All six authoring rules of §12
apply unchanged**, and a review comment can cite them the same way ("§12 rule 5"). The type ladder
is the same nine `--ins-t-*` steps with the same `clamp()` coefficients and the same 375 → 1280px
floor/cap, so a learning page and a marketing page never out-typeset each other; two prose-only
steps are added (`--atl-t-ph2` 24 → 28px, `--atl-t-ph3` 19 → 21px) because a study H2 must sit
below a marketing H2 and clearly above its own H3.

**It is a component, not a copy.** `src/components/AtlasFoundation.astro` holds the whole
foundation and all three pages import it. §12 keeps `.ins` duplicated verbatim on the grounds that
"two pages are not a library"; atlas has three consumers and ~330 lines, which is where that
trade-off flips. The component renders nothing but a hoisted `<style is:global>` block, and in the
built output it lands in its own shared CSS chunk that is linked **after** global.css and
**before** each page's own style block — so a page rule still beats a foundation rule at equal
specificity, exactly as §12 rule 4 describes for component-vs-foundation order.

**Four rules on top of §12's six.**

7. **`.atl` declares CUSTOM PROPERTIES AND NOTHING ELSE.** No background, colour, face, size or
   leading. BaseLayout already owns the canvas and the Inter face; keeping the class
   properties-only is what lets a page adopt it without a visual change, and it is asserted
   (`atlas-css.test.ts`: "adding the `atl` class is visually inert"). Verified in Chromium:
   removing the class from `/domain` and `/topic` moves **0 of 212 / 177** element boxes in both
   themes.
8. **The channel is one property, resolved at build time.** `--atl-ch` reaches every primitive,
   the way `--ins-ch` reaches the marketing components, and its value comes from
   `atlasChannel()` in `@lib/atlas`. That function exists for one silent bug: `@lib/channels`
   gives the Design track the token `var(--ins-brand)`, which resolves to **nothing** outside a
   `.ins` wrapper — set as `--atl-ch` it would paint every channel mark transparent with no error
   anywhere. It maps that one token onto `--atl-brand` and passes the six global accents through
   untouched.
9. **Channel-as-text is legal on plane-0 ONLY** (§12 rule 5, tightened by measurement). As a
   graphic — tick, node, cell, 1px segment, 2px rule — every channel clears 3:1 on planes 0-2 in
   both themes. As *text* it does not: dark `#8B5CF6` (Craft & Data) is **4.49:1 on plane-1** —
   a fail, not merely tight — 4.11:1 on plane-2, and light `#9a6700` is 4.30:1 on plane-2. So the
   locator's folio is `--atl-ink` and the channel's presence in that bar is a meter cell. Exactly
   two primitives take the channel as text (`.atl-cta--mark`, `.atl-plate__no`), both on the page
   ground, and the test asserts that list **by name** so a third cannot appear quietly.
10. **A state-bearing graphic owes 3:1; a rail owes nothing.** An unvisited node and an unvisited
    meter cell are the "not covered" half of a two-state mark, so they get their own token,
    `--atl-node-ring` (`#6e6e6e` / `#7d8590`), which clears 3:1 on **all four** planes in both
    themes. `--atl-rule` and `--atl-rule-strong` are decorative and are held to nothing. Every
    ink/plane and channel/plane pair in the foundation is computed, not eyeballed, in
    `atlas-css.test.ts`.

### 13.1 The three grafts onto the atlas direction

> **SUPERSEDED (Phase 1 prose re-baseline, §8 and §15.8).** The two GRAFT 1 numbers below are
> history now: the body is global.css's 18px `--prose-body` (17 / 18 / 20px by `data-text-size`),
> the foundation declares no `--prose-body`, and the study page no longer overrides `--measure`,
> which is global.css's measured 66ch. The measurement record below is kept for the method.

**GRAFT 1 — a bigger prose body (from `reading-room`; the size, never the serif).** Prose stays
Inter. `--prose-body` is raised to `clamp(1.075rem, 1.0077rem + 0.2873vw, 1.2375rem)` (17.2 →
19.8px) through the fallback hook global.css's `.prose` rule already reads, so no `font-size` rule
is added and the OpenQuestions panel — which reads the same token — stays in step with the article.
**Measured in Chromium, not reasoned:** at a 1440px viewport the study article column is 984px and
Inter's average advance in the prose is 0.4818em (10.35px at the desktop body). 17.6px painted
**116** characters per line; 19.8px paints **95** in the identical 984px column. Leading is
untouched at 1.63/1.68, which at the larger size means it *rises* in absolute terms (29.57 →
33.26px at desktop), and `--measure-wide` stays 80ch.

**The measure was then CAPPED, on an explicit product decision.** The graft above bought a shorter
line with a bigger face, but `--measure: 104ch` (1299px at the new body) let the line grow straight
back on a wide monitor: measured, the *grid* binds up to ~2030px, giving **95** characters at 1440px
but **118** at 1920px. `--measure` is therefore **79ch** at ≥1024px — 987px at the 19.8px body,
i.e. ~95 characters, the same line the 1440px reader already had. Below ~1450px the grid still
binds, so 1024px and 1440px render exactly as before; this is a cap on ultrawide, not a narrowing
of anyone's current reading. global.css keeps 68ch/80ch, unchanged.
**Accepted consequence:** at ≥1920px the gutter between the text and the right-pinned TOC grows,
because the text stops widening while the TOC stays at the viewport edge. A stable line beats a
filled one.

Those are *capacity* figures — column width over average advance. The lines a reader actually gets
are shorter, because words break, and they were counted the slow way as well: Range rects per
character on `/study/docker/images-vs-containers`, grouped into visual lines, last (ragged) line of
each paragraph dropped. In the same 984px column at 1440px, **19.8px paints a median 99 characters
per line** (mean 97.6, p90 107, over 117 full lines) against **112** at the old 17.6px — so the
graft's target band is hit on both counts. The other two widths, same method: 1024px gives a 712px
column and a median of 74 (capacity 77); 1920px gives 1224px and a median of 123 (capacity 128),
which is the known limit above, now measured rather than projected.

**GRAFT 2 — numbered plates (from `reading-room`).** Root-level code fences and tables become
numbered figures with a caption. **The hazard is the whole story:** global.css carries
`.prose > pre, .prose > table { width: max(…) }` and `study-css.test.ts` asserts that selector by
**exact string match**. Wrapping a `pre` in a `<figure>` stops it matching and the right-hand bleed
dies silently — no error, no visual alarm, just narrower code. Adding `figure` as a third selector
to that list breaks the exact-match assertion instead. The only safe shape, and the one implemented,
is: global.css untouched, the frozen list keeps its two selectors, and
`.atl .prose > figure.atl-plate` carries its **own** `>= 1024px` rule with the same
`--measure-wide` floor and the same `calc(100% + var(--prose-bleed))` cap. `atlas-css.test.ts`
asserts both halves and that the two never merge.

**Verified, both halves.** Over the built corpus: 4,868 plates across 430 of the 460 study pages
(3,065 code fences — 711 of them with no language word — and 1,803 tables), **zero** root-level bare
`pre`/`table` left unplated, and all 1,178 mermaid `pre`s untouched. In Chromium at 1440px a plate
paints 1048px against the 984px prose column — the identical width a bare `pre.mermaid` gets, i.e.
the bleed survived the wrap — and stops 8px short of the pinned TOC (1208 vs 1216); at 1920px, 8px
short again (1688 vs 1696). The caption's number is the audited channel-as-text site and measures
4.87:1 light / 9.78:1 dark on the page ground. `plates.test.ts` (19 tests) exercises the transform
itself: numbering per document, mermaid skipped by class OR attribute, nested fences left alone, raw
nodes passed through. The class-spelling half of that guard was a real hole — `isMermaid` read only
hast's `className`, so a `class` string would have been plated — and is now closed for both
spellings.

**GRAFT 3 — keyboard routes — WITHDRAWN, and it must stay withdrawn.** The graft shipped `R`
resume/next-leg, `P` practise, `D` drill-missed as **bare single-character accelerators** on
`/domain`, `/topic` and `/study`, printed as `.atl-kbd` chips inside the anchors they fired. It has
been **removed in full** — the `ROUTES` maps, the `inEditable()` / `onRouteKey()` /
`announceRouteKeys()` trio, the three document-level `keydown` binds and their `window.__atl*`
guard flags, the `aria-keyshortcuts` attributes and every printed chip. **The route anchors
themselves are untouched**: they are ordinary links, and they are the whole navigation story now.

**Why: WCAG 2.1.4 Character Key Shortcuts (Level A).** The criterion requires **at least one** of
three mitigations, and the implementation had **none** of them: a mechanism to turn the shortcut off,
a mechanism to **remap** it to a non-character key, or the shortcut being active **only while a
specific component has focus**. Guarding on `input` / `textarea` / `[contenteditable]` — which
is what `inEditable()` did — is **not** one of the three; the criterion is about the *document*, not
about text fields. There was no setting anywhere in the app, so there was nothing to turn off.

**And the failure was destructive, not cosmetic.** The handler ran on `document` and called
`a.click()`, so a stray keystroke **navigated the reader away** — losing their position in a
forty-minute read, **with no undo**. Three ordinary ways a bare `r` arrives with nobody meaning to
press it: a **speech**-input user whose recognizer emits the letter it just heard, a Firefox reader
with type-ahead find ("Search for text when you start typing"), and a VoiceOver user with Quick Nav
off, where single letters pass straight through to the page.

**Two fixes were considered and rejected.** `Shift+letter` does **not** escape 2.1.4 — the shortcut
is still a single character, and Shift is explicitly not enough. `Alt+D` collides with the
**address-bar accelerator in Chrome on Windows**, i.e. it trades an a11y defect for a
platform-chord collision. Since the feature was only a minor accelerator over links that were
already one click away, it was **withdrawn rather than patched**.

**If it is ever revived, satisfy 2.1.4 first.** That means a real off switch or remap in a settings
surface this app does not currently have, or a handler scoped to a focused component (a route
listbox, say) rather than to `document`. The `.atl-kbd` / `.atl-keys` primitives stay **declared and
unused** in `AtlasFoundation.astro`: a keycap is a general typographic need (documenting a browser
or OS chord, for instance), and leaving them declared keeps the withdrawal diff small.

**The withdrawal is gated, not merely done.** `contract.test.ts` §3 fails if this section stops
recording the reason, or if any of the three pages re-declares a `ROUTES` map, re-binds a
document-level `keydown`, emits `aria-keyshortcuts` or prints a `<kbd>`; `atlas-css.test.ts` §5 runs
the same absence checks across every `.atl` consumer; and each surface test asserts its own routes
still render as plain anchors. A half-withdrawal — code stripped but the doc still promising keys,
or the reverse — fails the build.

### 13.2 Explicitly out of scope

`workbench`'s left rail and right inspector gutter are rejected: **the TOC stays pinned flush to
the viewport's right edge** via `margin-right: calc(1rem - (100vw - 100%) / 2)`. `reading-room`'s
serif face is rejected. And **no per-section read/mastered state may be invented**: what exists is
`ip:read:v1` (`@lib/reading`), a durable per-section store that the study page's module script
only populates on topics that carry think-prompt rows (`if (!prose || !rows.length) return`) — so
today it is truthful on the clarity-migrated topics and empty everywhere else. `@lib/progress`
adds `missedCount()` and `computeMastery()` per subtopic, from answers. Where the atlas mock shows
state beyond those, degrade to what is computable or omit it. Never ship a UI that displays state
the app cannot compute.

> **2026-12-15 — Direction C "Command", approved by the user (spec D1, D2, D7).** Phase 1 moves
> the study page's **route (syllabus) to the left** and the **outline ("On this page") to the
> right**, in a rail | route | article | outline grid (§15). That layout **supersedes** the
> first rule above: the TOC pinned flush to the right edge, and the rejection of a left rail.
> **It has landed (Task 1.3, §15.10):** the pin is gone from `/study` (§13.5 records how it was
> kept working under Phase 0's icon rail, as history). The other two rules in this section stay
> in force through the redesign. There is **no serif** (C is all sans plus mono). And **never
> display state the app cannot compute**: Command's status vocabulary is `Interview ready` /
> `Shaky` / `Needs review` (user-set, `ip:confidence:v1`), `Read` (`ip:read:v1`, instrumented
> topics only), and otherwise `Not marked`, never "Unread".

### 13.3 `/domain/<domain>` — the itinerary

> **SUPERSEDED by §15.11 (Phase 2, Task 2.1).** This subsection describes the atlas itinerary
> that shipped before the Command rebuild: the spine, the territory panel with its coverage
> meter and COVERED / LAST HERE / NO RECORD legend, the legs on one hairline rail, `.dm-leg*`
> and `.atl.atl-domain` are all gone, and the page no longer includes `AtlasFoundation.astro`.
> What carried over, and where it now lives (§15.11): the honesty gate (an em dash and never a
> fake 0 before a store is read; `No record`, never "not visited"), the `[hidden]` companion
> rules (failure mode 1), one store read per hydration pass (failure mode 2), the flattened
> numbering (failure mode 3), the live title filter with its status line and "no results", the
> drill route that ships `hidden`, the named route onward, and no key binding. Two things
> changed on purpose: the page now reads only `ip:answers:v1` (through `computeMastery()`) and
> no longer `ip:read:v1`, and the catalog groups are back as headed sections with a groups panel
> (the "group structure stays flattened" note below is history).

The index is an **itinerary**: the spine, a territory panel, every subtopic as a numbered leg on
one hairline rail, the existing live filter restyled, and a named route onward. `SubtopicCard.astro`
is no longer a card — it renders one leg row and its `.dm-leg*` rules live in its own
`<style is:global>` block (scoped styles cannot see `.atl`, which is on the page wrapper). Page-level
`.dm-*` rules are prefixed `.atl.atl-domain`. `domain-surface.test.ts` re-runs §12 rules 1-3 over
both blocks and asserts the four silent failures below.

**The vocabulary is the honesty gate (§13.2 applied).** Two stores exist and they are not equally
trustworthy: `ip:answers:v1` is written on every topic, `ip:read:v1` only on topics that carry
think-prompt rows. So the second cannot distinguish "not visited" from "not instrumented", and this
page therefore says:

| Real signal | What the page says |
| --- | --- |
| `seen > 0` in the answer map | `practised 24 · 88%` — questions seen, accuracy over them |
| sections in `ip:read:v1`, nothing practised | `6 sections read` |
| neither | `no record` — never "not visited" |
| most recent `ts` across both stores | `RESUME HERE`, and the resume CTA's target |
| first leg with no record after that one | `NEXT UP` (a route, openly a suggestion, not state) |

The legend reads **COVERED / LAST HERE / NO RECORD**. The mock's `read · 2 rounds · 88%` is
degraded: rounds are stored nowhere. Its content-driven `SUGGESTED NEXT` needs a cross-reference
graph that does not exist. **Before a store is read — which with JS off is forever — the two derived
figures are an em dash, the meter's `aria-label` says coverage is not loaded, and the
review-missed route ships `hidden`.** `0` would be a claim about the reader; leg 01, question counts
and a `Start at leg 01` route are build-time truth and always ship.

**Three failure modes worth naming.**

1. **The `[hidden]` specificity trap.** `.atl .dm-leg` is (0,2,0); Tailwind's
   `[hidden] { display: none }` reset is (0,1,0). Every element hidden by ATTRIBUTE needs a
   companion `[hidden]` rule (`.dm-leg`, `.dm-leg__tag`, `.dm-noresults`, `.atl-cta`) or it stays on
   screen while leaving the accessibility tree — the worst of both.
2. **One read per store.** The old card called `missedCount()` per card: on system-design's 94 legs
   that is 94 reads and 94 JSON parses of the whole answer map. The page now does one
   `readAnswers()`, one `readStore(READ_KEY)`, and one loop.
3. **Leg numbers come from `getDomainSequence()`, not `subtopic.position`,** which is 1-based *within
   its group* and so printed "01" seven times on system-design.

**The three routes here** — resume · practice this domain · drill missed — are **plain anchors and
nothing more**. GRAFT 3's `R`/`P`/`D` accelerators were withdrawn (§13.1: WCAG 2.1.4), so this page
binds **no `keydown` at all** and prints no keycap; `domain-surface.test.ts` §5 asserts that the
three anchors survive as links and that no `ROUTES` map, guard flag or `aria-keyshortcuts` came
back. The drill route still ships `hidden` until the hydrator finds a missed answer to drill.

**Two deliberate departures from the mock.** The leg tag's border is the channel but its words are
`--atl-ink`, because `.dm-leg__link:hover` raises the row to plane-1 where one channel fails AA as
text (§13 rule 9) — so this surface adds no new channel-as-text site. And the "missed q" figure is
ink, not channel, for the same audit reason. The two section heads are real `h2`s rather than the
mock's labelled `<p>`s, so `aria-labelledby` names a heading; `.atl-label` sets size, weight and
margin itself, so they render identically. **Group structure stays flattened** (system-design's
seven groups) — atlas wants them back as named stages on the rail, and that is a change to how
`catalog.json` groups are consumed, not a restyle.

### 13.4 `/topic/<domain>/<slug>` — the junction

> **SUPERSEDED by §15.12 (Phase 2, Task 2.2).** Everything in this subsection describes the
> atlas junction that shipped before the Command rebuild: the spine, `LEG nn OF nn`, the position
> meter and its legend, the two hairline ports, the railed manifest and `.atl.atl-topic` are all
> gone, and the page no longer includes `AtlasFoundation.astro`. What carried over, and where it
> now lives (§15.12): the manifest's heading text and per-section count gate, the drill route that
> ships `hidden`, the named route onward (the cliffhanger payoff, else the next topic, else the
> next domain), the flattened numbering from `getDomainSequence()`, one-string number phrases, no
> key binding, and the idempotent-hydration lesson below. One rule here is deliberately reversed
> by spec §5: rows now carry a per-section status (the five-word vocabulary), because "Not marked"
> claims nothing that "not read" would.

The hub becomes a **position page**. What it replaced answered none of "where am I, what is
inside this, what next": a back-link, a mesh-textured gradient `h1`, two icon-tiled cards (one on
`--gradient-brand` with `--shadow-glow`) and the domain disclosure. Six devices now, and page
rules are prefixed `.atl.atl-topic`. `topic-surface.test.ts` (42 tests) re-runs §12 rules 1-3
over the block and asserts the silent failures below.

1. **The spine continued** — the same transit line one level deeper:
   `CATALOG ── PLATFORM & OPS ── DOCKER ── ▪ LEG 02`. Below 640px the two `--far` waypoints drop
   and `DOCKER → LEG 02` remains, so the itinerary is always one tap away.
2. **`LEG nn OF nn`** in the eyebrow, from `getDomainSequence()` — the FLATTENED order, never
   `subtopic.position` (1-based within its group; it printed "01" seven times on system-design).
   `/domain`, `/topic` and `/study` therefore say the same number about the same subtopic.
3. **The position strip** — the domain's one-cell-per-leg meter with THIS leg current, the
   legend, and the legs either side **named** with their question counts.
4. **The two ports** — Study and Practice as hairline-topped blocks, the primary one marked by a
   2px channel rule. No card, no gradient, no glow, no icon tile.
5. **The section manifest** — every `## H2` on a rail, each a deep link into the read and each
   with its **real** question count from `@lib/manifest` (§4.2.1, §5). Both the manifest and the
   study TOC read `render(entry).headings`, so they cannot disagree, and stop text is printed
   **verbatim** because it is an MCQ anchor target (§4/§6).
6. **The route onward** — the next leg by name; on the last leg, the next domain, so the route
   never dead-ends. On a clarity-migrated topic it opens at the exact section that settles this
   leg's cliffhanger, using the authored `prompts.cliffhanger.payoffHref`.

**The honesty gate (§13.2 applied).** Same two stores and the same vocabulary as §13.3 —
COVERED / NO RECORD, never "read", never "not visited". The **covered** figure is an em dash
until a store is read (with JS off, forever) and the drill route ships `hidden`. **One state IS
server-rendered, deliberately: `is-here`.** It comes from the URL, not from a store, so a reader's
own position is correct with no JS at all; the hydration pass is told to skip that cell by
`data-tp-here`. Two degradations are specific to this page:

- **No per-stop read state.** The mock fills a manifest node once its section has been read.
  `ip:read:v1` is per-section and could answer that on a clarity topic — and would answer "not
  read" for every section of every un-instrumented topic however carefully it was read. A map
  that lies is worse than a map with one fewer layer, so the nodes are uniform and the only
  column a stop carries is one that is real. Asserted: no `.tp-stop.is-*` rule exists.
- **No lead paragraph.** The mock opens with a sentence of the topic's own prose. No
  per-subtopic summary exists in `catalog.json` or in the collection frontmatter, and lifting
  the first paragraph out of `concepts.md` would put unrendered markdown on the page.

**Three failure modes worth naming.**

1. **The 360px spine.** A waypoint is `white-space: nowrap`, and the longest full domain title is
   55 characters (~385px into a 328px content box). Two independent guards, both asserted: the
   spine takes the SHORT title (`@lib/domain-title`, capping at 36) with the full one as `title`,
   and the domain waypoint is allowed to wrap below 640px. The count column is likewise **not**
   hidden below 480px as the mock had it — `display: none` would take it out of the
   accessibility tree, and it is what the list is for; the column gap shrinks instead.
2. **Adjacent expressions eat their space.** `{stops.length} {sectionWord}` inside a conditional
   fragment rendered `15sections`, and `{n}{" "}{word}` rendered `3  questions`. Anything of the
   form "number + word" is built as one string in the frontmatter (`stopPhrase`,
   `endOfDomainLabel`) rather than two template expressions.
3. **One read per store.** The meter needs the whole domain's coverage; per cell that would be up
   to 94 reads and 94 parses of the entire answer map. One `readAnswers()`, one
   `readStore(READ_KEY)`, one loop — asserted by count.

**The three routes here** — read this leg · practise it · drill what you missed on it — are **plain
anchors and nothing more**. GRAFT 3's `R`/`P`/`D` accelerators were withdrawn (§13.1: WCAG 2.1.4),
so this page binds **no `keydown` at all** and prints no keycap; `topic-surface.test.ts` §6 asserts
the anchors survive as links and that nothing keyed is layered back over them. Astro **inlines** an
import-free script into the HTML, so this page's position hydrator is a CSP hash rather than a
bundle — verified present in the generated CSP (then `dist/_headers`; now `dist/vercel.json`).

**One departure from the mock beyond the degradations.** `.tp-route__go` is `--atl-ink`, not the
channel. It would be legal here (its ground is plane-0, and rule 9 permits channel-as-text
there), but rule 9's audit names its two sites and a page may not add a third quietly. The
channel stays a graphic on this surface: the eyebrow tick, the primary port's 2px rule, and the
current meter cell.

### 13.5 `/study/<domain>/<slug>` — the read

> **SUPERSEDED by §15.10 (Phase 1, Task 1.3).** Everything in this subsection describes the
> atlas read that shipped before the Command rebuild: the 46px locator, the route line, the
> right-pinned spine and its observer, the folios, the rail-margin fix, `.atl.study-page`,
> `--st-header-h` and `StudyRoute.astro` are all deleted. What carried over, and where it now
> lives: the reading contract (leading 1.68, the 1.35em gap, the right-only bleed, now capped by
> the column), the seam and its single `st-route-next`, the outro and the pager (§15.10); and
> the §13.2 honesty rule, restated as spec §5's status vocabulary.

The forty-minute page. Its one unanswerable question was "where am I, and what do I do next", and
four devices answer it — **every one of them outside the reading measure**, which is the whole
reason atlas does not become chrome crowding the prose. Page rules are prefixed
`.atl.study-page`; `study-surface.test.ts` (34 tests) re-runs §12 rules 1-3 over the block and
asserts the silent failures below.

1. **The locator** — a 46px sticky bar whose readout (`§ 05 · <section> · ▪▪▪▫▫ · 5/13`) IS the
   `<summary>` of a `<details>`, so tapping the bar opens the route drawer. The drawer **overlays**
   (`.atl-drawer`, absolute off the bar), so it never reflows a word. It sticks at
   `--st-header-h: var(--hdr-h)`, at `z-index: 30`, below the header's 40. The header publishes
   its own height as `--hdr-h: 3.5rem` (56px) in BaseLayout, beside the header it measures
   (§7). It is one border-box row at every width, hairline included, so the locator sits flush
   under that hairline and the study page keeps **no number of its own**. Before the Command
   shell this was a literal `68px`: a 69px header (`4.3125rem`, a 44px row inside `py-3` plus a
   1px border) minus a 1px tuck. Both marketing pages' sticky track heads consume
   `var(--hdr-h, 3.5rem)` the same way instead of keeping copies of the number: two copies is how
   `/catalog`'s track head came to sit 16px short of a wrapped header and clip 8px of its own
   heading's ink. `contract.test.ts` checks that this paragraph quotes the exact `--st-header-h`
   and `--hdr-h` values the code declares. **46px is the
   permanent cost and the only one**; the mock's theme toggle is not duplicated here because
   BaseLayout's header already owns one.
2. **The route line** — the transit spine one level deeper than `/topic`:
   `CATALOG ── PLATFORM & OPS ── DOCKER ── LEG 02 ── ▪ STUDY`. Same waypoint primitives, same
   `--far` drop below 640px, same SHORT domain title (`@lib/domain-title`) plus the wrap
   allowance, so a 55-character title cannot overflow 360px.
3. **The spine** — the shipped TOC hooks (`.toc-aside .toc-panel .toc-label .toc-rail
   .toc-progress .toc-list .toc-link`) restyled as a route diagram: a node per stop, a mono `§NN`
   matching the folio in the prose, and a legend. It **stays pinned flush to the viewport's right
   edge** (§13.2). `.toc-panel` sticks below both bars, computed from `--st-header-h` +
   `--atl-locator-h` rather than a second magic number.
4. **`§ NN` folios** above every H2, from `counter(atl-sec, decimal-leading-zero)` — **pure CSS,
   no pipeline change**, so the markdown is untouched and heading TEXT (an MCQ anchor target, §6)
   is never edited. The folio and the spine's numerals count the same H2s in document order, so
   they cannot disagree. Its 3px channel tick hangs into `<main>`'s own 1rem gutter, costing the
   measure nothing.

Then **the seam**: the cliffhanger read as a territory boundary — travelled line → `unanswered`
gap → the next node — with the authored hook, the teasers numbered `Q1…` **by a CSS counter** (so
`Cliffhanger.astro`'s markup is untouched), and a named route onward. That card is a deliberate
re-decision of the component's "no next-topic link" note: it names the next leg **and the exact
section that settles the loop**, which the pager cannot say. The section name is real authored
text — the next topic's own heading, found by `payoff.anchor` in that entry's `headings` — and
`payoff.claim` is still never rendered. The extra `render()` runs only on the ~17 topics whose
cliffhanger points at the genuine next leg.

**The reading contract came through intact**, and that is asserted here as well as in the two
frozen files. *(Superseded in part by the Phase 1 prose re-baseline, §8: the page's 79ch
override below is removed, and the measure is global.css's measured 66ch at every width.)*
One value moved by explicit decision and one only: `--measure: 79ch` at ≥1024px,
capped so the line stops growing with the monitor (was 104ch — see the GRAFT 1 section above for
the measurements). Everything else is unchanged: 68ch/80ch stay global.css's and are not
re-declared,
`.study-prose` leading 1.68, the 1.35em block gap, the right-only bleed cap, and the
`margin-right: calc(1rem - (100vw - 100%) / 2)` pin. The grid gutter stays **4.5rem** rather than
the mock's `var(--prose-bleed)`: tying it to the bleed makes a bled table end *exactly* on the
spine's left edge, and "exactly touching" is not a margin of safety on a 1px rail.

**The pin under the icon rail (Command shell, Phase 0).** That formula assumes the page block is
centred on the viewport. At ≥1024px the fixed rail takes the left `--rail-w` (56px) and
`<main>` centres in what is left, so the pin overshot the right edge by
`rail / 2 − 1rem` = 12px, plus half of any classic scrollbar. Measured: the TOC ended 20px past
the client width at both 1024px and 1440px. The fix leaves the formula untouched. At ≥1024px the
study page block, `.atl.study-page`, gets `margin-right: var(--rail-w)`. One rail width of right
margin puts the block's content box back on the viewport's axis, which is what the formula
needs, so the right-pinned TOC lands inside the viewport again. The cost: on desktop the hero
and the locator end one rail width earlier. Phase 1 replaces this layout (§13.2's dated note,
§15).

**Prose heading SIZES are unchanged** (`--step-2` / `--step-1`), deliberately against the mock.
`--atl-t-ph2` (24 → 28px) and `--atl-t-ph3` (19 → 21px) were chosen for a ~17px body; GRAFT 1
raised the body to 19.8px at desktop, where those steps would leave an H3 6% larger than the
paragraph it heads. The shipped steps keep 1.8× / 1.2× over the raised body. `--atl-t-ph3` earns
its keep on `h4`, which shipped at the same `--step-1` as `h3`.

**The honesty gate (§13.2 applied).** Nothing on this page claims a section was READ. The spine's
and the locator's marks are **scroll position** — the legend says **PASSED / HERE / AHEAD** — and
the words are position words for a reason: `ip:read:v1` is written only on topics carrying
think-prompt rows, so it cannot tell "not read" from "not instrumented". Two further degradations:

- **No drill route.** A "review N missed" figure needs `missedCount()` from `@lib/progress`, and
  `reading.test.ts` asserts that **this page never imports the retrieval module**, so reading
  coverage can never reach the mastery/SRS/streak numbers a learner trusts. That bright line
  outranks the convenience; the drill route stays on `/domain` and `/topic`, which already read
  that store, and reaching into `ip:answers:v1` by hand here would honour the letter of the test
  and break its point. (This outlived GRAFT 3, which is why it is still stated here: it was also
  the reason that surface's withdrawn `D` accelerator never existed on `/study`.)
- **The mock's "3 of 16 legs read" hero figure is dropped**, for the same reason /domain and
  /topic degrade theirs: with no JS it is unknowable, and domain-level coverage is what those two
  surfaces are for.

**Five failure modes worth naming.**

1. **The stray `*/`.** A comment appended after a comment's own terminator left `… writes by
   hand. */` as bare text before the bleed-cap selector, and CSS then folded the junk into the
   selector and **dropped the whole rule** — no error, no build warning, just a table that stops
   bleeding at 1024px. Caught by the surface test's exact-selector lookup, which is why that test
   looks up rules by selector rather than grepping for a substring.
2. **Specificity by source order.** The drawer's panel carries `.toc-panel`, whose spine rule
   makes it `position: sticky` with a viewport-height cap. At equal (0,3,0) the winner was
   whichever rule sat lower in the file. Every drawer override now names `.atl-drawer` and wins at
   (0,4,0) wherever it sits.
3. **`a:not(.heading-anchor)`.** `rehype-autolink-headings` runs with `behavior: "wrap"`, so every
   heading IS an `<a>`; a bare `.prose a { color: … }` at (0,3,0) beats global.css's
   `.prose .heading-anchor { color: inherit }` and paints all thirteen headings in the channel.
4. **`.study-outro` was a live selector.** The reveal client's last-section fallback
   (`panel ?? page.querySelector(".study-outro")`) had to be renamed with the element. It is
   unreachable today (a topic with prompt rows always has the panel), which is exactly why a
   silent rename would have sat there until it wasn't.
5. **The route drawer must be server-rendered.** The mock clones the spine's `<ul>` with a
   script, which leaves the phone's only route menu empty with JS off. Both lists come from
   `StudyRoute.astro` instead — one source of truth, no clone — and the shipped observer already
   de-duplicates `[data-toc-link]` by slug, so rendering the list twice costs no second script.

**Two deviations from the mock in colour, both measured.** Callouts sit on the **page ground**
rather than the mock's plane-1 panel: the `[!INTERVIEW]` type is `--accent-violet`, and dark
`#8B5CF6` on plane-1 is **4.49:1** — an AA fail for a title — while on plane-0 all four callout
accents clear AA in both themes (worst case light `#9a6700` at 4.87:1), which is what lets the
title keep the type's own colour. And the active spine stop is **ink + weight**, not the mock's
channel numeral, because `.toc-link:hover` raises that row's ground to plane-1; the channel stays
the node, a graphic, which owes 3:1.

**One channel per page, and `--topic-accent` is now that channel.** Both custom properties are
set from the same `@lib/atlas` lookup, so the accent the frozen contract already threads through
this page (prompt rows, prose links, the spine's fill) and the accent atlas draws its marks with
cannot be two colours. This replaces the per-GROUP accent system-design study pages used to
carry — the deliberate trade of atlas's "one channel per page" thesis. Every channel-as-text site
on this surface is a plane-0 ground, and `study-surface.test.ts` lists them **by name** so a
fourth cannot appear quietly.

**GRAFT 2 lives here** (the only prose surface): `plugins/rehype-plates.mjs` wraps every
**root-level** code fence and table in `<figure class="atl-plate">` with a `Plate NN · <language>`
caption, numbered per document, `data-pagefind-ignore`d. It walks `tree.children` rather than
`visit()`ing, so a `pre` inside a callout is left alone; it skips mermaid twice over (a diagram is
still a `raw` node at that point, and the className is checked anyway) because `pre.mermaid` has
its own width rule that depends on staying a direct child. `figure` is in
`@lib/reading`'s `BLOCK_SELECTOR` for the same reason: one plate is one block, and without it
every code-heavy section would silently lose its coverage blocks on all 460 topics.

### 13.6 How all of this is enforced — the gate map, and what no gate covers

> **SUPERSEDED in part (Phase 2, Task 2.3).** The four commands still apply. The test table
> below is the atlas-era snapshot: `atlas-css.test.ts` is now the 21-test no-atlas-residue
> guard (§15.5), `atlas.test.ts` keeps only `atlasTrackPosition` and `atlasNextDomain` (10
> tests), and `contract.test.ts` no longer cross-checks the foundation's numbers
> (`--atl-locator-h`, the `--atl-t-ph*` steps, `--atl-node-ring`), which left with the code.

Four commands. Run all four before claiming a change to a learning surface is done; the first
three are cheap enough that there is no excuse, and the fourth is the only one that proves the
corpus still renders.

| Command | What it proves |
| --- | --- |
| `npm run check` | sync + `astro check` — types, `getStaticPaths` shapes, collection schema. |
| `npm test` | `vitest run` — the source-level invariants below. |
| `npm run check:marketing` | **two** gates in one line: `git diff --quiet HEAD -- src/styles/global.css` (global.css has not moved, working tree *and* index) and the banned-token grep over the two marketing pages. Must stay **exit 0**. |
| `npm run build` | 460 pages + Pagefind + the CSP header pass. The only gate that executes the markdown pipeline, so it is the only one that would notice a plate pass that throws. |

**Two test files are FROZEN: `study-css.test.ts` (24) and `theme-css.test.ts` (8) — 32
assertions.** Between them they gate global.css: locked/armed height parity (zero CLS), the
inverted no-JS contract and the `[data-pd="on"]` flag, the single 150ms fade, the seven approved
`.prose` typography changes — including `--measure` 68ch, `--measure-wide`, `--topic-accent` and
the `.prose > pre, .prose > table` bleed list **by exact string** — the tier marks, the fixed grid
backdrop, and `--color-primary-contrast`'s AA on its fills. Note what they do **not** cover, so
the halves are not confused (*Phase 1: those two files' measure and leading are now 66ch and
1.7, and the page's desktop 79ch is removed; §8*): the desktop `79ch`, the `1.68` leading, the `1.35em` block gap and
the TOC's flush-right pin live in the study page's own block and are gated by
`study-surface.test.ts` (plus, doc-side, by `contract.test.ts`). **Never weaken, edit or extend an existing
assertion in those two files.** If a change appears to require it, the change is wrong or the
constraint needs a fresh sign-off — stop and escalate rather than editing the test. **Adding** a
test is always the sanctioned move, which is why this refresh added **eleven** new test files
(the suite is 351 tests across 17 files today) and **zero** edits to those two — verified:
`git diff HEAD -- src/lib/study-css.test.ts src/lib/theme-css.test.ts src/styles/global.css` is
empty.

| Test file | Freezes |
| --- | --- |
| `study-css.test.ts` (24) · `theme-css.test.ts` (8) | **FROZEN.** The reading contract and the two themes. |
| `atlas-css.test.ts` (63) | The foundation: `.atl` inertness (properties only), the type ladder, computed contrast on all four planes in both themes, the channel-as-text audit list, `--atl-node-ring`'s 3:1, 44px targets, the 46px locator, and both halves of the GRAFT 2 bleed split. |
| `domain-surface.test.ts` (30) · `topic-surface.test.ts` (38) · `study-surface.test.ts` (31) | Per surface: §12 rules 1-3 over that page's style block, the honesty vocabulary, the `[hidden]` companion rules, the **withdrawn** GRAFT 3 accelerators staying withdrawn (§13.1), heading order and landmarks, 360px overflow. |
| `plates.test.ts` (19) | The GRAFT 2 transform in isolation: numbering, captions, mermaid skipped in **both** class spellings, nested fences and raw nodes. |
| `atlas.test.ts` (17) · `channels.test.ts` (7) · `domain-title.test.ts` (4) · `manifest.test.ts` (14) | The build-time libs behind the spine, the channel, the short title and the section counts. |
| `reading.test.ts` (33) · `progress.test.ts` (12) | The two stores — including the assertion that `/study` never imports the retrieval module, which is why it ships no drill route (§13.5). |
| `contract.test.ts` (24) | **This document against the code.** See below. |

**`contract.test.ts` exists because a unit test can be green about a feature that is not wired
up.** `plates.test.ts` exercises the plate transform directly; deleting the one line in
`astro.config.mjs` that registers `rehypePlates` would take 4,868 plates off the corpus and leave
every test passing. It closes four classes of drift: the **pipeline** (plates registered, and
still LAST), the **numbers this document quotes** (`--atl-locator-h`, `--st-header-h`, the
`--prose-body` clamp, the two prose type steps, `--atl-node-ring`'s two hexes, and the reading
contract's own figures — each must appear in both the doc and the source), the **GRAFT 3
withdrawal** (§13.1 must still record the WCAG 2.1.4 reasoning, and no page may have re-added a
`ROUTES` map, a document `keydown`, an `aria-keyshortcuts` or a printed `<kbd>`), and the
**guard itself** (`check:marketing`
still runs the `global.css` diff and still bans every token §12 says it bans). It also fails if a
new `src/lib` module or a new pipeline plugin lands undocumented.

**What no gate covers — every one of these is a measurement, not a promise.** There is no browser
in CI: the chars-per-line figures, the 1048px plate width, the 8px TOC clearance, the "0 of 212
boxes move" inertness proof, the 4,868-plate corpus count and every screenshot-level claim in §13
were measured in Chromium at a point in time and are frozen only as far as the doc↔source
cross-check above reaches. Contrast is computed from token **hex values**, not sampled pixels, so
it cannot see a wash an opacity introduces. No axe/Lighthouse run is wired in, so AA, focus order
and screen-reader output are argued from source and were hand-checked, not gated. Treat a change
that moves layout, opacity or a colour token as **unverified until re-measured in a browser**.

---

## 14. The depth layer (`src/styles/depth.css` + `src/scripts/depth.ts`) — 3D as the signature

**Decision (2026-09-19, product owner).** §12's zero-rotation thesis and the matching assertion in
`atlas-css.test.ts` are **withdrawn**. The site's 3D is now a feature learners are meant to notice
in the first second, not a defect to be grepped out. What survives from the old thesis is its
engineering: every rule below is compositor-only (`transform` / `opacity` / `box-shadow`), every
motion is gated behind `prefers-reduced-motion: no-preference` with a fully readable static resting
state declared OUTSIDE the gate, pointer tilt is additionally gated behind `(hover: hover) and
(pointer: fine)` so a touch device can never hold a stuck tilt, and prose paragraphs never
transform.

> **Reader settings amendment (2026-12-15, §16.4).** The motion gate has two keys now, OR-ed:
> every selector inside a `prefers-reduced-motion: no-preference` block in `depth.css` opens with
> `:where(:root:not([data-motion="reduced"]))` (`:where()`, so no rule's weight changed), and
> `depth.ts`'s tilt gate also requires `data-motion` not to be `reduced`. So the reader's **Reduce
> motion & 3D** setting drops every primitive to the same resting state the OS preference does. **A
> new gated rule must carry the same prefix.**

**One file, one script.** All 3D CSS lives in `depth.css` (imported once by `BaseLayout`); pages and
components only *apply* classes. `depth.ts` is the only 3D script: two `document`-level delegated
listeners (pointer tilt, flip toggles) plus `hydrateDepth()`, so nothing rebinds per element and
nothing leaks across a `ClientRouter` swap. Preact drives its own flips through `data-flipped`.

| Primitive | Effect | Where it lands |
| --- | --- | --- |
| `.d3-scene` | perspective container (one shared vanishing point) | the landing hero showcase, demo options, library grids and tool strip (§15.13); the `/catalog` track grids (§15.14); practice option lists |
| `.d3-tilt` | pointer-follow tilt + glare, `--d3-max-rot` / `--d3-lift` tunable | the landing domain panels, `a.lp-dom` (3°, 8px lift; the hero no longer tilts), and the `/catalog` panels, `DomainCard tilt` (2.5° on the wide panel) |
| `.d3-flip` / `__inner` / `__face` / `__front` / `__back` | two-face card, `[data-flipped="1"]` shows the back; faces share one grid cell so the height never changes; hidden face is `inert` + `aria-hidden`; under reduced motion an instant face swap (see below) | landing demo options, practice options, the `/topic` flashcards deck |
| `.d3-lift` | hover: `translateZ` + shadow step | the landing tool tiles, `.lp-tool` (was the "03" cells) |
| `.d3-stack` / `__card` | fanned card stack, children carry `--i`; slow orbit, paused on hover | the landing palette showcase (`--i: 0`) plus three plain sheets (was the five biggest domains) |
| `.d3-shelf` / `__row` | depth = progress via `--d3-depth` 0..1 | /domain topic rows: each group's `ol.dm-rows` is the shelf, each `li.dm-row` (SubtopicCard) a row (§15.11); `/progress` (v2): only the System Design tile matrix is a shelf (§15.15). Both set `--d3-depth` 1 / 0.7 / 0.4 / 0 by mastery |
| `.d3-enter` | one-shot `rotateX` entrance | available; results card uses its own keyframe |

Surface recipes (also in `depth.css`, so no page CSS gains an `animation:`): study plates and
callouts lift on hover inside a `.prose` scene (`.study-page .prose > figure.atl-plate`,
`.study-page .prose blockquote.callout`); the think-prompt body turns up from the table
(`d3-turn-up`) when a row opens; the onward card at the seam (`.study-page .sp-onward`) sits back
in Z and comes forward on hover; practice option backs are styled by `[data-verdict]`; the
landing demo's option backs by the card's `data-state` (`.landing-page .lp-optcard[data-state]`,
§15.13). `/progress` mastery cells no longer have a recipe of their own: they stand at a Z set
by the `.d3-shelf__row` primitive's `--d3-depth`, which the page writes from the mastery level
(§15.15; the old `[data-level]` page rules with their own `perspective()` / `translateZ` are
gone). Every learning-page recipe is keyed on a current page class (`.study-page`, or the
`.d3-shelf` primitives on `/domain`); none is keyed on `.atl`, which is deleted (§13), and none
on `.ins`, which is deleted (§12). `/topic` wears no 3D of its own (§15.12); its flashcards
deck is the `.d3-flip` primitive.

**The flip primitive's reduced-motion fix (Phase 3, Task 3.1).** Under reduced motion a flipped
`.d3-flip` painted **blank** on every surface: the back face's pre-turn (`rotateY(180deg)`, and
`rotateX` for `.d3-flip--x`) sat outside the motion gate while the inner card turns only inside
it, so the back faced away and `backface-visibility: hidden` hid it, and the front was already
`visibility: hidden`. Both pre-turns now live inside `@media (prefers-reduced-motion:
no-preference)`, so the resting state is a true instant face swap (`visibility` only) and the
animated turn is unchanged. `marketing-residue.test.ts` pins it: no rule outside the gate gives
`.d3-flip__back` a `transform`. Measured in Task 3.4 on `/practice/system-design/caching-and-cdn`
(Chromium, dev server, 1440px): with motion, an answered card's `.d3-flip__inner` passed through
intermediate angles (23°, 47°, 69° … 180°) during the turn, the back face carried its
`rotateY(180deg)`, and a hit test at the card's centre landed in the back face; under
`prefers-reduced-motion: reduce` neither the inner card nor the back face had any transform, the
back was `visibility: visible` and the front `hidden` on the first frame after the click, and on
a wrong answer both the chosen card and the correct one painted their backs (`Not this one`,
`Correct`). No console errors.

**Per-option rationales.** `questions.yaml` gained an optional `rationales:` list (parallel to
`options`, validated for length and blanks). `sync-content.mjs` strips it from the slim pool and
publishes it in `_explanations.json` under `<id>:r`; the practice island and the landing demo read
that key and fall back to the shared `explanation` when absent. Schema: `docs/content-schema.md`.

**What changed in the gates.** `check:marketing` still freezes `global.css` and still greps the two
marketing pages for transform tokens — as a *location* rule (§12 Guard), which
`marketing-residue.test.ts` also runs inside `npm test`, and `card-css.test.ts` extends to
`DomainCard.astro`. `atlas-css.test.ts` no
longer asserts the zero-3D thesis. Since Phase 2 (Task 2.3) it applies the same location rule to
the learning surfaces: no `rotate` / `perspective(` / `translateZ` / `matrix3d` / `preserve-3d` in
the style blocks of `/study`, `/topic`, `/domain`, `SubtopicCard`, `RoutePanel`, `OutlineRail` or
`SurfaceSwitch`, and every depth hook those pages wear has its `depth.css` recipe, keyed on
`.study-page` (or the `.d3-shelf` primitives).

---

## 15. The Command design system (Direction C) — shell, tokens, palette

**Decision (2026-12-15, the user).** The whole site moves to Direction C, "Command": a pro-tool
look in the style of Linear or Raycast, with dense chrome, roomy prose and a ⌘K palette at the
centre. It ships in four phases, and the site stays shippable after each one (spec D1, D2, D7).
**All four phases are implemented** (§15.5): Phase 0's shell, tokens, palette and depth
restyle, then every page on C. This section is the contract for all of it, and §12 and §13 are
kept as superseded history (§12's Guard paragraph is still live).

- Spec (decisions D1–D8, authoritative on intent):
  `docs/superpowers/specs/2026-12-15-web-redesign-command-design.md`.
- Plan (tasks, acceptance checks): `docs/superpowers/plans/2026-12-15-web-redesign-command.md`.
- Mock (the visual source of truth):
  `docs/superpowers/specs/assets/2026-12-15-mock-c-command.html`. It renders real content from
  a sibling script, so serve that folder statically to view it (see the folder's `README.md`).
- Where the code and the spec disagree, **the code is authoritative**, and this document records
  the code. Three known differences: `--hdr-h` is one 56px value at every width (spec §3 said
  52px at ≥1024px, §7); light `--color-primary-contrast` is white, with `--color-on-grad` added
  for gradient fills (§8); and `stores.ts` keeps topic payloads under `d` and the flash map under
  `q` (§5).
- **Amended by the reader settings (2026-12-15, §16).** The header's light/dark toggle is now the
  Aa Reader button, Red Hat replaced Inter and JetBrains Mono as the default faces, two more
  themes and five more accents exist, and the prose size, leading and measure follow the reader.
  The subsections below are edited in place where they described the old behaviour, with the
  superseded wording kept in italics.

### 15.1 Shell anatomy

Every page gets the shell from `BaseLayout` (§7). Nothing in it is page-specific.

| Part | Where | Width rule | Notes |
| --- | --- | --- | --- |
| Glass header `header.app-hdr` | BaseLayout | every width; one row, `--hdr-h: 3.5rem` | menu (<1024) · brand · breadcrumb (≥1024) · ⌘K trigger · `header-actions` slot · progress pill · Aa Reader button (§16.6; *was the theme toggle*) · 2px `.hdr-progress` line |
| Icon rail `nav.app-rail` | `AppRail.astro` `variant="rail"` | ≥1024px, fixed left, `--rail-w` | Home, Catalog, Progress; Study and Practice with `topic`; Search; Tools. `body` gets `padding-left: var(--rail-w)` |
| Drawer `dialog#app-drawer` | BaseLayout + `AppRail` `variant="drawer"` | <1024px | the same items with labels; native modal dialog |
| Palette host `#palette-host` | BaseLayout, `transition:persist` | — | `CommandPalette.tsx` mounts here on first open |
| Icon sprite `svg.si-sprite` | `ShellIcons.astro`, first child of `<body>` | — | `<svg class="si"><use href="#si-…"/></svg>`. Ids: `si-menu si-x si-search si-home si-grid si-chart si-book si-target si-cards si-timer si-calc si-flame si-trend si-type` (`si-type` is the rail's Reader settings item; *`si-sun` / `si-moon` were the theme toggle's and were deleted with it*) |

Breakpoints the shell uses: **400px** (the wordmark is visually hidden below it), **768px** (the
search trigger becomes input-styled and the pill gets a border), **1024px** (rail, breadcrumb and
36px icon buttons above it; menu button and drawer below it) and **1280px** (the pill shows its
"Progress" label). Below 1024px every icon button is a 44px target. Two shell atoms are global:
`.si` (a 1.125rem `currentColor` stroke icon) and `.kc`, the keycap. `.kc` is a styled
**`<span>`, not `<kbd>`**, always `aria-hidden`, and it reads `⌘K` on Apple platforms and
`Ctrl K` elsewhere. **No horizontal overflow at 320–1440px** is a standing requirement.
`header-css.test.ts` gates the height half of it. The rest was measured in Chromium (that file's
header comment records the widths and pages) and is unverified after any change until it is
measured again.

**Phase 1 study grid (built, Task 1.3; §15.10).** At ≥1280px: rail | route (`--route-w`, 288px) |
article (the measure) | outline (`--outline-w`, 252px). From 1024px to 1279px the outline becomes
a button-opened sheet. Below 1024px the route opens as a left sheet from the page's "Sections"
button and the outline as a bottom sheet. The `header-actions` slot takes the study/practice
switch, and `--hdr-progress` shows reading progress on `/study` and session progress on
`/practice`.

### 15.2 The token system

The full value tables are in §8. The system in one paragraph: **layered zinc**, darkest at the
canvas (`--color-bg` < `--color-bg-2` < `--color-surface` < `--color-surface-2`), never a flat
black void. Panels get a 1px hairline (`--color-border`, or `--color-border-2` where an edge must
read) plus an inset top-edge `--color-sheen`. The header and the palette are `--color-glass`
under a backdrop blur. A soft `--color-glow` radial sits behind the top of the page. There is
**one orange** (`--color-primary`, always the colour of orange text) with an amber partner
(`--color-accent`). Gradient fills use `--grad-primary`, and labels follow the two-token rule:
`--color-primary-contrast` on solid fills, `--color-on-grad` on gradient fills (§8 says why).
`--color-text-faint` is for micro labels on the canvas only. Radii are 8 / 10 / 14 / 18px, and
`--shadow-lg` is for floating panels. **The type faces are the reader's font pack** (§16.3): four
role variables, `--font-ui` (chrome), `--font-body` (prose), `--font-head` (headings) and
`--font-mono` (numbers, keycaps and micro labels). The default pack is **Red Hat** (Text for UI and
prose, Display for headings, Mono for mono). *(Superseded 2026-12-15: "the type faces are
unchanged: Inter for UI and prose, JetBrains Mono for numbers, keycaps and micro labels". Those two
are now the `inter` pack, and Inter or JetBrains Mono also fill roles in `inter-tuned`,
`editorial`, `literata`, `grotesk`, `fraunces` and `terminal`.)* "One orange" above now reads
"one accent at a time": orange is the default, and the reader can swap the nine accent tokens for
one of five other accents (§16.5). **The depth layer (§14) keeps every
primitive and every placement (spec D5).** Phase 0 changed only its skin: `--d3-shadow-rest` /
`--d3-shadow-lift` lead with the inset sheen, `--d3-glare` is `--color-sheen`, and the practice
option backs take `--color-border-2` and `--radius-md`. Its location rule (3D transforms live in
`depth.css`) is unchanged.

### 15.3 The palette

**Lazy by construction.** `src/scripts/palette-loader.ts` is the only palette code in the initial
bundle. On the first open it `import()`s `src/components/CommandPalette.tsx` and calls
`mountPalette(host)`, which returns a `PaletteController` (`open({ query?, opener? })`,
`close()`, `toggle()`, `isOpen`). A pointer or focus on a trigger starts that import early. A
failed chunk fetch clears the cached promise, so the next open retries. The island is rendered
with Preact's `render()` into the persisted host, not hydrated as an Astro `client:*` island, so
it adds no JS to page load. It is the one Preact surface besides `PracticeSession.tsx`, and the
spec sanctions it (§3). The loader also registers the built-in actions before every open, closes
the palette on `astro:before-preparation`, and binds everything once per window
(`__ipPaletteLoader`).

**Four groups, in order:**

| Group | Source | Ranking / limit | Notes |
| --- | --- | --- | --- |
| **Actions** | `@lib/actions` registry (§5) | `rankItems`, 20 | Built-ins: Go to Catalog, Go to Progress, Practice this topic (enabled on `/study` and `/topic` pages). Flashcards, Interview timer and Back-of-envelope calculator are disabled placeholders ("Available on topic pages") until Phase 1 registers them. `tools.ts` adds the reader actions (§16.6). *(Superseded: the first built-in was Toggle theme, which clicked `#theme-toggle`; it went with the toggle, and "Theme: …" × 5 replace it.)* |
| **Go to** | `/palette-index.json` (`src/pages/palette-index.json.ts`, `prerender = true`) | `rankItems`, 8 (empty query) / 12 | Built from `@lib/catalog`: every authored domain (→ `/domain/<d>`, hint `N topics`), then every topic in group order (→ `/topic/<d>/<s>`, hint `<Domain> · <Group>`). Fetched on the first open and cached for the page's lifetime. A failure shows "Couldn’t load the topic list." and the next open retries. |
| **This page** | `main h2[id], main h3[id]` read from the DOM on open, skipping anything inside `[hidden]`, `[aria-hidden="true"]` or a `dialog` | `rankItems`, 10 / 12 | Hints `§NN` for an H2 and `NN.n` for an H3, numbered like the study badges. |
| **Full text** | Pagefind's JS API, `import("/pagefind/pagefind.js")` (path built at runtime, `@vite-ignore`) | Pagefind's own ranking, first 6 | Only at 2+ characters, through `debouncedSearch`. **Only on built sites:** the index exists only after `npm run build`'s `pagefind --site dist` step. In dev the loader rejects without a request, and any load failure shows "Full-text search runs on the built site." The index scope is unchanged (§11.8). |

**Interaction.** A native modal `<dialog class="pal" aria-label="Command menu">` holds an input
(`role="combobox"`, `aria-controls="pal-list"`, `aria-activedescendant`) over a grouped
`role="listbox"`. The input keeps focus the whole time. ↑ and ↓ move across groups and wrap,
Enter runs, Esc closes, and Tab is held on the input. Focus returns to the opener on close.
Every open remounts the body with a clean query, or with the query an `ip:action` pre-filled
(§7). Under reduced motion a heading jump is an instant scroll plus `replaceState`. Otherwise
results navigate through ClientRouter's `navigate()`. **Nothing is injected as HTML:** titles
render as JSX text through `highlightSegments`, and Pagefind's `excerpt` is parsed by an inert
`DOMParser` into text and `<mark>` runs. The styles (`PALETTE_CSS`) live in the component and
read only global tokens.

### 15.4 The keyboard rule

**Cmd/Ctrl+K is the only global key.** It toggles the palette, and it ignores Alt, Shift and
auto-repeat. **No single-character shortcut is bound anywhere at document level**, for the WCAG
2.1.4 reasons §13.1 records for GRAFT 3. The **`/` search shortcut is removed**, together with
the Pagefind modal it opened. That was BaseLayout's last bare-character shortcut. Other keys are
allowed only while a specific component is open or focused: the palette's arrows, Enter, Esc and
Tab; a `<dialog>`'s own Esc; and the pre-existing practice `1–N` keys, scoped to the quiz. The
triggers carry `aria-keyshortcuts="Meta+K Control+K"` and print the `.kc` span. The `<kbd>` hints
inside the open palette are `aria-hidden`.

The gate is `contract.test.ts`, "BaseLayout binds no single-character key (only Cmd/Ctrl+K)".
After comments are stripped, BaseLayout must not compare `.key` with `"/"` or with any other
single character, and every `keydown` handler in `shellKeySources` (BaseLayout,
`palette-loader.ts`, since Task 1.6 `tools.ts`, and since the reader settings `reader-panel.ts`)
must either require `metaKey || ctrlKey` or compare `.key` with `"Escape"` and nothing else (no
`switch (e.key)`, `e.code` or `keyCode`). Escape is not a character key, so it is outside 2.1.4;
`tools.ts` uses it to leave zen, and `reader-panel.ts` to close the Aa Reader panel (§16.6).
**A new shell script that binds `keydown` must be added to that test's `shellKeySources`.**

### 15.5 Phases, and what each one supersedes

| Phase | Scope | Supersedes when it lands |
| --- | --- | --- |
| **0** (implemented) | Tokens (D3 re-baseline), the shell (glass header, rail, drawer), the lazy ⌘K palette, the depth restyle | §7 (rewritten above); §8's token values (old values kept in §8's table); BaseLayout's Pagefind modal and its `/` shortcut; §13.5's header figures (now `--hdr-h`) |
| **1** (implemented) | `/study` and `/practice` on C; section quick checks; flashcards, timer, calculator; text size, zen, notes, saved; the prose re-baseline (18px body, a measured 75–80-character line). Wires up `stores.ts`, `boe.ts` and `quickcheck.ts` | §13.2's flush-right TOC and left-rail rejection (route left, outline right); §13.5's study layout (locator, spine, route drawer, folios), including the rail-margin fix above; §13.1 GRAFT 1's body and measure figures. Atlas CSS used only by study and practice is deleted |
| **2** (implemented) | `/domain` and `/topic` on C (§15.11, §15.12); then the atlas cleanup (Task 2.3) | §13.3 and §13.4; then **all of §13** (marked fully superseded). Deleted: `AtlasFoundation.astro` (the whole `.atl` class, every `--atl-*` token, §13 rules 7–10) and `@lib/atlas`'s channel helpers (`atlasChannel`, `atlasChannelStyle`, `atlasChannelLabel`, `ATLAS_CHANNEL_FALLBACK`) with their 7 tests; `atlas.ts` keeps `atlasTrackPosition` / `atlasNextDomain` (§5). `atlas-css.test.ts` (62 foundation tests) became the 21-test no-atlas-residue guard: no `.atl` class, `--atl-*` token or AtlasFoundation import in live `src/` or `plugins/`, `atl-` names allowlisted to the four plate classes, plus the cross-surface WCAG 2.1.4, §14 location, honesty, reading-token and plate-bleed checks. `contract.test.ts` dropped its three foundation-number checks and re-pointed the plate rule at the study page |
| **3** (implemented) | Landing, `/catalog` and `/progress` on C (§15.13, §15.14, §15.15); then the instrument cleanup (Task 3.4) | **All of §12** (marked fully superseded; its Guard paragraph stays live). Deleted: the `.ins` wrapper, every `.ins-*` class and every `--ins-*` token (the pages stopped using them in 3.1 and 3.2; 3.4 removed the last references), `@lib/channels`' per-track `token` field (Design's was `var(--ins-brand)`; nothing read it), depth.css's `.d3-tilt.card-interactive:hover, a.card.d3-tilt:hover` rule (it only kept the old `DomainCard`'s `.card` hover lift off its tilt) and `/progress`'s page-local raw-store parser (`storedTopics()`, replaced by `@lib/stores`' new `listTopics()`). `check:marketing` is unchanged: no path moved, and both halves stay (the `global.css` freeze, the location rule over `index.astro` and `catalog.astro`). The marketing tests became **`marketing-residue.test.ts`** (11 tests), the no-instrument-residue guard: no `--ins-*` token, `.ins` selector, `ins` / `ins-*` class or `ins-` name in live `src/` or `plugins/`, `@lib/channels` names no CSS value, plus the surviving invariants (the `check:marketing` grep run inside `npm test`, the landing's §14 placements, and the `.d3-flip` reduced-motion fix). Moved or converted: `card-css.test.ts`'s two per-file "reads no --ins-* token and wears no .ins class" tests (into the guard) and `channels.test.ts`' "uses only CSS custom-property tokens, never a hex literal" (now "carries no colour"). Re-baselined: one `progress-surface.test.ts` assertion (§15.15). §14's placement table records the Phase 3 placements and the flip fix |

**Through every phase:** §13.2's honesty rule (never display state the app cannot compute, an
em dash and never a fake 0), the WCAG 2.1.4 keyboard rule above, no serif *(amended by the
reader settings, §16.3: no serif by default. A reader may choose a pack with a serif face,
`editorial` for prose and headings, `literata` for prose or `fraunces` for headings; the default
is sans plus mono, and the UI face of every pack is sans or mono)*, §11's reveal-UI
behaviour, every §14 depth primitive (D5), and the performance architecture: slim pools, lazy
explanations, `PracticeSession` on `client:idle`, the pool preload, and on-demand tools. Each
phase updates this table and the sections it supersedes, runs `npm test`, `npm run check`,
`npm run check:marketing` and `npm run build`, re-measures in a browser at 390, 1024 and 1440px
in both themes, and names every deliberate test re-baseline in its commit message (spec §7, D8).
Nothing under `topics/` is touched, and `sync-content.mjs` output does not change.

### 15.6 Section quick check (Phase 1, Task 1.4)

A collapsed `Quick check · n questions` block at the end of every `## H2` section that has at least
one authored question (spec §4). Four pieces:

| Piece | File | Ships |
| --- | --- | --- |
| Build-time placeholder | `plugins/rehype-section-checks.mjs` (after `rehype-prompts`, just before `rehype-plates`, which stays last) | in the HTML |
| Loader | `src/scripts/quickcheck-loader.ts` (one `<script src>` on the study page) | initial bundle, vanilla |
| Styles | `src/styles/quickcheck.css` (imported **statically** by the loader) | linked in `<head>` by the build |
| Island | `src/components/QuickCheck.tsx` (`mountQuickCheck(panel, props)`) | `import()`ed on the first open |

**Placeholder (the shared contract).** `<div class="qc" data-qc-section="<h2-id>"
data-qc-count="<n>" data-pagefind-ignore>` holding `<button type="button" class="qc__open"
aria-expanded="false" aria-controls="qc-panel-<h2-id>">` (accessible name exactly `Quick check ·
<shown> question(s)`) and an empty `<div class="qc__panel" id="qc-panel-<h2-id>" hidden>`. `n`
counts `question-refs.json` refs (§4.2.1) per H2 with the `sectionOwners` rule (§5 `quickcheck.ts`;
`section-checks.test.ts` proves it equals `tallyStops`), keyed by the `<domain>/<slug>` of the
vfile path `src/content/concepts/<d>/<s>.md` (frontmatter `domain`/`slug` as the fallback). The
button names what the island serves, `min(n, QC_MAX = 3)`, while `data-qc-count` keeps the full
tally. **Position:** the end of the section, walking back over trailing `<hr>` and whitespace (the
rehype-prompts walk), so the order is content → think-prompt row (if any) → quick check → `<hr>` →
next H2; the last section's check closes the article. No heading id or other node changes (the
test diffs the output with and without the plugin). The collapsed block is a fixed 3rem row (no
CLS), hidden under `@media (scripting: none)`. In dev, Vite injects the stylesheet from the module
script, so the placeholder is unstyled until JS runs; built pages link it in the head.

**Page data.** BaseLayout owns `<main>`, so the study page's outermost wrapper (`div.study-page`)
carries `data-topic="<d>/<s>"`, `data-pool="/questions/<d>/<s>.slim.json"` and
`data-explanations="/questions/<d>/_explanations.json"`. Readers use
`document.querySelector("[data-pool]")`, never `main[data-pool]`.

**Runtime.** Nothing is fetched until a reader opens a check. The first open imports the island,
which loads the pool through `@lib/pool` (shared with flashcards), picks the section's questions
with `questionsForSection` over the article's root-level headings, orders them with
`seededShuffle(owned, hashSeed(sectionId))` and serves up to 3, one at a time. Options keep their
**authored** order, lettered A–E, because explanations cite options by authored letter (unlike
practice, nothing is shuffled). Single questions lock on the first tap; multi
questions are native checkboxes plus **Check answer**. Grading is PracticeSession's
`selectionCorrect` (all-or-nothing). Each locked answer is recorded at once with `recordAnswers`
(`ip:answers:v1`). The domain's `_explanations.json` is fetched on the **first answer**, not on
open. After the last answer (or at once, if the section already has a mark) the footer offers
**Needs review / Shaky / Interview ready**: `setConfidence(topicKey, sectionId, value)`, then
`document.dispatchEvent(new CustomEvent("ip:confidence", { detail: { topicKey, sectionId, value }
}))`. Pressing the pressed rating clears it (`value: null`). The loader paints the saved mark as a
`.qc__rating` chip on the collapsed row (and `data-qc-rating` on `.qc`) from the store, on every
`astro:page-load`, on `ip:confidence` and on a cross-tab `storage` event.

**Opening one from elsewhere** (the outline's drill card): scroll to the `.qc`, then click its
`.qc__open` if its `aria-expanded` is not `"true"` (a click toggles).

**Rules.** No key handler of any kind (native buttons and checkboxes only; §15.4). Open state lives
in a `WeakMap`, never read back from the DOM, and every mounted island is unmounted on
`astro:before-swap`; the loader binds once per window (`__ipQuickCheck`). Text renders as text,
never HTML, with stems and explanations passed through `reflowText` (`@lib/reflow`) as practice
does. The §13.5 bright line still holds for the page source (`contract.test.ts`: the study
page never imports `@lib/progress`); only the lazily imported island records answers, which spec
§4 asks for. Tests: `section-checks.test.ts` (placement, counts, `tallyStops` agreement, output
unchanged, the markup contract, topic keys, registration order) and `pool.test.ts`.

### 15.7 Tools (Phase 1, Task 1.6)

Spec §5's flashcards, interview timer and back-of-envelope calculator, plus the text-size and zen
prefs. All of it is reached from the ⌘K palette's Actions and, for the three tools, from the rail
and drawer Tools buttons (the `ip:action` event, §7).

| Piece | File | Ships |
| --- | --- | --- |
| Shell script | `src/scripts/tools.ts` (`<script src>` in BaseLayout's `<head>`) | initial bundle, vanilla |
| Pure helpers | `src/lib/tools.ts` (§5) | with whichever piece imports them |
| Timer pill + popover, tool-dialog skin, zen CSS | `BaseLayout.astro` | in the HTML and the global CSS |
| Flashcards island | `src/components/Flashcards.tsx` (`mountFlashcards(host)`) | `import()`ed on first use |
| Calculator island | `src/components/Calculator.tsx` (`mountCalculator(host)`) | `import()`ed on first use |

**Actions** (`registerAction`, re-registered on every `astro:page-load`, so the hints follow the
page; they replace Phase 0's placeholders in place, after palette-loader's built-ins):

| id | Title | Enabled | Runs |
| --- | --- | --- | --- |
| `flashcards` | Flashcards | only when `document.querySelector("[data-pool]")` has a `data-pool` (hint "Available on study pages" otherwise) | the deck modal |
| `timer` | Interview timer | always | focuses the header pill where it shows (≥1024px, not zen), else opens `#timer-dialog` |
| `calculator` | Back-of-envelope calculator | always | the calculator modal |
| `text-size-s` / `-m` / `-l` / `-xl` | Text size: Small / Medium / Large / Extra large | always | `writeReader({ size })` → `html[data-text-size]` → `--size-k`, the 16 / 18 / 20 / 22px equivalents scaled per pack (§16.4). *Superseded: three sizes, `writePrefs({ textSize })`, and 17 / 18 / 20px.* The three old ids are unchanged |
| `zen` | Zen mode / Exit zen mode | always | toggles `writePrefs({ zen })` → `html[data-zen="on"]` |

The reader actions (`reader-open`, `theme-*`, `width-*`) are registered here too, after `zen`;
§16.6 lists them.

**Prefs.** An inline head script applies `ip:prefs:v1.zen` before first paint; `tools.ts`
re-applies it on `astro:after-swap` (a ClientRouter swap replaces `<html>`'s attributes) and on a
cross-tab `storage` event, and re-applies the reader's attributes on a cross-tab `ip:reader:v1`
write. `data-text-size` is always set (`m` by default), but by the reader's pre-paint script, not
by this one (§16.2). *(Superseded: this script set `data-text-size` from `ip:prefs:v1.textSize`
until the reader settings.)* Zen hides the rail, every
`[data-zen-hide]` element (the timer pill; the study page's panels) and `#progress-link`, and sets
`--rail-w: 0px` so the body padding, the header's pull-back and any grid that reads the token
close up. **Esc leaves zen** when no `dialog[open]` exists (a dialog's own Esc wins), and the
fixed **Exit zen** button is the pointer and touch way out.

**Timer.** State is `ip:timer:v1` only; the remaining time is always `timerRemaining(state,
Date.now())`, so there is no drift, and it survives navigation and reload. The pill is
`transition:persist`ed, so a running clock never re-renders on navigation. It shows a preset
toggle (45m mock / 25m sprint, locked while a run is live: reset to change it), `mm:ss` in a
`role="timer"` span, Start/Pause/Resume/Restart and Reset. Below 1024px and in zen the same
controls live in `#timer-dialog` (44px targets). One timeout per displayed second, aligned to the
second boundary, runs only while a run is live. `#tools-live` (`aria-live="polite"`, outside
every hidden container) announces the 5:00 and 0:00 crossings (`timerAnnouncement`) and each
start, pause and reset. Visual state: `data-tone="live"` (orange), `"warn"` at or under 5:00
(`--color-warn`), `"done"` at 0 (`--color-incorrect`). Every `[data-timer-root]` (pill and
popover) is painted from the store by one function.

**Flashcards.** The deck is the page's slim pool (`data-pool`, through `@lib/pool`'s cache),
`buildDeck(pool, seed)` with a fresh seed per open. Front: the question; back: the correct
option(s) and the explanation, fetched from `data-explanations` (or the pool's sibling
`_explanations.json`) on the **first flip**; stems and explanations go through `reflowText`. The
card is a `.d3-flip` (a real turn, an instant swap under reduced motion); the hidden face gets the
`inert` **property** as a boolean (Preact sets the property, and `inert=""` is false). The card
is focusable (`role="group"`, `aria-roledescription="flashcard"`), and **Space or Enter flips
only while the card itself has focus**. Again / Got it unlock once the back has been shown and
call `recordFlash` (`ip:flash:v1` only, never `ip:answers`). A progress count and meter, a tally,
and a summary at the end (review the Again cards, or shuffle all). Focus goes to the card when
the deck is ready and after each grade.

**Calculator.** Six inputs (DAU M, requests per user per day, peak ×, payload KB, write %, QPS
per server) → `estimate()` on every keystroke, formatted by `formatCompact` / `formatAmount`,
each output with its formula. Presets fill all six (`aria-pressed` via `matchPreset`); the first,
"Social feed", is the worked example (200M DAU, 12 req, 3×, 8 KB, 10%, 1270 QPS → 83.3k peak QPS,
5.09 Gbps, 1,831 GB/day, 3,263 TB over 5 years, **66 servers**). The inputs persist for the
page's lifetime. A debounced polite summary announces peak QPS, Gbps and servers.

**Dialog rules.** All three are native modal `<dialog>`s (`showModal`: focus trap and inert
background from the platform) on BaseLayout's `.tool-*` skin. Esc (the dialog's `cancel`), the
close button and the backdrop close them, and focus returns to the opener (the focused element,
or the visible menu button when a drawer tap left nothing focused). `astro:before-preparation`
closes every one. Every target is at least 44px. Nothing binds a document-level key except the
zen Escape above, and every document listener is bound once per window (`__ipTools`).

### 15.8 Prose (Phase 1, Task 1.2)

The `.prose` rules and the reveal UI block in `global.css`, restyled to mock C. The re-baselined
numbers (18px, leading 1.7, the measured 66ch) and every re-baselined test are in §8. *Since the
reader settings, 18px and 1.7 are the `inter` pack's Medium size and Normal leading, and the
measure is a reader setting (77 characters by default); the live formulas are §16.4.*

- **Text size.** `--prose-body` is declared only in global.css, once, on `:root`: the active
  pack's M size times the step `data-text-size` picks, S / M / L / XL = the 16 / 18 / 20 / 22px
  equivalents scaled per pack (Red Hat's M is 18.5px, Lexend's 17px; §16.4 has the formula and the
  four `--size-k` steps). *(Superseded: `1.125rem` on `:root, html[data-text-size="m"]`,
  `1.0625rem` on `s`, `1.25rem` on `l`.)* `.prose`, `.pd-panel` and
  `.pd-cliff` read it, so the article and its end-of-topic blocks change size together. The
  reader's Text size control (the panel and the `text-size-*` actions) sets the attribute (§15.7,
  §16.6). A `--prose-body` declared on any wrapper would beat the
  inherited value and silently disable the control, so `atlas-css.test.ts` bans it (with the
  `--measure*` and `--prose-bleed` tokens) in every learning surface's CSS; it banned it on
  `.atl` until Phase 2 deleted the foundation.
- **Section badges.** `.prose` resets `prose-h2 prose-h3`; each H2 increments `prose-h2` and
  **sets** `prose-h3` back to 0; each H3 increments `prose-h3`. The H2 badge is
  `counter(prose-h2, decimal-leading-zero)` (`01`); the H3 badge is `01.1`. Both match the
  palette's "This page" hints. An H3 before the first H2 gets no badge (it owns no section, the
  `sectionOwners` rule). **`counter-set`, not a per-H2 `counter-reset`:** measured in Chromium
  159, a reset on each H2 did not restart the H3 count for the H3s after it (a fixture printed
  `2.3` for `2.1`). Heading ids and text are untouched. The chips are opaque (7% orange mixed into
  `--color-surface`), so `--color-primary` on them is 4.75:1 (light) and 5.04:1 (dark). H2 is
  22 → 26px / 650, H3 19 → 21px / 620, and the hover `#` hangs in the gutter left of the badge.
- **Code blocks.** A panel on `--color-bg-2` (both themes; Shiki's own `#24292e` ground is
  dropped), a hairline and an inset `--color-sheen`. `src/scripts/code-copy.ts` (included once,
  by the study page) prepends `<span class="code-bar">` **inside** each `.prose pre.astro-code`:
  the language from `data-language` (else a `language-*` class, else `text`) and a real
  `<button data-code-copy>` (name "Copy code"). Inside, because a wrapper would stop `.prose > pre`
  (the frozen bleed list) matching and would change reading.ts's root-level blocks, and a sibling
  would have to copy the `max()` width. Shiki emits `white-space: pre-wrap`, so the bar never
  scrolls sideways. Shiki's token rule is scoped to `.astro-code code span` so the bar keeps its
  own colours. Copy: `navigator.clipboard.writeText`, else a temporary textarea and
  `execCommand("copy")`, else the code is selected and the status says to press ⌘C / Ctrl+C.
  The copied text is the `<code>`'s `textContent` (never the bar). The button reads "Copied" for
  1.6s. One polite `role="status"` region, `#code-copy-status`, is created on the **first** copy,
  so a page nobody copies from keeps §11.7's single live region. Each pre is marked
  `data-code-bar` once enhanced; the click listener and the `astro:page-load` hook are bound once
  per window (`__ipCodeCopy`). No key is bound. The button is 44px on a coarse pointer. Without
  JS there is no bar and no dead button.
- **Tables.** The `<table>` is its own scroll box (`display: block; overflow: auto;
  max-height: min(36rem, 70vh)`), so a long table keeps its header row in view: `thead th` is
  `position: sticky; top: 0` on the opaque `--color-surface-2`, as a 12px mono uppercase label
  (`code` in a header keeps its case). `border-collapse: separate` (collapsed borders do not travel
  with a sticky cell). The frame is drawn on the cells, not the box, because the inner table
  shrinks to its content. Zebra rows stay, a row tints on hover where hover exists, and print
  drops the max-height. Measured at 390px: a 853px table scrolls inside its 576px box with the
  header fixed at its top.
- **Think-prompt rows (§11) as the glowing hint panel.** Every panel box property (padding,
  1px border, radius) sits on the shared `.prose .pd-row` rule; the states change only
  border-colour, background and shadow. With JS off every row ships open, so the resting rule *is*
  the open, glowing panel (an accent hairline, a top-left radial tint, a 4px halo and a soft
  drop glow, all from `--pd-accent: var(--topic-accent, var(--color-primary))`).
  `[data-pd="on"] … [data-pd-state="locked"]` is the quiet panel (hairline, surface, sheen):
  ~95% of a page's rows are locked. The line is the panel's label: 12px mono, uppercase,
  tracked. The armed label is the accent mixed 15% toward `--color-text`, which keeps it at
  5.51:1 (light) and 6.19:1 (dark) even on the tint's strongest corner. **Unchanged:** every
  selector, the 44px line, height parity (locked and armed lines both 44px, rows 50px, measured),
  grow-downward-only (row top shift 0 on open), the single 150ms fade (no transition added),
  and the no-JS contract.
- **Mermaid.** `pre.mermaid` is a dot-grid panel (`--color-text` dots at 7% on a 16px grid,
  over `--color-surface`, radius 14px), with the SVG centred. The corpus has no image figures.
  Plated code and tables (`figure.atl-plate`) get the code and table treatment.

**Until Task 1.3 rebuilds `/study`**, the study page's own `.atl.study-page …` prose rules still
win on specificity and mask part of this. Most visibly, the atlas section folio
(`counter-reset: atl-sec` on `.study-prose` and `counter-increment: atl-sec` on its H2s) replaces
both of `.prose`'s counter properties, so the live page shows atlas's `Section 01` on H2s and
`00.1` on H3s. Atlas also restyles `pre`, `th`/`td`, `.pd-line`, `.pd-row`'s top border,
callouts and `pre.mermaid`. Those rules go with 1.3. The re-baseline itself (the 18px body and
the 66ch measure) already applies on the live page, because the two atlas hooks that overrode it
are gone.

### 15.9 Practice (Phase 1, Task 1.5)

`/practice/<d>/<s>` and `/practice/<d>` on C. `PracticeSession.tsx` changed only markup, its
styles (`PS_CSS`, in the component, reading only global tokens) and three new optional props.
**Untouched** (a diff of the hook and helper region against the previous file is empty): scoring,
`selectionCorrect`, multi-select grading, sampling and option shuffling, SRS (`dueIds`), the
missed filter, streaks and milestones, `recordAnswers`, the slim-pool fetch and the lazy
`_explanations.json` fetch, the page preload, `client:idle`, and the scoped keys (`1`–`N`,
arrows, Enter, Space) on the quiz wrapper's `onKeyDown`. No new key is bound anywhere.

**Pages.** Both pass `crumbs` to BaseLayout (`Catalog / <Domain> / <Topic> / Practice`, or
`Catalog / <Domain> / Practice`). The subtopic page also passes `topic`, so the rail marks
Practice. Both put `SurfaceSwitch.astro` (Study | Practice links, `aria-current="page"` on the
current one) in the `header-actions` slot, and a `variant="page"` twin in the page header for
widths below 768px (spec §3). The header variant is icon-only from 768px to 1023px; measured, the
header row stays 56px with no horizontal overflow at 320, 360, 390, 768, 800, 1024, 1100, 1280
and 1440px. On the domain page, Study goes to `/domain/<d>`. Study (Task 1.3) can reuse
`SurfaceSwitch` with `current="study"`. Below the island the subtopic page keeps the prev/next
pager and the `DomainSidebar` disclosure. `DomainSidebar` now uses the one C accent; the
per-domain accent map and its blue count badge are gone.

**Props.** `sectionTitles?: Record<anchor, { n, title }>` (subtopic page): built at build time
from `render(entry).headings`, with `sectionOwners` mapping each H3 to its H2. `n` is the H2's
1-based heading index, the study badges' numbering. The map holds only the anchors that the
topic's refs cite (`topicRefCounts`). `topicTitles?: Record<topic_slug, title>` (domain page):
from the catalog. `backLabel?` (default `Back to topic`; the domain page passes `Back to domain`).

**The card.** It is centred in a 46rem column. Above it sit the back link and the segmented
session bar `ol.ps-segs`: one `li` per question, `data-s="ok|bad|cur"`, inside a
`role="progressbar"` with `aria-valuetext="Question n of N"`. A session with more than 60
questions (All missed / Due on a whole domain) collapses into one proportional ok / bad / rest
bar. The polite `role="status"` reads `n answered · c correct`. The meta row has
`Question n of N`, a difficulty badge (`data-d`: beginner `--color-correct`, intermediate
`--color-warn`, advanced `--color-incorrect`, expert `--color-primary`) and the source chip:
`From §nn · <section title>` from `sectionTitles`, `From <topic>` from `topicTitles`, and no chip
when the ref is unknown. Options are 58px rows with a `span.ps-key` keycap (aria-hidden, never
`<kbd>`). Their state is `data-state="picked|correct|wrong|dim"`. The mark column is always
reserved, so the two flip faces wrap text at the same width. The foot shows `Press 1–N …`
(`span.ps-kc` keycaps) and the question id (hidden below 720px). Three display-only stat tiles
(Accuracy, Correct, In a row) sit under the card.

**Answer, explanation, Next.** The §14 flips stay: the chosen option and every correct option
turn over to `.d3-flip__back`, re-skinned in `PS_CSS` (`--color-correct-soft` /
`--color-incorrect-soft` fills, a filled keycap, a check or x icon). Their 3D stays in
`depth.css`. The hidden face is `inert` as a real boolean (`inert={!flips}`). The old `inert=""`
was a falsy DOM property, so the face was never inert. The verdict and explanation slide in
(`translateY(-10px)` and opacity, 340ms, transform and opacity only), and Next is the gradient
button. **Focus moves to Next as soon as an answer locks.** A smooth `scrollIntoView({ block:
"nearest" })` follows after the slide (instant under reduced motion). This also fixes focus
being dropped to `<body>` when a multi question's Submit button unmounted. Under
`prefers-reduced-motion: reduce` there is no card entrance, no slide and no flip rotation (an
instant face swap), and no seg or header-line transition.

**The header line.** `--hdr-progress` on `<html>` is `answered / total` during a session, `1`
on the results screen, and removed (so 0, hidden) on the picker, on unmount and on
`astro:before-preparation`.

**Picker and results.** Difficulty pills have a tone dot and a mono count, and
`aria-pressed="true"` turns them orange. Session presets are cards in a two-column grid at 640px
and wider. **The Missed / Due counts are read after mount** (`pickerCounts`). Reading
localStorage during render made the hydrating client disagree with the server HTML, and Preact
does not patch attributes while it hydrates, so a preset the server rendered `disabled` stayed
disabled even with misses on record. The results card (`ps-results-in`, the §14 entrance
keyframe) shows a mono `score / total`, the pct, the trend, best and attempts, the session bar,
and Review missed (or Retry) next to the back link. The by-subtopic breakdown uses
`topicTitles` when present. The review list is `li.ps-rcard`. Milestone confetti uses C tokens.

**Display text.** Stems and explanations go through `reflowText`, and options through
`optionText` (§5 `reflow.ts`). `caching-and-cdn-052` and 25 other options are YAML mappings. Before
this change, an `Objects are not valid as a child` error took the quiz down whenever one was
drawn. The content should still be quoted at the source; this is flagged for the content effort.

### 15.10 Study page (Phase 1, Task 1.3)

`/study/<d>/<s>` on C. It replaces the atlas read (§13.5, now marked superseded). The page no
longer includes `AtlasFoundation.astro` or wears `.atl`, and `StudyRoute.astro` is deleted.
Every page rule names `.study-page`.

| Piece | File | Ships |
| --- | --- | --- |
| Page, grid, article header, the end of the read | `src/pages/study/[domain]/[slug].astro` | HTML + its `<style is:global>` |
| Route column / sheet | `src/components/RoutePanel.astro` | HTML + its own style block |
| Outline + notes column / sheet | `src/components/OutlineRail.astro` | HTML + its own style block |
| Behaviour | `src/scripts/study-shell.ts` (one `<script src>` on the page) | initial bundle, vanilla |

**Layout.** `BaseLayout layout="app"` with `crumbs` (Catalog / Domain / Topic), `topic` (the rail
marks Study) and `SurfaceSwitch current="study"` in `header-actions`, plus its `variant="page"`
twin in the article header below 768px. The grid, in DOM order route | article | outline:

| Width | Grid | Route | Outline |
| --- | --- | --- | --- |
| ≥1280px | `var(--route-w) minmax(0, 1fr) var(--outline-w)` | sticky column, `top: var(--hdr-h)`, `height: calc(100dvh - var(--hdr-h))`, its own scroll | sticky column, the same |
| 1024–1279px | `var(--route-w) minmax(0, 1fr)` | sticky column | right sheet from the dock's **Outline** button |
| <1024px | one column | left sheet from the dock's **Sections** button | bottom sheet from **Outline** |
| zen | one column | hidden (`data-zen-hide`) | hidden (`data-zen-hide`) |

The dock (`.sp-dock`, the two buttons) is sticky to the bottom of the article column, so it
never covers the footer, and is hidden at ≥1280px, in zen and under `scripting: none`. With
scripting off below 1024px the route renders inline above the article. The sheets are two empty
native modal `<dialog data-sp-sheet="route|outline">` elements inside `.study-page`.
`study-shell.ts` **moves** the panel's inner node (`[data-sp-route-in]`, `[data-sp-outline-in]`)
into the dialog on open and back on `close`, so every row, input and textarea exists once. Esc,
the backdrop and the close button close a sheet. A heading link inside a sheet closes it first,
then sets `location.hash`. A sheet closes when the viewport grows past its breakpoint and on
`astro:before-preparation`. A route-panel skip link ("Skip to the article") jumps over the rows.

**The article column** is `.sp-main` (`container-type: inline-size`). Its `.sp-doc` is centred,
`max-width: calc(var(--measure) + 3rem)`, with `font-size: var(--prose-body)`, so its `ch` is
the prose's own. The header, the article and the end blocks share one left edge, and the
text-size control moves all of them. **Measured at 1440px** on the scalability topic, with
§8's method (every visible `.prose p`, a `Range` per character, lines grouped by vertical centre,
the ragged last lines included): the prose is still 749px, and the median line is still
**77** characters over 1,236 lines (p90 87). Dropping each paragraph's last line gives 83. At
1024px the column is 680px and the prose 632px. *(Those figures were measured on Inter at the old
66ch. Since the reader settings the measure is `--reader-cpl` characters of the active pack,
77 by default, and Phase 1 re-measured every pack's `cw` to land within ±2 characters of the
target; §16.4.)* **The reading rhythm**: at ≥1024px `.study-prose` leading 1.68 and a 1.35em block
gap, **now following the reader** (§16.4): the leading is `line-height: calc(var(--pack-lh) +
var(--lh-offset) - 0.02)`, 0.02 under `.prose`'s own, which gives the shipped 1.68 on the `:root`
fallbacks (Inter's 1.7) and 1.63 for Red Hat; the gap is `margin-top: calc(1.35em *
var(--gap-k))`, 1.35em, or ×0.75 under Compact. The gap rule is
`:where(.study-page) .study-prose > * + *`, because the atlas rule's (0,3,0) weight had pulled
every H2's 2.75em opening down to 1.35em. **The right-only bleed** stays (global.css's
`--measure-wide` floor and 4rem `--prose-bleed`). With no right-pinned TOC to stop it, the cap is
`max-width: min(calc(100% + var(--prose-bleed)), calc(50% + 50cqi - 1rem))`: the bleed, or 1rem
short of the column edge, whichever comes first. Bare `pre`/`table`, `figure.atl-plate` (GRAFT 2,
its own rule, `.study-page .study-prose > figure.atl-plate`, restated from the foundation) and a
bare `pre.mermaid` all use it. Measured: at
1440px a table ends at 1172px against the column's 1188px, and at 1024px at 1008 against 1024.
The plate figure takes the code panel's radius and carries the mono `Plate 01` caption.
depth.css's study recipes follow the page out of `.atl`: `.study-page .prose >
figure.atl-plate`, `.study-page .prose blockquote.callout` and `.study-page .sp-onward`, and
the dead `.toc-aside` rule is gone.

**Article header.** Chips: `Section nn / N` (live), `~N min read` (`readingMinutes`),
`N questions`, and `n/R ready`. Then the H1, the domain and `Topic nn of NN`, the gradient
**Practice this topic** (`#st-route-practice`, `--grad-primary` + `--color-on-grad`), and
`Jump anywhere` with a `.kc` span (`data-palette-open`; no `aria-keyshortcuts`; the keycap is
hidden below 768px).

**Route panel.** `ROUTE · N sections · Q Qs`, the readiness meter `n of R ready` (R = sections
that have a quick check, i.e. at least 1 question, so 100% is reachable; n = their `ready`
marks), a filter (matches the build-time `data-sp-match`, `"<nn> <title>"` lowercased), the
**All / Review / Saved** views (`aria-pressed` buttons; Review = sections rated `shaky` or
`review`), and one row per H2. A row is a link (glyph, mono number, 2-line title, count, ticks)
plus a separate star button (`aria-pressed`, `toggleSaved`). The count column uses /topic's gate,
`manifest.exact && manifest.counted === questionCount`. When the gate is shut, the column is
dropped (`rt-list--noq`), so a stale anchor can never print a false "0". The current row has
`aria-current="location"` and one tick per H3 of its section, `is-on` as you pass each one.
**Status glyphs (spec §5):** `Interview ready` / `Shaky` / `Needs review` from
`ip:confidence:v1`, `Read` from `ip:read:v1`, and otherwise `Not marked`. Before a store is
read, a row's status is empty (`data-status="unknown"`) and readiness is an em dash. A legend
names all five. Every attribute-hidden element has a `[hidden]` companion rule (§13.3 failure
mode 1).

**Outline rail.** **Outline | Notes** (`aria-pressed` buttons). Outline: the current section's
label, its H3s (server-rendered per section and shown by `data-sp-ol`, numbered `nn.k` like the
badges), a glowing marker on the H3 being read, the scroll bar with `% read · N min left`, the
**Section nn drill** card, and an always-present **Practice whole topic**. The drill card shows
`min(data-qc-count, 3)` questions (`QC_SERVED_MAX`, asserted equal to `QC_MAX`). It is hidden
when the section has no `.qc`. Its button scrolls to that `.qc` and clicks `.qc__open` if it is
not expanded (§15.6). Notes: `readNote` / `writeNote` debounced 500ms, flushed on
`astro:before-swap`, `pagehide` and a hidden tab, and refreshed by a cross-tab `storage` event
when not focused. **Copy** uses `navigator.clipboard`, and otherwise selects the text and says
how to copy. **Export .md** downloads `<slug>-notes.md` (`# <title> · notes`, then the text)
from a Blob URL, through a detached anchor whose click is kept from ClientRouter. Both buttons
are disabled while the note is empty. Announcements go to BaseLayout's `#tools-live`, so the
page keeps §11.7's single reveal live region.

**study-shell.ts.** Document and window listeners are bound once per window
(`__ipStudyShell`). Page state is rebuilt on every `astro:page-load` from `.study-page[data-topic]`,
its `data-sp-*` attributes (`data-sp-slug`, `data-sp-title`, `data-sp-minutes`, `data-sp-row`,
`data-sp-ol`, `data-sp-ol-n`, `data-sp-ol-title`, `data-sp-h3`, `data-sp-rateable`) and the
stores. It is never read back from rendered text. The scroll-spy is rAF-throttled on `scroll`.
The current H2 is the last one whose top is within `header + 96px`, or the last one at the
page bottom, and the current H3 is found the same way. It reads rects and needs no observer.
`--hdr-progress` (unitless 0–1) is set on `<html>` from the prose's scroll position and removed
on `astro:before-swap`. The route repaints on `ip:confidence` (the quick-check footer), on
`ip:read` (a new event the reading tracker now dispatches after `addSections(READ_KEY, …)`), on a
cross-tab `storage` event and on every section change. The route list keeps the current row in
its own scroll box and never scrolls the page. **No key is bound** (the sheets' Esc is the
dialog's). The only element it creates is the export anchor. It never imports `@lib/progress`.

**Kept as they were:** the reading tracker (`ip:read:v1`, its selectors, the `.study-page[data-pd-topic]`
hook and `.study-prose`, with the last section's tail now `.sp-outro`), the §11 reveal UI (the
inline `PD_FLAG_SCRIPT`, the rows, OpenQuestions, Cliffhanger, the payoff seam and its onward
card, the one live region), the `code-copy.ts` and `quickcheck-loader.ts` includes, the
`data-topic` / `data-pool` / `data-explanations` / `data-pd-topic` attributes on the outermost
wrapper, heading ids, `readingMinutes`, the practice links, and the prev/next pager with one
`st-route-next`. **Dropped on purpose:** `--topic-accent` (one orange, spec §2.3) and the atlas
`Section NN` folio counters (`counter-reset` / `counter-increment: atl-sec`, the H2 `::before`),
so global.css's `01` / `01.1` badges (§15.8) render unopposed. §15.8's closing note about the
masking atlas rules is therefore history. The `--atl-*` foundation itself stays for `/domain`
and `/topic` until Phase 2.

**Re-baselined tests (markup pins only):** `study-surface.test.ts` is rewritten around the C
markup, with its seven groups of invariants re-asserted. `atlas-css.test.ts` "the reading
contract is still intact": the flush-right pin assertion is now an absence check, plus the
column cap. `contract.test.ts` "the study page's header offset": the page declares no
`--st-header-h` and the two panels stick at `top: var(--hdr-h)`. Its "frozen reading contract's
figures" check drops the pin, and keeps 1.68 and 1.35em.

### 15.11 Domain page (Phase 2, Task 2.1)

`/domain/<d>` on C. It replaces the atlas itinerary (§13.3, now marked superseded). The page no
longer includes `AtlasFoundation.astro` or wears `.atl`, and it reads no `--atl-*` token. Every
page rule names `.domain-page`.

| Piece | File | Ships |
| --- | --- | --- |
| Page: grid, hero, index panel, group sections, practice block, onward card | `src/pages/domain/[domain].astro` | HTML + its `<style is:global>` + two small module scripts |
| One topic row | `src/components/SubtopicCard.astro` (the historical name is kept) | HTML + its own `<style is:global>`, no script |

`DomainSidebar.astro` is not used here (only `/practice/<d>/<s>` uses it).

**Layout.** `BaseLayout layout="app"`, `activeNav="catalog"` (the rail marks Catalog) and
`crumbs` (Catalog / Domain). SEO is unchanged (`title` = the domain title, `description` =
`domainBlurb`), and so is `getStaticPaths` (every authored domain). DOM order is hero, index
panel, body, so the H1 comes first in the reading order.

| Width | Grid | Index panel |
| --- | --- | --- |
| ≥1024px | `var(--route-w) minmax(0, 1fr)`, rows `auto 1fr` | column 1 across both rows: sticky, `top: var(--hdr-h)`, `height: calc(100dvh - var(--hdr-h))`, `--color-bg-2`, its own scroll for the group list. The hero is row 1 and the body row 2 of column 2, both centred at `max-width: 60rem` |
| <1024px | one column | inline between the hero and the rows: the filter, then the groups as a horizontal chip row that scrolls itself. The title and blurb are hidden (the hero has them). A single-group domain shows no chip row |
| zen | one column | hidden (`data-zen-hide`) |

**Index panel.** `INDEX · 7 groups · 94 topics` (`16 topics` on a single-group domain), the domain
title and blurb (clamped to 4 lines), the live filter, and one row per catalog group: mono number,
label (`All topics` for a single unlabelled group), topic count, linking `#group-<key>` (or
`#dm-topics`). A "Skip to the topics" link heads the panel. **The filter keeps its contract:**
`#subtopic-filter`, title-only matching on the row's build-time `data-title`, the `hidden`
attribute on rows, the live `#filter-status` line (`N topics match` / `1 topic matches`, empty
when the field is empty) and `#no-results`. It also hides a group section with no match, shows
each group's match count in the panel (`data-total` restores it), and dims a group with none.
Under `scripting: none` the field is hidden, because it could filter nothing.

**Hero.** Chips: `<Track> · domain nn of NN` (`atlasTrackPosition`), `N topics`, `N questions`,
and `—/N mastered`. Then the H1, the blurb, and the gradient CTA `#dm-route-resume`
(`--grad-primary` + `--color-on-grad`) with a one-line reason under it. **The Continue rule:**
the first topic in learning order whose `computeMastery()` level is not `mastered`, labelled
**Continue**. With no record in this domain it is topic 01, labelled **Start** (this is also the
build-time markup, so it works with JS off). With every topic mastered it is topic 01, labelled
**Revisit**. It links to `/topic/<d>/<s>`. The target row gets `is-next` (an orange marker) and
an `Up next` (or `Start here`) tag; both are a suggestion from the rule, not stored state.

**Rows** (`SubtopicCard`), under `h2 Topics` and one `h3` per group (`nn  Label  N topics · Q
Qs`). A single-group domain has no group heading. **No per-group Practice link**, although §10's
route map lists one and the `_group-<key>` pools exist: `/practice/[domain]` statically preloads
the whole-domain `_all.slim.json` (5.3 MB on system-design) and its header still says "whole
domain", so a `?group=` visit downloads both pools and mislabels its scope. That needs a
practice-page change first (Phase 2 follow-up). A row is the topic
link (mono number from `getDomainSequence()`, title with `Topic n of N:` for screen readers, the
question count, the mastery glyph, the tag) and two icon links, Study (`si-book`) and Practice
(`si-target`), each with an `aria-label`. Below 640px the count drops under the title. Rows are
hairline-separated inside a surface panel per group with 4px of padding, so a shelf row's lean
never meets the border.

**The mastery glyph and the honesty gate** (§13.2, §15.5). Vocabulary, from `computeMastery()`:
`Mastered` (≥80% over 5+ seen), `Familiar` (50–79%), `Attempted` (<50%), and `No record` when
`ip:answers:v1` holds nothing for the topic. It is never "not started" or "not visited": an
empty map says nothing about another device. Each level is a different shape in the page's
sprite (`dm-g-mastered|familiar|attempted|none`), coloured on the glyph only (correct / primary /
warn / faint), and a legend names all four in words. **Before the store is read** (with JS off,
forever) a row's slot is `data-level="unknown"`: an em dash, no glyph, and an empty
screen-reader label. The mastered chip is an em dash and the drill route ships `hidden`.

**Onward.** A practice block: "Test yourself on the whole domain", the gradient
`#dm-route-practice` to `/practice/<d>`, and `#dm-route-drill` (`?review=1`, "Review N missed",
`hidden` until N > 0; N = answers whose latest outcome is wrong, i.e. `seen − correct` summed
from the same `computeMastery()` result). Then `h2 Onward` and `#dm-route-next`, the next domain
by name from `atlasNextDomain` ("Next in <Track>" or "New track · <Track>", `domain nn of NN`,
counts, blurb). All routes are plain anchors. **No key is bound** (§13.1, §15.4).

**Scripts.** The filter binds once per input (`dataset.bound`). The hydrator makes **one**
`computeMastery()` call per pass and one loop over `[data-dm-row]`. It writes `data-level`, the
glyph's `href`, the label, a `title` tooltip (`Familiar · 75% of 4 seen`) and `--d3-depth`, and
it retargets the CTA from the rows' build-time `data-topic-slug`, `data-dm-n` and
`data-dm-name`. It only ever **writes** `textContent`; nothing is read back from rendered text,
so a second pass paints the same page. It runs on `astro:page-load`, and once per window
(`__ipDomainPage`) it also repaints on a cross-tab `storage` event for `ip:answers:v1` and on a
bfcache `pageshow`. The page no longer reads `ip:read:v1`.

**Depth (spec D5).** The `.d3-shelf` placement stays: each group's `ol.dm-rows` is a
`.d3-shelf` and each row a `.d3-shelf__row`, with `--d3-depth` 1 / 0.7 / 0.4 / 0 for mastered /
familiar / attempted / no record. The page's CSS declares no animation and no 3D transform.

**Two overflow bugs, measured in Chromium and fixed (both asserted).** (1) The group chips'
`.sr-only` spans are absolutely positioned. With no positioned ancestor inside the chip row they
resolved against `.dm-panel__in`, escaped the row's scroll clip and widened `/domain/system-design`
to 1292px at 390. `.dm-groups` is `position: relative` now. (2) The CTA sat in an `auto` grid
track that grew to its nowrap min-content, which pushed `/domain/docker` to 441px at 390.
`.dm-actions` is `grid-template-columns: minmax(0, 1fr)`, so the title ellipsizes. Measured after
the fix: `scrollWidth === clientWidth` at 320, 390, 1024 and 1440px, in both themes, on
system-design (7 groups, 94 topics) and docker (1 group, 16 topics).

**Re-baselined tests.** `domain-surface.test.ts` is rewritten around the C markup, and each of
its eight groups of invariants is re-asserted, plus a ninth group for the C layout and the
Continue rule. Named re-baselines: rule 1's `.atl` prefix becomes `.domain-page`; the `--atl-*`
resolution check becomes "every `var()` resolves to a token in global.css, BaseLayout or the
page"; §13 rules 9 and 10 (channel-as-text, the 3:1 node ring) become "one orange, the CTA
label is `--color-on-grad`"; "the one `.atl-in`" becomes "no animation and no 3D transform";
the legend words `Covered / Last here / No record` become `Mastered / Familiar / Attempted /
No record`; the `data-dm-covered` / `data-dm-missed` em dashes become `data-dm-mastered`; the
meter's "Coverage not loaded." label becomes the row slot's `unknown` state; "Start at leg 01"
becomes `Start` at topic `01`; "one `readAnswers()` + one `readStore(READ_KEY)`" becomes "one
`computeMastery()`, no other store"; the leg-row and meter overflow pins become the row, CTA and
chip-row pins above; `String(leg)` / `Leg {leg} of {legTotal}` become `String(index)` /
`Topic {index} of {total}`. `atlas-css.test.ts` and `contract.test.ts` needed no assertion
change: their `/domain` and `SubtopicCard` checks are GRAFT 3 absence checks, which still pass.
The consumer list's comment records that both files left `.atl`.

### 15.12 Topic page (Phase 2, Task 2.2)

`/topic/<d>/<s>` on C. It replaces the atlas junction (§13.4, now marked superseded). The page no
longer includes `AtlasFoundation.astro` or wears `.atl`, and it reads no `--atl-*` token. Every
rule in its `<style is:global>` block names `.topic-page`, and it uses global tokens only (no
colour literal). One file: `src/pages/topic/[domain]/[slug].astro` (markup, styles and one
bundled hydration script). `SurfaceSwitch.astro` gained one change: `current` is optional, so a
page that is neither surface can render the switch with neither item marked (the study and
practice callers are unchanged).

**Shell.** `BaseLayout layout="app"` with `crumbs` (Catalog / Domain / Topic), `topic` (the rail
shows Study and Practice; Catalog stays the active item through `activeNav="catalog"`) and
`SurfaceSwitch variant="header"` without `current` in `header-actions`. There is no in-page
twin below 768px: the hero's own Study and Practice CTAs are that twin. The content sits in a
centred `.tp-wrap` (max 72rem). Below the hero it is one column, and at 1180px and wider it is
`minmax(0, 1fr) 21rem` (the manifest, then an aside with open questions and the route onward).

**The hooks.** The outermost wrapper, `div.topic-page`, carries `data-topic="<d>/<s>"`,
`data-pool="/questions/<d>/<s>.slim.json"` and `data-explanations="/questions/<d>/_explanations.json"`,
exactly as the study page does (§15.6), so `tools.ts` enables the `flashcards` action here.

**Hero.** Chips `N sections` (accent), `~N min read`, `N questions`; the H1; the domain link and
`Topic nn of NN` (from `getDomainSequence()`, the numbering /study prints); three CTAs, each at
least 44px: **Study the notes** (`#tp-route-read`, `--grad-primary` + `--color-on-grad`),
**Practice** (`#tp-route-practice`) and **Flashcards**, a `<button type="button"
data-tp-action="flashcards" aria-haspopup="dialog">`. Its click (one delegated document
listener) dispatches `ip:action` with `{ id: "flashcards" }`; the registry runs the deck, and
focus returns to the button on close. It is `data-tp-action`, not `data-action`, because
BaseLayout's rail delegate owns `data-action`. It is only rendered when the topic has questions,
and it is hidden under `@media (scripting: none)`. A one-line note says what Practice draws and
what Flashcards uses. Under it, **Review N missed on this topic** (`#tp-route-drill`, to
`/practice/<d>/<s>?review=1`) ships `hidden` and is shown only when `missedCount({ domain,
topic_slug })` is above 0. `.tp-drill` sets `display`, so `.tp-drill[hidden]` is its companion.

**The section manifest.** A panel: the `SECTIONS` label, `N sections · Q Qs`, the readiness meter
`n of R ready` (R = sections with at least one question, so their quick check exists; n = their
`ready` marks), then one row per H2. A row is one link to `/study/<d>/<s>#<anchor>`: status
glyph, mono number, the heading text verbatim, the count, a chevron. The count column uses the
same gate as /study's route panel, `exact && counted === questionCount`; with the gate shut the
column is dropped (`tp-rows--noq`), never printed as 0. **Status (spec §5):** `Interview ready` /
`Shaky` / `Needs review` from `ip:confidence:v1`, `Read` from `ip:read:v1`, otherwise
`Not marked`. Rows ship `data-status="unknown"` with an empty status span and **no visible
glyph**, and the readiness figures ship as em dashes, so with JS off the page claims nothing. A
legend names the five words; it and the meter are hidden under `scripting: none`. The glyphs are
the page's own `tp-g-*` symbols (the same drawings as the study page's `sp-g-*`).

**Open questions** (only on a topic with a `prompts` sidecar). How many think-prompts the topic
holds and across how many sections, then one link per section that holds any (number, heading,
the prompt **kinds**, e.g. `Predict the failure · Refute`), attributed with `sectionOwners`.
The prompt **text** is deliberately not printed: the study page's reveal UI (§11) unlocks each
prompt once its section has been read, and listing them here would bypass that. When the sidecar
has `resolves`, a line names the previous topic whose open question this one settles and links
to that section.

**The route onward.** One card, `#tp-route-next`: the cliffhanger's `payoffHref` when its
`nextTopic` is the real next topic (the blurb names the payoff section from the next topic's own
headings), else `/topic/<d>/<next>`, else on the last topic the next domain
(`atlasNextDomain`). Under it, the previous topic. Every "number + word" phrase is one string
built in the frontmatter (§13.4 failure mode 2).

**Hydration.** One bundled script, listeners bound once per window (`__ipTopicHub`):
`astro:page-load`, `ip:confidence`, a cross-tab `storage` event (confidence, read or answers),
and the Flashcards click. `hydrateTopic()` also runs directly at module load, so it runs twice
on a cold load; it is idempotent because every write is a whole value composed from build-time
`data-*` attributes plus one read of each store (`readConfidence`, `readStore(READ_KEY)`,
`missedCount`). **No accessible name is set by script.** A row's name is its server text plus a
status span whose `textContent` is replaced whole (`, Interview ready`). Nothing is read back
from rendered text, so the §13.4 doubled-label bug cannot recur. No key is bound and no keycap
is printed (§15.4).

**Measured** (Chromium, dev server) on `caching-and-cdn` and `scalability-and-load-balancing`
at 1440, 1024, 390 and 320px in both themes: no horizontal overflow, the header row stays 56px,
every row links to its anchor, and the longest topic title (86 characters) and an
end-of-domain topic also fit at 320px. A rating set through a quick check on /study turned that
row to `Interview ready` and the meter to `1 of 15 ready` after a ClientRouter navigation.
Flashcards opened from the hero. Repeated `astro:page-load` passes left the page's HTML
byte-identical. No console errors.

**Re-baselined tests.** `topic-surface.test.ts` is rewritten around the C markup (48 tests in ten
groups: the page's CSS discipline and no atlas residue, the reading contract, honesty, idempotent
hydration, the manifest and its count gate, the `[hidden]` companion, the withdrawn accelerators,
the shell and flashcards hooks, 44px targets and 320px containment, numbering and landmarks).
`atlas-css.test.ts` and `contract.test.ts` needed no change for this page: their topic checks
(no `<kbd>`, no ROUTES map, no keydown, no `aria-keyshortcuts`) hold on the new markup.

### 15.13 Landing (Phase 3, Task 3.1)

`/` on C. It replaces the instrument landing (§12, now marked superseded for this page). One
file, `src/pages/index.astro` (markup, its `<style is:global>` and three small module scripts),
plus the landing recipes at the end of `src/styles/depth.css`. Every page rule names
`.landing-page`, and it reads global tokens only (the gradient CTA's two white sheen stops are
the same literals `/domain` uses). It reads no `--ins-*` token, and it does not use
`TRACKS[].token` either: "one orange", and the Design track's `var(--ins-brand)` only resolves
inside `.ins`.

**Layout.** `BaseLayout layout="app"`, `activeNav="home"` (no progress pill, no shared footer),
no crumbs. One centred column, `.lp-wrap` (`max-width: 72rem`, 24px side padding, 16px below
640px). DOM order: the welcome-back banner, the hero, `01 Try one`, `02 The library`,
`03 How it works`, the closing band, the page's own footer. Each section head is a mono
numbered badge, a micro label and a hairline (`.lp-sechead`).

**Hero.** Chips (`Practice library · Free`, accent; `No sign-up`; `Progress stays on your
device`), the H1 "Interviews are won before you enter the room." (the second clause muted), the
existing lede, then two CTAs, each at least 48px: **Start learning** (`a.lp-cta` to `/catalog`,
`--grad-primary` + `--color-on-grad`) and **Search everything** (`button.lp-ghost` with
`data-palette-open`, `aria-haspopup="dialog"`, `aria-keyshortcuts="Meta+K Control+K"` and the
shared `.kc` span with `data-kc-mod`, never `<kbd>`; the keycap is hidden below 768px, like the
header trigger's). Under them, "Free, no account." and a link to `#try-one`. Then the stats,
`dl.lp-stats` (Domains, Topics, Practice questions). **Numbers:** the tiles use `ballpark()`
and the copy uses `ballparkText()` (both in the page, unchanged: rounded down, 5,000 steps
above 5K); a row or track uses `fmtRow()` from `@lib/figures`. The two page-total policies print
the topic total differently ("450+" on the tile, "400+ topics" in the copy); that is inherited
from the instrument page and was left as is. Two columns (copy | a 31rem showcase) from 1180px;
one column below, because at 1024px the copy column fell to about 410px and the CTAs wrapped.

**The palette showcase.** The hero's 3D object: `.d3-scene > .d3-stack`, whose front card
(`--i: 0`) is a static rendering of the palette, with three plain sheets (`.lp-sheet`, `--i`
1 to 3) behind it. It is `aria-hidden`, holds no link and no focus stop, has no hover state and
no pointer tilt, so it claims nothing it cannot do; the real palette is the secondary CTA. Its
rows are real: the "Go to" list built the way `/palette-index.json` builds it, ranked by
`rankItems` for the fixed query `cach`, highlighted by `highlightSegments`, first five shown,
and a footer count (`N matches · M domains`) from the same ranking.

**The overflow fix (measured).** The instrument hero's stack widened the page by 28px at
390px. Chromium's scrollable overflow counts the fanned sheets UN-projected: the full
14px-per-sheet step to the right plus about 17px of corner spill from the third sheet's 6deg Z
turn, not the smaller on-screen fan. The showcase column reserves that: `padding-right:
3.25rem` at every width, on top of the wrap's gutter. Measured: `scrollWidth === clientWidth`
from 320px to 1440px in 10px steps, with the orbit paused at 0s, -7s and -14s (both
extremes), in both themes.

**01 Try one.** The ids are unchanged (`#try-one`, `#demo-quiz`, `#demo-answer`,
`#demo-result`), and so is the data: `caching-and-cdn-031` from the slim pool with its
fallbacks, the explanation and the `<id>:r` rationales from `_explanations.json`. Each option is
`.lp-optcard.d3-flip`: the front is `button[data-option].lp-opt.d3-flip__front`, the back
`.lp-opt--back.d3-flip__back` (`inert`, `aria-hidden`), with the option's rationale and a
`PASS`/`FAIL` tag. On an answer the script disables every option, writes `data-state`
(`pass` / `fail` / `mute`) on each button and card, turns the chosen card and then the correct
one (a 180ms stagger, none under reduced motion), swaps `inert` and `aria-hidden` on both
faces, opens the `<details>` (its summary is hidden once the script owns it, `data-js="1"`)
and moves focus to the chosen card's back (`tabIndex = -1`), because the button it left is now
inert. With JS off the `<details>` is a plain disclosure. The back-face skins are the landing
recipe in depth.css, keyed on `.landing-page .lp-optcard[data-state]`.

**A fix to the `.d3-flip` primitive (§14).** Under reduced motion a flipped card painted
**blank**, on every surface that uses the primitive: the back face's pre-turn
(`rotateY(180deg)`, and `rotateX` for `.d3-flip--x`) sat outside the motion gate, the inner
card stays unturned under reduced motion, so the back faced away and `backface-visibility:
hidden` hid it, while the front was already `visibility: hidden`. Both pre-turns now live
inside `@media (prefers-reduced-motion: no-preference)`, so the resting state is a true
instant face swap. Measured: under reduced motion the landing demo and the `/topic` flashcards
deck both paint the back face, and the animated turn under no-preference is unchanged. The
practice option cards use the same primitive.

**02 The library.** One `section.lp-track` per `TRACKS` entry, in order: an `nn` mono number,
the `h3` label, `N domains · Q+ questions` (`fmtRow`), the blurb, then `ul.lp-domains`
(`.d3-scene`, an `auto-fit` grid of `minmax(min(100%, 17.5rem), 1fr)`, so a two-domain track
fills its row). Each domain is one link, `a.lp-dom.d3-tilt` (`--d3-max-rot: 3deg`,
`--d3-lift: 8px`), to `/domain/<d>`: the slug line (hidden below 640px), `cardTitle()` (the
full title as a tooltip where it differs), the `domainBlurb()` clamped to two lines, and
`N topics · Q+ questions`. Its shadow is the tilt's own. There is **no sticky track head** any
more; `header-css.test.ts` was re-baselined for that by Task 3.2 (§15.14). "Browse the full
catalog" closes the section.

**03 How it works.** The lede carries the retrieval-practice rationale. Four step panels:
Study, Quick check, Practice, Close the gaps (shell sprite icons, plus the page's own
`lp-i-check` symbol). Then **Built-in tools**, three `.lp-tool.d3-lift` tiles, each tile
**one control**, so its hover lift promises exactly what a click does: Flashcards is a link to
`/topic/system-design/caching-and-cdn` (that page's Flashcards button runs the deck); Interview
timer and Back-of-envelope calculator are `button[data-lp-action]`, whose clicks one document
listener (`__ipLandingTools`) turns into `ip:action` (`timer`, `calculator`), exactly as the
rail does. They use `data-lp-action`, never `data-action` (BaseLayout's rail delegate owns it),
and they are hidden under `@media (scripting: none)`. Then **Why it is built on questions**:
the four findings, each a figure, the claim and its citation. The findings' long paragraphs
and the six-item feature matrix were dropped; their claims live in the step copy.

**Closing and footer.** The closing band (the page's one centred moment): the H2, the gradient
"Browse the full catalog" CTA and `N domains · N topics · N questions · always free`. Then
`footer.lp-foot` inside `<main>` (so not a `contentinfo` landmark): Catalog, Progress and
`↑ Top`, each 44px. `html:has(.landing-page) { scroll-behavior: auto }` keeps `↑ Top` an
instant jump.

**Welcome-back.** `#welcome-back` ships `hidden`, with its `[hidden]` companion rule. The logic
is kept: a returning learner (3 or more days since `ip:lastvisit:v1`) with missed answers, not
dismissed this session, sees it, and `#welcome-back-cta` points at
`/practice/<topMissedDomain()>?review=1` (or `/progress`). **Bug fixed:** the old script ran
twice on a cold load (the direct call plus `astro:page-load`), wrote today's stamp on the first
pass and hid the banner on the second, so it never showed. Measured before the fix: a seeded
14-day gap plus one miss left it hidden. Now the decision reads the stamp as it was when the
window first loaded (`window.__ipWelcomePrev`), so every pass agrees. Dismissing stores
`ip:welcomeback:dismissed` in `sessionStorage` and moves focus to the H1 (`tabindex="-1"`).

**3D and the location rule (§12 Guard, §14).** `index.astro` has no match for
`check:marketing`'s grep (`rotate`, `perspective(`, `translateZ`, `matrix3d`, `preserve-3d`),
comments included. The page wears `d3-scene`, `d3-stack` / `__card`, `d3-flip` and its faces,
`d3-tilt` and `d3-lift`, and declares no animation of its own beyond the global `anim-fade-up`
entrance and a reduced-motion-gated `fade-in` on the answer. §14's placement table should now
read, for the landing: `.d3-tilt` on the domain panels (the hero front tile no longer tilts),
`.d3-lift` on the tool tiles (was the "03" cells), and `.d3-stack` on the palette showcase plus
three sheets (was the five biggest domains); `.d3-flip` on the demo options is unchanged.

**Measured** (Chromium, dev server) at 1440, 1024, 390 and 320px, both themes, plus a reduced
motion pass: no horizontal overflow (also swept in 10px steps, above); the header stays 56px;
the demo flips (an instant swap under reduced motion); "Search everything" opens the palette
with focus in its combobox, and Esc returns focus to the button; all 23 internal links on the
page answer 200 and both fragment targets exist; the calculator and timer tiles open their
dialogs, and Esc returns focus to the calculator tile; the banner shows for a seeded returning learner,
survives two extra `astro:page-load` passes, and dismisses; after a ClientRouter round trip
from `/catalog` the demo binds again and two `astro:page-load` passes leave `.landing-page`'s
HTML byte-identical. No console errors.

**Tests.** No landing assertion needed re-baselining: `contract.test.ts` pins only that
`check:marketing` greps `index.astro` and that §12's Guard paragraph names the five tokens
(both unchanged); `card-css.test.ts` reads only `/catalog`; `header-css.test.ts` was
re-baselined by Task 3.2 for both pages.

### 15.14 Catalog (Phase 3, Task 3.2; v2, 2026-12-15)

`/catalog` on C, rebuilt as **v2** from the user's prototype (spec
`docs/superpowers/specs/2026-12-15-catalog-progress-v2-design.md`, §1 catalog rows and §3
additions 1–4 and 7). The prototype was reference only: its fake data, its "Simulate Progress"
toggle and its CDN dependencies (Tailwind, lucide, Google Fonts) were not copied. Every value is
a global token, and every icon is an inline SVG symbol. Every rule in the four files below names
`.catalog-page`, and none of them has a colour literal.

| Piece | File | Ships |
| --- | --- | --- |
| Page: hero, command bar, tracks, empty state, the data JSON, the hydrator | `src/pages/catalog.astro` | HTML + `<style is:global>` + one bundled module script + one `<script type="application/json" id="cg-data">` |
| One domain panel | `src/components/DomainCard.astro` (the historical name is kept) | HTML + its own `<style is:global>`, no script |
| The syllabus drawer | `src/components/CatalogDrawer.astro` | one `<dialog id="cg-drawer">` shell + its styles; the page's script fills it |
| The icon sprite | `src/components/CatalogIcons.astro` | `<symbol>`s: `#cgi-<slug>` per domain, `#cg-g-<level>` glyphs, `#cg-v-grouped`, `#cg-arrow` |

**Layout.** `BaseLayout layout="app"`, `activeNav="catalog"` and `crumbs` (Catalog). SEO is
unchanged. One centred column, `.cg-wrap` (`max-width: 76rem`, 24px side padding, 16px below 640px).

**Hero (split).** On the left: the chips (`The library`, accent; `7 tracks`), the H1 "Browse by
domain" and the lede. On the right from 1024px (stacked below it): `dl.cg-totals`, a glass stat
cluster (`--color-glass` under the header's blur, hairline dividers; two by two below 560px).
It shows Domains · Topics · Questions, **exact** (20 / 460 / 28,064, `toLocaleString("en-US")`;
the asymmetry with the landing page's rounded-down ballparks is kept). The fourth cell is **Your
coverage `n/460`**: topics with at least one answer (`@lib/insights`' `coverage`). It ships an
em dash and an empty sr-only line. With no record it stays an em dash ("No record in this browser."
to screen readers), never a fake 0. The old palette button left the hero: the page's search is now
its own live filter, and ⌘K is still in the header.

**The command bar** (`form.cg-bar`, `role="search"`). It is **sticky at every width** at
`top: var(--hdr-h, 3.5rem)`. It is the page's only sticky rule (the track heads no longer stick:
two stacked sticky elements would need a copy of the bar's height). It is glass, `z-index: 3`, and
its negative margin equals the column padding. Its controls are all native:
- a `type="search"` input (`maxlength` = `MAX_QUERY`, 80);
- **Status**, a radio group drawn as a segmented control: All · In progress · **No record** ·
  Mastered (never "Not started": §13.2; `domainStatus()` over `domainBreakdown()`. In progress
  means any topic touched and not all mastered);
- **View**, Grouped · Flat (icons only below 640px, the words kept for screen readers);
- **Track**, radio pills with live counts (All + the seven tracks). Each count is the number of
  domains that pass the search and the status filter in that track.

The real `<input>` covers each option (transparent, on top), so a click, a tap, the arrow keys
and the checked state are the browser's. Layout: one row of search + status + view above the pills
at ≥1024px (the pills wrap there). Below 1024px the pills are one horizontal scroller; below 640px
the search and the view toggle share row 1, status takes row 2 and the pills row 3 (178px tall at
390px). Every control is a 44px target, and 32–36px only under `(min-width: 1024px) and
(pointer: fine)`. Below the bar, `p.cg-result` (`role="status"`) reads `N domains · M topics`,
or `N domains · M matching topics` with a query (announced once typing pauses, 400ms). Beside it is
a "Clear filters" button, shown whenever the state is not the default.

**URL state** (`@lib/catalog-filters`, §5). `?q=&status=&track=&view=`, only the non-default
fields, written with `history.replaceState(history.state, …)` (ClientRouter keeps its own state
there; debounced 250ms; a replaceState rate-limit error is swallowed). It is read on the first pass
for each rendered root: the initial load, a reload, a ClientRouter visit, back/forward. A junk
value falls back per field. **The search** matches domain titles (short and full), blurbs, group
labels and topic titles: every term must appear somewhere in the domain, words of five or more
letters are lightly stemmed (`cache` finds `Caching`), and a card whose topic titles match shows
**`Matches`**: up to three linked chips (`/topic/<d>/<s>`) plus `+k more`, in place of its sample
chips. No match at all shows `div.cg-empty`: "No domain matches these filters", **Clear filters**,
and **Search the full text** (`data-palette-open` with the shared `.kc` keycap; the palette's
Pagefind runs on built sites).

**Grouped view.** One `section.cg-track` per `@lib/channels` track, in `TRACKS` order, with
`id="track-<key>"` (the anchor `atlasTrackPosition().href` links to) and `scroll-margin-top:
calc(var(--hdr-h, 3.5rem) + var(--cg-bar-h))` (`--cg-bar-h` is 10.5rem, or 7rem from 1024px).
`assertTrackCoverage()` still runs on the list the page renders. The head `.cg-trackhead` holds the
mono number, the track name as the H2, `—`, the blurb, and `N domains · Q questions`. On a phone
the blurb and the meta each take their own line. A filter rewrites the meta for what is shown and
hides a section with nothing left. Then `ul.cg-grid.d3-scene`: **a zero-orphan bento**, one column
on a phone, 2 columns from 640px and 6 from 1024px. Each `li.cg-cell` carries `data-l` (span of 6)
and `data-m` (span of 2), computed **at build time** by `@lib/bento`'s `bentoLayout(count)`: 1 card
is the full row, 2 are halves, 3 are thirds, 4 are 2×2, and 5 is 3 + 2 (today's tracks are
3/3/3/5/2/2/2). The flagship takes its whole row (`6/2`) and the rest of its track is laid out
without it. The browser recomputes the spans with the same helper for the cards a filter leaves
visible, so a filtered track has no orphan either.

**Flat view** (`data-cg-view="flat"` on the root). The same panels in one uniform grid, 3 / 2 / 1
columns. The sections and lists step aside (`display: contents`), the heads are hidden, every
`data-l` span is reset, and the flagship drops its group column and reads as an ordinary panel.
Nothing is rendered twice.

**The panel** (`DomainCard`, `article.cg-card`, props `domain`, `tilt`; the mono `n` prop is
gone, the icon replaced it). From top to bottom:
- the icon tile (`#cgi-<slug>`: a distinct drawing per domain in `CatalogIcons.astro`, with a
  fallback grid for any slug without one, so the tile is never empty; one orange);
- the `cardTitle()` short title (the full one in `title=`) and `N topics · Q questions`, exact;
- the `domainBlurb` (2 lines, 3 on the flagship);
- the first four topics in learning order (`learningOrder()`) as chips linking to
  `/topic/<d>/<s>` (the Matches row replaces them during a search);
- the mastery summary;
- the foot: a **Syllabus** button (`data-cg-open`, `aria-haspopup="dialog"`, named "Syllabus for
  <domain>"), then either "Open →" or, once the domain is in progress, **Continue · <topic>**.

**One link per domain, the whole panel clickable:** the title is the link to `/domain/<d>`, and
its `::before` covers the panel. "Open →" and the flagship's orange "Explore →" are that link's
visible affordance (`aria-hidden`), not second links. Every other control sits above it
(`z-index: 1`). The focus ring is drawn on the panel through `:has(.cg-card__link:focus-visible)`.
**The flagship** is any domain with more than one catalog group (today system-design, seven). It
is two columns from 768px: the left holds the info, chips, mastery and Explore; the right lists
its groups (two columns from 1280px). Each group row is a **button** that opens the drawer
scrolled to that group, plus an arrow **link** to `/domain/<d>#group-<key>` (the ids /domain
renders). The panel's text colours are `--color-text`, `--color-text-muted` and
`--color-primary`. `--color-primary-contrast` is used only for the label on Explore's
`--color-primary` fill. `--color-text-faint` is never used.

**The mastery summary and the honesty gate** (§13.2, §15.5). The shipped markup is the unknown
state: `data-state="unknown"`, `—/N mastered`, the meter hidden (`visibility`, so hydrating never
shifts a row), an empty detail line and an empty sr-only line. The Continue link and the Matches
row ship `hidden`. After the store is read:

| State | When | Count | Meter | Detail | Screen reader |
| --- | --- | --- | --- | --- | --- |
| `known` | at least one of the domain's topics has a record | `n/N mastered` | three segments: mastered (`--color-correct`), familiar (`--color-primary`), attempted (`--color-warn`), the /domain glyph colours | `k of N practised` | `Mastery: n of N topics mastered, f familiar, a attempted.` |
| `none` | the store holds nothing for any of its topics | `—/N mastered` | hidden | `No record` | `Mastery: no record.` |

**Continue** is the domain's own Up next: `upNext(answers, { domains: [domain] }, mastery)`. It
shows only for an in-progress domain, as a `continue` (the most recently practised unmastered
topic) or a `next` (the first unmastered topic in learning order) result, and links to
`/topic/<d>/<s>`. Only the catalog's own topics count: a record for a slug the domain does not list
is ignored (`domainBreakdown`).

**The syllabus drawer** (`CatalogDrawer.astro`). It is one native modal `<dialog id="cg-drawer"
aria-labelledby="cg-dr-t">` inside the page wrapper: a right slide-over (`min(34rem, 100vw)`) from
640px and a full-screen sheet below it. It opens from any `[data-cg-open]` and is filled for that
domain from `#cg-data` plus the last pass's store read. It shows:
- the track eyebrow, the full title, `N topics · Q questions[ · G groups]` and the blurb;
- a summary box ("Your mastery", `n/N mastered`, a three-segment bar, and a legend that counts
  each level in words with its glyph, or "No record for any of its N topics", plus "Progress is
  kept in this browser only.");
- the **full topic list** by group. A group head is an H3 with its number, label and count. Each
  row has its within-group number, the title (a link to `/topic/<d>/<s>`), a status glyph with its
  word (Mastered · Familiar · Attempted · No record) and its question count, and 44px **Study**
  (`/study/<d>/<s>`) and **Practice** (`/practice/<d>/<s>`) icon links;
- a footer with **Open domain** (`/domain/<d>`) and **Practice domain** (`/practice/<d>`).

A group button scrolls the drawer to that group and focuses its heading (`tabindex="-1"`).
Otherwise the close button takes focus. Esc (the dialog's own `cancel`), the close button and a
click on the backdrop close it, and focus returns to the opener. Leaving the page
(`astro:before-preparation`) closes it without handing focus back. `html:has(.catalog-page
.cg-drawer[open])` locks the page scroll. The slide runs only under `prefers-reduced-motion:
no-preference`. Every node is built with `createElement` and `textContent`: nothing is injected as
HTML.

**The data JSON** (`#cg-data`, `is:inline`, `<` escaped as `\u003c`). It is the one build-time
fact sheet the browser reads, compact on purpose. `tracks: [{ k, l }]`. `domains` has one entry per
authored domain, in track order: `s` slug, `t` short title, `T` full title, `k` track, `b` blurb,
`q` questions, and `g`, the groups as `[key, label, [[slug, title, questions], …]]`. The script
rebuilds `CatalogDomain`s from it once per rendered root (a `WeakMap`), and the search, the
breakdowns, Continue and the drawer all read that. The panels repeat only what a no-script page
must show.

**The hydrator.** One bundled script, idempotent. Each pass makes **one** `computeMastery()` and
**one** `readAnswers()` call (the same `ip:answers:v1`; Continue needs the answer times), computes
every domain's `domainBreakdown`, status and Up next, and writes whole values only. These are
`data-state`, the `--cg-m` / `--cg-f` / `--cg-a` widths, `textContent`, `href`, `hidden`,
`data-l` / `data-m`, `data-cg-view` and the control states. Nothing is read back from rendered
text: the only `textContent` read is the JSON's. A second pass paints the same page (verified
byte-identical). The controls bind once per rendered root (`data-cg-bound`). It runs at module load
and on `astro:page-load`. Once per window (`__ipCatalogPage`) it also repaints on a cross-tab
`storage` event for `ip:answers:v1` and on a bfcache `pageshow`. **No key is bound** (§15.4).

**Depth (spec D5).** The §14 placements stay: every track grid is a `.d3-scene` and every authored
panel a `.d3-tilt`. The flagship sets `--d3-max-rot: 2.5deg`. None of the four files declares a 3D
transform. The drawer's slide is a 2D `translateX` / `translateY` keyframe. The page's hovers are
paint only. The `check:marketing` grep still covers `catalog.astro`, and `card-css.test.ts` extends
the same location rule to the other three files.

**Size.** The page is about 140 KB of HTML (production-equivalent: the dev response minus
dev-only style injections and source attributes; gzip ≈ 32 KB). It was 65 KB (67.5 KB in the
last built `dist/`). Of that, 42.6 KB is the JSON: 460 topics, each listed once, never repeated as
markup.

**Measured** (Chromium, dev server) at 1440, 1024, 390 and 320px (the phones with touch
emulation) in both themes:
- `scrollWidth === clientWidth`, with no element past the client width outside the two
  scrollers; the header row is 56px; the stuck bar's top is exactly 56px;
- the bar is 110px tall at ≥1024px and 178px on phones;
- the grid is 6 / 6 / 1 columns, and the five Platform & Ops cards are 3 + 2;
- every touch target is ≥44px at 390 and 320; the drawer is a 320×640 sheet at 320px;
- "cache" shows 9 domains and 11 matching topics with their chips, and a single surviving card
  re-spans to the full row;
- status, track and view combine, write `?q=observ&status=no-record&track=platform&view=flat`,
  and survive a reload and a ClientRouter round trip through `/domain/docker`;
- every one of the 1,420 URLs the cards, groups and drawers link to returns 200, and the group
  anchors exist on `/domain/system-design`;
- the drawer opens from the cards and the group buttons (scrolled to and focusing "06 AWS System
  Design"), and Esc and the backdrop return focus to the opener; following a drawer link leaves
  no open dialog and no scroll lock; under reduced motion the drawer does not animate.

With `ip:answers:v1` seeded:
- docker (one topic mastered, one familiar, one attempted, plus a record for a slug docker does
  not list) read `1/16 mastered · 3 of 16 practised`, three equal 6.25% segments, and Continue to
  the most recent unmastered topic;
- system-design (one topic mastered) read `1/94` with Continue to the next topic in learning
  order;
- testing (all 16 mastered) read `16/16` with no Continue and passed only the Mastered filter;
- the other 17 domains read `No record`; coverage read `20/460`.

No console errors from the page.

**Re-baselined tests** (old → new, named in `card-css.test.ts`'s header). `card-css.test.ts`
went from 23 to 32 tests:
- token discipline over all four style blocks;
- the AA text tokens plus the on-orange label, with its ratio;
- the unknown state for the three-segment meter, the coverage cell, Continue and Matches;
- one `computeMastery()` + one `readAnswers()`;
- `domainBreakdown` over the JSON;
- "the only `textContent` read is the JSON's";
- new groups for the command bar and URL, and for the drawer;
- the palette front door moved to the empty state;
- 44px targets over every control.

`header-css.test.ts`: "the sticky track head reads var(--hdr-h)" became "the sticky command bar
reads var(--hdr-h)", and "the track head is sticky at every width" became "the command bar is
sticky at every width, and it is the page's only sticky rule". Added: `bento.test.ts` (9) and
`catalog-filters.test.ts` (24). `contract.test.ts` and `marketing-residue.test.ts` needed no change.

**v1 history (Phase 3).** v1 had no filter (the hero button opened the palette), a sticky track
head, a three-column `auto-fill` grid with empty cells, a mono number per panel, and a
two-segment meter. It also removed §12's L12 rule, `html:has(.ins-catalog) body > header > div
{ max-width: 1392px }`, which had been capping the header's 2px `.hdr-progress` line above 1536px.

### 15.15 Progress page (Phase 3, Task 3.3; v2, 2026-12-15)

`/progress` on C, rebuilt as **v2** from the user's prototype (spec
`docs/superpowers/specs/2026-12-15-catalog-progress-v2-design.md`: §1's progress rows, §2's
honest metrics, and §3 additions 1, 5, 6 and 7). The prototype was reference only. Not copied:
its fake data, "Simulate Progress", the "Readiness score", "Weekly velocity vs last week" (an
answer keeps only its last time, so last week cannot be rebuilt), the lossy 24-cell heatmap
bucketing, and its CDN dependencies (Tailwind, lucide, Google Fonts). One file,
`src/pages/progress.astro` (markup, one `<style is:global>` block and one bundled module script),
plus the pure `@lib/progress-view` (§5). Every rule names `.progress-page`. It uses global tokens
only (no colour literal, one orange; the drawer's `::backdrop` uses BaseLayout's `rgb()` scrims),
every icon is an inline `<symbol>` (`pg-g-*` glyphs, `pg-i-*` icons) or a shell `si-*`, and its
CSS declares no animation and no 3D transform. Every transition sits inside
`prefers-reduced-motion: no-preference`.

**Shell.** `BaseLayout layout="app"`, `activeNav="progress"`, `crumbs` (`Progress`). One centred
`.pg-wrap` (max 72rem), in this order: hero, KPI tiles, empty state, Up next, focus cards, review
queue, mastery by domain, study aids, reset. The inspect drawer is a sibling of `.pg-wrap`.

**Facts, never `catalog.json` in the client.** The script must not import `@lib/catalog` or
`@lib/channels` (both pull `catalog.json`). It rebuilds a `Catalog` for `@lib/insights` from
build-time attributes: each domain element (`[data-pg-dom]`, `data-pg-dom-title`, `data-order`,
`data-track`, `data-track-label`; `data-pg-featured` on System Design) and each topic cell
(`[data-pg-topic]`: `data-key`, `data-title`, `data-n` from `getDomainSequence()`, `data-q`,
`data-group`, `data-group-label`). Domains are sorted by `data-order`, so a sorted grid reads the
same. The facts are cached per rendered root (a `WeakMap`).

**Hero.** Chips (`This browser only` accent, `20 domains`, `460 topics`, `N questions`), the H1,
a lede (this browser's storage, nothing sent, a backup file is how to move it), and two 44px
buttons. **Export backup**: `collectBackup(localStorage, now)` → `JSON.stringify(…, null, 2)` →
a `Blob` download named `backupFilename(now)`; with no `ip:*` key it downloads nothing and says
so. **Import backup**: a real button clicks a `hidden` file input; files over 12 MB are refused
unread; `parseBackup(text)`. An error goes, as text with the file name, into
`p.pg-io__err[role="alert"]`. A valid file opens `#pg-confirm` (shipped `hidden`, focused): the
file name, the key count and the export date, what **Replace** does (clears everything this site
saved here, then writes the backup's) and what **Merge** does (writes the backup's keys over the
same keys, keeps the rest), "Neither can be undone", and Replace / Merge / Cancel.
`applyBackup(backup, localStorage, mode)` runs only on Replace or Merge. Its result (or its
thrown message) is announced in `role="status"` / `role="alert"`. The page then re-reads
`ip:ui:v1` and repaints.

**KPI tiles** (`dl.pg-tiles`; 2 columns below 640px with Accuracy spanning both, 3 from 640px, 5
from 1024px). Every value ships `—` with a build-time caption.

| Tile | Source | After the read |
| --- | --- | --- |
| Coverage | `coverage(answers, catalog)` | `n/460`, `x% of topics have an answer`, a bar (ships `hidden`) |
| Topics mastered | `catalogBreakdown(catalog, mastery)` | `n/460`, `f familiar · a attempted` |
| Streak | `readStreak()` + `displayStreak()` | `n`, `days in a row · best N days`; `—` when never recorded |
| This week | `practisedWithin(answers, now, 7)` | `N`, `questions across M topics` (never "velocity") |
| Accuracy | `overallAccuracy(answers)` | `68%`, `on N answered, latest attempt`; `—` with no answers |

**Empty state.** `#pg-empty` ships `hidden` and shows once the store is read and holds nothing,
with the gradient `Open the catalog` CTA.

**Up next** (`#pg-next`, ships `hidden`). `upNext(answers, catalog, mastery)`: topic title,
`<Domain> · topic NN`, the lib's reason (plus `last answered <relativeTime>` for `continue`), and
a gradient CTA to `/study/<d>/<s>`: "Continue learning" for `continue` / `next`, "Start" for
`start`, with an sr-only `: <title>`. For `done` the CTA is hidden, the icon becomes the mastered
glyph and the title says every topic is mastered in this browser.

**Focus cards** (`.pg-focus`: one column, three equal-height columns from 860px; footers pinned
with `margin-top: auto`). Each has an empty state, shipped `hidden`.
- **Due today**: `dueSummary(answers, now)`. The total (`—` before any answer), the top 3
  topics by due count (`topDue`, catalog topics only), each linking to
  `/practice/<d>/<s>?due=1`, and a footer CTA to the top domain's existing `/practice/<d>?due=1`.
  With nothing due it says when the next review is (the earliest future `srsOf().due`).
- **Weakest domain**: `weakestDomain(answers, catalog)` (≥ 10 answers): its accuracy, a bar, its
  weakest topic (≥ 3 answers), and a CTA to `/practice/<d>/<s>` (or `/practice/<d>`). The verdict
  is relative, so a "weakest" domain at 100% shows "No weak spot" instead.
- **Recent activity**: `recentActivity(answers, catalog, 4)`. Each row links to `/topic/<d>/<s>`
  and shows `<Domain> · pct% of seen` and `relativeTime(last, now)`.

**Review queue.** Kept as before: `#pg-review` ships `hidden` and shows when anything is due or
missed. `#pg-due` (now fed by `dueSummary().byDomain`, the same pool as `dueIds()`, existing
`/practice/<d>?due=1`) and `#pg-missed` (latest answer wrong, `/practice/<d>?review=1`) list one
chip per known domain, most first, capped at 6, ties in catalog order.

**Mastery by domain.** A legend names all four levels with the §15.11 glyph shapes. Then:
- **The featured System Design card** (`section.pg-feat`): a `Flagship` tag, the track, `94
  topics · 7 groups`, the title (→ `/domain/system-design`), a mastered-share pill
  (`pillTone`; sr-only "of topics mastered"), `m mastered · f familiar · a attempted`, `n/94
  mastered`, a segmented bar, and an **Expand matrix** button (`aria-expanded`,
  `aria-controls="pg-matrix"`; its state is the script's `matrixOpen`, never read back from the
  DOM). Below: 7 group pills (each `m/N` + a mini bar; each opens the drawer scoped to its
  group) and an 8th "Inspect all 94 topics" tile (4 columns from 1180px, 2 from 640px, 1 below).
  `#pg-matrix` ships `hidden`. It is the full one-cell-per-topic matrix by group (h4 per
  group, `m/N mastered`). Each cell is a 44px link to `/topic/<d>/<s>` whose accessible name ships
  as the title alone and is replaced whole by `cellLabel()` (`<title>: Mastered, 92%`, or
  `<title>: No record`). It ships `data-level="unknown"` (number, no glyph). **Depth (spec D5):**
  each group's `ol.pg-cells` is a `.d3-shelf` and each cell a `.d3-shelf__row`, with `--d3-depth`
  1 / 0.7 / 0.4 / 0. The placement now lives on this matrix only; the uniform cards' heatmaps
  are flat.
- **The toolbar** (`role="group"`): track tabs as a native radio group (`All` plus every TRACK
  with a grid domain; a fieldset with `min-inline-size: 0`, scrolling sideways below 640px), a
  search field (every token in the title or track label), a sort `<select>` from `SORT_OPTIONS`
  (Learning order / Most mastered / Least mastered / Recently active / A–Z), a Grid/List radio
  segmented control, and a `role="status"` count ("Showing 5 of 19 domains"). Sort, view and
  tab persist in **`ip:ui:v1`** through `writeViewPrefs` (the query does not). They are re-read
  on every page load and after a restore.
- **Grid** (`ul.pg-grid`; 1 column, 2 from 640px, 3 from 1180px): 19 uniform cards (every domain
  but the featured one). Each has the track micro-label, the pill, the title (→ `/domain/<d>`),
  `n/N`, a segmented bar (ships `hidden`), the heatmap and a footer (`N topics · last active
  <relativeTime>` or `· No record`, and an `Inspect` button). The heatmap is one cell per topic
  in a fixed two-row footprint (`--pg-cols: heatColumns(n)`), `aria-hidden`. The fill height
  carries the level (hollow, a third, two thirds, full), and colour is the second carrier.
- **List**: the same domains as a table in a scrolling `role="region"` (`tabindex="0"`,
  `position: relative` so its sr-only spans are clipped too): domain + track, Mastered `n/N`,
  Familiar, Attempted, No record, Accuracy (`—` with no answers), Last active, Inspect.
- Filtering hides cards and rows with the attribute. Sorting reorders them with
  `replaceChildren`, but only when the order changed (a repaint never moves, and so never blurs,
  a focused card). With nothing left, `.pg-none` offers "Reset filters".

**The inspect drawer** (`dialog#pg-drawer`, one shared native modal, `aria-labelledby` its h2;
`width: min(34rem, 100%)`, full height on the right; it slides in through `@starting-style` only
without reduced motion; `html:has(… [open])` locks page scroll). Openers are every
`[data-pg-inspect]` (one delegated click listener on the root; `aria-haspopup="dialog"`). It
shows the track and scope, the title (domain or group), the last activity, `x%` and `m/N
mastered`, a segmented bar, `f familiar · a attempted · n no record · y% accuracy on N answered`,
level filter chips (native radios, All / Mastered / Familiar / Attempted / No record, each with
its count), the tile grid (44px links to `/topic/<d>/<s>`, named by `cellLabel()`), and the real
**syllabus**. Each syllabus row has its number, title, level glyph and `Mastered · 92% of 12 seen`
(or `No record`), its group (when unscoped), `N questions`, and Study (`/study/<d>/<s>`) and
Practice (`/practice/<d>/<s>`) links. The foot links `/domain/<d>` and `/practice/<d>`
(`?group=<key>` when scoped). Esc is the dialog's own, a click on the backdrop (`e.target ===
dlg`) or the close button closes it, focus returns to the opener, and a storage repaint
re-renders it while it is open.

**Study aids** and **Reset** are unchanged from Task 3.3/3.4 (§5 `listTopics`): three panels
read through `readConfidence` / `readSaved` / `readNote`, and `#reset-progress` / `#reset-activity`
behind their original `confirm()` text.

**Hydration.** One pass: `computeMastery()` and `readAnswers()` once each (never per cell);
then `topicActivity`, `domainBreakdown` per domain, `catalogBreakdown`, `coverage`,
`practisedWithin`, `overallAccuracy`, `upNext`, `dueSummary`, `weakestDomain` and
`recentActivity` over that one map. Then `readStreak()` + `displayStreak()` and the three
study-aid stores. Every write is a whole value. Nothing is read back from rendered text. Once per
window (`__ipProgressPage`) it listens for `astro:page-load`, a cross-tab `storage` event on the
five stores, and a bfcache `pageshow`. Each control binds once (`dataset.bound`). It binds no key
and prints no keycap (§15.4). **The page writes only** through the two resets, `applyBackup`
behind its Replace / Merge confirmation, and `writeViewPrefs` (`ip:ui:v1`, a view preference).

**Measured** (Chromium, dev server, isolated context, both themes): an empty store, then 191
seeded answers across 26 topics in 5 domains (3 weeks of `ts`, 140 due, 61 wrong), a streak,
ratings, saved sections and notes (one with markup, rendered as text), at 1440, 1024, 390 and
320px. `scrollWidth === clientWidth` at every width in Grid and List, with the matrix and the
drawer open. No visible link or control is under 44px. Tiles read 26/460, 9/460, 5 (best 12),
113 across 16 topics, and 68% on 191. The weakest domain was Kubernetes at 33% of 15. Up next
was `continue` on the most recent unmastered topic. Seeding every topic as mastered showed
`done`. Sort, filter, tab, search and Grid/List worked and persisted across a reload. The drawer
opened from a card, a row and a group pill; its filters, Esc, the backdrop and the close button
worked, and focus returned to the opener. Export downloaded a 6-key file. Importing that file
after `localStorage.clear()` with Replace restored the 6 values byte for byte; Merge kept an
extra key; a damaged value and a non-JSON file were refused in the alert region. Resets dismissed
changed nothing. Repeated `astro:page-load` passes and a storage event left the page's HTML
byte-identical. A Catalog → Progress ClientRouter round trip kept one binding per control. The
console had no errors.

**Tests.** `progress-surface.test.ts` (56 tests in eleven groups: CSS discipline, the depth
placement and the reduced-motion gate; honesty, including none of the prototype's invented
figures and one heat cell per topic; the `[hidden]` companions; no keys; the reads and the
writes; idempotent hydration; the routes; the resets; backup and restore; the drawer and the
view; layout, 44px and 320px containment). **Re-baselined in v2:** the tile ids (coverage,
mastered, streak, week, accuracy); a cell's label ships its title, not an empty span; the answer
store is read twice (`dueSummary` replaces `dueIds`); `localStorage` appears exactly twice, as
the `Storage` passed to `collectBackup` and `applyBackup`; `.pg-doms` became `.pg-grid`; the
facts come from `cell.dataset.*` / `domEl.dataset.*`. New: `progress-view.test.ts` (29 tests:
filter, sort, numbers, levels and the `ip:ui:v1` round trip).

---

## 16. Reader settings + typography (`ip:reader:v1`, the Aa Reader panel)

**Decision (2026-12-15, the user).** Readers choose how the site reads: font style, text size,
line spacing, reading width, theme, accent colour and a few style options, in one panel behind the
header's **Aa** button, which replaced the light/dark toggle (spec D11). The default face moves
from Inter to the **Red Hat** superfamily (D1). Four refinements ship for everyone (D3): a per-pack
line length, dark-scheme weight compensation, tabular slashed-zero numerals, and balanced headings
with pretty paragraphs. It shipped in three phases: **1** the foundation (store, pre-paint script,
font packs, themes and accents, the CSS wiring; the site switched to Red Hat with no new UI),
**2** the panel and its entry points, **3** this section and the cleanup.

- Spec (decisions D1–D12, authoritative on intent):
  `docs/superpowers/specs/2026-12-15-reader-settings-typography-design.md`.
- Plan (shared contracts C1–C4, tasks, gates):
  `docs/superpowers/plans/2026-12-15-reader-settings-typography.md`.
- Prototypes, real content in the Command theme, in `docs/superpowers/specs/assets/`:
  `2026-12-15-typography-gallery.html` (the 12 packs side by side), `2026-12-15-type-specimen.html`
  (one pack on a full article), `2026-12-15-reader-settings.html` (the approved panel) and
  `2026-12-15-type-packs.js` (the pack definitions all three use). They load Google Fonts **for
  preview only**; production self-hosts (§16.7).
- Where the code and the spec disagree, **the code is authoritative**. Known differences: the
  controller is `src/scripts/reader-panel.ts` (spec §7 says `src/scripts/reader.ts`); spec §5's
  `--prose-leading` and `--prose-weight` do not exist, because `.prose` reads `--pack-lh` +
  `--lh-offset` and `--pack-bw` / `--pack-bw-dark` directly; a pack linked before first paint
  preloads its body **and** heading faces (spec §6: the body face); the font build is its own
  step after sync (spec §6: "run by sync / build"); the `cw` values are the re-measured ones in
  §16.3, not spec §5's prototype figures; and the pack ids live in the import-free
  `reader-pack-ids.ts`, so the shared client bundle never carries the pack table.

### 16.1 The store

`src/lib/reader.ts` (§5) keeps one JSON value under **`ip:reader:v1`**, with `stores.ts`'
conventions: SSR-safe, never throws, and every field coerced on read (`coerceReader`), so a
corrupt or hand-edited value falls back field by field instead of wedging the page.

| Field | Values | Default | On `<html>` (§16.2) |
| --- | --- | --- | --- |
| `v` | `1` | — | — |
| `font` | a pack id (§16.3) | `redhat` | `data-font` |
| `size` | `s` `m` `l` `xl` | `m` | `data-text-size` |
| `lh` | `tight` `normal` `loose` | `normal` | `data-lh` |
| `cpl` | an integer 45–130 (`CPL_MIN`, `CPL_MAX`); a finite number is rounded and clamped | `77` (`CPL_DEFAULT`) | `style="--reader-cpl: N"` |
| `theme` | `system` `dark` `light` `sepia` `midnight` | `system` | `data-theme-pref`; resolved into `data-theme` and `data-scheme` |
| `accent` | `orange` `blue` `green` `violet` `rose` `mono` | `orange` | `data-accent` |
| `corners` | `sharp` `soft` `round` | `soft` | `data-corners` |
| `compact` | boolean | `false` | `data-density` `comfortable` / `compact` |
| `ligatures` | boolean | `false` | `data-ligatures` `off` / `on` |
| `motion` | `auto` (follow the OS) `reduced` | `auto` | `data-motion` |

**API.** `READER_KEY`, `READER_DEFAULTS` (frozen), `coerceReader(raw, fallback?)`, `readReader()`,
`writeReader(patch)`, `resolveTheme(pref, prefersLight)`, `schemeOf(theme)`, `htmlState(prefs,
prefersLight)` (the attributes, the cpl and the theme colour), `applyToRoot(root, prefs,
prefersLight)`, `systemPrefersLight()`, `buildPrePaintScript(opts)`, `THEME_COLOR` and
`READER_CHANGE_EVENT` (`"reader:change"`). `writeReader` merges the patch into the stored prefs and
coerces with the **current** prefs as the fallback, so a bad patch field is ignored rather than
reset. Then it persists, calls `applyToRoot(document.documentElement, …)` and dispatches
`CustomEvent("reader:change", { detail: ReaderPrefs })` on `document`. A full storage still
updates the page; the choice is just not kept.

**The migration runs once.** The first read that finds no `ip:reader:v1` (`readReader()` or the
pre-paint script, which mirror each other) builds one from the two legacy keys. `ip:theme`
`"light"` or `"dark"` becomes `theme` (an explicit choice stays explicit; anything else, absent
included, is `system`). `ip:prefs:v1.textSize` `s`, `m` or `l` becomes `size` (else `m`). Every
other field is its default. It writes `ip:reader:v1` and, **only if that write succeeded**,
removes `ip:theme`, so a full storage never loses the old choice. A present but corrupt
`ip:reader:v1` reads as the defaults and never migrates again. `ip:prefs:v1` keeps `zen` and
`routeCollapsed`; its `textSize` is legacy and no longer written (§5). `data-zen` is not the
reader's: it stays `ip:prefs:v1.zen`, owned by `tools.ts` and its own inline script (§15.7).
`backup.ts` needed no change, because it already round-trips every `ip:*` key. **Nothing else
reads `ip:theme`**: the Phase 3 sweep found it only in the migration, its tests and `backup.ts`'
comment and fixtures.

### 16.2 The `<html>` attributes and the pre-paint flow

Plan contract C1. Everything visual is CSS keyed off these, with no JS layout work at paint.

| Attribute | Values | Meaning |
| --- | --- | --- |
| `data-theme` | `dark` `light` `sepia` `midnight` | the **resolved** theme. System is already decided: `prefers-color-scheme: light` gives light, anything else dark ("dark when unknown", as before) |
| `data-scheme` | `dark` `light` | the theme's family: dark for dark and midnight, light for light and sepia. Every scheme-dependent selector keys on it (§8), and so does Tailwind's `dark:` (§1) |
| `data-theme-pref` | `system` and the four | the stored choice |
| `data-accent` | the six accents | §16.5 |
| `data-font` | a pack id | selects the pack sheet's `html[data-font="<id>"]` variables (§16.3) |
| `data-text-size` | `s` `m` `l` `xl` | `--size-k` (§16.4) |
| `data-lh` | `tight` `normal` `loose` | `--lh-offset` |
| `data-corners` | `sharp` `soft` `round` | the `--radius-*` scale |
| `data-density` | `comfortable` `compact` | `--gap-k`, and the compact header height |
| `data-ligatures` | `off` `on` | `--code-features` |
| `data-motion` | `auto` `reduced` | Reduce motion & 3D |
| `--reader-cpl` | 45–130, unitless | inline `style` on `<html>`; the measure |

**The flow.** BaseLayout's `<head>` carries, in order: the default pack's stylesheet
(`<link rel="stylesheet" href="/fonts/redhat.css" data-pack="redhat">`) and preloads of its two
reading faces, `<meta name="theme-color">`, then `<script is:inline set:html={prePaint}>`.
`prePaint` is `buildPrePaintScript({ packs, defaultPack })`, built at build time from `PACKS`:
each pack's id, `packStylesheetHref(id)` and `packPreloadHrefs(id)`. The result is a self-contained
ES5 IIFE that embeds its constants as JSON (`<` escaped, so no value can close the `<script>`) and
mirrors `coerceReader`, `migrateLegacy`, `resolveTheme` and `htmlState`. It:

1. reads the prefs (or migrates and persists them, exactly like `readReader`), resolves the
   theme, writes every C1 attribute that differs plus `--reader-cpl`, and sets the theme-color
   meta from `THEME_COLOR` (`#08090a` / `#f6f7f9` / `#f4ecdc` / `#000000`);
2. links the chosen pack if no `link[data-pack="<id>"]` exists yet. **While
   `document.readyState === "loading"` it `document.write`s** `<link rel="stylesheet"
   href="/fonts/<id>.css" data-pack="<id>">` plus one `<link rel="preload" as="font"
   type="font/woff2" crossorigin="anonymous">` per body and heading face. Those links are
   parser-inserted in `<head>`, so they are **render-blocking**, like the default pack's static
   link, and a non-default pack paints with no font flash. Once the document has loaded it appends
   a `<link>` instead and writes no markup. For Red Hat it does nothing: the static link is already
   there. The only markup it can write comes from the build-time constants, selected by an id that
   was checked against the pack list, so no stored value ever reaches the markup;
3. keeps its apply function on `window.__readerApply` and binds two listeners once per window
   (`window.__readerBound`, so running it twice adds nothing). **`astro:before-swap`** stamps the
   attributes and `--reader-cpl` onto the incoming document's `<html>`, so the swap copies them
   across in one step and no observer ever sees an `<html>` without them. It also copies every
   loaded `link[data-pack]` into the incoming `<head>`, so the swap keeps the loaded element
   instead of dropping it and linking it again, which would flash. **`astro:after-swap`** re-applies
   (the meta, a pack link, any attribute the swap still lost).

After first paint `writeReader()` owns every change. `applyToRoot` sets the same attributes and
the meta, writes only what differs (so the study page's mermaid observer, which watches
`data-theme`, `data-scheme` and `data-font`, re-renders only on a real change), and appends a
`<link data-pack>` for a newly chosen pack. Every face is `font-display: swap`, so a live switch
may swap briefly; on a reload the sheet and its preloads are already in place before first paint
(step 2). **CSP:** the script's text is the same on every page, so
`gen-csp-headers.mjs` hashes one stable value and `script-src` stays hash-only. `reader.test.ts`
runs the script in `node:vm` against a fake document, storage and `matchMedia`, and compares it
with `htmlState` for empty storage, a light OS, a stored lexend + sepia + xl + cpl 110, and
corrupt JSON. It also covers the migration, the `document.write` (a non-default pack while
loading, nothing for the default, an append after load), one listener after two runs, and both
swap hooks.

### 16.3 The font packs

`src/data/reader-packs.json` is the one table, in display order (Red Hat first, then the gallery
order). `reader-packs.ts` types it and adds `getPack`, `packPreloadHrefs` and `fontStack`;
`reader-pack-ids.ts` holds `PACK_IDS`, `DEFAULT_PACK`, `isPackId` and `packStylesheetHref` (§5).
Each pack names four **role** families: `ui` (chrome, buttons, MCQ options), `body` (prose),
`head` (h1–h3, stat numbers) and `mono` (code, micro labels, badges). The rest is tuning that
makes each face read at a comparable size and line length.

| id | Label (kind) | Head / Body / Mono | px | lh | cw |
| --- | --- | --- | --- | --- | --- |
| `redhat` **default** | Red Hat (Superfamily) | Red Hat Display / Red Hat Text / Red Hat Mono | 18.5 | 1.65 | 0.4612 |
| `inter` | Inter (Today's site) | Inter / Inter / JetBrains Mono | 18 | 1.7 | 0.506 |
| `inter-tuned` | Inter tuned (Sans) | Inter / Inter / JetBrains Mono | 18 | 1.68 | 0.508 |
| `geist` | Geist (Sans) | Geist / Geist / Geist Mono | 18 | 1.68 | 0.4762 |
| `plex` | IBM Plex (Sans) | IBM Plex Sans / IBM Plex Sans / IBM Plex Mono | 18.5 | 1.65 | 0.476 |
| `editorial` | Newsreader (Serif) | Newsreader / Source Serif 4 / JetBrains Mono | 19 | 1.62 | 0.5 |
| `literata` | Literata (Serif body) | Inter / Literata / Fira Code | 18 | 1.66 | 0.51 |
| `atkinson` | Atkinson (Hyperlegible) | Atkinson Hyperlegible Next / Atkinson Hyperlegible Next / Atkinson Hyperlegible Mono | 18.5 | 1.65 | 0.4612 |
| `lexend` | Lexend (Accessible) | Lexend / Lexend / Fira Code | 17 | 1.72 | 0.4943 |
| `grotesk` | Space Grotesk (Display) | Space Grotesk / Inter / Space Mono | 18 | 1.7 | 0.508 |
| `fraunces` | Fraunces (Display serif) | Fraunces / Instrument Sans / JetBrains Mono | 18 | 1.66 | 0.4762 |
| `terminal` | Mono heads (Mono-forward) | JetBrains Mono / Inter / JetBrains Mono | 18 | 1.7 | 0.508 |

The UI face is the body face except in three packs: `editorial` and `literata` use Inter, and
`terminal` uses JetBrains Mono. `px` is the body size at Medium, `lh` the Normal leading, and `cw`
the face's **measured** em-width per character on real prose (the median full line, counted per
character with Ranges). Phase 1 re-measured `cw` against the self-hosted files, and every pack
lands within ±2 characters of the target at 60 and 77. The other fields: `bodyW` / `bodyWDark`
(400 / 380 for Red Hat; Lexend 350 / 320; `editorial`'s thin serif is the one pack that **gains**
weight on dark, 400 / 420), `headW` / `h3W`, `track` (h2 tracking), `h2` / `h3` (size as a ratio
of the body), `bodyFeat` / `headFeat` (`inter-tuned` sets `"cv05" 1, "cv08" 1, "ss03" 1` on both;
`grotesk` and `terminal` set `"cv05" 1, "cv08" 1` on the body), `headVar` (`fraunces` sets
`"SOFT" 60`), and `name`, `tagline`, `best` for the panel. `current: true` marks `inter`, the
pre-reader site.

**Contract C2, the pack variables.** Each pack's generated sheet declares one
`html[data-font="<id>"]` block (0,1,1), which beats the `:root` fallbacks in global.css's READER
SETTINGS block. Those fallbacks are system faces with Inter's tuning, and they show only if a
sheet fails to load.

| Variable | From | Read by |
| --- | --- | --- |
| `--font-ui` / `--font-body` / `--font-head` / `--font-mono` | the four roles, as `fontStack()` stacks (the family, then a sans, serif or mono fallback) | `body` and Tailwind `font-sans` / `.prose` / `h1, h2, h3` / `pre`, `code`, `kbd`, `.font-mono` and every former `theme("fontFamily.mono")` |
| `--pack-px` | `px` | `--prose-body` |
| `--pack-lh` | `lh` | the prose leading (and `li`, `.pd-panel`, `.pd-cliff`, the study page) |
| `--pack-bw` / `--pack-bw-dark` | `bodyW` / `bodyWDark` | `.prose` weight; `[data-scheme="dark"] .prose` |
| `--pack-hw` / `--pack-h3w` | `headW` / `h3W` | `.prose h2` / `h3` weight |
| `--pack-track` | `track` | h2 `letter-spacing`; h3 takes × 0.55 |
| `--pack-h2` / `--pack-h3` | `h2` / `h3` | `font-size: calc(1em * …)`, so a size step scales the headings too |
| `--pack-bfeat` / `--pack-hfeat` | `bodyFeat` / `headFeat` | `font-feature-settings` on the prose / the headings |
| `--pack-hvar` | `headVar` | the headings' `font-variation-settings` |
| `--pack-cw` | `cw` | `--measure` |

The default pack's block also matches `html:not([data-font])`, so Red Hat still applies with
JavaScript off. No source file names a family outside the packs: `font-literals.test.ts` fails on
any `Inter` or `JetBrains Mono` family literal under `src/` (comments, the pack tables and tests
excepted), because such a literal fails silently: the page builds, paints in the system face and
ignores the reader. `reader-packs.test.ts` checks the table itself (12 unique ids equal to the
union, Red Hat first and default, every role family defined in `font-faces.json`, weights the faces
can render, a plausible `cw`, the preload rule, the fallback rules).

### 16.4 How the settings become CSS

The CSS half lives in global.css's **READER SETTINGS** block (after the token and accent blocks),
the `.prose` rules and the last block in the file. `contract.test.ts` checks the text-size
formula and its four steps, the measure and the study page's leading and gap against this section.

**Text size.** One declaration, on `:root`, in rem so a browser font-size setting still scales it:

`--prose-body: calc(var(--pack-px) * var(--size-k) / 16 * 1rem)`

| `data-text-size` | `--size-k` | equivalent | Red Hat |
| --- | --- | --- | --- |
| `s` | `--size-k: 0.8889` | 16px | 16.4px |
| `m` | `--size-k: 1` | 18px | 18.5px |
| `l` | `--size-k: 1.1111` | 20px | 20.6px |
| `xl` | `--size-k: 1.2222` | 22px | 22.6px |

S / M / L / XL are the 16 / 18 / 20 / 22px equivalents, **scaled per pack**: the step multiplies
the pack's own M size, so Lexend's M is 17px and Newsreader's 19px. `.prose`, `.pd-panel` and
`.pd-cliff` read it (§15.8), and nothing else declares `--prose-body`.

**Leading.** `.prose` is `line-height: calc(var(--pack-lh) + var(--lh-offset))`, with
`--lh-offset` -0.14 / 0 / +0.2 for Tight / Normal / Loose. List items sit 0.2 under it
(`calc(var(--pack-lh) + var(--lh-offset) - 0.2)`); `td`/`th` 1.45 and `pre` 1.55 stay fixed. The
study page's desktop leading is `calc(var(--pack-lh) + var(--lh-offset) - 0.02)`, 0.02 under
`.prose`, which is the shipped 1.68 on the `:root` fallbacks and 1.63 for Red Hat (§15.10).

**Weight.** `.prose` is `font-weight: var(--pack-bw)`, and `[data-scheme="dark"] .prose` is
`var(--pack-bw-dark)`, because light ink on a dark ground reads heavier. `<strong>` stays 650.

**Measure.** On `:root`:

`--measure: calc(var(--reader-cpl) * var(--pack-cw) * var(--prose-body))`

`--reader-cpl` characters of the pack's body face at its reading size: a plain length, so unlike
the old `ch` value it does not depend on the font of the element that reads it. In the prototype
Red Hat held 8.4–8.5 px per character from 60 to 130 cpl, so one constant per pack is accurate to
about ±1.5% (spec §5).
`--measure-wide` (80ch) and `--measure-narrow` (60ch) are unchanged, and the `max()` floor and the
right-only `--prose-bleed` still combine with it as §8 describes. The study page's `.sp-doc` is
`calc(var(--measure) + 3rem)` wide (§15.10).

**Numerals.** `font-variant-numeric: tabular-nums slashed-zero` on `.prose table`, `.prose pre`,
`.prose code`, `kbd`, `.num` and `[data-num]`, and the existing tabular sites added
`slashed-zero`.

**Ligatures.** `pre`, `code`, `kbd` and `.font-mono` read `font-feature-settings:
var(--code-features)`. The default is `"calt" 0, "liga" 0`, so `=>` and `!=` show as typed;
`[data-ligatures="on"]` sets it to `normal`.

**Corners.** `--radius-sm/-md/-lg/-xl` are 8 / 10 / 14 / 18px on Soft (the `:root` values, §8).
`[data-corners="sharp"]` sets 3 / 4 / 6 / 8px and `[data-corners="round"]` 11.2 / 14 / 20 / 24px.
`--radius-full` and the roughly 100 hard-coded micro radii on chips, keycaps and dots stay put.

**Compact.** `[data-density="compact"]` sets `--gap-k` to 0.75. The prose paragraph, list and
heading margins are multiplied by it (`calc(1.15em * var(--gap-k))`, `calc(2.75em *
var(--gap-k))` …), and so is the study page's 1.35em desktop gap (`calc(1.35em * var(--gap-k))`).
The header height drops to `3.125rem` (§7). Panels keep their padding.

**Motion.** `html[data-motion="reduced"]` ("Reduce motion & 3D") does what the OS
`prefers-reduced-motion: reduce` does. depth.css's gated selectors open with
`:where(:root:not([data-motion="reduced"]))`, and `depth.ts`'s tilt gate checks the attribute
(§14). Every other motion rule on the site sits behind `prefers-reduced-motion: no-preference`,
which an attribute cannot switch off, so global.css's **last** block neutralises them after the
fact: near-zero `animation-duration` and `transition-duration` with a single iteration (an
entrance still lands on its end state), no smooth scroll, and no view transitions, mirroring
Astro's own reduced-motion rule. quickcheck.css mirrors its own `reduce` block. JS motion asks
`prefersReducedMotion()` (`motion.ts`, §5), which ORs the attribute and the OS.
`theme-css.test.ts` gates the block, including that it comes after every motion rule.

**Headings and paragraphs.** `text-wrap: balance` on headings and `pretty` on `p` / `li` were
already there and stay.

### 16.5 Themes × accents

| Theme | Scheme | `--color-bg` (theme-color) | Character |
| --- | --- | --- | --- |
| `dark` | dark | `#08090A` | Command dark: layered zinc (`:root, [data-theme="dark"]`, §8) |
| `light` | light | `#F6F7F9` | Command light (§8) |
| `sepia` | light | `#F4ECDC` | warm paper: parchment grounds, brown ink (`#2B2218`), a deeper orange (`#A63C08`), warm brown shadows, light's orange gradient fill |
| `midnight` | dark | `#000000` | true black for OLED: white ink, brighter feedback colours, **stronger** hairlines (`rgba(255, 255, 255, 0.16)` / `0.28`), because dark's zinc steps are too close to black; dark's orange |

Sepia and midnight are **full** token blocks, placed after the light block. Each overrides every
themed token the dark block declares and sets its own `color-scheme` (`theme-css.test.ts`).
Sepia's categorical `--accent-*` colours are light's, deepened about 7% for its darker ground.

**Accents.** Orange (Command) is the default, and it is the theme blocks themselves. The other
five override **only the nine accent tokens** (`--color-primary`, `--color-primary-hover`,
`--color-primary-contrast`, `--color-accent`, `--color-accent-soft`, `--color-focus`,
`--color-glow`, `--grad-primary`, `--color-on-grad`), in three rows each, so 15 blocks:
`[data-scheme="dark"][data-accent="X"]` (dark and midnight), `[data-scheme="light"][data-accent="X"]`
(light), and `[data-theme="sepia"][data-accent="X"]` (light's gradient, with the text tokens a
step deeper for the parchment). `[data-scheme][data-accent]` weighs (0,2,0) and beats every theme
block. The sepia rows have the same weight and come after the light rows, so source order makes
them win. Derived tokens: `--color-focus` is the primary, `--color-accent-soft` the primary at 11%
(9% in a light scheme) and `--color-glow` the first gradient stop at 15% (10%).

| Accent (panel name) | Dark + midnight: primary · accent · gradient | Light: primary · accent · gradient | Sepia: primary · accent |
| --- | --- | --- | --- |
| `orange` (Command orange) | `#FF7A1A` · `#FFB020` · `#FF7A1A → #FFB020` | `#C2410C` · `#B45309` · `#F26B0F → #F5A300` | `#A63C08` · `#8F4A06` |
| `blue` (Ocean blue) | `#4C9DFF` · `#38D6FF` · `#2F8CFF → #38D6FF` | `#1A5CC8` · `#0E6F8A` · `#2F7BF5 → #22C5EE` | `#1A55B5` · `#0D6178` |
| `green` (Forest green) | `#34C77F` · `#9BE15D` · `#1FBF75 → #9BE15D` | `#11713A` · `#4D7C0F` · `#16A34A → #84CC16` | `#0F6A35` · `#476F0D` |
| `violet` (Grape violet) | `#A285FF` · `#D16BFF` · `#9470FF → #D16BFF` | `#6236D6` · `#9333B8` · `#9470FF → #D48CFF` | `#5A31C4` · `#842EA6` |
| `rose` (Rose) | `#FF5C8A` · `#FF9F6B` · `#FF4D7D → #FF9F6B` | `#BE1855` · `#B4400F` · `#F43F72 → #FF8A5C` | `#AE1650` · `#A23A0D` |
| `mono` (Graphite) | `#E6E8EB` · `#B6BAC1` · `#F2F3F5 → #A9AEB6` | `#1F2329` · `#4A505A` · `#2A2E35 → #6B717C` | `#2B2218` · `#54473A` |

§8's two-label rule holds in every cell. `--color-primary-contrast` labels solid fills: near-black
(`#0C0E12`) in every dark row and white in every light and sepia row, where the primaries are deep.
`--color-on-grad` labels gradient fills: near-black everywhere except Graphite's light and sepia
rows, whose gradient is dark enough to need white. Violet's light gradient starts at the lighter
`#9470FF`, so the near-black label clears 5.54:1.

**The AA guarantee.** `tokens-contrast.test.ts` computes it from the hexes, with no browser:

- in each of the four themes, `--color-text`, `--color-text-muted` and `--color-primary` at
  ≥4.5:1 on all four grounds (`--color-bg`, `--color-bg-2`, `--color-surface`,
  `--color-surface-2`), `--color-text-faint` on `--color-bg`, and `--color-primary-contrast` on
  the four solid fills;
- **the theme × accent matrix**, 4 resolved themes × 6 accents (24 cells), each with the token set
  the cascade really gives (theme block, then the scheme row, then sepia's row): `--color-primary`
  and `--color-accent` at ≥4.5:1 on all four grounds, `--color-primary-contrast` on
  `--color-primary`, and `--color-on-grad` on both `--grad-primary` stops.

`theme-css.test.ts` adds the shape: one block per accent per scheme plus sepia, each declaring
exactly the nine tokens, each sepia row after its light row, and no `[data-theme="light"]` selector
outside the light token block in global.css, depth.css and quickcheck.css.

### 16.6 The Aa Reader panel

| Piece | File | Ships |
| --- | --- | --- |
| Markup | `src/components/ReaderPanel.astro`: static, no hydration; mounted once by BaseLayout after `#tools-live`, not persisted (it closes on navigation) | HTML + its `<style is:global>` |
| Controller | `src/scripts/reader-panel.ts` (`<script src>` in BaseLayout's `<head>`) | initial bundle, vanilla |
| Pure helpers | `reader-panel.ts`' named exports `widthNote`, `presetFor`, `fillPercent`, `sizeLabel`, `estimateCpl` and the `WIDTH_PRESETS` / `SIZE_LABELS` / `LEADING_OFFSET` tables (`src/lib/reader-panel.test.ts`) | with the controller |
| Button, width and dock | BaseLayout (`#reader-btn`; `--reader-panel-w`, `--reader-dock`) | HTML + the global style |

**Markup.** `div#reader-panel.rp` with `role="dialog"`, `aria-modal="false"` and
`aria-labelledby="reader-panel-title"` ("Reader settings", "Changes apply instantly", and a ×
button named "Close reader settings"), plus `div#reader-scrim`. The form is native radios,
checkboxes, a range and buttons in labelled fieldsets, so the arrow keys, labels and focus come
from the platform; the inputs are visually hidden, and their tiles show the focus ring. The
sections, in order:

1. **Font style.** 12 radio tiles, rendered at build time from `PACKS`: "Aa" in the pack's heading
   stack and weight (and variation), the label in its body stack, and the kind line. Red Hat has a
   Default tag, and Inter's kind is "Today's site". Each radio carries the pack's `px`, `lh`, `cw`,
   name, tagline and best-for as `data-*`, so the controller never needs the pack table. A one-line
   description of the selected pack sits below.
2. **Text size.** S / M / L / XL; the legend's output reads like "Medium · 18.5px" (`sizeLabel`).
3. **Line spacing.** Tight / Normal / Loose; the output is the leading, like "1.65×".
4. **Reading width.** `<input type="range" name="cpl" min="45" max="130" step="1">` with
   `aria-valuetext="N characters per line"`, four presets (Narrow 60, Standard 77, Wide 95, Widest
   130; `aria-pressed`), the readout and a note.
5. **Theme.** System, Dark, Light, Sepia and Midnight as mini previews; under System the output
   says which theme it resolves to now.
6. **Accent colour.** Six swatches named Command orange, Ocean blue, Forest green, Grape violet,
   Rose and Graphite.
7. **Style.** Corners (Sharp / Soft / Round radios), then three switches: Compact layout, Code
   ligatures (with a live `x -> y != null` sample) and Reduce motion & 3D.

The footer reads "Saved on this device" beside **Reset to defaults**, which is
`writeReader(READER_DEFAULTS)`. Text colours are AA tokens. The only literal colours are previews
of other settings: the theme minis and the accent swatches (each accent's dark gradient stops).
Tiles use the `--radius-*` tokens, so the corner setting previews itself.

**Behaviour.** Every change applies at once and persists: a form `change` is one `writeReader(…)`.
The slider's `input` only moves `--reader-cpl` on `<html>` (a live column, no store write), and
its `change` writes it. A drag that ends without a `change` is undone on close. The readout is
"N chars · W px": W is the page's reading column (the first rendered `#main .prose`), or on a
page with no article a hidden probe that is `--measure` wide, capped at the space `<main>` really
has. N is `estimateCpl(W, cw, prose px)`, a cheap estimate with no per-character walk. The note
(`widthNote`) is **"Limited by screen width."** when the column holds more than 3 characters fewer
than asked, otherwise a comfort note above 95 ("long") or below 55 ("short"). The form reflects
`readReader()` on open, on every `reader:change`, on a `storage` write of `ip:reader:v1` from
another tab, and when the OS scheme flips under System (which also re-applies `<html>`: spec D12,
the System theme follows the OS live). The **first open links all 12 pack stylesheets**, so each
tile previews its real faces: a one-off cost, paid only by readers who open the panel, and the
pre-paint script's `astro:before-swap` hook carries the links across navigations.

**Open, close, focus.** The header button toggles it; the `reader:open` document event opens it.
Opening sets `html[data-reader-open]`, `aria-expanded="true"` on the button, and moves focus to
the checked font tile (after a still-open modal `<dialog>` such as the palette has closed and
restored its own focus). × and **Escape** close it and return focus to the button. Escape is
handled in the capture phase, only while the panel is open and no modal `<dialog>` is open to take
it, and it calls `preventDefault()`, so tools.ts' zen exit does not also fire. The scrim exists
only below 640px and closes the sheet without moving focus. `astro:before-preparation` closes it.
Document and window listeners bind once per window (`__ipReaderPanel`), and the panel, button
and scrim once per element (`dataset.bound`). `contract.test.ts`' keyboard gate lists
`reader-panel.ts` among the shell key sources: Escape is not a character key, so WCAG 2.1.4 does
not apply, and no single-character shortcut exists (§15.4).

**Layout by width.**

| Width | The panel |
| --- | --- |
| ≥1100px | **docked**: fixed under the header's right end, `--reader-panel-w: min(400px, 32vw)`. While `html[data-reader-open]` is set, `body` gets `padding-right: var(--reader-dock)` (the width plus a 16px edge and a 16px gutter) and the header pulls itself back over it, the way it spans the rail, so the Aa button stays above the panel and the reading column stays fully visible. The study page drops its outline column while docked (`OutlineRail.astro`), and its route column too below 1536px (`RoutePanel.astro`), where the article would otherwise fall under a 77-character measure |
| 640–1099px | a floating panel under the header's right end, `min(400px, 100vw - 24px)` wide, over the page; no reserve and no scrim |
| <640px | a **bottom sheet**: full width, `max-height: 82vh`, a grab handle, `env(safe-area-inset-bottom)` padding, the scrim behind it and page scroll locked; it slides up only without reduced motion |

**The button.** `button#reader-btn.app-ibtn.app-rbtn` (`aria-haspopup="dialog"`,
`aria-controls="reader-panel"`, `aria-expanded`), "Aa" in `--font-head` (decorative) plus the
label "Reader" and a visually hidden "settings", so the accessible name is "Reader settings". From
760px it is an input-styled pill with the label shown. Below 760px, and from 760 to 1023px on a
header that also carries the Study / Practice switch, it is a 44px icon button with the label
visually hidden (never removed), so the 56px row cannot overflow at 768.

**Entry points.**

| Where | What | Runs |
| --- | --- | --- |
| Header | the Aa button | toggles the panel |
| ⌘K Actions (`tools.ts`, registered after `zen`) | `reader-open` "Reader settings…" | dispatches `reader:open` |
| ⌘K Actions | `theme-system` / `-dark` / `-light` / `-sepia` / `-midnight`, "Theme: …" | `writeReader({ theme })` |
| ⌘K Actions | `text-size-s` / `-m` / `-l` / `-xl`, "Text size: …" (the old three ids are unchanged) | `writeReader({ size })` |
| ⌘K Actions | `width-narrow` / `-standard` / `-wide` / `-widest`, "Reading width: … (N)" | `writeReader({ cpl })` |
| Rail and drawer Tools | `button[data-action="reader-open"]`, "Reader settings" (`si-type` icon) | the `ip:action` event runs the action above (§7) |

The theme, size and width actions' hint reads "Current" on the active value. The palette lists
the first 20 actions on an empty query; `tools.ts`' 18 (the three tools, zen and these 14) plus
palette-loader's 3 built-ins are 21, so the last width preset is the one left to typing.
**Events:** `reader:open` (on `document`, no detail) opens the panel, and `reader:change` (on
`document`, `detail: ReaderPrefs`) follows every `writeReader`.

### 16.7 Font delivery

CSP is `font-src 'self' data:`, so no face may come from a CDN, and **the CSP did not change**.
Fontsource packages are `@fontsource-variable/` red-hat-display, red-hat-text, red-hat-mono,
inter, jetbrains-mono, geist, geist-mono, ibm-plex-sans, newsreader, source-serif-4, literata,
fira-code, atkinson-hyperlegible-next, atkinson-hyperlegible-mono, lexend, space-grotesk,
fraunces and instrument-sans, plus the static `@fontsource/` ibm-plex-mono (400 / 500 / 600) and
space-mono (400 / 700). **No source file imports any of them**: global.css's old Inter and
JetBrains Mono `@import`s are gone, and only the font build reads the packages.

- **`src/data/font-faces.json`**: family → package plus its faces (file, weight range, style).
  Latin subset only, normal style only, the variable `wght` file where one ships. Fraunces uses
  `fraunces-latin-soft-normal.woff2`, the file with the SOFT axis, so `"SOFT" 60` works. Each
  weight range is the package's real one, read from its own CSS (Red Hat Display 300–900, Text and
  Mono 300–700).
- **`scripts/build-font-packs.mjs`** (`npm run fonts`, and in `dev`, `build` and `check` after
  sync; §9) exports `buildFontPacks({ outDir = "public/fonts" })` and runs as a CLI. For every
  pack it copies the woff2 files of the pack's role families from `node_modules/<package>/files/`
  and writes `public/fonts/<id>.css`: one `@font-face` per face (`font-display: swap`, normal
  style, the weight range, and the `unicode-range` copied from the package's own CSS), then the C2
  block. A missing package or file, a face the package's CSS does not declare with a
  `unicode-range`, or a weight range that differs from that declaration **fails the build** rather
  than shipping a face that renders at the wrong weights. The output is
  deterministic, unchanged files are not touched, and it never deletes anything, because
  `public/fonts/` also holds committed assets.
- **Output** (gitignored, §9): 12 pack sheets plus 23 woff2 files, about 734 KB in all. The
  default costs **59 KB preloaded** (Red Hat Text and Display), 81 KB with Mono. Every other pack
  costs nothing until a reader chooses it, or opens the panel for the first time.
- **Tests.** `font-build.test.ts` runs the build into a temp dir: one sheet per pack, every
  `url()` exists, only referenced real woff2 files are copied, every C2 variable is declared for
  every pack and matches the table, every `@font-face` has `font-display: swap`, a weight and the
  latin range, faces only for the pack's own role families, and a second run writes identical
  sheets. Its stacks are checked against `fontStack()`.

## 17. Diagram components (system design)

Design: `docs/superpowers/specs/2026-12-16-system-design-diagram-components-design.md` (D1–D7).
System-design topics replace their Mermaid diagrams with hand-tailored, interactive figures, and
add new figures where the prose has none. `topics/**/concepts.md` stays the source of truth and is
never edited for this: each replacement claims exactly one ` ```mermaid ` block by hash.

Rollout is one topic at a time, in the order the owner marks topics revised. Topic 1,
`fundamentals-and-framework`, ships four figures: the RESHADED flow (replacing its single Mermaid
block), plus a latency ladder, an availability-nines composer and a saturation curve with Little's
Law, which are new.

Topic 2, `scalability-and-load-balancing`, replaces all 51 of its Mermaid blocks (flows, sequences
and state machines) and adds seven figures: six simulations (scaling curve, balancer arena, Maglev
table, flash-sale overload, token bucket, capacity calculator) and a GSLB flow with a globe view.
Block 24 (the hash ring) is a simulation that replaces its Mermaid block.

Topic 3, `caching-and-cdn`, replaces all 24 of its Mermaid blocks and adds seven figures: a
latency ladder with range rows, and six simulations (hit-ratio calculator, eviction playground,
stampede and its protections, hot-key load, HTTP freshness timeline, TTL jitter spread). Block 18
(edge hit and miss) carries a globe view: Tokyo user and edge, an illustrative regional parent in
Seoul, and an origin in US East.

Topic 4, `databases-sql-nosql-sharding-replication`, replaces all 42 of its Mermaid blocks and adds
nine simulations: quorum overlap (W + R > N, sloppy quorum), isolation anomalies by level, write
sharding (24,000 increments/s over N keys), B+tree depth, page-write amplification, N+1 round
trips, replication acknowledgement (async, one sync copy, all copies, majority), feed fan-out and
TrueTime commit-wait. Block 24 (range consensus) carries a quorum-geography globe with
illustrative placements. Its specs were built from an uncommitted rewrite of that topic's prose,
by the owner's choice.

Topic 5, `cap-theorem-and-consistency`, replaces all 14 of its Mermaid blocks and adds seven
simulations: majority under a partition, G-Counter and PN-Counter merges (with an illustrative
escrow split), a vector-clock comparator, Cassandra consistency levels across one or two data
centers, the new-old inversion and its read write-back, Merkle-tree repair, and session
guarantees. Block 1 (CAP partition) and block 13 (LOCAL_QUORUM in us-east and eu-west) carry
globes.

Topic 6, `message-queues-and-async`, replaces all 18 of its Mermaid blocks and adds eight
simulations: consumer-group lag (with a partition-lag 3D view), retry amplification and its
load, a stream capacity estimator, event-time windows with a watermark delay, acknowledge and
commit timing (plus SQS visibility), partition remap and hot-key salting, rebalance protocols
(plus the poll interval), and queue wait (Little's Law, M/M/1 wait, backlog drain). Like topic 4,
its specs were built from an uncommitted rewrite of the prose, by the owner's choice.

### 17.1 Files

| File | Role |
|---|---|
| `src/diagrams/schema.ts` | Spec types per family (`flow`, `ladder`, `nines`, `saturation`, `sequence`, `state`, `sim`) and `validateSpec(spec, topic, stem)`, which also checks text fit and route safety |
| `src/diagrams/text.ts` | `textWidth`, `wrap`: the width estimate `validateSpec` uses to reject text that overflows its box (title 13.5px semibold, other lines 11px mono at 0.6em, 20px of padding) |
| `src/diagrams/sim/*.ts` | Pure simulation math (`scaling`, `ring`, `maglev`, `capacity`, `overload`, `arena`, `geo`, `cache`, `db`, `consistency`, `mq`), shared by the build renderers, the client and the 3D views |
| `src/diagrams/hash.ts` | `normalizeMermaid`, `mermaidHash`. Build time only (`node:crypto`). |
| `src/diagrams/math.ts` | The source's formulas and the plot geometry. Pure, shared by the renderers and the client, so the static figure and the live one agree. |
| `src/diagrams/registry.ts` | `import.meta.glob("./system-design/*/*.ts")` → `SPECS`, `byHash(topic, hash)`, `anchored(topic)` |
| `src/diagrams/render/*.ts` | `frame.ts` (shared chrome, `esc`, button groups, markers, the optional 2D/3D toggle) plus one renderer per family. `graph.ts` holds the shared node/edge markup and orthogonal routing; `sim.ts` dispatches to `sim-<kind>.ts`; `sim-cache.ts` holds topic 3's six cache sims, `sim-db.ts` topic 4's nine, `sim-consistency.ts` topic 5's seven and `sim-mq.ts` topic 6's eight. `sim-cache.ts` also exports the shared `slider()` and `symLabel()`. Each is a pure function from spec to HTML string and is deterministic. |
| `src/diagrams/system-design/<topic>/<stem>.ts` | One spec per figure. A replacement is named `NN-…`; a new figure is named `new-…`. |
| `plugins/rehype-mermaid.mjs` | Replaces a matching block with `renderSpec(spec)` and inserts the anchored specs (§17.3) |
| `src/scripts/diagrams.ts` | Client wiring, idempotent via `data-dg-ready` on `astro:page-load`. It imports only `math.ts`, never specs. Sims and 3D views load as lazy chunks from `src/scripts/dg/` (`index.ts` maps each sim kind to its module, e.g. the six cache kinds to `cache.ts` and the nine database kinds to `db.ts`, the seven consistency kinds to `consistency.ts`, the eight messaging kinds to `mq.ts`; `globe.ts`, `bars3d.ts` and `lag3d.ts` are the WebGL views). |
| `scripts/diagram-blocks.mjs` | `node scripts/diagram-blocks.mjs <topic> [--json] [--only 3,7-9]`: every Mermaid block with its index, line, hash, heading and the spec that claims it |
| `src/styles/diagrams.css` | The Instrument look: tokens only (§8), so every theme and accent applies |

The study page imports `@/styles/diagrams.css` and loads `@/scripts/diagrams` as a module, a
bundled file rather than an inline script, so the CSP hashes are unchanged.

### 17.2 Spec identity and drift

- **Hash.** CRLF → LF, trim every line, drop blank lines, SHA-256, first 16 hex chars.
  - Whitespace-only edits keep a spec matched.
  - Any other edit unmatches it, and the page falls back to `<pre class="mermaid">`. A page never
    shows a stale picture.
- **Sources.**
  - `source: { kind: "mermaid", hash, heading }` replaces the matching block in place.
  - `source: { kind: "new", heading, placement }` inserts a new figure after the heading (skipping
    one leading paragraph) or at the end of its section. A section ends at the next thematic break
    or the next heading of equal or higher rank. The anchor may be a `##`, `###` or `####`
    heading.
  - Anchor matching ignores curly versus straight quotes (`plainQuotes`), because smartypants
    curls a heading such as "Little's Law" before the plugin runs.
  - Same-anchor figures keep their spec order.
- **Drift test** (`src/lib/diagrams-render.test.ts`) reads `topics/system-design/*/concepts.md`.
  - It fails on an invalid spec, on two specs claiming one hash, and on a `new` spec whose heading
    is gone.
  - It only reports (`console.warn`) a stale replacement or a Mermaid block with no spec yet,
    because the fallback is safe and content is edited in parallel.

### 17.3 Markup contract

Every figure has this shape:

```html
<figure class="dg dg-<family>[ dg-r]" data-dg="<topic>/<stem>" data-family="<family>" style="--dg-minw:<px>">
  <figcaption class="dg-head">…title, family label…</figcaption>
  <div class="dg-controls">…<div class="dg-group" role="group"> of <button aria-pressed>…</div>
  <div class="dg-canvas"><svg class="dg-svg dg-wide">…</svg><svg class="dg-svg dg-narrow">…</svg></div>
  <p class="dg-cap" aria-live="polite">…</p>
  …family extras…
  <details class="dg-text"><summary>Text version</summary><ol>…</ol></details>
</figure>
```

- **Static first.** The build markup is the complete default state. The client only reacts to
  controls, and reads everything from `data-*`.
  - **flow**: `button[data-mode][data-on][data-caption]`, `.dg-n[data-id]`, `[data-from][data-to]`.
    Each SVG has its own `data-uid`, and its markers are `<uid>-a` and `<uid>-a-on`. The narrow
    SVG's uid ends in `-n`, so ids stay unique.
  - **ladder**: `button[data-view]` (the figure's `data-view` switches the value labels in CSS),
    `button[data-cmp][data-rows][data-caption]`, `.dg-row[data-i]`.
    - A row with `nsMax` is a range: a solid bar to `ns` and a faint `.dg-bar-range` to `nsMax`,
      with the value label after the far end. `maxNs` sets the scale's right end.
    - `budget` (the vertical line) and the human-scale view are optional. The View buttons
      appear only when every row has `human` and the spec has `humanCaption`.
  - **nines**: target `button[data-i][data-year][data-month][data-day]`, readouts `[data-k]`,
    `.dg-nrow[data-i]`, the composer `[data-kind]`, `[data-k=n|a|total|formula]` and `[data-ex]`.
  - **saturation**: `input[data-k=rho][data-band][data-cap-curve][data-cap-band]`, and each SVG's
    `data-geom="x0 x1 yTop yBot"` for its `.dg-dot` and `.dg-guide`. Little's Law uses
    `[data-k=tp|lat|inflight]`.
  - **flow** (topic 2 additions): node `shape` (`store`, `decision`, `pill`) and `tone`; edge
    `label` and `dashed`; `groups`; a mode may light an explicit `edges` list (`data-edges`)
    instead of every edge between lit nodes. Edges are routed orthogonally from `fromSide`/`toSide`
    hints, or follow a hand `d` path. The client sets `fig.dataset.mode` and dispatches `dg:mode`.
  - **sequence**: Prev / Next / Play / All over `steps` (messages, replies, lost messages, self
    calls, notes) grouped into optional frames. Play advances every 1600 ms and stops when the
    figure leaves the page. Phones get a numbered step list instead of lanes.
  - **state**: one button per event; only events valid in the current state are enabled; Reset
    returns to the initial state. The phone layout drops edge labels (the buttons name them).
  - **Shapes.** `box` (default), `store`, `decision` and `pill` (a start or end point). A pill
    uses the same 6px corners as a box and centres its text; every other shape is left-aligned.
  - **Static flows.** A flow with one mode has no control row and draws everything in the
    neutral style (`.dg-e.is-plain`: solid, no animation); orange "lit" edges only appear where
    a mode selects them. Its caption drops the reserved two-line height.
  - **Size.** A wide SVG never upscales: `max-width: min(100%, var(--dg-w))`, with `--dg-w` set
    to the viewBox width, so diagram text stays at its designed size (13.5px titles) on wide
    columns and neighbouring figures match.
  - **sim**: `data-sim="<kind>"` selects the lazy module. Each sim renders its full default state
    at build time and reads its inputs from `data-*` on its controls.
    - Topic 3 kinds: `hitratio`, `eviction`, `stampede`, `hotkey`, `freshness`, `jitter`.
    - Class prefixes are per sim (`dg-hr`, `dg-ev`, `dg-sp`, `dg-hk`, `dg-fr`, `dg-jt`).
      `dg-st` belongs to the sequence family's steps, so the stampede uses `dg-sp`.
    - Stacked sliders in one sim share a label width sized to its longest label, so the tracks
      line up. A legend keeps each swatch on the same line as its words.
    - At `@container dg (max-width: 600px)` a slider's label takes its own line, the track
      flexes, and the value (min 4.5em, right-aligned) stays beside the track, so it never wraps
      onto a line of its own (all topics).
    - A sim's readout and panels share the caption's side margins, including on phones.
    - Topic 4 kinds: `quorum`, `isolation`, `writeshard`, `btree`, `pagewrite`, `nplusone`,
      `replag`, `fanout`, `truetime`, prefixed `dg-qr`, `dg-iso`, `dg-ws`, `dg-bt`, `dg-pw`, `dg-n1`,
      `dg-rl`, `dg-fo`, `dg-tt`. Their canvases are HTML, not SVG: cards and bars sized by a
      `--w` custom property, with `@container dg` rules for phones, so no narrow SVG is needed.
      Data the client needs beyond control attributes sits in a JSON `data-sim-data` attribute.
    - Topic 5 kinds: `majority`, `gcounter`, `vclock`, `cl`, `inversion`, `merkle`, `session`,
      prefixed `dg-mj`, `dg-gc`, `dg-vc`, `dg-cl`, `dg-inv`, `dg-mk`, `dg-ss`, with HTML canvases
      like topic 4. The client redraws a canvas body by calling the same exported view function
      the build used. Controls that only apply to one panel sit in a `display: contents` wrapper
      that is `hidden` when the panel is not shown. A redrawn button (a Merkle leaf) gets its
      focus back after the redraw.
    - Topic 6 kinds: `group`, `retryamp`, `mqcap`, `windows`, `ack`, `remap`, `rebalance`,
      `queue`, prefixed `dg-gp`, `dg-ra`, `dg-mc`, `dg-wn`, `dg-ak`, `dg-rm`, `dg-rb`, `dg-qu`
      (shared pieces `dg-mq-*`), with HTML canvases like topic 4.
    - **Multi-view sims** (`retryamp`, `ack`, `remap`, `rebalance`, `queue`): a View button group
      (`button[data-mq-mode]`) switches canvas panels (`[data-mq-panel]`) and their controls
      (`.dg-mq-ctl[data-panel]`, `display: contents`, `hidden` when inactive). Each panel has its
      own caption and readout.
    - The group sim dispatches `dg:group` after every redraw; its 3D view listens for it.
    - The windows table is one grid per row on wide figures. On phones the rows become a CSS
      subgrid of one shared grid, so each column fits its widest cell in any font pack.
    - Prose `p`, `ol` and `li` rules are overridden with `.dg .x` selectors, since `.prose`
      styles otherwise win.
- **3D views (D7).** A spec with `view3d` (`{ family: "globe", sites, legs, failing? }` on a flow,
  `{ family: "bars" }` on the arena, `{ family: "lag" }` on the consumer-group sim) gets a View
  2D / 3D button group (`button[data-view3d]`), a
  hidden host `<div class="dg-3d" data-family3d="…">` with a Reset-view button, and, for the
  globe, its scene as JSON in `data-scene`.
  - three.js loads only when the reader presses 3D. The button is disabled, with a title saying
    why, when WebGL is missing or Save-Data is on.
  - 2D is the default. Every figure with a 3D view shows a `3D` tag (`.dg-3d-tag`) in its head,
    and its 3D button is accented, so the view is findable without opening it.
  - The 2D figure stays the poster, the fallback and the source of the text version. The 3D view
    follows the same controls (`dg:mode`, the arena's `dg:frame`, the group sim's `dg:group`), re-themes on theme or accent
    changes, renders only while on screen and in 3D view, and jumps instead of animating under
    reduced motion.
  - Labels are CSS2D elements (`.dg-gl`) clamped inside the stage; phones get smaller labels.
    A site's `anchor` (`CSS2DObject.center`) places its label; sites a few pixels apart on a
    phone (block 18's Tokyo user and edge, Seoul parent) get labels on different sides.
  - The travelling packet clamps its timeline, so a mode click in mid-frame never asks a curve
    for a point outside 0–1.
  - A failing leg `[a, b]` marks `b` red. The healthy end `a` keeps a neutral label (`is-end`),
    so a red arc never has an unnamed end.
  - **lag** (`lag3d.ts`): partitions across, the last 20 seconds receding in depth, bar height =
    records waiting; it reads the group sim's `data-sim-data`, `data-backlog` and its member and
    second sliders. Stages narrower than 480px drop the per-bar counts (they collide) and move
    the "older seconds" axis label to the open left edge on a plate. Hide a CSS2D label with
    `Object3D.visible`: `CSS2DRenderer` rewrites `style.display` on every frame.
- **Phones (spec §4 amendment).**
  - A figure with a `.dg-narrow` SVG gets `dg-r`. Each `.dg` is an inline-size container named
    `dg`, and at `@container dg (max-width: 600px)` the wide SVG hides and the narrow one shows.
  - The ladder, nines and saturation renderers generate their narrow layout. A flow hand-places
    it in `spec.narrow` (`validateSpec` requires a box for every node and one route per edge; a
    `null` route is auto-routed), or sets `narrow: "stack"` to stack its nodes in one column.
  - A flow without `narrow` keeps one SVG, which stays ≥ 80% of its width and scrolls sideways.
- **Copy.** Every caption, number and qualifier comes from the topic's own prose (spec D3).
  Option labels are written as people write targets ("99.9%"), never as computed values.
  - In the HTML, symbols that CSS would uppercase sit in `.dg-sym-lc`, so "ρ" never becomes "Ρ".
    `slider()` labels do this automatically (`symLabel`); use `symLabel()` for an eyebrow too.
  - SVG eyebrows are written in capitals and are not CSS-uppercased.
- **Accessibility.** Controls are real `<button>`, `<input>` and `<select>` elements. Captions
  are `aria-live="polite"`. There are no single-character shortcuts (WCAG 2.1.4). Reduced motion
  (the OS setting or `html[data-motion="reduced"]`) turns transitions off.

### 17.4 Amendments to the design spec

- **`sim`.** A `sim` is a family module with the same `render` + `enhance` contract as the 2D
  families, so it gets build-time posters for free. It may mount Preact inside `enhance`.
- **Draft tool.** The draft tool (spec §6.1) moves to topic 2's kickoff.
- **Phones.** Narrow canvases replace sideways scrolling (§17.3). The spec's `compact` field
  shipped as `narrow`.
- **Not built in topic 1:**
  - **Expand** (no topic-1 figure is large enough to need it).
  - **Text-size scaling.** Figures already fill the column, which is the spec's cap.
  - **3D (D7).** It started with topic 2 (§17.3 "3D views"): a globe on the GSLB flow and bars
    on the balancer arena. three.js is a lazy chunk of about 138 KB gzipped, under the 150 KB
    budget.

### 17.5 Tests

- **`diagrams-core.test.ts`**: hash normalization, the availability, queueing and Little's Law
  formulas (values computed by the functions, then checked against the appendix), plot geometry,
  and `validateSpec`.
- **`diagrams-render.test.ts`**:
  - per figure: determinism, the markup contract, the wide + narrow pair, unique ids and escaping;
  - the plugin's replace, fallback and anchored insertion;
  - the drift check (§17.2).
- **`diagrams-sim.test.ts`**: each simulation's worked examples (Amdahl 15.4 at N=63, 3 of 14
  ring keys move, 16 of 20 under hash % N, 10 of 31 Maglev slots change, 62 + 1 servers for
  80k QPS, Little's Law, backlog and bucket arithmetic), the arena's determinism and outcomes,
  globe arcs staying above the surface, and the 3D markup contract.
- **`diagrams-cache.test.ts`**: topic 3's worked examples (3.45 ms at a 95% hit ratio and 1.49 ms
  at 99%; replay misses LRU 4, LFU 1, FIFO 4; 200 / 63 / 1 loads for none, single-flight and a
  lock; 24,000 → 4 × 6,000 → 63 reads/s; freshness states; 33,333 expiries per second at 30 s of
  jitter), ladder range and validation options, `####` anchoring, and block 18's globe scene.
- **`diagrams-db.test.ts`**: topic 4's worked examples (W + R > N overlap and the sloppy miss;
  quoted isolation cells; 24,000 / 32 = 750 and the 24-key lower bound; 4 B+tree levels for 300 M
  rows at 500 entries per page; 16 KB / 200 B ≈ 80×; 101 calls ≈ 202 ms; 100 M feed writes; the
  100–110 ms TrueTime interval), sim validation, and block 24's globe legs.
- **`diagrams-consistency.test.ts`**: topic 5's worked examples (the majority table 3→2/1 to
  6→4/2 and the 2–2 split; G-Counter [5,3] = 8 and idempotent redelivery; max of totals discards
  3; 10 − 8 − 8 = −6 and escrow; concurrent versus dominating vectors; LOCAL_QUORUM disjoint
  across us-east and eu-west, QUORUM/QUORUM overlap at RF 3, ONE/ONE miss; the inversion and its
  write-back; 7 Merkle comparisons for any one differing leaf of 8), sim validation, and the
  globe legs of blocks 1 and 13.
- **`diagrams-mq.test.ts`**: topic 6's worked examples (12 partitions over 4 members, +1,200/s
  lag and the 60 s clear for 72,000 with 6; 3 × 3 × 3 = 27, a 1.75 mean and 11,000 with a 10%
  budget; the capacity table; the 12:00 window publishing at 12:05:31 with click E counted at a
  30 s delay; 42 % 8 = 2, 42 % 16 = 10 and exactly half the keys moving; eager 48 revoked versus
  cooperative 8 moved, 2 × 9 + 3 × 10; 350 s and 210 s polls; L = 500; 10 ms at 50% and 190 ms at
  95%; the 120 s drain), lowercase Greek in uppercase labels, sim validation, and the lag 3D
  markup.
