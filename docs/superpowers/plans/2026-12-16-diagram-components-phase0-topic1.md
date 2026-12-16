# Diagram components — phase 0 + topic 1 implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline). Steps use
> checkbox (`- [ ]`) syntax. Spec: `docs/superpowers/specs/2026-12-16-system-design-diagram-components-design.md`.

**Goal:** the diagram-component foundation plus `fundamentals-and-framework` fully tailored:
its one Mermaid diagram replaced and three new heading-anchored illustrations, previewed
locally.

**Architecture:** typed specs in `web/src/diagrams/` are looked up by the existing remark
plugin at build time (hash for Mermaid replacements, heading for new figures). Matching
specs render to static HTML+SVG through pure family renderers. One bundled client script
(`src/scripts/diagrams.ts`) wires the interactions from `data-*` attributes alone; it
imports no specs. Unmatched Mermaid keeps today's path.

**Tech stack:** Astro 5 remark plugin (mdast), TypeScript, vitest (node env),
`mdast-util-from-markdown` (tests and the drift check), Instrument tokens from
CONTRACT §8.

**Spec amendment (recorded in CONTRACT §17):** a `sim` is a family module with the same
`render` + `enhance` contract as the 2D families, so it gets build-time posters for free. A
sim may still mount Preact inside `enhance` when its state is complex. Topic 1's sims don't
need Preact. The draft tool (spec §6.1) moves to topic 2's kickoff, because topic 1 has one
diagram.

---

## File map

| File | Responsibility |
|---|---|
| `web/src/diagrams/hash.ts` | `normalizeMermaid(src)`, `mermaidHash(src)` (sha256 hex, first 16 chars) |
| `web/src/diagrams/schema.ts` | `DiagramSpec` types + `validateSpec(spec, folderTopic)` (plain TS checks, no zod) |
| `web/src/diagrams/registry.ts` | `import.meta.glob` over `./system-design/*/*.ts`; `byHash(topic, hash)`, `anchored(topic)` |
| `web/src/diagrams/render/frame.ts` | `figure(spec, inner, controls, textVersion)`: shared figure chrome + text version |
| `web/src/diagrams/render/flow.ts` | `renderFlow(spec)`: SVG nodes/edges, mode buttons, captions |
| `web/src/diagrams/render/ladder.ts` | `renderLadder(spec)`: log-scale latency ladder with a real-time / human-scale toggle and a budget line |
| `web/src/diagrams/render/nines.ts` | `renderNines(spec)`: availability selector → downtime readouts; series/parallel composer |
| `web/src/diagrams/render/saturation.ts` | `renderSaturation(spec)`: ρ slider → 1/(1−ρ) curve, markers, Little's Law readout |
| `web/src/diagrams/render/index.ts` | `renderSpec(spec)` dispatch by family |
| `web/src/diagrams/system-design/fundamentals-and-framework/*.ts` | 4 specs |
| `web/plugins/rehype-mermaid.mjs` | extended: hash → spec swap; heading-anchored insertion; build-log stale/unused summary |
| `web/src/scripts/diagrams.ts` | client: idempotent `astro:page-load` wiring for flow / ladder / nines / saturation |
| `web/src/styles/diagrams.css` | Instrument styles (tokens only), reduced motion |
| `web/src/pages/study/[domain]/[slug].astro` | import `diagrams.css` + `diagrams.ts` |
| tests `web/src/lib/diagrams-*.test.ts` | hash, schema, registry/drift, renderers, plugin integration, client pure logic |

## Tasks

### Task 1 — hash + schema
- [ ] `normalizeMermaid`: CRLF→LF, trim every line, drop blank lines, join with `\n`.
  `mermaidHash` = `createHash("sha256")` hex, first 16 chars.
- [ ] Types: `MermaidSource {kind:"mermaid"; hash; heading}`, `NewSource {kind:"new"; heading;
  placement:"after-heading"|"end-of-section"}`. `DiagramSpec = Base & (FlowSpec | LadderSpec |
  NinesSpec | SaturationSpec)`, where `Base {id; topic; source; title; family}`.
- [ ] `validateSpec` checks: id is `<topic>/<file-stem>`; topic equals the folder; flow nodes
  have unique ids; every edge/mode references an existing node; every mode has a caption;
  numbers are finite. It returns `string[]` of problems.
- [ ] Tests: the normalization is whitespace-insensitive and content-sensitive; a hash is
  16 hex chars; `validateSpec` catches each problem.

### Task 2 — registry + drift
- [ ] `registry.ts` loads every spec with `import.meta.glob("./system-design/*/*.ts", {eager:true})`.
  **Risk check first:** confirm that the glob resolves when the plugin is loaded from
  `astro.config.mjs` (Astro loads its config through Vite). Fallback: one explicit
  `index.ts` per topic, with a test that every spec file is listed.
- [ ] Drift test (non-failing for stale specs, failing for structural errors):
  - parse every `topics/system-design/<topic>/concepts.md` with `fromMarkdown`;
  - collect each mermaid `code` node's hash and its nearest `##`/`###` heading text;
  - for every `mermaid` spec, report stale if its hash is absent (`console.warn` list);
  - **fail** if a `new` spec's heading is absent, or two specs claim one hash;
  - fail on any `validateSpec` problem.

