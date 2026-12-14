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
  live in `src/styles/global.css`). Dark mode = `darkMode: ["selector", '[data-theme="dark"]']`.
- **Preact** via `@astrojs/preact` — use islands **only** for the interactive practice quiz
  (`client:load` / `client:visible`). Everything else is static Astro/HTML.
- **TypeScript** (strict). Path aliases: `@/*` -> `src/*`, `@lib/*` -> `src/lib/*`.
- Markdown pipeline (configured in `astro.config.mjs`). **Frozen. The clarity effort's two
  approved plugins are now LANDED** (they were the one pending amendment; the sign-off is the
  "frozen-pipeline sign-offs" decision in the clarity plan). The list below is complete again —
  do not add anything else without a fresh sign-off.
  - `remark-gfm` — GFM tables in `concepts.md` comparison sections.
  - `remark-mermaid` (`plugins/rehype-mermaid.mjs` — misnamed, it is a **remark** plugin) —
    rewrites ` ```mermaid ` fences to `<pre class="mermaid">` **before** Shiki sees them.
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
  netlify.toml             base=web, build=npm run build, publish=web/dist
  package.json             scripts: sync | dev | build | preview
  .gitignore               ignores all generated artifacts (see §9)
  CONTRACT.md              this file
  scripts/
    sync-content.mjs       reads ../topics -> generates all data (§3)
  plugins/                 markdown pipeline plugins, registered in astro.config.mjs (§1)
    rehype-mermaid.mjs  rehype-callouts.mjs  rehype-lede.mjs  rehype-prompts.mjs
    remark-katex.mjs       build-time KaTeX math (§1)
    rehype-plates.mjs      GRAFT 2 — the numbered plates (§13.1, §13.5)
  src/
    content.config.ts      'concepts' collection definition (§6)
    layouts/BaseLayout.astro   shared shell (§7)
    styles/global.css      Tailwind entry + tokens + .prose (§8) — byte-frozen at the
                           D3 re-baseline values, see §8 and §13.6
    styles/depth.css       the 3D layer (§14)
    components/
      AppRail.astro            the shell's icon rail + the drawer's nav list (§7, §15)
      ShellIcons.astro         the shell's inline SVG sprite (`#si-*` symbols, §15)
      CommandPalette.tsx       the ⌘K palette (Preact), import()ed on first open (§15)
      AtlasFoundation.astro    the whole `.atl` foundation, imported by all three
                               learning surfaces (§13)
      StudyRoute.astro         the study page's two route lists from ONE source (§13.5)
    scripts/
      palette-loader.ts        Cmd/Ctrl+K + `[data-palette-open]`; loads the palette (§15)
      depth.ts                 the 3D layer's delegated listeners (§14)
    lib/                   shared TS types + helpers (§5)
      types.ts  sample.ts  catalog.ts  index.ts (barrel)
    pages/
      index.astro          landing placeholder (replace/extend as needed)
      palette-index.json.ts    prerendered "Go to" list for the palette (§15)
    data/
      catalog.json         GENERATED manifest (§4)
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
    fonts/                 self-hosted Inter + mono woff2 (fontsource)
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
- **`stores.ts`** — **Phase 1 building block: written and tested, not yet wired into any
  page.** The six learner-tool stores of spec §5: `readPrefs` / `writePrefs` (`ip:prefs:v1`:
  `textSize` `s|m|l`, `zen`, `routeCollapsed`); `readConfidence` / `setConfidence` /
  `readyCount` (`ip:confidence:v1`, per section `ready|shaky|review`, `null` clears);
  `readSaved` / `toggleSaved` (`ip:saved:v1`); `readNote` / `writeNote` (`ip:notes:v1`, capped at
  `NOTES_MAX` = 20,000 characters, `""` deletes); `recordFlash` / `readFlash` (`ip:flash:v1`);
  `readTimer` / `writeTimer` / `timerRemaining(state, now)` (`ip:timer:v1`). Each store's key is
  exported as a `*_KEY` constant, plus the `TextSize`, `Prefs`, `Confidence` and `TimerState`
  types. It follows `reading.ts`: it never throws, it does nothing without `localStorage`, it
  coerces corrupt values to defaults, and it prunes the three topic-keyed stores to
  `MAX_TRACKED_TOPICS` by `ts`. **The code is authoritative on shapes:** a topic record keeps its
  payload under `d`, and the flash map is `q`. Spec §5's table writes `s`, `text` and `c`. It does
  not import `progress.ts` (`stores.test.ts` asserts that), because a self-rating or a flashcard
  "Got it" is the learner's opinion, not retrieval evidence.
