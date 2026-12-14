/** @jsxImportSource preact */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";
import type { Difficulty, Question } from "@lib/types";
import {
  DEFAULT_SAMPLE_SIZE,
  SESSION_PRESETS,
  pickN,
  seededShuffle,
  type SessionPreset,
} from "@lib/sample";
import {
  recordAnswers,
  registerPractice,
  missedIds,
  missedCount,
  dueIds,
  dueCount,
  claimStreakMilestone,
} from "@lib/progress";
// Both are import-free modules, so neither pulls build-time data into the bundle.
import { REF_PREFIX } from "@lib/ref-prefix";
import { optionText, reflowText } from "@lib/reflow";

/**
 * PracticeSession — the interactive MCQ quiz. The ONLY Preact island on the site.
 *
 * Fetches a flat question pool from `poolUrl` (a static /questions/... JSON file),
 * samples up to 25 questions, shuffles both question order and the options within
 * each question (remapping the correct-answer index), then runs an immediate
 * per-question-feedback flow. Score + best are persisted to localStorage keyed by
 * the resolved pool URL.
 *
 * Load optimization: the island actually fetches the `.slim.json` twin of `poolUrl`
 * (same questions minus explanation/tags/difficulty) so the initial payload is small,
 * then lazily fetches the domain's `_explanations.json` map in the background. The
 * explanation shown after answering is looked up from that map (with a brief
 * "Loading explanation…" placeholder if the map hasn't arrived yet).
 *
 * For system-design domain practice, an optional `groups` list lets the component
 * pick a `_group-<key>.json` pool client-side from a `?group=` query param and adapt
 * the scope heading accordingly (per CONTRACT.md §10).
 *
 * Look (Direction C "Command", CONTRACT §15.9): a centred card under a segmented
 * session bar (one cell per question), `Question n of N`, a difficulty badge, a
 * source chip (`From §nn · <section>` from `sectionTitles`, or the topic title
 * from `topicTitles`), large options with 1–N keycaps (aria-hidden spans, never
 * <kbd>), the explanation sliding in, and focus moving to Next once an answer
 * locks. The header's `--hdr-progress` line mirrors session progress. All of it
 * is presentation: scoring, SRS, streaks, multi-select grading, sampling, the
 * lazy explanations fetch and the scoped 1–N keys are untouched.
 *
 * Animation is pure CSS (see PS_CSS): enter animations replay via keyed
 * remounts, hover/tap motion uses :hover/:active transforms, and everything
 * motion-related is gated behind `@media (prefers-reduced-motion: no-preference)`
 * — the same accessibility behavior `MotionConfig reducedMotion="user"` provided
 * before the motion/react dependency was dropped. Only transform and opacity
 * animate. The option flashcards are the depth layer's `.d3-flip` (§14); their
 * C skin is in PS_CSS, their 3D mechanics stay in depth.css.
 */

interface GroupOption {
  key: string;
  label: string;
  url: string;
}

interface Props {
  /** Default question pool URL (e.g. /questions/system-design/_all.json). */
  poolUrl: string;
  /** Where the back link goes. */
  backHref: string;
  /** The back link's label (default "Back to topic"). */
  backLabel?: string;
  /** Scope heading, e.g. a subtopic title or "System Design". */
  title: string;
  /** Optional group pools; if a matching ?group= is present it overrides poolUrl/title. */
  groups?: GroupOption[];
  /**
   * Subtopic pages: heading anchor -> the owning H2's number and title, built at
   * build time from the entry's headings (an H3 maps to the H2 above it). Drives
   * the source chip `From §nn · <title>`; a ref with no entry shows no chip.
   */
  sectionTitles?: Record<string, { n: number; title: string }>;
  /**
   * Domain pages: topic_slug -> topic title. The source chip shows
   * `From <topic>`, and the results breakdown names topics by title.
   */
  topicTitles?: Record<string, string>;
}

/** Cells above this count collapse into one proportional session bar. */
const SEG_CELL_LIMIT = 60;

/** The question's source chip text, or null when the source is unknown. */
function sourceLabel(
  q: Question,
  sectionTitles: Props["sectionTitles"],
  topicTitles: Props["topicTitles"],
): string | null {
  if (sectionTitles && typeof q.ref === "string" && q.ref.startsWith(REF_PREFIX)) {
    const s = sectionTitles[q.ref.slice(REF_PREFIX.length)];
    if (s) return `From §${String(s.n).padStart(2, "0")} · ${s.title}`;
  }
  const t = topicTitles?.[q.topic_slug];
  return t ? `From ${t}` : null;
}

/** Drive BaseLayout's header progress line (`--hdr-progress`, unitless 0–1). */
function setHdrProgress(v: number): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  if (v > 0) root.setProperty("--hdr-progress", String(Math.min(1, v)));
  else root.removeProperty("--hdr-progress");
}

