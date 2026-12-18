# Diagram components — topic 6 (`message-queues-and-async`)

Spec: `docs/superpowers/specs/2026-12-16-system-design-diagram-components-design.md`. Contract:
`web/CONTRACT.md` §17. Families, routing, sims and the 3D layer already exist (topics 1–5:
`b46d48c0`, `bfd325ec`, `a4338387`, `f03741c0`, `510208be`). Reuse the topic-3 plan's brief
(`2026-12-16-diagram-components-topic3.md`, "Spec-authoring brief") with the deltas below.

## Scope agreed with the owner (2026-12-18)

- Source: the owner's **uncommitted rewrite** of
  `topics/system-design/message-queues-and-async/concepts.md` (owner's choice). It has 18 Mermaid
  blocks; the committed version has 6, with no hash in common. Push only after the rewrite is
  committed, or production keeps Mermaid for those blocks (stale hashes only warn in CI).
- Replace all 18 blocks.
- Simulations (pure math `web/src/diagrams/sim/mq.ts`, renderers `render/sim-mq.ts`, client
  `scripts/dg/mq.ts`, HTML canvases like topics 4–5). Every anchor heading also exists in the
  committed prose, so CI stays green before the rewrite lands.

| Kind | Anchor (placement) | Worked numbers from the prose |
|---|---|---|
| `group` | Consumer groups, offsets, backpressure and consumer lag (end) | 12 partitions; 4 members × 3; a 5th → 3/3/2/2/2; > 12 idle; 6,000/s in, 1,200/s per member → lag +1,200/s; 6 members clear 72,000 in a minute |
| `retryamp` | Retry amplification, retry budgets and metastable failures (end) | 3 × 3 × 3 = 27; 50% failure, 3 attempts → 1.75, 17,500/s at 10,000/s; 10% budget → 11,000; 8,000/s downstream → admit 7,000 + 700 |
| `mqcap` | Capacity estimation and back-of-envelope (after heading) | 100 M users × 50 × 500 B → 5 B/day, 57,870/s, ~174k peak (×3), 87 MB/s, 9 partitions at 10 MB/s, 2.5 TB/day, 52.5 TB (7 d × 3), 22 consumers at 8,000/s |
| `windows` | Batch vs stream processing (end, after the windows H3) | 5-min tumbling windows; click at 12:04:50 arrives 12:05:20; watermark = max seen − 30 s; 12:05:30 → 12:05:00 |
| `ack` | Delivery semantics: at-most-once, at-least-once, exactly-once (end) | ack-first vs commit-first × crash point; SQS visibility 30 s default vs a 45 s job |
| `remap` | Ordering and partitioning (end) | 42 % 8 = 2, 42 % 16 = 10 (illustrative hash); 8 suffixes split 8,000/s into ~1,000/s |
| `rebalance` | Rebalance protocols, storms and mitigation (end) | 6 members, 48 partitions; eager revokes 48; cooperative moves 8 (survivors keep 40; 2 × 9 + 3 × 10); 500 × 0.7 s = 350 s > 300 s; 300 → 210 s |
| `queue` | Little's Law and why a busy queue explodes (end) | 2,000 × 0.25 = 500; M/M/1 μ = 100: 10 ms at 50%, 190 ms at 95%; 60,000 backlog at 2,500 vs 2,000 → 120 s |

- 3D: a new lazy WebGL view on the `group` sim (`view3d: { family: "lag" }`): one bar per
  partition, height = lag, depth = recent seconds. Follows the sim's controls via an event.
  Labels clamp inside the stage.
- 3D stays 2D by default (owner). Make the 3D toggle easier to notice in `frame.ts` (a "3D"
  marker in the figure head and an accented 3D button), for every topic's 3D figures.

## Work split

| Batch | Blocks | Owner |
|---|---|---|
| A | 1–6 | agent |
| B | 7–12 | agent |
| C | 13–18 | agent |
| Controller | the eight sims, the lag 3D view, the 3D-button affordance | controller |

Agents create only `web/src/diagrams/system-design/message-queues-and-async/NN-<slug>.ts` files
for their own block numbers. Everything else is read-only for them.

## Brief deltas from topic 3

- Topic id / folder: `message-queues-and-async`. List blocks with
  `node scripts/diagram-blocks.mjs message-queues-and-async --only <range>` (from `web/`). The
  script and the drift test read the working-tree `concepts.md`, which holds the rewrite.
- Reference specs: topic 3 (`caching-and-cdn/03-cache-aside-read.ts`, `24-what-not-to-cache.ts`),
  topic 4 (`databases-sql-nosql-sharding-replication/20-two-phase-commit.ts`,
  `38-gcounter-merge.ts`) and topic 5 (`cap-theorem-and-consistency/05-causal-pending.ts`,
  `09-merkle-descent.ts`, `12-raft-append.ts`).
- Node `lines[1+]` render as small detail text: never split one sentence across lines. Use a
  title plus a real detail, or one line in a wider box.
- `shape: "store"` only for the store, log or queue a diagram is about.
- Mode captions must not repeat the paragraph right after the figure.
- The user's instruction (for the Fact-Forcing hook): "continue working on the next topic".

## Verification (controller)

1. Drift, render, sim tests; `npx tsc --noEmit -p .`; `npm run check`; `npm run build`.
2. Browser: `fitcheck.js`, `edgecheck.js`, `pill-check.js` at 1280 px and 390 px, dark and light;
   the lag 3D view in every state at both widths; console clean after fast clicks.
3. Spot-read agent-flagged copy against `concepts.md`.
4. Commit `web/` + this plan + the ROADMAP hunk only; push without the deploy trailer, and only
   after the owner has committed the rewrite.

## Outcome (2026-12-18)

- 26 figures on the page, 0 Mermaid: 18 replacements (three agent batches) and 8 simulations,
  with the partition-lag 3D view on the consumer-group sim.
- Gates: full vitest 1241/1241, `tsc` clean, `npm run check` 0 errors, `npm run build` clean.
  Chunks: `mq` 7.4 KB + 1.4 KB gzipped, `lag3d` 1.9 KB (three.js stays the shared lazy chunk).
- Browser: fitcheck 26/0 and edgecheck `[]` at 390 px (dark, light) and 1280 px (dark); every
  sim and view screenshotted on the phone; console clean after a fast-click run.
- Shared fixes found on the way (apply to every topic):
  - anchor headings match across curly and straight quotes (`plainQuotes`);
  - phone sliders put the label on its own line so the value never wraps alone (topic 3 had
    the same defect);
  - `slider()` keeps lowercase Greek symbols lowercase (`symLabel`);
  - figures with a 3D view show a `3D` tag in the head and an accented 3D button.
- Lag 3D on phones: per-bar counts hidden through `Object3D.visible` (CSS2DRenderer rewrites
  `style.display` every frame), camera no longer pulls back at a square aspect, and the axis
  label moves to the open left edge on a plate.
- Copy: block 7's last caption now says two copies and three deliveries leave one $40 debit,
  not the $80 of applying both copies (the earlier wording implied three deliveries make $80).
- Push held: the `message-queues-and-async` rewrite is still uncommitted, and the specs match
  its hashes.