- **`boe.ts`** — **Phase 1 building block, not yet wired.** The back-of-envelope calculator's
  math: `estimate(i: BoeInput): BoeOutput`. Inputs are DAU in millions, requests per user per
  day, the peak multiplier, payload KB, write % and per-server QPS. Outputs are daily requests,
  average and peak QPS, MB/s and Gbps, daily GB and 5-year TB, and `servers`, which is
  `ceil(peak / max(1, serverQps))`. Units are binary (1 KB = 1024 B). Negative, NaN and infinite
  inputs clamp to 0.
- **`quickcheck.ts`** — **Phase 1 building block, not yet wired.** The section quick check's
  attribution: `sectionOwners(headings)` (heading id → owning H2 id; an H2 owns itself, an H3 or
  deeper belongs to the nearest H2 above it, and headings before the first H2 own nothing) and
  `questionsForSection(pool, owners, h2)` (the pool's own objects, in pool order). This is the
  rule `tallyStops` uses, so a section's count and its quick check cannot disagree
  (`quickcheck.test.ts` asserts that). It imports `REF_PREFIX` from `ref-prefix.ts`, never from
  `manifest.ts`, because it runs in the browser.
- **`channels.ts`** — the seven marketing/learning **tracks**: `TRACKS` (name, token, member
  slugs), `trackFor(slug)`, and `trackCoverageErrors()` / `assertTrackCoverage()` so a newly
  authored domain cannot silently fall out of every track. Its `token` values are `--ins-*`
  scoped, which is the whole reason `atlas.ts` exists.
- **`atlas.ts`** — the `.atl` foundation's build-time half (§13 rule 8). `atlasChannel(slug)` and
  `atlasChannelStyle(slug)` resolve the ONE channel property `--atl-ch`, mapping
  `var(--ins-brand)` (which resolves to nothing outside a `.ins` wrapper) onto `--atl-brand`;
  `ATLAS_CHANNEL_FALLBACK` keeps the value always-resolvable. `atlasChannelLabel(slug)`,
  `atlasTrackPosition(slug)` and `atlasNextDomain(slug)` feed the spine and the named route
  onward. Build-time only — nothing here ships to the client.
- **`domain-title.ts`** — `cardTitle(slug, title)`: the SHORT domain title (cap 36 chars) the
  spine waypoints take, with the full title kept as the `title` attribute. A 55-character domain
  name in a `nowrap` waypoint overflows 360px; this is one of the two guards (§13.4).
- **`domain-blurbs.ts`** — `DOMAIN_BLURBS` and `domainBlurb(slug, subtopicCount?)`: the one-to-two
  line description per domain (≤ ~160 chars), used by the landing page and the `/domain` hero, with
  a count-built fallback for an unlisted domain.
- **`figures.ts`** — `rowCount()` / `fmtRow()`, the per-row inventory rounding for the marketing
  pages, and `EXACT_ROW_COUNTS` (the sign-off flag). Two rounding policies coexist deliberately:
  per-row is two significant figures, page totals are 5,000-increments in `index.astro`.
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
| `width` | `"default" \| "wide"` (optional) | `<main>` max width: `max-w-5xl` or `max-w-6xl`. |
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
  `header-actions` slot, the progress pill (`#progress-link`, with the streak and mastery stats
  hydrated from `@lib/progress` as before; hidden on home), and the theme toggle
  (`#theme-toggle`, id and logic unchanged). The fill is `--color-glass` under
  `backdrop-filter: blur(12px) saturate(1.4)`, with a 1px `--color-border` bottom hairline.
- **`--hdr-h: 3.5rem` (56px), declared once**, in BaseLayout's own `<style is:global>` on
  `:root`. The value is the same at every width and includes the hairline (border-box).
  Everything that sticks below the header reads `top: var(--hdr-h)` and keeps no copy of the
  number: the rail, the study locator through `--st-header-h` (§13.5), and both marketing
  pages' track heads through `var(--hdr-h, 3.5rem)`. `header-css.test.ts` asserts that it is
  declared once, that the fallback is `3.5rem`, and that no page keeps a literal copy. Spec §3
  proposed a 52px row at ≥1024px. It was not adopted, because one value is what keeps every
  consumer correct.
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
  the disabled row and its hint. In Phase 0 all three tools are disabled placeholders.
- **Removed:** the Pagefind modal (`#site-search-dialog`, its `PagefindUI` loader and all its
  styles) and the **`/` search shortcut**. Full-text search now lives in the palette (§15). With
  `/` gone, BaseLayout binds **no single-character key**. Its own scripts bind no `keydown` at
  all (Esc belongs to the `<dialog>`), and the one global key, Cmd/Ctrl+K, belongs to
  `palette-loader.ts`. `contract.test.ts` asserts both.
- Unchanged: `<ClientRouter />` view transitions, the skip link,
  `<main id="main" class="mx-auto w-full flex-1 px-4 py-8 max-w-5xl|max-w-6xl">`, the footer
  (hidden on home), font preloads, SEO/OG/JSON-LD, and `depth.ts`. The theme toggle persists to
  `localStorage["ip:theme"]`, respects `prefers-color-scheme`, and applies the theme in a
  pre-paint inline script that `astro:after-swap` re-applies (**no flash of wrong theme**). The
  `theme-color` meta follows `--color-bg` (`#08090a` / `#f6f7f9`).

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
`theme-css.test.ts` keeps its dark-theme label assertions.

**Phase 0 also changed three rules.** `body::before` carries a `--color-glow` radial over the
(fainter) grid, and it is still `position: fixed; z-index: -1; pointer-events: none`. The skip
link is `--grad-primary` with `--color-on-grad`. `.prose a` gets `overflow-wrap: anywhere`,
because long bare URLs pushed `/study` 270–339px past a 320–390px viewport.

- **Design tokens** (CSS custom properties on `:root, [data-theme="dark"]`, with colour and
  elevation overrides on `[data-theme="light"]`):
  `--color-bg`, `--color-surface`, `--color-surface-2`, `--color-border`, `--color-text`,
  `--color-text-muted`, `--color-primary`, `--color-primary-hover`, `--color-primary-contrast`,
  `--color-accent`, `--color-focus`, `--color-code-bg`, `--color-correct`, `--color-incorrect`,
  plus the Command additions in the table above; spacing `--space-1..8`; radius
  `--radius-sm|md|lg|xl`; reading measure `--measure` (68ch). Use them in inline `style` or
  arbitrary Tailwind values so light/dark just work.
- **Component classes:** `.card` (surface + border + radius), `.skip-link`.
- **`.prose`** — wrap rendered concept HTML in `<div class="prose">…</div>`. Styles headings
  (with `scroll-margin-top` for sticky-header anchor offset), lists, inline code, Shiki code
  blocks, **GFM tables** (horizontally scrollable, zebra rows), blockquotes, `hr`, and the
  `.heading-anchor` affordance (hover shows a `#`). Max width is the ~68ch reading measure.
- Accessibility: global `:focus-visible` outline uses `--color-focus`. Keep semantic HTML.

## 9. Build / deploy

- `npm run sync` — regenerate data only.
- `npm run dev` — sync then `astro dev`.
- `npm run build` — sync then `astro build` -> static `dist/`. **Verified green.**
- `npm run preview` — serve `dist/`.
- **Deploy:** `netlify.toml` sets `base = "web"`, build `npm run build`, publish `web/dist`.
  Vercel: Root Directory `web`, Build `npm run build`, Output `dist`. Set `SITE_URL` env for a
  correct canonical `site` (defaults to a placeholder).
- **Gitignored (generated, never commit):** `src/content/concepts/`, `public/questions/`,
  `src/data/catalog.json`, plus `node_modules/`, `dist/`, `.astro/`. CI/deploy regenerates them
  via the `build` script.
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
marketing page's OWN CSS. That is no longer a ban on 3D — §14 lifted it on 2026-09-19 — it is a
*location* rule: every 3D transform lives in `src/styles/depth.css`, and a page only ever applies
the `d3-*` classes. The `git diff` half compares the working tree and index against `HEAD`, so it
catches an uncommitted or staged edit; a PR-level gate against the merge base belongs in CI.

---

## 13. The learning pages (`/domain/*`, `/topic/*`, `/study/*`) — the `.atl` foundation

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
> right**, in a rail | route | article | outline grid (§15). When Phase 1 lands, that layout
> **supersedes** the first rule above: the TOC pinned flush to the right edge, and the rejection
> of a left rail. Until then the rule stands as written, and the pin still ships (§13.5 records
> how it was kept working under Phase 0's icon rail). The other two rules in this section stay
> in force through the redesign. There is **no serif** (C is all sans plus mono). And **never
> display state the app cannot compute**: Command's status vocabulary is `Interview ready` /
> `Shaky` / `Needs review` (user-set, `ip:confidence:v1`), `Read` (`ip:read:v1`, instrumented
> topics only), and otherwise `Not marked`, never "Unread".

### 13.3 `/domain/<domain>` — the itinerary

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
bundle — verified present in `dist/_headers`.

**One departure from the mock beyond the degradations.** `.tp-route__go` is `--atl-ink`, not the
channel. It would be legal here (its ground is plane-0, and rule 9 permits channel-as-text
there), but rule 9's audit names its two sites and a page may not add a third quietly. The
channel stays a graphic on this surface: the eyebrow tick, the primary port's 2px rule, and the
current meter cell.

### 13.5 `/study/<domain>/<slug>` — the read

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
frozen files. One value moved by explicit decision and one only: `--measure: 79ch` at ≥1024px,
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
the halves are not confused: the desktop `79ch`, the `1.68` leading, the `1.35em` block gap and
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

**One file, one script.** All 3D CSS lives in `depth.css` (imported once by `BaseLayout`); pages and
components only *apply* classes. `depth.ts` is the only 3D script: two `document`-level delegated
listeners (pointer tilt, flip toggles) plus `hydrateDepth()`, so nothing rebinds per element and
nothing leaks across a `ClientRouter` swap. Preact drives its own flips through `data-flipped`.

| Primitive | Effect | Where it lands |
| --- | --- | --- |
| `.d3-scene` | perspective container (one shared vanishing point) | catalog grids, option lists, hero, matrix |
| `.d3-tilt` | pointer-follow tilt + glare, `--d3-max-rot` / `--d3-lift` tunable | `DomainCard tilt`, hero front tile, library rows (3°) |
| `.d3-flip` / `__inner` / `__face` / `__front` / `__back` | two-face card, `[data-flipped="1"]` shows the back; faces share one grid cell so the height never changes; hidden face is `inert` + `aria-hidden` | landing demo options, practice options |
| `.d3-lift` | hover: `translateZ` + shadow step | landing "03" cells |
| `.d3-stack` / `__card` | fanned card stack, children carry `--i`; slow orbit, paused on hover | landing hero (five biggest domains) |
| `.d3-shelf` / `__row` | depth = progress via `--d3-depth` 0..1 | domain page legs |
| `.d3-enter` | one-shot `rotateX` entrance | available; results card uses its own keyframe |

Surface recipes (also in `depth.css`, so no page CSS gains an `animation:`): study plates and
callouts lift on hover inside a `.prose` scene; the think-prompt body turns up from the table
(`d3-turn-up`) when a row opens; the onward card at the seam sits back in Z and comes forward on
hover; practice option backs are styled by `[data-verdict]`; `/progress` mastery cells stand at a
Z set by `[data-level]`.

**Per-option rationales.** `questions.yaml` gained an optional `rationales:` list (parallel to
`options`, validated for length and blanks). `sync-content.mjs` strips it from the slim pool and
publishes it in `_explanations.json` under `<id>:r`; the practice island and the landing demo read
that key and fall back to the shared `explanation` when absent. Schema: `docs/content-schema.md`.

**What changed in the gates.** `check:marketing` still freezes `global.css` and still greps the two
marketing pages for transform tokens — as a *location* rule (§12 Guard). `atlas-css.test.ts` no
longer asserts the zero-3D thesis; it asserts the foundation itself declares no transform, which is
still true because the study recipes live in `depth.css`.

---

## 15. The Command design system (Direction C) — shell, tokens, palette

**Decision (2026-12-15, the user).** The whole site moves to Direction C, "Command": a pro-tool
look in the style of Linear or Raycast, with dense chrome, roomy prose and a ⌘K palette at the
centre. It ships in four phases, and the site stays shippable after each one (spec D1, D2, D7).
**Phase 0 is implemented:** the shell, the tokens, the palette and the depth restyle. This
section is the contract for what Phase 0 ships and for how the later phases retire §12 and §13.
Until a phase lands, the sections it supersedes stay authoritative for their pages.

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

### 15.1 Shell anatomy

Every page gets the shell from `BaseLayout` (§7). Nothing in it is page-specific.

| Part | Where | Width rule | Notes |
| --- | --- | --- | --- |
| Glass header `header.app-hdr` | BaseLayout | every width; one row, `--hdr-h: 3.5rem` | menu (<1024) · brand · breadcrumb (≥1024) · ⌘K trigger · `header-actions` slot · progress pill · theme toggle · 2px `.hdr-progress` line |
| Icon rail `nav.app-rail` | `AppRail.astro` `variant="rail"` | ≥1024px, fixed left, `--rail-w` | Home, Catalog, Progress; Study and Practice with `topic`; Search; Tools. `body` gets `padding-left: var(--rail-w)` |
| Drawer `dialog#app-drawer` | BaseLayout + `AppRail` `variant="drawer"` | <1024px | the same items with labels; native modal dialog |
| Palette host `#palette-host` | BaseLayout, `transition:persist` | — | `CommandPalette.tsx` mounts here on first open |
| Icon sprite `svg.si-sprite` | `ShellIcons.astro`, first child of `<body>` | — | `<svg class="si"><use href="#si-…"/></svg>`. Ids: `si-menu si-x si-search si-home si-grid si-chart si-book si-target si-cards si-timer si-calc si-sun si-moon si-flame si-trend` |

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

**Phase 1 study grid (specified, not built).** At ≥1280px: rail | route (`--route-w`, 288px) |
article (the measure) | outline (`--outline-w`, 252px). From 1024px to 1279px the outline becomes
a button-opened sheet. Below 1024px the route goes in the drawer and the outline in a bottom
sheet. The `header-actions` slot takes the study/practice switch, and `--hdr-progress` shows
reading progress on `/study` and session progress on `/practice`.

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
`--shadow-lg` is for floating panels. The type faces are unchanged: Inter for UI and prose,
JetBrains Mono for numbers, keycaps and micro labels. **The depth layer (§14) keeps every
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
| **Actions** | `@lib/actions` registry (§5) | `rankItems`, 20 | Built-ins: Toggle theme (clicks `#theme-toggle`), Go to Catalog, Go to Progress, Practice this topic (enabled on `/study` and `/topic` pages). Flashcards, Interview timer and Back-of-envelope calculator are disabled placeholders ("Available on topic pages") until Phase 1 registers them. |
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
single character, and every `keydown` handler in BaseLayout and `palette-loader.ts` must require
`metaKey || ctrlKey`. **A new shell script that binds `keydown` (Phase 1's `tools.ts`, for
example) must be added to that test's `shellKeySources`.**

### 15.5 Phases, and what each one supersedes

| Phase | Scope | Supersedes when it lands |
| --- | --- | --- |
| **0** (implemented) | Tokens (D3 re-baseline), the shell (glass header, rail, drawer), the lazy ⌘K palette, the depth restyle | §7 (rewritten above); §8's token values (old values kept in §8's table); BaseLayout's Pagefind modal and its `/` shortcut; §13.5's header figures (now `--hdr-h`) |
| **1** | `/study` and `/practice` on C; section quick checks; flashcards, timer, calculator; text size, zen, notes, saved; the prose re-baseline (18px body, a measured 75–80-character line). Wires up `stores.ts`, `boe.ts` and `quickcheck.ts` | §13.2's flush-right TOC and left-rail rejection (route left, outline right); §13.5's study layout (locator, spine, route drawer, folios), including the rail-margin fix above; §13.1 GRAFT 1's body and measure figures. Atlas CSS used only by study and practice is deleted |
| **2** | `/domain` and `/topic` on C | §13.3 and §13.4; then the remaining `--atl-*` foundation (`AtlasFoundation.astro`, §13 rules 7–10) is deleted and its surviving invariants are re-asserted on the new markup |
| **3** | Landing, `/catalog` and `/progress` on C | §12 (the `.ins` discipline); `--ins-*` is deleted, and `check:marketing`'s location rule and the marketing tests are updated |

**Through every phase:** §13.2's honesty rule (never display state the app cannot compute, an
em dash and never a fake 0), the WCAG 2.1.4 keyboard rule above, no serif, §11's reveal-UI
behaviour, every §14 depth primitive (D5), and the performance architecture: slim pools, lazy
explanations, `PracticeSession` on `client:idle`, the pool preload, and on-demand tools. Each
phase updates this table and the sections it supersedes, runs `npm test`, `npm run check`,
`npm run check:marketing` and `npm run build`, re-measures in a browser at 390, 1024 and 1440px
in both themes, and names every deliberate test re-baseline in its commit message (spec §7, D8).
Nothing under `topics/` is touched, and `sync-content.mjs` output does not change.
