# /catalog + /progress v2 — learning from the user's prototypes (design spec)

**Date:** 2026-12-15 · **Scope:** `web/` only (never `topics/`) · **Builds on:** the Command design
system (CONTRACT §15). The prototypes are reference material:
`~/Downloads/domain_catalog_redesign_prototype.html` and `~/Downloads/progress_dashboard_prototype.html`.

## 1. Evaluation: what the prototypes do better than the live pages

| Prototype strength | Live page today | Adopt? |
|---|---|---|
| Catalog: a sticky command bar with live search, a status filter, track pills with counts, and a Grouped/Flat view toggle | A static list with no in-page filtering | **Yes** |
| Catalog: a zero-orphan adaptive bento (2-domain tracks use 2 wide cards, 5 become 3+2) | 3-column grid with empty cells | **Yes** |
| Catalog: domain icons, sample-topic chips, a mastery bar on every card | No icons, no chips, text-only mastery | **Yes** |
| Catalog: a flagship System Design card with its sub-sections, and a slide-over syllabus drawer | Groups listed, no drawer | **Yes**, and the drawer lists the *real* full syllabus with status |
| Progress: 5 KPI tiles, an Up next banner, 3 equal-height focus cards | KPI tiles only | **Yes**, with honest metrics (§2) |
| Progress: uniform domain cards (segmented bar, fixed-footprint heatmap, footer), a featured macro-track card with an expandable matrix, filter tabs, search, sort, Grid/List, an inspect drawer | Uneven cards of numbered circles | **Yes** |

**What we must NOT copy** (it breaks the honesty gate, CONTRACT §13.2 and §15):
- the "Simulate Progress" toggle and fake data;
- an invented "Readiness score";
- "Weekly velocity +14 vs last week". Answer records keep only the *last* answer time, so last week cannot be reconstructed;
- a 24-cell heatmap that buckets several topics into one cell. That's lossy, so we show **one cell per topic** in a fixed two-row footprint instead.

## 2. Honest metrics (`src/lib/insights.ts`, pure, TDD)
All derive from `ip:answers:v1` records (`{correct, domain, topic_slug, ts, due?}`), `computeMastery()`,
`catalog.json` and `now`.
- **Coverage:** topics with ≥1 answer / all topics.
- **Topics mastered:** count by level (mastered / familiar / attempted / none).
- **Accuracy:** correct / seen over all latest answers.
- **This week:** distinct questions (and topics) whose last answer falls in the last 7 days. Labelled "practised this week", never "velocity".
- **Up next:**
  1. **continue:** the most recently practised topic not yet mastered;
  2. **next:** if that topic is mastered, the next unmastered topic in the same domain in learning order;
  3. **start:** with no answers, the first topic of the catalog.
- **Weakest domain:** the lowest accuracy among domains with ≥10 answers, plus its weakest topic (≥3 answers).
- **Due today:** SRS `due ≤ now`, per domain and per topic.
- **Recent activity:** topics ordered by last answer, with a relative time.

## 3. Additions beyond the prototypes
1. **Real syllabus drawers** on both pages: every topic, with its question count, status glyph and Study/Practice links. The prototype showed samples.
2. **URL-synced filters** on /catalog (`?q=&status=&track=&view=`, via `history.replaceState`), so a filtered view can be shared and survives a reload.
3. **Topic-level search** on /catalog: a query matches domain titles, blurbs, group labels and *topic titles*. Matching topics surface inside the card ("3 matching topics: …").
4. **Continue chips** on in-progress catalog cards (that domain's Up next).
5. **Backup and restore** on /progress: export every `ip:*` key to a JSON file and import it back, with validation and a confirmation. All progress lives in one browser, so this is the only way to move or save it. Pure helpers in `src/lib/backup.ts`, TDD.
6. A **sort** that includes "Recently active" and "Least mastered", and List view as a dense table on /progress.
7. Accessibility and performance kept to the §15 rules:
   - drawers are `<dialog>`s with focus return;
   - filters are native controls (radio-group segmented controls and `<select>`);
   - no single-character keys, and reduced motion is respected;
   - hydration is idempotent and built from build-time `data-*` facts (never DOM-derived);
   - no new dependencies, and icons are inline SVG.

## 4. Non-goals
No new content, no topic-section search beyond titles (the ⌘K palette's Pagefind covers full text), no
streak calendar (no per-day history exists), and no changes to scoring or SRS logic.