### Task 3 — renderers
- [ ] `frame.ts`: `<figure class="dg dg-<family>" data-dg="<id>" data-family="<family>">` +
  header (title, family eyebrow), controls slot, canvas slot, caption `<p class="dg-cap"
  aria-live="polite">`, `<details class="dg-text"><summary>Text version</summary><ol>…</ol></details>`.
  All text is escaped. The output is deterministic.
- [ ] `flow.ts`: SVG `viewBox` from the spec; nodes are `<g class="dg-n" data-on="m1 m2">`
  (rect + eyebrow + 1–2 label lines); edges are `<path class="dg-e" data-on>` with an
  arrow marker and an optional label. Modes are `<button data-mode data-caption>`; the
  first mode is active in the static markup.
- [ ] `ladder.ts`: rows from the spec (operation, ns, human-scale label). Bar width is
  log10(ns) mapped from 0.5 ns to 150 ms. Two views: `real` and `human`. The budget
  line is drawn at 200 ms. Values come from the topic's appendix table.
- [ ] `nines.ts`: a row of nines buttons (99 … 99.9999) → year/month/day readouts, taken
  verbatim from the table. The composer offers a series of `n` components at `A`, and `n`
  parallel replicas at `A`. It's computed client-side from the source formulas; the static
  markup shows the source's worked examples.
- [ ] `saturation.ts`: an SVG curve of `1/(1−ρ)` for ρ in 0..0.99 (log y-axis 1..100),
  markers at 50/80/90/99%, a shaded 60–70% planning band, and a range input for ρ with a
  multiplier readout. Below it, a Little's Law strip shows `2,000/s × 0.05 s = 100` with
  editable throughput and latency.
- [ ] Tests per renderer: structure (counts, data attributes), determinism, escaping,
  text-version contents.

### Task 4 — plugin swap
- [ ] In `remarkMermaid`, take the topic slug from `file.path` (`…/concepts/system-design/<slug>.md`);
  if the path doesn't match, behave exactly as today.
- [ ] Walk `tree.children` in order, tracking the last `##`/`###` heading text
  (a local `toText` that recurses through children values).
- [ ] For mermaid nodes: hash → `byHash(topic, hash)`. On a hit, the node becomes `html`
  `renderSpec(spec)`. Otherwise use today's `<pre class="mermaid">`.
- [ ] For `anchored(topic)` specs: find the heading by text. For `after-heading`, insert
  after the heading's first following paragraph (the italic "Used to…" line). For
  `end-of-section`, insert before the next `thematicBreak` or heading of equal or higher
  rank.
- [ ] Integration tests: run the transformer on fixture markdown (a matching hash, a
  non-matching hash, an anchored heading) and assert the emitted HTML.

### Task 5 — specs for topic 1
- [ ] `01-reshaded-flow.ts` (mermaid; heading "Detailed interview timing and RESHADED"):
  5 nodes laid left to right, wrapping to 2 rows. Modes:
  - walk each step, with a caption from the RESHADED prose;
  - "Mid-level stop" highlights steps 1–4;
  - "Senior back half" highlights step 5.
  Every caption is supported by lines 296–322.
- [ ] `new-latency-ladder.ts` (end-of-section, "Latency numbers every engineer should know"):
  14 rows from the appendix table, and a budget of 200 ms p99.
- [ ] `new-availability-nines.ts` (end-of-section, "Availability nines and downtime math"):
  the table rows and the three worked examples (3 × 99.9% series ≈ 99.70%;
  2 × 99% parallel = 99.99%; 5 × 99.95% ≈ 99.75%).
- [ ] `new-saturation-curve.ts` (end-of-section, "Latency versus throughput"): the
  multipliers 2/5/10/100, the 60–70% planning band, and Little's Law 2,000/s × 0.05 s = 100.

### Task 6 — client + CSS + page wiring
- [ ] `diagrams.ts`: on `astro:page-load`, handle each `figure.dg:not([data-dg-ready])`:
  - **flow:** mode buttons toggle `is-on`/`is-off` on `[data-on]` and set the caption;
  - **ladder:** a view toggle swaps the value labels;
  - **nines:** buttons update the readouts, and the composer inputs recompute;
  - **saturation:** the range input moves the marker and readout, and the Little's Law
    inputs recompute.
  Pure helpers are exported for tests (`seriesAvail`, `parallelAvail`, `responseMultiplier`,
  `littlesLaw`, `ladderX`).
- [ ] `diagrams.css`: Instrument (dot-grid canvas, hairline cards, mono eyebrows, the
  primary color for the live path). It uses `--color-*` tokens only, plus
  `@media (prefers-reduced-motion)` and `html[data-motion="reduced"]` guards. Text is pinned
  to "Red Hat Text"/"Red Hat Mono" at fixed px.
- [ ] Import both in the study page.

### Task 7 — verify + preview + commit
- [ ] `npx vitest run`, `npm run check`, `npm run build` (the build log shows "diagrams: 1
  replaced, 3 anchored, 0 stale").
- [ ] Dev server on loopback. Check `/study/system-design/fundamentals-and-framework/` at
  1280px and 390px, in dark and light mode: the figures render, the controls work, labels
  fit, no Mermaid chunk is requested, and the text version reads well.
- [ ] Commit `web/` + `docs/` only (no `topics/`, `.claude/` or `.superpowers/`), then push
  without the deploy trailer.
