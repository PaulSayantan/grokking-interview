# Diagram components — topic 2 (`scalability-and-load-balancing`)

Spec: `docs/superpowers/specs/2026-12-16-system-design-diagram-components-design.md`. Contract:
`web/CONTRACT.md` §17. Phase A (families + three reference specs) landed in `a5c07b16`.

## Scope agreed with the owner (2026-12-16)

- Replace all 51 Mermaid blocks with tailored figures.
- New figures: scaling curve (Amdahl + USL), balancer arena (RR / WRR / least connections /
  P2C), overload + shedding (flash sale, admission control, token bucket), Maglev table churn,
  capacity calculator.
- Simulation upgrade: block 24 (consistent hashing) becomes an interactive hash ring.
- 3D: WebGL queue bars on the balancer arena, and a GSLB globe (regions marked illustrative).

## Work split

| Batch | Blocks | Owner |
|---|---|---|
| Phase A | 1, 26, 29 + families | controller (done) |
| A | 2–13 | agent |
| B | 14–23, 25 | agent |
| C | 27, 28, 30–40 | agent |
| D | 41–51 | agent |
| Sims | 24 (ring) + the five new figures + 3D | controller |

Agents create only `web/src/diagrams/system-design/scalability-and-load-balancing/NN-<slug>.ts`
files for their own block numbers. Shared files are read-only for them.

## Spec-authoring brief (for every batch)

**Find the block.** From `web/`: `node scripts/diagram-blocks.mjs scalability-and-load-balancing --only 2-13`
prints each block's index, line, hash, nearest `##`/`###` heading and source. Name the file
`NN-<slug>.ts` with `NN` = that two-digit index. `source: { kind: "mermaid", hash, heading }`
uses exactly the printed hash and heading. `id` = `scalability-and-load-balancing/NN-<slug>`.

**Read first.** `web/src/diagrams/schema.ts` (types + `validateSpec`), `render/graph.ts` (routing),
`text.ts` (fit estimates), and the three reference specs in the topic folder:
`01-request-path.ts` (flow with modes, hand phone layout), `26-active-probes.ts` (sequence),
`29-backend-states.ts` (state). Then read the prose around your block in
`topics/system-design/scalability-and-load-balancing/concepts.md` (read-only).

**Choose the family by what the diagram depicts.** `sequenceDiagram` → `sequence`;
`stateDiagram` → `state`; flowcharts → `flow`. Give a flow modes when it has real paths, branches
(Yes / No), or a before / after; otherwise one mode (no control row is shown).

**Copy accuracy (spec D3, hard rule).**
- Titles, node text, captions and step narration come only from that section's prose and
  the diagram's own labels.
- Numbers appear only as the prose states them, with the prose's qualifier ("illustrative",
  "about", "can").
- Shortening a label is fine; changing its meaning is not. Never invent a fact.
- Every mode, step and state caption is one or two sentences.

**Layout rules.**
- **Canvas.** Wide canvas `w ≤ 690`; use a narrower `w` for small figures.
- **Nodes.** Heights are 44–76; leave ≥ 22 px between nodes and ≥ 40 px where an edge carries
  a label. Align the centres of nodes in a row so edges run straight.
- **Shapes and tones.** Use `shape: "store"` for databases, queues and caches as stores,
  `"decision"` for Yes/No questions, and `"pill"` for clients, users and start points. Use
  `tone: "bad"` for failure outcomes and `"ok"` for success outcomes. Use `groups` for subgraphs.
- **Text fit** is enforced by `validateSpec`: the title line is 13.5 px semibold, later lines
  are 11 px mono, and the box has 20 px of padding. Use up to three lines.
- **Edge labels** are 10.5 px mono (≈ 6.3 px per character). They must not overlap nodes; place
  them with `lx`/`ly`/`lanchor`, or route with `fromSide`/`toSide`/`ff`/`tf`. Hand `d` paths
  stop 2 px short of the target box.
- **Phones (required).** Sequences get a generated step list. Every flow needs `narrow`:
  - `"stack"` only for chains whose edges join consecutive nodes, with at most one skip edge;
  - otherwise a hand-placed `{ w: 340, h, nodes, edges? }`, with boxes at x ≥ 26 and right
    edges ≤ 314 when a gutter is used.
  - State specs need `narrow`; it shows no edge labels.

**Process rules.**
- **Shared files.** Don't edit them: `schema.ts`, `render/*`, `text.ts`, `registry.ts`, styles,
  scripts, tests. If you need a feature they lack, design around it and report it.
- **Commands.** Run only `npx vitest run src/lib/diagrams-render.test.ts src/lib/diagrams-core.test.ts`
  and `npx tsc --noEmit -p .`. Never run `npm run dev`, `npm run build` or `sync`.
- **Other batches.** Other batches write files in the same folder at the same time. A
  validation problem whose message names a file that isn't yours belongs to them; ignore it.
- **Git and content.** Never touch `topics/`. Never `git add` or commit.
- **The Fact-Forcing hook** blocks the first Write of each new file.
  - Answer it: the registry glob loads the file, the remark plugin swaps it in by hash, and its
    schema type is X. The user's instruction was "Let's go to the next topic 2".
  - Then retry. Write one file per call. Don't disable the hook.

**Report.** List every file you created, with its family, modes or steps, and any caption that
paraphrases rather than quotes. Include any block you could not do well, and any missing
renderer feature.

## Verification (controller)

1. Run the drift and render tests.
2. Run the browser fit check (`.superpowers/dgtools/fitcheck.js`) on every figure, at 1280 px
   and 390 px, in dark and light mode.
3. Spot-read the copy against `concepts.md`.
4. Commit per phase.
