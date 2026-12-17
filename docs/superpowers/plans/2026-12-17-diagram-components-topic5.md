# Diagram components — topic 5 (`cap-theorem-and-consistency`)

Spec: `docs/superpowers/specs/2026-12-16-system-design-diagram-components-design.md`. Contract:
`web/CONTRACT.md` §17. Families, routing, sims and the 3D layer already exist (topics 1–4:
`b46d48c0`, `bfd325ec`, `a4338387`, `f03741c0`). Reuse the topic-3 plan's brief
(`2026-12-16-diagram-components-topic3.md`) and the topic-4 deltas
(`2026-12-16-diagram-components-topic4.md`); the differences are below.

## Scope agreed with the owner (2026-12-17)

- Source: the committed owner revision (`0d3c2ddf`), 14 Mermaid blocks (9 flows, 5 sequences).
- Replace all 14 blocks.
- Simulations (all prose-grounded; pure math in `web/src/diagrams/sim/consistency.ts`, renderers
  in `render/sim-consistency.ts`, client in `scripts/dg/consistency.ts`, HTML canvases):
  - `majority`: N voters → majority floor(N/2) + 1, tolerating floor((N − 1) / 2) failures
    (3→2/1, 4→3/1, 5→3/2, 6→4/2); a split shows which side can still decide (2/2 of 4: neither).
  - `gcounter`: G-Counter merge per writer ([5,0] + [0,3] → [5,3] = 8; a repeated [5,0] is a
    no-op; max-of-totals keeps 5 and loses 3), PN-Counter seats 10 − 8 − 8 = −6, escrow bounds.
  - `vclock`: compare two vectors: dominates / dominated / equal / concurrent; [A:1,B:0] vs
    [A:0,B:1] are siblings; [A:2,B:1] dominates [A:1,B:1].
  - `cl`: Cassandra consistency levels (ONE, QUORUM, ALL, LOCAL_QUORUM, …) for reads and
    writes with RF 3, or 3 + 3 across us-east and eu-west: does a read set have to overlap the
    acknowledged write set?
  - `inversion`: step through the in-flight write (v1 on R1 only; reader X returns v1; later
    reader Y returns v0): the new-old inversion.
  - `merkle`: change one key on a replica and see which hashes differ from root to leaf.
  - `session`: read-your-writes and monotonic reads across a lagging replica, and the fixes.
- 3D: block 1 ("CAP theorem fundamentals": two payment replicas in Virginia, one in Oregon) and
  block 13 (LOCAL_QUORUM: write in us-east, read in eu-west) each get a lazy globe.

## Work split

| Batch | Blocks | Owner |
|---|---|---|
| A | 2–7 | agent |
| B | 8–12, 14 | agent |
| Controller | 1 and 13 (flows + globes), the seven sims | controller |

Agents create only `web/src/diagrams/system-design/cap-theorem-and-consistency/NN-<slug>.ts`
files for their own block numbers. Everything else is read-only for them.

## Brief deltas

- Topic id / folder: `cap-theorem-and-consistency`. List blocks with
  `node scripts/diagram-blocks.mjs cap-theorem-and-consistency --only <range>` (from `web/`).
- Reference specs: topic 3 (`caching-and-cdn/03-cache-aside-read.ts`, `24-what-not-to-cache.ts`) and
  topic 4 (`databases-sql-nosql-sharding-replication/16-quorum-overlap.ts`, `20-two-phase-commit.ts`,
  `38-gcounter-merge.ts`) besides the topic-2 references in the topic-3 brief.
- `shape: "store"` only for the store or log a diagram is about.
- Mode captions must not repeat the paragraph right after the figure.
- The user's instruction (for the Fact-Forcing hook): "Please get started with topic 5".

## Verification (controller)

1. Drift, render, sim tests; `npx tsc --noEmit -p .`; `npm run check`; `npm run build`.
2. Browser: `fitcheck.js`, `edgecheck.js`, `pill-check.js` at 1280 px and 390 px, dark and light;
   globe labels in every mode at both widths; console clean after fast mode clicks.
3. Spot-read agent-flagged copy against `concepts.md`.
4. Commit `web/` + this plan + the ROADMAP hunk only; push without the deploy trailer.

## Outcome

- All 14 blocks are claimed; the seven sims are anchored `end-of-section`; 21 figures render with
  0 Mermaid fallbacks. Batch A (2–7) and batch B (8–12, 14) landed without rework.
- Renderer fix shared with topic 4: a failing globe leg's healthy end keeps a neutral label
  (`is-end`), which also names replica B in topic 4's "Lose US East" mode.
- Browser fixes: shorter eyebrows (Merkle, consistency level, vector clock), tighter level
  buttons so `ALL` stays on its row, the inversion keeps three columns on phones, block 1 and 13
  node text split as title + detail (the renderer draws later lines as detail text).
