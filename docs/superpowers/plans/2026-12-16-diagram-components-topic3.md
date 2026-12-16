# Diagram components — topic 3 (`caching-and-cdn`)

Spec: `docs/superpowers/specs/2026-12-16-system-design-diagram-components-design.md`. Contract:
`web/CONTRACT.md` §17. Families, routing, sims and the 3D layer already exist (topic 2:
`a5c07b16`, `bfd325ec`, `90a62301`).

## Scope agreed with the owner (2026-12-16)

- Replace all 24 Mermaid blocks (13 flows, 11 sequences) with tailored figures.
- New simulations: hit-ratio calculator, eviction playground (LRU / LFU / FIFO + scan
  pollution), stampede + mitigations, hot-key load (one owner, key splitting, L1).
- 3D: block 18 (edge hit / miss, user in Tokyo, origin in US East) gets a lazy CDN globe.
- Extras: a latency ladder for "Put the latency numbers in order", an HTTP freshness timeline
  (`max-age`, `s-maxage`, `stale-while-revalidate`, `stale-if-error`), and a TTL-jitter
  expiry spread.

## Work split

| Batch | Blocks | Owner |
|---|---|---|
| A | 1–12 | agent |
| B | 13–17, 19–24 | agent |
| Controller | 18 (flow + globe), the four sims, the three extras | controller |

Agents create only `web/src/diagrams/system-design/caching-and-cdn/NN-<slug>.ts` files for their
own block numbers. Shared files are read-only for them.

## Spec-authoring brief (for every batch)

**Find the block.** From `web/`: `node scripts/diagram-blocks.mjs caching-and-cdn --only 1-12`
prints each block's index, line, hash, nearest `##`/`###` heading and source. Name the file
`NN-<slug>.ts` with `NN` = that two-digit index. `source: { kind: "mermaid", hash, heading }`
uses exactly the printed hash and heading. `id` = `caching-and-cdn/NN-<slug>`;
`topic: "caching-and-cdn"`.

**Read first.** `web/src/diagrams/schema.ts` (types + `validateSpec`), `render/graph.ts` (routing),
`text.ts` (fit estimates), and these reference specs in
`web/src/diagrams/system-design/scalability-and-load-balancing/`:
`01-request-path.ts` (flow with modes, hand phone layout), `02-one-server.ts` (a small static
flow), `26-active-probes.ts` (sequence), `29-backend-states.ts` (state), `17-any-healthy-node.ts`
(fan-out with a hand phone layout). Then read the prose around your block in
`topics/system-design/caching-and-cdn/concepts.md` (read-only).

**Choose the family by what the diagram depicts.** `sequenceDiagram` → `sequence` (an `alt`
block becomes two frames or two paths the reader steps through); flowcharts → `flow`. Give a
flow modes when it has real paths, branches (Yes / No), or a before / after; otherwise one mode
(no control row is shown, and it draws in the neutral style).

**Copy accuracy (spec D3, hard rule).**
- Titles, node text, captions and step narration come only from that section's prose and
  the diagram's own labels.
- Numbers appear only as the prose states them, with the prose's qualifier ("illustrative",
  "about", "roughly", "can").
- Shortening a label is fine; changing its meaning is not. Never invent a fact.
- Keep every Mermaid edge label the source block has.
- Every mode, step and state caption is one or two sentences.

**Layout rules (owner feedback included).**
- **Canvas.** Wide canvas `w ≤ 690`; use a narrower `w` for small figures. A diagram is never
  scaled up past its own width, so design at the size you want it read.
- **Nodes.** Size each box to its text (no large empty boxes); keep equal gaps between
  neighbours in a row. Heights are 44–76; leave ≥ 22 px between nodes and ≥ 40 px where an edge
  carries a label. Align the centres of nodes in a row so edges run straight.
- **Shapes and tones.** `shape: "store"` for databases, caches and logs as stores, `"decision"`
  for Yes/No questions, `"pill"` for clients, users and start points (pills have box corners
  and centred text). `tone: "bad"` for failure outcomes, `"ok"` for success outcomes, `"warn"`
  for risky intermediate states.
