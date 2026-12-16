# System-design diagram components: design

Date: 2026-12-16 · Status: draft for owner review · Scope: `web/` only

## 1. Goal

Replace the Mermaid diagrams on system-design study pages with purpose-built,
interactive web components in the site's own visual language, and add new
illustrations where a topic teaches best. `topics/**/concepts.md` stays the source
of truth and is never edited by this work.

Starting inventory (system-design, 96 topics): 624 Mermaid blocks in 87 topics —
311 `flowchart`, 30 `graph`, 133 `classDiagram`, 120 `sequenceDiagram`, 25
`stateDiagram-v2`, 3 `mindmap`. 81% have six or fewer elements. Two fences are
indented or blockquoted (`aws-security-iam-deep-dive:594`,
`interview-method-scenario-playbooks:140`), so tooling must not anchor on `^```mermaid`.

## 2. Decisions (owner, 2026-12-16)

| # | Decision | Choice |
|---|---|---|
| D1 | Depth | **Hand-tailor every diagram.** Each of the 624 gets its own spec. |
| D2 | Visual language | **A · Instrument** (mock: `.superpowers/brainstorm/38622-1797387851/content/visual-language.html`): hairline cards on a dot grid, mono eyebrows, the site orange traces the live path, quiet until used. |
| D3 | Teaching copy | **Allowed, short and checked.** Specs may add per-path captions, step narration and state readouts; every line must be supported by the topic's prose. |
| D4 | New illustrations | **Yes, interleaved.** Each topic is finished in one pass: replacements plus new illustrations anchored to section headings. |
| D5 | Architecture | **Typed specs + family renderers** (§3). |
| D6 | Rollout | **One topic at a time, following the owner's content revisions.** Start with the three revised topics in README order — `fundamentals-and-framework` (1 diagram), `scalability-and-load-balancing` (51), `caching-and-cdn` (24) — then a topic only after the owner says its revision is done. |

## 3. Architecture

```
topics/system-design/<topic>/concepts.md        (source of truth, read-only)
        │ sync-content.mjs (unchanged)
        ▼
