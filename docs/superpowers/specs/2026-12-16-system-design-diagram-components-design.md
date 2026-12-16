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
| D7 | 3D | **Both, each where it fits** (mock: `.superpowers/brainstorm/38622-1797387851/content/three-d.html`). 3D only where depth encodes a real dimension: geography → WebGL globe; containment and stacking → CSS 3D; magnitude → WebGL bars. Everything else stays 2D (§3.4). |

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
- `web/src/diagrams/three/` — the WebGL layer (§3.4): `stage.ts` (renderer, label overlay,
  orbit, visibility and theme wiring), `geo.ts` (pure math: lat/lon to vector, lifted
  great-circle arcs, framing), and one scene module per 3D family (`globe.ts`, `bars.ts`).
- `web/src/styles/diagrams-3d.css` — the CSS 3D layer (§3.4), following the depth.css
  conventions (no `perspective` on tall containers; `perspective()` per scene).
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
  narrow?: { w: number; h: number; nodes: Record<string, { x; y; w; h }>; edges: { d; lx?; ly? }[] };
                                     // optional hand-placed phone layout (flow): node boxes + one re-routed path per edge
                                     // (shipped as `narrow`, not `compact`; see the §4 amendment and CONTRACT §17)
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

### 3.4 The 3D layer (D7)

**Rule.** 3D is used only where depth encodes a real dimension. Flows, sequences, state
machines, hashing rings and class diagrams stay 2D, because perspective and occlusion make
them harder to read.

| Dimension | 3D family | Technology | First uses |
|---|---|---|---|
| Geography: distance is the cost | `globe` | WebGL (three.js) | CDN edge → parent → origin (caching-and-cdn); global load balancing and cross-region replica lag (scalability-and-load-balancing); multi-region DR, anycast |
| Containment | `boxes` | CSS 3D | Region ⊃ AZ ⊃ subnet with "fail an AZ"; cells and blast radius |
| Stacking | `plates` | CSS 3D | cache tiers; OSI encapsulation (a packet gains headers on the way down); LSM levels and compaction |
| Magnitude | `bars` | WebGL (three.js) | load-balancer queue towers (round-robin vs least-connections vs power-of-two-choices); hot shards and keys |

**Spec shape.** 3D is an optional `view3d` block on a spec: `{ family: "globe" | "boxes" |
"plates" | "bars"; defaultView: "2d" | "3d"; scene }`, where `scene` holds the family's data —
sites (lat/lon, label, illustrative flag) and per-mode routes for `globe`; ordered plates for
`plates`; nested boxes for `boxes`; series with values for `bars`. Modes are shared with the 2D spec. The 2D spec is always present; it is
the poster, the fallback and the source of the text version. Every 3D figure has a
**2D / 3D** toggle.

**Dependencies.** `three@^0.187.0` (runtime) and `@types/three@^0.187.0` (dev), installed
2026-12-16. No other library: arcs, labels (`CSS2DRenderer`) and orbit controls
(`OrbitControls`) come from three.js and its addons. The globe is an abstract dot sphere
with a graticule; it needs no geographic data. Continents would add a topology file, and
are out of scope unless the owner asks.

**Cost.** Measured 2026-12-16 with esbuild, using exactly the three.js parts the globe uses:
563 KB minified, **139 KB gzipped**. Budget: at most 150 KB gzipped per WebGL scene module
including three.js. It is a lazy chunk, fetched only when a 3D figure comes within one
viewport of the screen, the device has WebGL, and `navigator.connection.saveData` is not set.
CSS 3D costs nothing extra.

**Behavior.**
- Labels are HTML (`CSS2DRenderer`): crisp, themed by tokens, and hidden when their anchor
  turns to the far side of the globe.
- Drag orbits; zoom and pan are off, so the page scroll is never hijacked
  (`touch-action: pan-y`). A **Reset view** button returns the camera; there are no
  keyboard traps.
- The camera frames the route's most expensive leg, rising toward a pole for polar
  routes. Arcs are lifted great circles, so they never dip under the surface.
- The render loop runs only while the figure is on screen (`IntersectionObserver` →
  `setAnimationLoop`) and the tab is visible. The pixel ratio is capped at 2. A scene far
  off screen is disposed, so few WebGL contexts are live at once.
- Materials read CSS tokens and re-theme when `data-theme` or `data-accent` changes.
- Reduced motion: no packet travel, no auto-rotation; the camera jumps instead of easing.
- No WebGL, no JavaScript, or print: the 2D figure.

**CSP.** three.js needs no `eval` and no inline script, so the hashed `script-src` is
unchanged.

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
  **Amended in topic 1 (2026-12-16):** sideways scrolling hid the values on a 390 px phone,
  so every topic-1 figure ships a second, narrow SVG and the figure swaps to it when the
  figure itself is ≤ 600 px wide (CSS container query, not a viewport breakpoint). Families
  whose layout is generated (ladder, nines, saturation) build their narrow canvas themselves;
  a flow spec hand-places it in `narrow`. The wide canvas keeps ≥ 0.8 of its natural width,
  which a figure wider than about 606 px always has room for, so it no longer scrolls in practice.
  Contract: CONTRACT §17.
- **Accessibility.** Every figure carries a "Text version" generated from its spec:
  ordered steps, or "A → B (label)" edges, plus the captions. Every control is a real
  `<button>`. There are no single-character shortcuts (WCAG 2.1.4); arrow keys
  work only inside a focused widget. Reduced motion (the OS setting or the reader's
  `data-motion="reduced"`) disables path animation and transitions; Play stays available because the reader starts it.
- **No JavaScript, and print.** The static SVG of the default state is the
  figure, so nothing is ever blank.
- **Performance.** A topic with every diagram tailored loads no Mermaid, since the
  lazy loader only fires when a `pre.mermaid` is present. Budget: `diagrams.ts` under
  15 KB gzipped; each simulation is its own lazy chunk, loaded when it comes into view;
  WebGL scenes follow the §3.4 budget.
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
- **3D.** `geo.ts` is pure and unit-tested: coordinates, arc points staying above the
  surface, framing, route timing. Browser checks cover WebGL scenes in headless Chrome
  (software GL): screenshots per mode, labels not overlapping, the WebGL-off fallback, and
  reduced motion.

## 8. Rollout

| Phase | Content | Lands |
|---|---|---|
| 0 + topic 1 | schema, registry, plugin swap, drift fallback, `diagrams.css`, `diagrams.ts`, `flow` family, draft tool; `fundamentals-and-framework` (1 diagram + new illustrations) | one commit set, pushed |
| topic 2 | `sequence`, `state`, the topic's simulations, the WebGL `bars` family (queue towers) and `globe` if the topic's global-load-balancing content supports it; `scalability-and-load-balancing` (51 + new) | pushed |
| topic 3 | the topic's simulations, the `globe` (edge → parent → origin) and `plates` (cache tiers) 3D views; `caching-and-cdn` (24 + new) | pushed |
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
| 3D cost on weak devices | lazy load gated on WebGL and save-data; offscreen pause and dispose; pixel ratio ≤ 2; the 2D fallback |
| 3D hurting legibility | the D7 rule; 2D/3D toggle on every 3D figure; HTML labels, hidden when occluded |

## 10. Out of scope

Other domains (the design is reusable, but this effort is system-design only). Edits to
`concepts.md`. Removing the `mermaid` dependency: untailored topics and other
domains still use it.