- **Groups** only for real subgraphs with two or more nodes. Never frame a single node.
- **Text fit** is enforced by `validateSpec`: the title line is 13.5 px semibold, later lines
  are 11 px mono, and the box has 20 px of padding. Use up to three lines.
- **Edge labels** are 10.5 px mono (≈ 6.3 px per character). They must not overlap nodes; place
  them with `lx`/`ly`/`lanchor`, or route with `fromSide`/`toSide`/`ff`/`tf`. Hand `d` paths
  stop 2 px short of the target box. Avoid edge-edge crossings; if a crossing is unavoidable,
  say why in a comment.
- **Phones (required).** Sequences get a generated step list. Every flow needs `narrow`:
  - `"stack"` only for chains whose edges join consecutive nodes, with at most one skip edge;
  - otherwise a hand-placed `{ w: 340, h, nodes, edges? }`, with boxes at x ≥ 26 and right
    edges ≤ 314 when a gutter is used.

**Process rules.**
- **Shared files.** Don't edit them: `schema.ts`, `render/*`, `text.ts`, `registry.ts`, styles,
  scripts, tests, other topics' specs. If you need a feature they lack, design around it and
  report it.
- **Commands.** Run only `npx vitest run src/lib/diagrams-render.test.ts src/lib/diagrams-core.test.ts`
  and `npx tsc --noEmit -p .` from `web/`. Never run `npm run dev`, `npm run build` or `sync`.
- **Other batches.** Other batches write files in the same folder at the same time. A
  validation problem whose message names a file that isn't yours belongs to them; ignore it.
- **Git and content.** Never touch `topics/`. Never `git add` or commit.
- **The Fact-Forcing hook** blocks the first Write of each new file (and may ask for facts
  before your first Bash command).
  - Answer it: the registry glob (`import.meta.glob("./system-design/*/*.ts")`) loads the file,
    the remark plugin swaps it in by hash, and its schema type is `FlowSpec` or
    `SequenceSpec`. The user's instruction was "Then move on to the next topic."
  - Then retry. Write one file per call. Don't disable the hook.

**Report.** List every file you created, with its family, modes or steps, and any caption that
paraphrases rather than quotes. Include any block you could not do well, and any missing
renderer feature.

## Controller work

- **Block 18**: a `FlowSpec` with `view3d: { family: "globe", sites, legs, failing? }`; Tokyo and
  US East are from the prose; the parent-cache site is illustrative.
- **Sims** (new kinds; pure math in `web/src/diagrams/sim/`, renderers `render/sim-*.ts`, lazy
  client modules in `web/src/scripts/dg/`):
  - `hitratio`: average = h × L_hit + (1 − h) × L_miss; 0.95 / 1 / 50 → 3.45 ms; 0.99 → 1.49 ms;
    the miss share of the mean (2.5 of 3.45 ms).
  - `eviction`: the three-entry cache (A inserted first but used just now, B last used an hour
    ago, C requested once): FIFO → A, LRU → B, LFU → C; a one-time scan that evicts LRU's hot set.
  - `stampede`: 1,000 reads/s × 200 ms rebuild ≈ 200 concurrent misses; single-flight, SWR and
    early recompute (XFetch head start 200 × 0.69 ≈ 140 ms).
  - `hotkey`: 24,000 reads/s on one key vs 20,000/s node capacity (4,000 short); N copies →
    24,000 / N each (about 6,000 at 4); L1 on 63 servers with a 1 s TTL → about 63 reads/s.
  - `freshness`: a response timeline under `Cache-Control` (prose values only).
  - `jitter`: identical TTLs expire together; `ttl = base ± rand` spreads the refresh.
- **Ladder**: reuse the `ladder` family for the latency table.

## Verification (controller)

1. Run the drift, render and sim tests.
2. Browser: `.superpowers/dgtools/fitcheck.js`, `edgecheck.js`, and the skill's
   `scripts/pill-check.js` at 1280 px and 390 px, dark and light.
3. Screenshot every figure at phone width; spot-read copy against `concepts.md`.
4. Commit per phase; push without the deploy trailer.