web/src/content/concepts/system-design/<topic>.md
        │ remark: plugins/rehype-mermaid.mjs  ← extended
        │   for each mermaid node: hash(normalized source) → registry lookup
        │     match    → <figure class="dg" data-dg="<id>"> + static SVG + controls markup
        │     no match → <pre class="mermaid">…</pre> (today's path, unchanged)
        │   for each heading-anchored spec: insert its figure after the anchor
        ▼
study page HTML ── web/src/scripts/diagrams.ts (one bundled script, idempotent per page-load)
                     wires modes / steps / events; lazy-imports a Preact island per simulation
```

### 3.1 Files

- `web/src/diagrams/schema.ts` — the spec types and an `astro/zod` schema.
- `web/src/diagrams/registry.ts` — builds `hash → spec` and `topic+heading → spec`
  maps from `import.meta.glob("./system-design/**/*.ts")`.
- `web/src/diagrams/system-design/<topic>/<nn>-<slug>.ts` — one spec per diagram
  (`nn` is the diagram's order in the topic), plus `new-<slug>.ts` for new illustrations.
- `web/src/diagrams/render/<family>.ts` — pure functions `spec → markup string`,
  used by the build and by tests. No DOM, no randomness, deterministic output.
- `web/src/diagrams/sims/<Name>.tsx` — Preact simulations, lazy-loaded.
- `web/src/styles/diagrams.css` — Instrument styles, using only CONTRACT §8 tokens.
- `web/scripts/diagram-draft.mjs` — authoring tool (§6). Not part of the build.

### 3.2 Spec shape

```ts
interface DiagramSpec {
  id: string;                        // "caching-and-cdn/07-edge-hit-and-miss"
  topic: string;                     // slug; must match the file's folder
  source:                            // what this spec replaces
    | { kind: "mermaid"; hash: string; heading: string }   // heading = nearest ##/### text
    | { kind: "new"; heading: string; placement: "after-heading" | "end-of-section" };
  title: string;                     // figure title; defaults to the heading
  family: Family;                    // "flow" | "sequence" | "state" | "topology" | "placement"
                                     // | "decision" | "comparison" | "layers" | "chain" | "uml" | "sim"
  // …family payload: nodes with fixed x/y/w/h, edges with explicit paths, modes,
  // steps, readouts; or for "sim", { component: "LbAlgorithms", props, poster }
  copy?: { captions?: Record<string, string>; steps?: string[] };  // D3 teaching copy
  compact?: { w: number; h: number; layout: Record<string, { x: number; y: number }>; paths?: Record<string, string> };
                                     // optional hand-tailored layout used below 640px: moved node positions + re-routed edges
  textVersion?: string[];            // optional override; otherwise generated
}
```

The hash is SHA-256 of the Mermaid text after normalizing line endings, trimming
each line, and dropping blank lines. That way whitespace-only edits keep a
spec valid, while any change to content invalidates it.

### 3.3 Families and what each one teaches

| Family | Used for (survey estimate) | Interaction |
|---|---|---|
| flow | request/data paths, hit/miss branches (~135) | path modes with a caption per path; animated live path |
| sequence | message exchange, races, auth flows (~125) | prev / next / play; past–now–future rows; state chips (e.g. `cache: V1`, `database: V2`, red when they diverge); numbered-list view on phones |
| uml | real class structure in `dp-*` (~94) | hover or focus a role to light up its collaborators |
| topology | zones, VPC/AZ, planes, meshes (~80) | collapse or expand zones; trace a path; "fail this zone" |
| comparison | side-by-side, spectrum, cards (~50) | synchronized tabs; spectrum slider driving trade-off meters |
| placement | replicas, shards, rings, cells (~40) | add or remove nodes and watch keys move; lag slider |
| state | lifecycles, circuit breakers (~32) | fire events; current state lit; illegal transitions disabled |
| layers | layered stacks, rings, trees (~30) | expand or collapse; show a dependency-rule violation |
| chain | causal loops, retry storms, anti-patterns (~30) | run the loop; inject a fault and watch it amplify |
| decision | choose-X and policy evaluation (~16) | answer the questions; the resulting path lights up |
| sim | bespoke concepts (~28 candidates) | a purpose-built simulation per concept (sliders, drag, replay) |

Families are built when a topic first needs them. Topic 1 needs `flow`. Topic 2 adds
`sequence`, `state` and simulations for load-balancing algorithms (round-robin vs
least-connections vs power-of-two-choices), Maglev table churn, health checks, load
shedding and replica lag. Topic 3 adds simulations for eviction traces, stampede vs
single-flight, and hot-key sharding. The exact new-illustration list for each topic
is proposed and agreed at the start of that topic.

## 4. Reading experience

- **Placement.** A figure renders where its diagram was, or at its anchored heading.
  Its anatomy is: title, family label, a row of controls, the canvas, and a live caption
  (`aria-live="polite"`). Large figures offer **Expand**, a full-viewport dialog that
  closes with the close button or the Escape key.
- **Look.** Instrument (D2). Diagrams follow the reader's theme (dark, light, sepia,
  midnight) and accent through tokens. Their text is pinned to Red Hat Text and Red Hat
  Mono at fixed sizes whatever font pack the reader picks, because boxes are hand-sized.
  Diagrams do scale with the reader's text-size setting (s 0.92, m 1, l 1.08, xl 1.16), capped at the column width.
- **Phones.** A spec may provide a hand-tailored `compact` layout. Without one, the canvas
  keeps a minimum scale of 0.85 and scrolls sideways inside the figure. Sequences switch
  to a numbered step list on narrow screens, generated from the spec.
- **Accessibility.** Every figure carries a "Text version" generated from its spec:
  ordered steps, or "A → B (label)" edges, plus the captions. Every control is a real
  `<button>`. There are no single-character shortcuts (WCAG 2.1.4); arrow keys
  work only inside a focused widget. Reduced motion (the OS setting or the reader's
  `data-motion="reduced"`) disables path animation and transitions; Play stays available because the reader starts it.
- **No JavaScript, and print.** The static SVG of the default state is the
  figure, so nothing is ever blank.
- **Performance.** A topic with every diagram tailored loads no Mermaid, since the
  lazy loader only fires when a `pre.mermaid` is present. Budget: `diagrams.ts` under
  15 KB gzipped; each simulation is its own lazy chunk, loaded when it comes into view.
  No layout shift: the SVG has its final size at build.
- **Security.** All markup is static and built from specs. There are no inline scripts, so
  the CSP's hashed `script-src` stays unchanged. Inline `style=""` is allowed
  (`style-src 'unsafe-inline'`), but renderers prefer classes.

## 5. Staying true to concepts.md

- **Drift.** A spec whose hash no longer matches its source diagram is not used. The
  diagram falls back to Mermaid at build, and a stale report lists it. The report is a
  build-log summary plus a vitest test that prints the list without failing. Owner
  content pushes never break CI because of diagram specs.
- **Copy accuracy (D3).** Captions, step narration and readouts must be supported by the
  topic's prose. Numbers appear only if the source states them, carrying the source's
  qualifier (for example "5–20 ms, illustrative"). Every topic gets a reviewer pass
  that checks each spec's copy against `concepts.md` before it ships.
- **Ownership.** `topics/` is never edited by this work. Commits touch `web/`
  (and `docs/` for this spec and its plan) only.

## 6. Authoring workflow (per topic)

1. **Draft.** `node web/scripts/diagram-draft.mjs <topic>` parses the topic's Mermaid
   blocks (the subset in use: flowchart/graph, sequenceDiagram, stateDiagram-v2,
   classDiagram), lays each out once with an auto-layout library (a dev dependency only),
   and writes draft specs with fixed coordinates, the hash and the heading.
2. **Tailor.** Hand-tune each spec: layout, modes, steps, captions, readouts, and a
   `compact` layout where one is needed. Choose the family by what the diagram depicts,
   not by its Mermaid kind; the survey found class diagrams used as cards and state
   diagrams used as processes.
3. **Add.** Write the topic's agreed new illustrations as heading-anchored specs
   and simulations.
4. **Review.** Run the copy-accuracy pass against `concepts.md`, then the schema and
   drift tests.
5. **Verify in a browser.** Check every figure at 1280px and 390px, in dark and light
   mode: labels fit their boxes, controls work, the text version reads well, and no
   Mermaid is left on the page.
6. **Ship.** Commit `web/` only and push. Production deploys only when the owner asks,
   using the `Deploy: production` trailer.

## 7. Testing

- **Schema.** Every spec parses. Its `topic` matches its folder, and ids are unique.
- **Drift.** Every `mermaid`-sourced spec's hash exists in its topic's current source;
  stale specs are reported. Every `new` spec's heading exists.
- **Renderers.** Deterministic output, and the expected structure for representative
  specs (nodes, edges, modes, rows). Each renderer has a text-version test.
- **Build integration.** A matched diagram emits a figure; an unmatched one emits the
  original `pre.mermaid`; heading-anchored figures land after their heading.
- **Behavior.** `diagrams.ts` stays idempotent across `astro:page-load` and ClientRouter
  swaps. Mode, step and event wiring, and reduced motion, have tests.
- **Fit.** A browser check measures every label's bounding box against its node in both
  themes, as part of step 5.

## 8. Rollout

| Phase | Content | Lands |
|---|---|---|
| 0 + topic 1 | schema, registry, plugin swap, drift fallback, `diagrams.css`, `diagrams.ts`, `flow` family, draft tool; `fundamentals-and-framework` (1 diagram + new illustrations) | one commit set, pushed |
| topic 2 | `sequence`, `state`, the topic's simulations; `scalability-and-load-balancing` (51 + new) | pushed |
| topic 3 | the topic's simulations; `caching-and-cdn` (24 + new) | pushed |
| topic n | the next topic the owner marks as revised | pushed per topic |

CONTRACT gains a §17 "Diagram components" once phase 0 lands.

## 9. Risks

| Risk | Mitigation |
|---|---|
| Authoring volume (624 specs) | the draft tool removes the mechanical work; families keep specs small |
| Labels overflowing hand-sized boxes | pinned font and sizes, independent of reader packs; the fit check in step 5 |
| A content change invalidating a spec | the hash fallback to Mermaid plus the stale report; never a stale picture |
| Teaching copy drifting from the prose | the D3 rule plus the per-topic reviewer pass |
| Phone legibility | `compact` layouts, minimum scale with sideways scroll, sequence list view |
| Bundle growth | one vanilla hydration script; simulations as lazy chunks |

## 10. Out of scope

Other domains (the design is reusable, but this effort is system-design only). Edits to
`concepts.md`. Removing the `mermaid` dependency: untailored topics and other
domains still use it.