const iconCheck = () => (
  <svg class="ps-ico" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const iconX = () => (
  <svg class="ps-ico" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

/** Milestone confetti, in C tokens (the old categorical blues are retired). */
const CONFETTI = [
  "var(--color-primary)",
  "var(--color-accent)",
  "var(--color-correct)",
  "var(--color-warn)",
  "var(--color-primary-hover)",
  "var(--color-incorrect)",
];

/**
 * A question with its options shuffled and the correct answer(s) remapped.
 * `correctSet` holds the remapped correct option indices — one entry for a
 * single-answer question, several for a `multi` (select-all-that-apply) one.
 * `correctIndex` is kept for the single-answer path (−1 for multi).
 */
interface PreparedQuestion {
  q: Question;
  options: string[];
  correctIndex: number;
  correctSet: Set<number>;
  isMulti: boolean;
}

/** All-or-nothing grade: the chosen index set must exactly equal the correct set. */
function selectionCorrect(
  pq: PreparedQuestion,
  sel: number[] | undefined,
): boolean {
  if (!sel || sel.length !== pq.correctSet.size) return false;
  return sel.every((i) => pq.correctSet.has(i));
}

/** `_explanations.json`: `id -> explanation`, plus `id:r -> rationales[]`. */
type ExplanationsMap = Record<string, string | string[]>;

interface StoredStats {
  attempts: number;
  best: number; // best score (count correct)
  bestPct: number;
  lastPct: number;
}

const STORAGE_PREFIX = "ip:practice:v1:";

function statsKey(poolUrl: string): string {
  return STORAGE_PREFIX + poolUrl;
}

function readStats(poolUrl: string): StoredStats {
  const fallback: StoredStats = {
    attempts: 0,
    best: 0,
    bestPct: 0,
    lastPct: 0,
  };
  try {
    const raw = localStorage.getItem(statsKey(poolUrl));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredStats>;
    return {
      attempts: parsed.attempts ?? 0,
      best: parsed.best ?? 0,
      bestPct: parsed.bestPct ?? 0,
      lastPct: parsed.lastPct ?? 0,
    };
  } catch {
    return fallback;
  }
}

function writeStats(
  poolUrl: string,
  correct: number,
  total: number,
): StoredStats {
  const prev = readStats(poolUrl);
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const next: StoredStats = {
    attempts: prev.attempts + 1,
    best: Math.max(prev.best, correct),
    bestPct: Math.max(prev.bestPct, pct),
    lastPct: pct,
  };
  try {
    localStorage.setItem(statsKey(poolUrl), JSON.stringify(next));
  } catch {
    /* storage unavailable — non-fatal */
  }
  return next;
}

/** `/questions/d/_all.json` -> `/questions/d/_all.slim.json` (the light payload). */
function slimUrl(poolUrl: string): string {
  return poolUrl.replace(/\.json$/, ".slim.json");
}

/** `/questions/d/<anything>.json` -> `/questions/d/_explanations.json`. */
function explanationsUrl(poolUrl: string): string {
  return poolUrl.replace(/[^/]+$/, "_explanations.json");
}

/** Build the /study Learn-more link from a question's optional ref. */
function learnMoreHref(q: Question): string | null {
  if (!q.ref) return null;
  const hash = q.ref.replace(/^concepts\.md#/, "");
  return `/study/${q.domain}/${q.topic_slug}#${hash}`;
}

/** Humanize a topic_slug for display when no title is available (slim pools). */
function humanizeSlug(slug: string): string {
  return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** The original correct-option indices for a question, regardless of type. */
function originalCorrect(q: Question): number[] {
  if (q.type === "multi") return Array.isArray(q.answers) ? q.answers : [];
  return typeof q.answer === "number" ? [q.answer] : [];
}

/** Sample + shuffle a pool into prepared questions (options shuffled, answers remapped). */
function prepare(pool: Question[], size: number): PreparedQuestion[] {
  const sampled = pickN(pool, size);
  return sampled.map((q) => {
    const order = seededShuffle(q.options.map((_, i) => i));
    const options = order.map((i) => q.options[i]);
    // Remap each original correct index to its new post-shuffle position.
    const correctSet = new Set(
      originalCorrect(q).map((orig) => order.indexOf(orig)),
    );
    const isMulti = q.type === "multi";
    const correctIndex = isMulti
      ? -1
      : (correctSet.values().next().value ?? -1);
    return { q, options, correctIndex, correctSet, isMulti };
  });
}

/** The four concrete difficulty tiers offered as filter pills. Their colour
 *  (a dot on the pill, the badge on the card) comes from `data-d` in PS_CSS. */
const DIFFICULTY_TIERS: { key: Difficulty; label: string }[] = [
  { key: "beginner", label: "Beginner" },
  { key: "intermediate", label: "Intermediate" },
  { key: "advanced", label: "Advanced" },
  { key: "expert", label: "Expert" },
];

/**
 * The island's styles: Direction C "Command" (mock C's `.quiz`, `.qcard`, `.opt`,
 * `.segs`, `.badge`, `.reveal`, `.stats`), reading only global tokens (§8).
 * - Enter animations are keyframes with `animation-fill-mode: both` so delayed
 *   elements stay hidden until their delay elapses.
 * - The question card is keyed by question index, so its enter animation
 *   replays on every question change (exit animation intentionally omitted).
 * - Only transform and opacity animate (ENHANCE-CONTRACT §7). Everything except
 *   colour transitions is gated behind `prefers-reduced-motion: no-preference`.
 * - The option flashcards' 3D lives in depth.css (§14). The rules here only
 *   re-skin their faces (border, fill, radius, padding), never their transforms.
 */
const PS_CSS = `
.ps {
  --ps-mono: "JetBrains Mono Variable", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  --ps-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  position: relative;
  max-width: 46rem;
  margin-inline: auto;
  color: var(--color-text);
}
.ps .sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.ps-ico {
  width: 1rem; height: 1rem; flex: none;
  fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;
}

/* ---- panels ---- */
.ps-card {
  position: relative;
  padding: 28px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--color-sheen) 45%, transparent), transparent 120px),
    var(--color-surface);
  box-shadow: inset 0 1px 0 var(--color-sheen), var(--shadow-lg);
}
.ps-eyebrow {
  margin: 0;
  font: 600 11px/1.3 var(--ps-mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-primary);
}
.ps-h { margin: 6px 0 0; font-size: 1.25rem; line-height: 1.3; font-weight: 650; letter-spacing: -0.015em; }
.ps-label {
  margin: 22px 0 8px;
  font: 600 11px/1 var(--ps-mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}
.ps-sub { margin: 8px 0 0; font-size: 12px; color: var(--color-text-muted); }
.ps-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 22px; }
.ps-actions--start { justify-content: flex-start; }

/* ---- buttons ---- */
.ps-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 40px; padding: 0 16px;
  border: 1px solid var(--color-border-2); border-radius: var(--radius-sm);
  background: var(--color-surface); color: var(--color-text);
  font: inherit; font-size: 14px; font-weight: 500; line-height: 1.2;
  text-decoration: none; white-space: nowrap; cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease, color 150ms ease;
}
.ps-btn:hover { color: var(--color-text); border-color: color-mix(in srgb, var(--color-primary) 45%, var(--color-border-2)); background: var(--color-surface-2); }
.ps-btn--ghost { background: transparent; }
.ps-btn--primary {
  border-color: transparent;
  color: var(--color-on-grad);
  font-weight: 600;
  background: linear-gradient(180deg, rgb(255 255 255 / 0.2), transparent 55%), var(--grad-primary);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--color-primary) 35%, transparent),
    0 8px 22px -8px color-mix(in srgb, var(--color-primary) 60%, transparent),
    inset 0 1px 0 rgb(255 255 255 / 0.35);
}
.ps-btn--primary:hover {
  color: var(--color-on-grad);
  border-color: transparent;
  background: linear-gradient(180deg, rgb(255 255 255 / 0.26), transparent 55%), var(--grad-primary);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--color-primary) 50%, transparent),
    0 10px 26px -8px color-mix(in srgb, var(--color-primary) 75%, transparent),
    inset 0 1px 0 rgb(255 255 255 / 0.4);
}
.ps-btn:disabled { opacity: 0.5; cursor: default; box-shadow: none; }
.ps-btn-kc {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 20px; height: 20px; padding: 0 5px;
  border: 1px solid rgb(0 0 0 / 0.2); border-bottom-width: 2px; border-radius: 5px;
  background: rgb(0 0 0 / 0.1);
  font: 500 11px/1 var(--ps-mono);
}

/* ---- top bar: back link + segmented session bar ---- */
.ps-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
.ps-session { flex: 1; min-width: 0; max-width: 360px; }
.ps-session-lbl {
  display: flex; justify-content: space-between; gap: 8px; margin-bottom: 7px;
  font: 500 11px/1.3 var(--ps-mono); color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}
.ps-session-lbl > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ps-session-lbl > span:last-child { flex: none; }
.ps-segs { display: flex; gap: 4px; margin: 0; padding: 0; list-style: none; }
.ps-segs[data-dense] { gap: 2px; }
.ps-segs--agg { gap: 0; overflow: hidden; border-radius: 3px; }
.ps-segs li { flex: 1 1 0; min-width: 0; height: 5px; border-radius: 3px; background: var(--color-border-2); }
.ps-segs--agg li { border-radius: 0; }
.ps-segs li[data-s="ok"] { background: var(--color-correct); }
.ps-segs li[data-s="bad"] { background: var(--color-incorrect); }
.ps-segs li[data-s="cur"] {
  background: var(--grad-primary);
  box-shadow: 0 0 10px color-mix(in srgb, var(--color-primary) 60%, transparent);
}

/* ---- the question card ---- */
.ps-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 16px; }
.ps-count { font: 600 12px/1 var(--ps-mono); color: var(--color-text); font-variant-numeric: tabular-nums; }
.ps-badge {
  --ps-tone: var(--color-warn);
  display: inline-flex; align-items: center; height: 22px; padding: 0 8px;
  border: 1px solid currentColor; border-radius: 6px;
  color: var(--ps-tone);
  background: color-mix(in srgb, var(--ps-tone) 9%, transparent);
  font: 600 11px/1 var(--ps-mono); letter-spacing: 0.06em; text-transform: uppercase;
}
.ps-badge[data-d="beginner"], .ps-tier[data-d="beginner"] { --ps-tone: var(--color-correct); }
.ps-badge[data-d="intermediate"], .ps-tier[data-d="intermediate"] { --ps-tone: var(--color-warn); }
.ps-badge[data-d="advanced"], .ps-tier[data-d="advanced"] { --ps-tone: var(--color-incorrect); }
.ps-badge[data-d="expert"], .ps-tier[data-d="expert"] { --ps-tone: var(--color-primary); }
.ps-chip {
  display: inline-block; height: 22px; padding: 0 8px;
  border: 1px solid var(--color-border); border-radius: 6px;
  background: var(--color-surface-2); color: var(--color-text-muted);
  font: 500 11px/20px var(--ps-mono);
}
.ps-src { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ps-q {
  margin: 0 0 22px;
  font-size: 1.375rem; line-height: 1.4; font-weight: 600; letter-spacing: -0.012em;
  color: var(--color-text);
  white-space: pre-wrap; overflow-wrap: anywhere; text-wrap: pretty;
}
.ps-q:focus { outline: none; }
.ps-multi { margin: -10px 0 18px; font-size: 13px; font-weight: 500; color: var(--color-text-muted); }

/* options: the front face is the button; the back face is the flashcard */
.ps-options { display: grid; gap: 10px; }
.ps-opt {
  width: 100%; min-height: 58px;
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 14px;
  padding: 13px 16px; margin: 0;
  border: 1px solid var(--color-border-2); border-radius: var(--radius-md);
  background: var(--color-surface-2); color: var(--color-text);
  font: inherit; font-size: 1rem; line-height: 1.45; text-align: left;
  cursor: pointer;
}
.ps-opt-t { min-width: 0; overflow-wrap: anywhere; }
.ps-opt:not([aria-disabled="true"]):not([data-state]):hover {
  border-color: color-mix(in srgb, var(--color-primary) 55%, transparent);
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface-2));
}
.ps-opt[aria-disabled="true"] { cursor: default; }
.ps-opt[data-state="picked"] {
  border-color: var(--color-primary);
  background: linear-gradient(var(--color-accent-soft), var(--color-accent-soft)), var(--color-surface-2);
}
.ps-opt[data-state="correct"] {
  border-color: var(--color-correct);
  background: linear-gradient(var(--color-correct-soft), var(--color-correct-soft)), var(--color-surface-2);
}
.ps-opt[data-state="wrong"] {
  border-color: var(--color-incorrect);
  background: linear-gradient(var(--color-incorrect-soft), var(--color-incorrect-soft)), var(--color-surface-2);
}
.ps-opt[data-state="dim"] { opacity: 0.6; }

/* keycaps: decorative spans (aria-hidden), never <kbd> */
.ps-key, .ps-kc {
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  border: 1px solid var(--color-border-2); border-bottom-width: 2px;
  background: var(--color-surface-2); color: var(--color-text-muted);
  font-family: var(--ps-mono); font-weight: 500; line-height: 1;
  font-variant-numeric: tabular-nums;
}
[data-theme="light"] .ps-key, [data-theme="light"] .ps-kc { background: var(--color-surface); }
.ps-key {
  min-width: 26px; height: 26px; padding: 0 5px; border-radius: 6px; font-size: 12px;
  transition: background-color 200ms ease, color 200ms ease, border-color 200ms ease;
}
.ps-kc { min-width: 20px; height: 20px; padding: 0 5px; border-radius: 5px; font-size: 11px; }
.ps-qcard[data-multi] .ps-key { border-radius: 4px; }
.ps-opt:not([aria-disabled="true"]):not([data-state]):hover .ps-key {
  border-color: color-mix(in srgb, var(--color-primary) 50%, transparent);
  color: var(--color-primary);
}
.ps-opt[data-state="picked"] .ps-key {
  border-color: var(--color-primary); background: var(--color-primary); color: var(--color-primary-contrast);
}
.ps-opt[data-state="correct"] .ps-key {
  border-color: var(--color-correct); background: var(--color-correct); color: var(--color-primary-contrast);
}
.ps-opt[data-state="wrong"] .ps-key {
  border-color: var(--color-incorrect); background: var(--color-incorrect); color: var(--color-primary-contrast);
}
.ps-mark { display: inline-flex; flex: none; min-width: 18px; }
.ps-mark .ps-ico { width: 18px; height: 18px; stroke-width: 2.2; }
.ps-mark[data-ok="1"] { color: var(--color-correct); }
.ps-mark[data-ok="0"] { color: var(--color-incorrect); }

/* the flashcard back (C skin over depth.css's .ps-optcard rules) */
.ps .ps-optcard .d3-flip__back {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 14px;
  min-height: 58px; padding: 13px 16px;
  border: 1px solid var(--color-border-2); border-radius: var(--radius-md);
  background: var(--color-surface-2); color: var(--color-text);
  font-size: 1rem; line-height: 1.45;
}
.ps .ps-optcard[data-verdict="pass"] .d3-flip__back {
  border-color: var(--color-correct);
  background: linear-gradient(var(--color-correct-soft), var(--color-correct-soft)), var(--color-surface-2);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-correct) 14%, transparent);
}
.ps .ps-optcard[data-verdict="fail"] .d3-flip__back {
  border-color: var(--color-incorrect);
  background: linear-gradient(var(--color-incorrect-soft), var(--color-incorrect-soft)), var(--color-surface-2);
}
.ps .ps-optcard .ps-back-key {
  width: auto; min-width: 26px; height: 26px; padding: 0 5px;
  border-radius: 6px; font: 600 12px/1 var(--ps-mono);
}
.ps-qcard[data-multi] .ps-optcard .ps-back-key { border-radius: 4px; }
.ps-back-body { min-width: 0; overflow-wrap: anywhere; }
.ps .ps-optcard .ps-back-label {
  margin-bottom: 4px;
  font: 600 11px/1.2 var(--ps-mono); letter-spacing: 0.08em;
}

/* foot: keyboard hint + question id */
.ps-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 16px; }
.ps-hint { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 0; font-size: 12px; line-height: 1.5; color: var(--color-text-muted); }
.ps-id { flex: none; font: 11px/1 var(--ps-mono); color: var(--color-text-muted); }
.ps-submit-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 16px; }
.ps-submit-row p { margin: 0; font-size: 12px; color: var(--color-text-muted); }

/* feedback: verdict + explanation, then Next */
.ps-reveal { padding-top: 20px; }
.ps-verdict { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 10px; font-size: 0.875rem; font-weight: 600; line-height: 1.45; }
.ps-verdict .ps-mark { margin-top: 1px; color: inherit; }
.ps-verdict[data-ok="1"] { color: var(--color-correct); }
.ps-verdict[data-ok="0"] { color: var(--color-incorrect); }
.ps-exp {
  margin: 0; padding: 14px 16px;
  border: 1px solid var(--color-border); border-left: 2px solid var(--color-primary); border-radius: var(--radius-md);
  background: var(--color-surface-2);
  color: color-mix(in srgb, var(--color-text) 78%, var(--color-text-muted));
  font-size: 1rem; line-height: 1.65;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.ps-exp[data-loading] { font-style: italic; color: var(--color-text-muted); }
.ps-learn { display: inline-flex; margin-top: 10px; font-size: 13px; font-weight: 500; color: var(--color-primary); text-decoration: none; }
.ps-learn:hover { color: var(--color-primary-hover); text-decoration: underline; }
.ps-next-row { display: flex; justify-content: flex-end; margin-top: 16px; }

/* stats */
.ps-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
.ps-stat { padding: 12px 14px; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface); box-shadow: inset 0 1px 0 var(--color-sheen); }
.ps-stat span { display: block; font: 500 11px/1 var(--ps-mono); letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-text-muted); }
.ps-stat b { display: block; margin-top: 8px; font: 600 18px/1 var(--ps-mono); font-variant-numeric: tabular-nums; color: var(--color-text); }

/* ---- the session picker ---- */
.ps-tiers { display: flex; flex-wrap: wrap; gap: 6px; }
.ps-tier {
  --ps-tone: var(--color-text-muted);
  display: inline-flex; align-items: center; gap: 8px;
  min-height: 36px; padding: 0 12px;
  border: 1px solid var(--color-border-2); border-radius: 999px;
  background: var(--color-surface-2); color: var(--color-text-muted);
  font: inherit; font-size: 13px; font-weight: 500; cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
}
.ps-tier::before { content: ""; width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--ps-tone); }
.ps-tier:hover { color: var(--color-text); border-color: color-mix(in srgb, var(--color-primary) 45%, var(--color-border-2)); }
.ps-tier[aria-pressed="true"] {
  color: var(--color-primary);
  border-color: color-mix(in srgb, var(--color-primary) 45%, transparent);
  background: linear-gradient(var(--color-accent-soft), var(--color-accent-soft)), var(--color-surface-2);
}
.ps-tier-n { font: 500 11px/1 var(--ps-mono); font-variant-numeric: tabular-nums; }
.ps-presets { display: grid; gap: 10px; }
@media (min-width: 640px) { .ps-presets { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.ps-preset {
  display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
  min-height: 84px; padding: 14px 16px; margin: 0;
  border: 1px solid var(--color-border-2); border-radius: var(--radius-lg);
  background: var(--color-surface-2); color: var(--color-text);
  box-shadow: inset 0 1px 0 var(--color-sheen);
  font: inherit; text-align: left; cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease;
}
.ps-preset:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--color-primary) 55%, transparent);
  background: color-mix(in srgb, var(--color-primary) 5%, var(--color-surface-2));
}
.ps-preset:disabled { opacity: 0.55; cursor: default; }
.ps-preset-t { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; }
.ps-preset-n {
  display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 6px;
  background: var(--color-accent-soft); color: var(--color-primary);
  font: 600 11px/1 var(--ps-mono); font-variant-numeric: tabular-nums;
}
.ps-preset-h { font-size: 13px; line-height: 1.45; color: var(--color-text-muted); }

/* ---- loading / error / empty ---- */
.ps-state-t { margin: 0; font-size: 15px; line-height: 1.6; color: var(--color-text-muted); }
.ps-state-t[data-tone="bad"] { color: var(--color-incorrect); }

/* ---- results ---- */
.ps-results { overflow: hidden; text-align: center; }
.ps-score { margin: 14px 0 0; font: 700 3.5rem/1 var(--ps-mono); letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.ps-score-d { font-size: 0.55em; font-weight: 500; color: var(--color-text-muted); }
.ps-pct { margin: 10px 0 0; font-size: 16px; color: var(--color-text-muted); }
.ps-delta { margin: 6px 0 0; font: 600 13px/1.4 var(--ps-mono); color: var(--color-text-muted); }
.ps-delta[data-dir="up"] { color: var(--color-correct); }
.ps-delta[data-dir="down"] { color: var(--color-incorrect); }
.ps-best { margin: 8px 0 0; font-size: 14px; font-weight: 600; color: var(--color-accent); }
.ps-record { margin: 10px 0 0; font: 12px/1.4 var(--ps-mono); color: var(--color-text-muted); }
.ps-results-bar { max-width: 360px; margin: 20px auto 0; }
.ps-milestone {
  position: relative; z-index: 1;
  margin: 0 auto 12px; padding: 4px 12px; border-radius: 999px;
  background: var(--color-accent-soft); color: var(--color-accent);
  font-size: 14px; font-weight: 700;
}
.ps-break { margin-top: 24px; padding-top: 4px; border-top: 1px solid var(--color-border); text-align: left; }
.ps-break ul { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
.ps-break li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0; font-size: 14px; }
.ps-break-t { min-width: 0; color: var(--color-text); }
.ps-break-n { flex: none; font-family: var(--ps-mono); font-variant-numeric: tabular-nums; color: var(--color-text-muted); }
.ps-break-n [data-tone="ok"] { color: var(--color-correct); }
.ps-review-h { margin: 32px 0 12px; font-size: 1.125rem; font-weight: 650; letter-spacing: -0.01em; }
.ps-review { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.ps-rcard { padding: 16px 18px; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface); box-shadow: inset 0 1px 0 var(--color-sheen); }
.ps-rhead { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.ps-rq { margin: 0; font-size: 15px; font-weight: 500; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.ps-rnum { font-family: var(--ps-mono); color: var(--color-text-muted); }
.ps-rmulti {
  display: inline-flex; margin-left: 8px; padding: 1px 6px; border-radius: 5px; vertical-align: middle;
  background: var(--color-surface-2); color: var(--color-text-muted);
  font: 600 11px/1.4 var(--ps-mono);
}
.ps-rchip {
  flex: none; display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 6px;
  font: 600 11px/1 var(--ps-mono); letter-spacing: 0.04em; text-transform: uppercase;
}
.ps-rchip[data-ok="1"] { color: var(--color-correct); background: var(--color-correct-soft); }
.ps-rchip[data-ok="0"] { color: var(--color-incorrect); background: var(--color-incorrect-soft); }
.ps-ropts { display: grid; gap: 4px; margin: 10px 0 0; padding: 0; list-style: none; font-size: 14px; line-height: 1.5; color: var(--color-text-muted); }
.ps-ropts li { display: flex; gap: 8px; }
.ps-ropts li[data-s="ok"] { color: var(--color-correct); }
.ps-ropts li[data-s="bad"] { color: var(--color-incorrect); }
.ps-rmark { flex: none; width: 1em; text-align: center; }

/* ---- phones ---- */
@media (max-width: 719px) {
  .ps-top { flex-direction: column-reverse; align-items: stretch; }
  .ps-top > .ps-btn { align-self: flex-start; }
  .ps-session { max-width: none; }
  .ps-card { padding: 18px 16px; border-radius: var(--radius-lg); }
  .ps-q { font-size: 1.1875rem; }
  .ps-opt, .ps .ps-optcard .d3-flip__back { min-height: 52px; padding: 12px 14px; gap: 12px; font-size: 0.96875rem; }
  .ps-id { display: none; }
  .ps-stats { gap: 8px; }
  .ps-stat { padding: 10px 12px; }
  .ps-stat b { font-size: 16px; }
  .ps-score { font-size: 2.75rem; }
  .ps-next-row .ps-btn, .ps-submit-row .ps-btn { min-height: 44px; }
}

/* ---- motion (transform + opacity only, all gated) ---- */
@media (prefers-reduced-motion: no-preference) {
  .ps-opt, .ps-preset, .ps-btn {
    transition:
      transform 150ms var(--ps-ease), border-color 150ms ease, background-color 150ms ease,
      box-shadow 200ms ease, color 150ms ease, opacity 250ms ease;
  }
  .ps-opt:not([aria-disabled="true"]):hover { transform: translateY(-1px); }
  .ps-opt:not([aria-disabled="true"]):active { transform: scale(0.99); }
  .ps-preset:hover:not(:disabled) { transform: translateY(-1px); }
  .ps-btn--primary:hover:not(:disabled) { transform: translateY(-1px); }
  .ps-btn:active:not(:disabled) { transform: scale(0.98); }
  .ps-segs li { transition: background-color 300ms ease, box-shadow 300ms ease; }
  .ps-card-in { animation: ps-fade-up-12 var(--dur-med, 240ms) var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
  .ps-results-in { animation: ps-results-in 320ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) both; }
  .ps-score-in { animation: ps-score-in 300ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) 120ms both; }
  .ps-best-in { animation: ps-fade-up-6 var(--dur-med, 240ms) var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) 400ms both; }
  /* The explanation slides in from just above its resting place. */
  .ps-feedback-in { animation: ps-slide-in 340ms var(--ps-ease) both; }
  .ps-mark-in { animation: ps-mark-in 200ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) 50ms both; }
  .ps-answer-pulse { animation: ps-answer-pulse 320ms var(--ps-ease); }
  .ps-answer-dip { animation: ps-answer-dip 320ms var(--ps-ease); }
  @keyframes ps-fade-up-12 {
    from { opacity: 0; transform: translateY(12px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes ps-fade-up-6 {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes ps-slide-in {
    from { opacity: 0; transform: translateY(-10px); }
    to { opacity: 1; transform: none; }
  }
  @keyframes ps-results-in {
    from { opacity: 0; transform: perspective(1100px) rotateX(-16deg) translateY(18px) scale(0.96); }
    to { opacity: 1; transform: none; }
  }
  @keyframes ps-score-in {
    from { opacity: 0; transform: scale(0.6); }
    to { opacity: 1; transform: scale(1); }
  }
  @keyframes ps-mark-in {
    from { opacity: 0; transform: scale(0); }
    to { opacity: 1; transform: scale(1); }
  }
  @keyframes ps-answer-pulse {
    0%, 100% { transform: scale(1); }
    40% { transform: scale(1.012); }
  }
  @keyframes ps-answer-dip {
    0%, 100% { transform: translateX(0); }
    25% { transform: translateX(-3px); }
    75% { transform: translateX(3px); }
  }
}
/* Streak-milestone celebration. Confetti pieces default to opacity:0 so
   reduced-motion / unsupported browsers see NO frozen dots — the static badge
   carries the message. Motion is added only inside the gate below. */
.ps-confetti {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.ps-confetti span {
  position: absolute;
  top: -12px;
  width: 8px;
  height: 8px;
  border-radius: 1px;
  opacity: 0;
}
.ps-milestone-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
@media (prefers-reduced-motion: no-preference) {
  .ps-confetti span {
    animation: ps-confetti-fall 1500ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) forwards;
  }
  .ps-milestone-badge {
    animation: ps-fade-up-6 var(--dur-med, 240ms) var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) 200ms both;
  }
}
@keyframes ps-confetti-fall {
  0% { opacity: 1; transform: translateY(0) rotate(0deg); }
  100% { opacity: 0; transform: translateY(340px) rotate(360deg); }
}
`;

export default function PracticeSession({
  poolUrl,
  backHref,
  backLabel = "Back to topic",
  title,
  groups,
  sectionTitles,
  topicTitles,
}: Props) {
  // Resolve the active pool + scope from an optional ?group= query param, and
  // detect ?review=1 (review-missed mode: filter the pool to missed questions).
  const resolved = useMemo(() => {
    const params =
      typeof window === "undefined"
        ? null
        : new URLSearchParams(window.location.search);
    const review = params?.get("review") === "1";
    const due = params?.get("due") === "1";
    if (groups && groups.length && params) {
      const key = params.get("group");
      const match = key ? groups.find((g) => g.key === key) : undefined;
      if (match) return { url: match.url, scope: match.label, review, due };
    }
    return { url: poolUrl, scope: title, review, due };
  }, [poolUrl, title, groups]);

  // Scope the missed-question count to what this pool actually reviews: a
  // subtopic pool (/questions/<d>/<slug>.json) scopes to that subtopic; a
  // domain/group pool (_all / _group-*) scopes to the whole domain.
  const missedFilter = useMemo(() => {
    const m = resolved.url.match(/\/questions\/([^/]+)\/([^/]+)\.json$/);
    if (!m) return {};
    const [, domain, file] = m;
    if (file.startsWith("_")) return { domain };
    return { domain, topic_slug: file };
  }, [resolved.url]);

  // Which preset the learner picked; null => show the pre-quiz chooser first.
  const [preset, setPreset] = useState<SessionPreset | null>(null);
  // Selected difficulty tiers; empty Set => all tiers (the default).
  const [tiers, setTiers] = useState<Set<Difficulty>>(new Set());
  // Per-tier counts for the chooser pills (null until the pool is sampled once).
  const [tierCounts, setTierCounts] = useState<Record<string, number> | null>(
    null,
  );
  // Why the pool ended up empty, so the empty state can explain it.
  const [emptyReason, setEmptyReason] = useState<
    "pool" | "review" | "tiers" | "due"
  >("pool");
  const [status, setStatus] = useState<
    "choosing" | "loading" | "error" | "empty" | "ready"
  >("choosing");
  const [prepared, setPrepared] = useState<PreparedQuestion[]>([]);
  // Lazily-loaded { questionId -> explanation } map (null until the fetch lands).
  // `<id>:r` keys carry the optional per-option rationales array (sync-content.mjs).
  const [explanations, setExplanations] = useState<ExplanationsMap | null>(
    null,
  );
  const [current, setCurrent] = useState(0);
  // selections[i] = chosen option indices for question i.
  //   • single: [] = unanswered, [k] = answered (locks immediately on tap).
  //   • multi: [] = nothing checked yet, [..] = checked-but-not-yet-submitted OR submitted.
  // `submitted[i]` disambiguates the multi case (a single question is "answered"
  // exactly when selections[i] is non-empty; a multi one only once submitted).
  const [selections, setSelections] = useState<number[][]>([]);
  const [submitted, setSubmitted] = useState<boolean[]>([]);
  const [finished, setFinished] = useState(false);
  const [stats, setStats] = useState<StoredStats | null>(null);
  // Streak milestone just reached this session (null = none), for celebration.
  const [milestone, setMilestone] = useState<number | null>(null);
  // roving focus target within the current option list
  const [focusIndex, setFocusIndex] = useState(0);

  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const savedRef = useRef(false); // guards double-persist of a finished session
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  // Previous attempt's pct, captured on finish before writeStats overwrites it.
  const prevPctRef = useRef<number | null>(null);
  // Which _explanations.json URL is loaded/in-flight (skips refetch on retry).
  const explanationsUrlRef = useRef<string | null>(null);

  /** Background-fetch the domain's explanations map; never blocks quiz start. */
  const loadExplanations = useCallback((url: string) => {
    if (explanationsUrlRef.current === url) return;
    explanationsUrlRef.current = url;
    void (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setExplanations((await res.json()) as ExplanationsMap);
      } catch {
        // Allow a later loadPool() (e.g. Retry) to attempt the fetch again.
        explanationsUrlRef.current = null;
      }
    })();
  }, []);

  const loadPool = useCallback(async () => {
    // Wait for a preset choice before loading anything.
    if (!preset) {
      setStatus("choosing");
      return;
    }
    const review = preset.review;
    setStatus("loading");
    try {
      const res = await fetch(slimUrl(resolved.url));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let pool = (await res.json()) as Question[];
      if (!Array.isArray(pool) || pool.length === 0) {
        setEmptyReason("pool");
        setStatus("empty");
        return;
      }
      // Difficulty filter (empty Set => all tiers). Before review + sampling.
      if (tiers.size > 0) {
        pool = pool.filter(
          (q) => q.difficulty != null && tiers.has(q.difficulty as Difficulty),
        );
        if (pool.length === 0) {
          setEmptyReason("tiers");
          setStatus("empty");
          return;
        }
      }
      // Review-missed mode: keep only questions the learner last got wrong.
      if (review) {
        const missed = new Set(missedIds(missedFilter));
        pool = pool.filter((q) => missed.has(q.id));
        if (pool.length === 0) {
          setEmptyReason("review");
          setStatus("empty");
          return;
        }
      }
      // Spaced-repetition mode: keep only questions due for review today.
      if (preset.due) {
        const due = new Set(dueIds(missedFilter));
        pool = pool.filter((q) => due.has(q.id));
        if (pool.length === 0) {
          setEmptyReason("due");
          setStatus("empty");
          return;
        }
      }
      const q = prepare(pool, preset.size ?? pool.length);
      setPrepared(q);
      setSelections(q.map(() => []));
      setSubmitted(new Array(q.length).fill(false));
      setCurrent(0);
      setFinished(false);
      setFocusIndex(0);
      setMilestone(null);
      savedRef.current = false;
      setStatus("ready");
      // Deferred: fetch explanations in the background (quiz starts without them).
      loadExplanations(explanationsUrl(resolved.url));
    } catch {
      setStatus("error");
    }
  }, [resolved.url, preset, missedFilter, tiers, loadExplanations]);

  const toggleTier = useCallback((t: Difficulty) => {
    setTiers((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });
  }, []);

  // Deep-link ?review=1 / ?due=1 auto-select their preset so they skip the chooser.
  useEffect(() => {
    if (preset) return;
    if (resolved.due) {
      setPreset(SESSION_PRESETS.find((p) => p.key === "due") ?? null);
    } else if (resolved.review) {
      setPreset(SESSION_PRESETS.find((p) => p.key === "missed") ?? null);
    }
  }, [resolved.review, resolved.due, preset]);

  // Tally per-tier counts once for the chooser pills (best-effort; ignores errors).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(slimUrl(resolved.url));
        if (!res.ok) return;
        const pool = (await res.json()) as Question[];
        if (cancelled || !Array.isArray(pool)) return;
        const counts: Record<string, number> = {};
        for (const q of pool) {
          if (q.difficulty)
            counts[q.difficulty] = (counts[q.difficulty] ?? 0) + 1;
        }
        setTierCounts(counts);
      } catch {
        /* counts are optional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resolved.url]);

  useEffect(() => {
    void loadPool();
  }, [loadPool]);

  useEffect(() => {
    setStats(readStats(resolved.url));
  }, [resolved.url]);

  const total = prepared.length;
  // A question counts as "answered" when locked: single => a choice exists;
  // multi => it has been submitted.
  const isAnswered = useCallback(
    (i: number): boolean =>
      prepared[i]?.isMulti ? !!submitted[i] : (selections[i]?.length ?? 0) > 0,
    [prepared, submitted, selections],
  );
  const answeredCount = prepared.reduce(
    (n, _pq, i) => (isAnswered(i) ? n + 1 : n),
    0,
  );
  const score = prepared.reduce(
    (n, pq, i) =>
      isAnswered(i) && selectionCorrect(pq, selections[i]) ? n + 1 : n,
    0,
  );

  const activeQ = prepared[current];
  const activeSelection = activeQ ? (selections[current] ?? []) : [];
  const isLocked = activeQ ? isAnswered(current) : false;

  // Single-answer: tap locks immediately. Multi: tap toggles the option in/out of
  // the pending selection (no lock until Submit).
  const select = useCallback(
    (optionIndex: number) => {
      if (finished) return;
      const pq = prepared[current];
      if (!pq) return;
      if (pq.isMulti) {
        if (submitted[current]) return; // locked after submit
        setSelections((prev) => {
          const next = prev.slice();
          const cur = next[current] ?? [];
          next[current] = cur.includes(optionIndex)
            ? cur.filter((i) => i !== optionIndex)
            : [...cur, optionIndex];
          return next;
        });
      } else {
        setSelections((prev) => {
          if ((prev[current]?.length ?? 0) > 0) return prev; // lock: ignore re-answer
          const next = prev.slice();
          next[current] = [optionIndex];
          return next;
        });
      }
    },
    [current, finished, prepared, submitted],
  );

  // Multi-select: commit the pending checkboxes (requires ≥1 checked). This is the
  // "lock" event for multi questions — mirrors the instant lock a single tap gives.
  const submitMulti = useCallback(() => {
    if (finished) return;
    const pq = prepared[current];
    if (!pq || !pq.isMulti) return;
    if ((selections[current]?.length ?? 0) === 0) return; // must pick at least one
    setSubmitted((prev) => {
      if (prev[current]) return prev;
      const next = prev.slice();
      next[current] = true;
      return next;
    });
  }, [current, finished, prepared, selections]);

  const goNext = useCallback(() => {
    if (current < total - 1) {
      setCurrent((c) => c + 1);
      setFocusIndex(0);
    } else {
      setFinished(true);
    }
  }, [current, total]);

  // If the background explanations fetch failed, retry whenever an explanation
  // is actually needed (a question was just answered). No-op while in flight.
  useEffect(() => {
    if (isLocked && explanations === null) {
      loadExplanations(explanationsUrl(resolved.url));
    }
  }, [isLocked, explanations, resolved.url, loadExplanations]);

  // Persist once when a session finishes: pool stats + per-question answer
  // history (feeds mastery grid + review-missed) + daily streak.
  useEffect(() => {
    if (finished && !savedRef.current && total > 0) {
      savedRef.current = true;
      // Capture the previous attempt's pct BEFORE writeStats overwrites lastPct.
      prevPctRef.current =
        readStats(resolved.url).attempts > 0
          ? readStats(resolved.url).lastPct
          : null;
      setStats(writeStats(resolved.url, score, total));
      recordAnswers(
        prepared.map((pq, i) => ({
          id: pq.q.id,
          correct: selectionCorrect(pq, selections[i]),
          domain: pq.q.domain,
          topic_slug: pq.q.topic_slug,
        })),
      );
      const streak = registerPractice();
      const reached = claimStreakMilestone(streak.current);
      if (reached) setMilestone(reached);
    }
  }, [finished, total, score, resolved.url, prepared, selections]);

  // Move focus to the option list / next button as the question changes.
  useEffect(() => {
    if (status !== "ready" || finished) return;
    if (isLocked) {
      nextBtnRef.current?.focus();
    } else {
      optionRefs.current[focusIndex]?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, status, finished]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (finished || !activeQ) return;
      const count = activeQ.options.length;
      const multi = activeQ.isMulti;

      // Number keys select an option. Single: locks. Multi: toggles (until submitted).
      if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < count) {
          e.preventDefault();
          if (!isLocked) {
            setFocusIndex(idx);
            select(idx);
          }
        }
        return;
      }

      if (isLocked) {
        if (e.key === "Enter" || e.key === "ArrowRight") {
          e.preventDefault();
          goNext();
        }
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault();
        setFocusIndex((i) => {
          const n = (i + 1) % count;
          optionRefs.current[n]?.focus();
          return n;
        });
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        setFocusIndex((i) => {
          const n = (i - 1 + count) % count;
          optionRefs.current[n]?.focus();
          return n;
        });
      } else if (multi && e.key === "Enter") {
        // Multi: Enter submits the checked set (if any); Space toggles the focused box.
        e.preventDefault();
        submitMulti();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        select(focusIndex);
      }
    },
    [activeQ, finished, isLocked, focusIndex, select, goNext, submitMulti],
  );

  // ---- Shell + focus wiring (presentation only) ----------------------------

  // The header's 2px progress line (BaseLayout `.hdr-progress`) shows session
  // progress: answered / total while a session runs, full on the results
  // screen, and 0 (hidden) everywhere else.
  const hdrProgress =
    status !== "ready" || total === 0
      ? 0
      : finished
        ? 1
        : answeredCount / total;
  useEffect(() => {
    setHdrProgress(hdrProgress);
  }, [hdrProgress]);
  // Reset on unmount and as soon as a ClientRouter navigation starts, so the
  // next page never inherits this session's line.
  useEffect(() => {
    const reset = () => setHdrProgress(0);
    document.addEventListener("astro:before-preparation", reset);
    return () => {
      document.removeEventListener("astro:before-preparation", reset);
      reset();
    };
  }, []);

  // Once an answer locks, focus moves to Next (Enter / ArrowRight still advance
  // through the scoped handler above). The scroll waits for the explanation's
  // slide-in so it lands on the button's final position.
  useEffect(() => {
    if (status !== "ready" || finished || !isLocked) return;
    const btn = nextBtnRef.current;
    if (!btn) return;
    btn.focus({ preventScroll: true });
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(
      () =>
        btn.scrollIntoView({
          block: "nearest",
          behavior: reduce ? "auto" : "smooth",
        }),
      reduce ? 0 : 300,
    );
    return () => window.clearTimeout(t);
  }, [isLocked, current, status, finished]);

  /** One cell per question (answered cells green/red, the current one lit). */
  const sessionBar = (showCurrent: boolean) => {
    const states = prepared.map((pq, i) =>
      isAnswered(i)
        ? selectionCorrect(pq, selections[i])
          ? "ok"
          : "bad"
        : showCurrent && i === current
          ? "cur"
          : "",
    );
    // Very long sessions (All missed / Due on a whole domain) collapse into one
    // proportional bar instead of hundreds of hairline cells.
    if (states.length > SEG_CELL_LIMIT) {
      const ok = states.filter((s) => s === "ok").length;
      const bad = states.filter((s) => s === "bad").length;
      const rest = states.length - ok - bad;
      return (
        <ol class="ps-segs ps-segs--agg" aria-hidden="true">
          {ok > 0 && <li data-s="ok" style={{ flexGrow: ok }} />}
          {bad > 0 && <li data-s="bad" style={{ flexGrow: bad }} />}
          {rest > 0 && <li style={{ flexGrow: rest }} />}
        </ol>
      );
    }
    return (
      <ol
        class="ps-segs"
        data-dense={states.length > 25 ? "1" : undefined}
        aria-hidden="true"
      >
        {states.map((s, i) => (
          <li key={i} data-s={s || undefined} />
        ))}
      </ol>
    );
  };

  // The picker's Missed / Due counts come from localStorage, which the server
  // render cannot see. Reading them during render made the hydrating client
  // disagree with the SSR HTML, and Preact does not patch attributes while it
  // hydrates, so a preset the server rendered `disabled` stayed disabled even
  // with misses on record. Reading them after mount keeps hydration exact; the
  // follow-up render then diffs `disabled` normally.
  const [pickerCounts, setPickerCounts] = useState<{
    missed: number;
    due: number;
  } | null>(null);
  useEffect(() => {
    if (status !== "choosing") return;
    setPickerCounts({
      missed: missedCount(missedFilter),
      due: dueCount(missedFilter),
    });
  }, [status, missedFilter]);

  const backLink = (
    <a href={backHref} class="ps-btn ps-btn--ghost">
      <svg class="ps-ico" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M19 12H5m6-6-6 6 6 6" />
      </svg>
      {backLabel}
    </a>
  );

  // ---- Render states -------------------------------------------------------

  // Pre-quiz preset chooser (microlearning: match session length to time on hand).
  if (status === "choosing") {
    // Read after mount (pickerCounts), so the first client render matches the
    // server HTML, where localStorage is absent and both counts are 0.
    const missed = pickerCounts?.missed ?? 0;
    const due = pickerCounts?.due ?? 0;
    return (
      <div class="ps">
        <style>{PS_CSS}</style>
        <div class="ps-card ps-chooser">
          <p class="ps-eyebrow">{resolved.scope}</p>
          <h2 class="ps-h">Choose a session</h2>

          <p class="ps-label">Difficulty</p>
          <div
            class="ps-tiers"
            role="group"
            aria-label="Filter by difficulty"
          >
            {DIFFICULTY_TIERS.map((t) => {
              const on = tiers.has(t.key);
              const count = tierCounts?.[t.key];
              return (
                <button
                  type="button"
                  key={t.key}
                  aria-pressed={on}
                  class="ps-tier"
                  data-d={t.key}
                  aria-label={
                    typeof count === "number"
                      ? `${t.label} (${count})`
                      : undefined
                  }
                  onClick={() => toggleTier(t.key)}
                >
                  {t.label}
                  {typeof count === "number" && (
                    <span class="ps-tier-n" aria-hidden="true">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p class="ps-sub">
            {tiers.size === 0 ? "All difficulties" : `${tiers.size} selected`}
          </p>

          <p class="ps-label">Session</p>
          <div class="ps-presets">
            {SESSION_PRESETS.map((p) => {
              const isMissed = p.key === "missed";
              const isDue = p.key === "due";
              const count = isMissed ? missed : isDue ? due : null;
              // Count-driven presets (missed / due) disable when their pool is empty.
              const disabled = (isMissed || isDue) && count === 0;
              const emptyHint = isMissed
                ? "Nothing missed yet — practice a round first."
                : "Nothing due yet — answer some questions and they'll return on a schedule.";
              return (
                <button
                  type="button"
                  key={p.key}
                  disabled={disabled}
                  class="ps-preset"
                  data-preset={p.key}
                  onClick={() => {
                    if (!disabled) setPreset(p);
                  }}
                >
                  <span class="ps-preset-t">
                    {p.label}
                    {count != null && count > 0 && (
                      <span class="ps-preset-n">
                        {count}
                        <span class="sr-only"> questions</span>
                      </span>
                    )}
                  </span>
                  <span class="ps-preset-h">
                    {disabled ? emptyHint : p.hint}
                  </span>
                </button>
              );
            })}
          </div>
          <div class="ps-actions ps-actions--start">{backLink}</div>
        </div>
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div class="ps">
        <style>{PS_CSS}</style>
        <div class="ps-card ps-state" aria-busy="true">
          <p class="ps-state-t">Loading questions…</p>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div class="ps">
        <style>{PS_CSS}</style>
        <div class="ps-card ps-state">
          <p class="ps-state-t" data-tone="bad">
            Could not load the question pool.
          </p>
          <div class="ps-actions ps-actions--start">
            <button
              type="button"
              class="ps-btn ps-btn--primary"
              onClick={() => void loadPool()}
            >
              Try again
            </button>
            {backLink}
          </div>
        </div>
      </div>
    );
  }

  if (status === "empty") {
    return (
      <div class="ps">
        <style>{PS_CSS}</style>
        <div class="ps-card ps-state">
          <p class="ps-state-t">
            {emptyReason === "tiers"
              ? "No questions match the difficulty levels you picked. Clear or widen the difficulty filter and try again."
              : emptyReason === "due"
                ? "Nothing due for review right now — you're all caught up in this scope. Spaced-repetition brings questions back as their intervals elapse; check back tomorrow, or practice a fresh round."
                : resolved.review
                  ? "Nothing to review here — you haven't missed any questions in this scope. Practice a round first, then come back to drill what you got wrong."
                  : "There are no practice questions available for this selection yet."}
          </p>
          <div class="ps-actions ps-actions--start">
            {emptyReason === "tiers" && (
              <button
                type="button"
                class="ps-btn ps-btn--primary"
                onClick={() => {
                  setPreset(null);
                  setStatus("choosing");
                }}
              >
                Adjust difficulty
              </button>
            )}
            {backLink}
          </div>
        </div>
      </div>
    );
  }

  const pct = total > 0 ? Math.round((score / total) * 100) : 0;

  // ---- Results summary -----------------------------------------------------
  if (finished) {
    const passed = pct >= 60;
    const newBest = stats != null && pct >= stats.bestPct && pct > 0;

    // Trend vs the previous attempt (hidden on the first-ever attempt).
    const prevPct = prevPctRef.current;
    const delta = prevPct == null ? null : pct - prevPct;

    // Per-subtopic breakdown — only meaningful when the pool spans >1 subtopic.
    const bySlug = new Map<
      string,
      { title: string; right: number; wrong: number }
    >();
    prepared.forEach((pq, i) => {
      const key = pq.q.topic_slug;
      const row = bySlug.get(key) ?? {
        title: topicTitles?.[key] ?? humanizeSlug(key),
        right: 0,
        wrong: 0,
      };
      if (selectionCorrect(pq, selections[i])) row.right++;
      else row.wrong++;
      bySlug.set(key, row);
    });
    const breakdown = [...bySlug.values()].sort(
      (a, b) => b.wrong - a.wrong || a.title.localeCompare(b.title),
    );
    const multiTopic = bySlug.size > 1;

    // Next CTA: review is only offered when misses exist in this pool's scope.
    const missedNow = missedCount(missedFilter);

    return (
      <div class="ps">
        <style>{PS_CSS}</style>
        <div class="ps-card ps-results ps-results-in">
          {milestone != null && (
            <>
              <div class="ps-confetti" aria-hidden="true">
                {Array.from({ length: 24 }).map((_, i) => (
                  <span
                    key={i}
                    style={{
                      left: `${(i * 100) / 24}%`,
                      background: CONFETTI[i % CONFETTI.length],
                      animationDelay: `${(i % 8) * 90}ms`,
                    }}
                  />
                ))}
              </div>
              <p class="ps-milestone-badge ps-milestone" role="status">
                🔥 {milestone}-day streak! Keep it going.
              </p>
            </>
          )}
          <p class="ps-eyebrow">{resolved.scope} · Session complete</p>
          <p class="ps-score ps-score-in">
            <span class="ps-score-n">{score}</span>
            <span class="ps-score-d"> / {total}</span>
          </p>
          <p class="ps-pct">{pct}% correct</p>
          {delta != null && (
            <p
              class="ps-delta"
              data-dir={delta > 0 ? "up" : delta < 0 ? "down" : "flat"}
            >
              {delta > 0
                ? `▲ +${delta}% vs last`
                : delta < 0
                  ? `▼ ${delta}% vs last`
                  : "Same as last attempt"}
            </p>
          )}
          {newBest && (
            <p class="ps-best ps-best-in">
              {passed ? "New best score!" : "New best!"}
            </p>
          )}
          {stats && (
            <p class="ps-record">
              Best: {stats.bestPct}% · Attempts: {stats.attempts}
            </p>
          )}
          <div class="ps-results-bar">{sessionBar(false)}</div>
          <div class="ps-actions">
            {missedNow > 0 && !preset?.review ? (
              <button
                type="button"
                class="ps-btn ps-btn--primary"
                onClick={() => {
                  // Switching the preset re-triggers loadPool via its effect —
                  // don't also call loadPool here (avoids a double load).
                  setPreset(
                    SESSION_PRESETS.find((p) => p.key === "missed") ?? null,
                  );
                  setFinished(false);
                }}
              >
                Review {missedNow} missed
              </button>
            ) : (
              <button
                type="button"
                class="ps-btn ps-btn--primary"
                onClick={() => void loadPool()}
              >
                Retry
              </button>
            )}
            {backLink}
          </div>

          {multiTopic && (
            <div class="ps-break">
              <h3 class="ps-label">By subtopic</h3>
              <ul>
                {breakdown.map((row) => (
                  <li key={row.title}>
                    <span class="ps-break-t">{row.title}</span>
                    <span class="ps-break-n">
                      <span data-tone="ok">{row.right}</span>
                      <span> / {row.right + row.wrong}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <h2 class="ps-review-h">Review</h2>
        <ol class="ps-review">
          {prepared.map((pq, i) => {
            const chosenSet = new Set(selections[i] ?? []);
            const correct = selectionCorrect(pq, selections[i]);
            const href = learnMoreHref(pq.q);
            return (
              <li class="ps-rcard reveal" key={pq.q.id}>
                <div class="ps-rhead">
                  <p class="ps-rq">
                    <span class="ps-rnum">{i + 1}.</span>{" "}
                    {reflowText(pq.q.question.trim())}
                    {pq.isMulti && <span class="ps-rmulti">Select all</span>}
                  </p>
                  <span class="ps-rchip" data-ok={correct ? "1" : "0"}>
                    {correct ? "Correct" : "Incorrect"}
                  </span>
                </div>
                <ul class="ps-ropts">
                  {pq.options.map((opt, oi) => {
                    const isCorrect = pq.correctSet.has(oi);
                    const isChosen = chosenSet.has(oi);
                    return (
                      <li
                        key={oi}
                        data-s={
                          isCorrect ? "ok" : isChosen ? "bad" : undefined
                        }
                      >
                        <span class="ps-rmark" aria-hidden="true">
                          {isCorrect ? "✓" : isChosen ? "✗" : "·"}
                        </span>
                        <span>
                          {optionText(opt)}
                          {isChosen && !isCorrect && (
                            <span class="sr-only"> (your answer)</span>
                          )}
                          {isCorrect && (
                            <span class="sr-only"> (correct answer)</span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {href && (
                  <a href={href} class="ps-learn">
                    Learn more →
                  </a>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  // ---- Active question -----------------------------------------------------
  const href = activeQ ? learnMoreHref(activeQ.q) : null;
  const source = activeQ
    ? sourceLabel(activeQ.q, sectionTitles, topicTitles)
    : null;
  // Display-only stats (derived from the same selections the score uses).
  const accuracy =
    answeredCount > 0 ? `${Math.round((score / answeredCount) * 100)}%` : "—";
  let inARow = 0;
  prepared.forEach((pq, i) => {
    if (!isAnswered(i)) return;
    inARow = selectionCorrect(pq, selections[i]) ? inARow + 1 : 0;
  });

  return (
    /* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */
    <div class="ps" onKeyDown={onKeyDown as unknown as (e: Event) => void}>
      <style>{PS_CSS}</style>
      {/* Top bar: back link + the segmented session bar with the running score. */}
      <div class="ps-top">
        {backLink}
        <div class="ps-session">
          <div class="ps-session-lbl">
            <span>
              {resolved.scope} · {total} question{total === 1 ? "" : "s"}
            </span>
            <span role="status" aria-live="polite" aria-atomic="true">
              {answeredCount} answered · {score} correct
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={current + 1}
            aria-valuetext={`Question ${current + 1} of ${total}`}
            aria-label="Quiz progress"
          >
            {sessionBar(true)}
          </div>
        </div>
      </div>

      {activeQ && (
        /* Keyed by question index so the CSS enter animation replays on change. */
        <div
          key={current}
          class="ps-card ps-qcard ps-card-in"
          data-done={isLocked ? "1" : undefined}
          data-multi={activeQ.isMulti ? "1" : undefined}
        >
          <div class="ps-meta">
            <span class="ps-count">
              Question {current + 1} of {total}
            </span>
            {activeQ.q.difficulty && (
              <span class="ps-badge" data-d={activeQ.q.difficulty}>
                {activeQ.q.difficulty}
              </span>
            )}
            {source && (
              <span class="ps-chip ps-src" title={source}>
                {source}
              </span>
            )}
          </div>

          <h2 id={`ps-q-${current}`} class="ps-q" tabIndex={-1}>
            {reflowText(activeQ.q.question.trim())}
          </h2>

          {activeQ.isMulti && (
            <p class="ps-multi">Select all that apply, then submit.</p>
          )}

          {/* The answer group is labelled by the question stem, so a screen
              reader announces the new question when focus moves here on Next.
              Multi questions are a checkbox group; single stays a button list. */}
          <div
            class="ps-options d3-scene"
            role="group"
            aria-labelledby={`ps-q-${current}`}
          >
            {activeQ.options.map((opt, oi) => {
              const chosen = activeSelection.includes(oi);
              const isCorrect = activeQ.correctSet.has(oi);
              // Flashcard back: the chosen option and every correct option turn
              // over once the answer locks. Per-option rationales ride in the
              // explanations map under `<id>:r` (sync-content.mjs); without
              // them the back says only PASS/FAIL and the explanation below
              // carries the why.
              const flips = isLocked && (chosen || isCorrect);
              const rats = explanations?.[`${activeQ.q.id}:r`];
              const rationale = Array.isArray(rats) ? rats[oi] : undefined;
              // Front-face state (CSS reads data-state). After lock: correct
              // options green, a wrongly-chosen option red, the rest dimmed.
              // (For multi, a missed correct option still shows green so the
              // learner sees what they should also have picked.) Before lock,
              // a ticked multi option shows as picked.
              const state = isLocked
                ? isCorrect
                  ? "correct"
                  : chosen
                    ? "wrong"
                    : "dim"
                : chosen
                  ? "picked"
                  : undefined;
              // One-shot settle animation when the answer locks in: the correct
              // option pulses up, an incorrect chosen option dips.
              const settleClass =
                isLocked && isCorrect
                  ? " ps-answer-pulse"
                  : isLocked && chosen
                    ? " ps-answer-dip"
                    : "";
              return (
                <div
                  key={oi}
                  class="ps-optcard d3-flip"
                  data-flipped={flips ? "1" : "0"}
                  data-animating={flips ? "1" : undefined}
                  data-verdict={
                    isLocked && isCorrect
                      ? "pass"
                      : isLocked && chosen
                        ? "fail"
                        : undefined
                  }
                >
                  <div class="d3-flip__inner">
                    <button
                      type="button"
                      ref={(el: HTMLButtonElement | null) => {
                        optionRefs.current[oi] = el;
                      }}
                      class={`ps-opt ps-press-opt${settleClass} d3-flip__face d3-flip__front`}
                      data-state={state}
                      /* aria-disabled (not `disabled`) keeps locked options focusable
                     so a screen-reader user can review every choice + its marked
                     correctness after answering; select() still ignores re-answers.
                     role=checkbox + aria-checked for multi; single stays a plain
                     button whose selected state is aria-pressed. */
                      role={activeQ.isMulti ? "checkbox" : undefined}
                      aria-checked={activeQ.isMulti ? chosen : undefined}
                      aria-disabled={isLocked}
                      aria-pressed={activeQ.isMulti ? undefined : chosen}
                      tabIndex={oi === focusIndex ? 0 : -1}
                      onClick={() => select(oi)}
                    >
                      {/* The keycap: a styled span (never <kbd>). Multi pre-lock
                          shows a check when ticked; otherwise the hotkey number. */}
                      <span class="ps-key" aria-hidden="true">
                        {activeQ.isMulti && chosen && !isLocked ? "✓" : oi + 1}
                      </span>
                      <span class="ps-opt-t">{optionText(opt)}</span>
                      {/* Correctness conveyed by name, not color alone (WCAG 1.4.1). */}
                      {isLocked && isCorrect && (
                        <span class="sr-only"> (correct answer)</span>
                      )}
                      {isLocked && chosen && !isCorrect && (
                        <span class="sr-only"> (your answer — incorrect)</span>
                      )}
                      {/* The mark column is always reserved, so both faces wrap
                          their text at the same width and the shared grid cell
                          (depth.css) adds no blank lines to an unturned card. */}
                      <span
                        class={`ps-mark${isLocked && (isCorrect || chosen) ? " ps-mark-in" : ""}`}
                        data-ok={
                          isLocked && isCorrect
                            ? "1"
                            : isLocked && chosen
                              ? "0"
                              : undefined
                        }
                        aria-hidden="true"
                      >
                        {isLocked && isCorrect
                          ? iconCheck()
                          : isLocked && chosen
                            ? iconX()
                            : null}
                      </span>
                    </button>
                    {/* Back face. Hidden from AT until the card turns; the front
                    keeps its aria state so the option list stays reviewable. */}
                    <div
                      class="d3-flip__face d3-flip__back"
                      aria-hidden={flips ? "false" : "true"}
                      // A real boolean: Preact sets `inert` as the DOM property, so
                      // the old `inert=""` assigned a falsy string and the hidden
                      // face was never actually inert.
                      inert={!flips}
                    >
                      <span class="ps-back-key" aria-hidden="true">
                        {oi + 1}
                      </span>
                      <span class="ps-back-body">
                        <span class="ps-back-label">
                          {isCorrect ? "Correct" : "Not this one"}
                        </span>
                        {rationale ?? optionText(opt)}
                      </span>
                      <span
                        class="ps-mark"
                        data-ok={isCorrect ? "1" : "0"}
                        aria-hidden="true"
                      >
                        {isCorrect ? iconCheck() : iconX()}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Keyboard hint (keycaps are aria-hidden spans, never <kbd>). */}
          {!isLocked && (
            <div class="ps-foot">
              <p class="ps-hint">
                Press <span class="ps-kc" aria-hidden="true">1</span>
                <span aria-hidden="true">–</span>
                <span class="ps-kc" aria-hidden="true">
                  {String(activeQ.options.length)}
                </span>
                <span class="sr-only">
                  1 to {activeQ.options.length}
                </span>{" "}
                {activeQ.isMulti
                  ? "to toggle options, then Enter to submit."
                  : "or use the arrow keys and Enter to answer."}
              </p>
              <span class="ps-id">{activeQ.q.id}</span>
            </div>
          )}

          {/* Multi, pre-submit: a Submit button commits the checked set. */}
          {!isLocked && activeQ.isMulti && (
            <div class="ps-submit-row">
              <p>
                {activeSelection.length === 0
                  ? "Select one or more, then submit."
                  : `${activeSelection.length} selected`}
              </p>
              <button
                type="button"
                disabled={activeSelection.length === 0}
                class="ps-btn ps-btn--primary"
                onClick={submitMulti}
              >
                Submit
                <span class="ps-btn-kc" aria-hidden="true">
                  ↵
                </span>
              </button>
            </div>
          )}

          {/* Feedback (announced), sliding in under the options. */}
          <div aria-live="polite" class="ps-live">
            {isLocked &&
              (() => {
                const correct = selectionCorrect(activeQ, activeSelection);
                // For an incorrect answer, name every correct option (1-based positions).
                const correctList = [...activeQ.correctSet]
                  .sort((a, b) => a - b)
                  .map((i) => `${i + 1}. ${optionText(activeQ.options[i])}`)
                  .join("; ");
                return (
                  <div class="ps-reveal ps-feedback-in">
                    <p class="ps-verdict" data-ok={correct ? "1" : "0"}>
                      <span class="ps-mark" aria-hidden="true">
                        {correct ? iconCheck() : iconX()}
                      </span>
                      <span>
                        {correct
                          ? "Correct"
                          : activeQ.isMulti
                            ? `Incorrect — the correct answers are: ${correctList}`
                            : `Incorrect — the correct answer is ${correctList}`}
                      </span>
                    </p>
                    {(() => {
                      // Slim pools carry no explanation; look it up in the lazily
                      // loaded map (fall back to an inline field if present).
                      const fromMap = explanations?.[activeQ.q.id];
                      const explanation =
                        (typeof fromMap === "string" ? fromMap : undefined) ??
                        activeQ.q.explanation;
                      if (explanation) {
                        return (
                          <p class="ps-exp">{reflowText(explanation.trim())}</p>
                        );
                      }
                      if (explanations === null) {
                        return (
                          <p class="ps-exp" data-loading="1">
                            Loading explanation…
                          </p>
                        );
                      }
                      return null;
                    })()}
                    {href && (
                      <a href={href} class="ps-learn">
                        Learn more →
                      </a>
                    )}
                  </div>
                );
              })()}
          </div>

          {isLocked && (
            <div class="ps-next-row ps-feedback-in">
              <button
                type="button"
                ref={nextBtnRef}
                class="ps-btn ps-btn--primary ps-next"
                onClick={goNext}
              >
                {current < total - 1 ? "Next question" : "See results"}
                <span class="ps-btn-kc" aria-hidden="true">
                  ↵
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Session stats (display only). */}
      <div class="ps-stats">
        <div class="ps-stat">
          <span>Accuracy</span>
          <b>{accuracy}</b>
        </div>
        <div class="ps-stat">
          <span>Correct</span>
          <b>
            {score}/{answeredCount}
          </b>
        </div>
        <div class="ps-stat">
          <span>In a row</span>
          <b>{answeredCount > 0 ? inARow : "—"}</b>
        </div>
      </div>
    </div>
  );
}
