# Diagram components — topic 4 (`databases-sql-nosql-sharding-replication`)

Spec: `docs/superpowers/specs/2026-12-16-system-design-diagram-components-design.md`. Contract:
`web/CONTRACT.md` §17. Families, routing, sims and the 3D layer already exist (topics 1–3:
`b46d48c0`, `bfd325ec`, `90a62301`, `a4338387`). Reuse the topic-3 plan's brief
(`2026-12-16-diagram-components-topic3.md`); the differences are below.

## Scope agreed with the owner (2026-12-16)

- **Source is the uncommitted draft.** `concepts.md` for this topic is being rewritten in the
  working tree (4 Mermaid blocks in git, 42 in the draft). The owner chose to build from the
  draft. Any later edit to a block turns its figure back into Mermaid (safe fallback); re-run
  `node scripts/diagram-blocks.mjs <topic>` before committing to catch stale hashes. The owner
  committed the rewrite as `edd72ebc` (2026-12-17); all 42 hashes still match.
- Replace all 42 Mermaid blocks (37 flows, 5 sequences).
- Simulations (all prose-grounded):
  - `quorum`: N = 3, W and R sliders, W + R > N overlap; order `9001` (V1 `created`, V2 `paid`);
    a sloppy write on substitute D breaks the overlap. Anchor: "Leaderless: contact a set of
    replicas".
  - `isolation`: Read Committed / Snapshot / Serializable against dirty read, non-repeatable read,
    phantom, lost update (100 → 110 / 120, intended 130) and write skew (two doctors). Anchor:
    "The anomaly ladder: what each level prevents".
  - `writeshard`: 24,000 increments/s over N suffixes vs a 1,000/s per-key limit; 32 → 750/s;
    read fan-out = N. Anchor: "Spreading the writes of one row".
  - `btree`: fan-out → B+tree depth (3–4 levels for hundreds of millions of rows). Anchor:
    "B+tree: keep keys in searchable order".
  - `pagewrite`: page_size / changed_row_size (16 KB / 200 B ≈ 80×; 16 KB / 4 KB = 4×). Anchor:
    "Work through the page-size estimate carefully".
  - `nplusone`: 101 sequential calls × 2 ms = 202 ms vs about 4 ms batched. Anchor: "Fix
    application query shape too".
  - `replag`: sync vs async commit; a stale replica read; leader fails 50 ms after the ack.
    Anchor: the "Synchronous versus asynchronous replication and replication lag" section.
  - `fanout`: fan-out on write vs hybrid push/pull; 100 M followers → 100 M feed writes. Anchor:
    "The celebrity problem in feeds".
  - `truetime`: interval 100–110 ms, commit timestamp 110, commit-wait until true time is
    definitely past it. Anchor: "TrueTime: reason about clock uncertainty".
- 3D: block 24 ("Replicate each range through consensus") gets a quorum-geography globe:
  three copies in one region vs a majority across the US and Europe (about 80–150 ms per
  commit, from "First locate the quorum").

## Work split

| Batch | Blocks | Owner |
|---|---|---|
| A | 1–14 | agent |
| B | 15–23, 25–28 | agent |
| C | 29–42 | agent |
| Controller | 24 (flow + globe), the nine sims | controller |

Agents create only `web/src/diagrams/system-design/databases-sql-nosql-sharding-replication/NN-<slug>.ts`
files for their own block numbers. Everything else is read-only for them.

## Brief deltas from topic 3

- Topic id / folder: `databases-sql-nosql-sharding-replication`. List blocks with
  `node scripts/diagram-blocks.mjs databases-sql-nosql-sharding-replication --only <range>`.
- Reference specs: topic 2 (`scalability-and-load-balancing/01-request-path.ts`, `02-one-server.ts`,
  `26-active-probes.ts`, `17-any-healthy-node.ts`) and topic 3 (`caching-and-cdn/02-cache-layers.ts`,
  `03-cache-aside-read.ts`, `18-edge-hit-miss.ts`, `24-what-not-to-cache.ts`).
- `shape: "store"` only for the persistent store or log a diagram is about, not every box.
- Mode captions must not repeat the paragraph right after the figure.
- The user's instruction (for the Fact-Forcing hook): "Let's move to the next topic."

## Verification (controller)

1. Drift, render, sim and cache tests; `npx tsc --noEmit -p .`; `npm run check`; `npm run build`.
2. Browser: `fitcheck.js`, `edgecheck.js`, `pill-check.js` at 1280 px and 390 px, dark and light;
   globe label overlap in every mode; console clean after fast mode clicks.
3. Screenshot every figure at phone width; spot-read copy against `concepts.md`.
4. Commit only `web/` and this plan; push without the deploy trailer.
