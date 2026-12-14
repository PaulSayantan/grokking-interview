/**
 * QuickCheck.tsx — the section quick check island (Task 1.4, CONTRACT.md §15
 * "Section quick check").
 *
 * Never on the page at load. `src/scripts/quickcheck-loader.ts` `import()`s this
 * module the first time a reader opens a `.qc` placeholder (emitted at build time by
 * `plugins/rehype-section-checks.mjs`) and calls `mountQuickCheck(panel, props)`,
 * which renders with Preact's `render()` into that placeholder's `.qc__panel`.
 *
 * WHAT IT DOES
 *  - Loads the topic's slim pool through `@lib/pool` (one cached fetch per page,
 *    shared with flashcards), keeps the questions whose `ref` anchor this H2 owns
 *    (`sectionOwners` + `questionsForSection`, the same rule as the route panel's
 *    counts), orders them with `seededShuffle(owned, hashSeed(sectionId))` so a
 *    section always serves the same set, and shows up to `QC_MAX`, one at a time.
 *  - Single questions lock on the first tap; multi (select-all-that-apply) ones are
 *    native checkboxes plus a Check button. Grading is PracticeSession's
 *    `selectionCorrect`, verbatim: all-or-nothing set equality.
 *  - Every locked answer is recorded at once through `recordAnswers`
 *    (`ip:answers:v1`), so it feeds mastery and review-missed exactly as practice does.
 *  - The explanation is lazy: the domain's `_explanations.json` (~2 MB on
 *    system-design) is fetched on the FIRST answer, never on open.
 *  - After the last answer (or straight away, when the section already has a
 *    rating), the footer offers Needs review / Shaky / Interview ready. A choice is
 *    `setConfidence(topicKey, sectionId, value)` plus a `document` event
 *    `ip:confidence` (`detail: { topicKey, sectionId, value }`) so the route panel
 *    and the placeholder chips re-render from the store. Pressing the pressed
 *    rating again clears it (`value: null`).
 *
 * KEYBOARD: native buttons and checkboxes only. No key handler of any kind, global
 * or local (WCAG 2.1.4; CONTRACT §15.4). Focus moves to the feedback after an
 * answer and to the next stem on Next, so a keyboard or screen-reader user never
 * lands on `<body>` when the Check button unmounts.
 *
 * Nothing is injected as HTML: stems, options and explanations render as text
 * (`white-space: pre-wrap` over `reflowText`, exactly as PracticeSession does, so
 * the YAML's hard wraps do not print as a staircase but authored code keeps its
 * line breaks). Styles live in
 * `src/styles/quickcheck.css`, which the loader imports statically so the
 * placeholder is styled before any of this loads.
 */
import { render } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { Question } from "@lib/types";
import { explanationFor, loadExplanations, loadPool, type ExplanationMap } from "@lib/pool";
import { questionsForSection, sectionOwners } from "@lib/quickcheck";
import { hashSeed, seededShuffle } from "@lib/sample";
import { recordAnswers } from "@lib/progress";
import { readConfidence, setConfidence, type Confidence } from "@lib/stores";
import { reflowText } from "@lib/reflow";

/** The most questions one check serves (the plugin's label restates it; asserted). */
export const QC_MAX = 3;

export interface QuickCheckProps {
  /** `"<domain>/<slug>"`, from the study page's `[data-topic]`. */
  topicKey: string;
  /** The H2 id this check belongs to (`data-qc-section`). */
  sectionId: string;
  /** `[data-pool]`: `/questions/<d>/<s>.slim.json`. */
  poolUrl: string;
  /** `[data-explanations]`: `/questions/<d>/_explanations.json`. */
  explanationsUrl: string;
  /** The article's headings in document order, for `sectionOwners`. */
  headings: { depth: number; slug: string }[];
  /** The `.qc__open` toggle; the first stem takes focus only if it still has it. */
  opener?: HTMLElement | null;
}

export interface QuickCheckHandle {
  unmount(): void;
}

export const RATINGS: { value: Confidence; label: string }[] = [
  { value: "review", label: "Needs review" },
  { value: "shaky", label: "Shaky" },
  { value: "ready", label: "Interview ready" },
];

const RATING_LABEL: Record<Confidence, string> = {
  review: "Needs review",
  shaky: "Shaky",
  ready: "Interview ready",
};

/** A question with its options (authored order) and its correct-index set. */
interface Prepared {
  q: Question;
  options: string[];
  correctSet: Set<number>;
  isMulti: boolean;
}

/** The original correct-option indices (PracticeSession's `originalCorrect`). */
function originalCorrect(q: Question): number[] {
  if (q.type === "multi") return Array.isArray(q.answers) ? q.answers : [];
  return typeof q.answer === "number" ? [q.answer] : [];
}

/**
 * Options in their AUTHORED order, lettered A–E. Unlike practice, this does not
 * shuffle them: explanations cite options by authored letter ("The DB is fine (B
 * wrong …)" — 524 of system-design's 6,611 do), and a shuffled list under the same
 * letters would contradict the explanation printed right below it.
 */
function prepare(q: Question): Prepared {
  const options = q.options.slice();
  const correctSet = new Set(originalCorrect(q).filter((i) => i >= 0 && i < options.length));
  return { q, options, correctSet, isMulti: q.type === "multi" };
}

/** All-or-nothing grade: PracticeSession's `selectionCorrect`, verbatim. */
function selectionCorrect(pq: Prepared, sel: number[] | undefined): boolean {
  if (!sel || sel.length !== pq.correctSet.size) return false;
  return sel.every((i) => pq.correctSet.has(i));
}

/** The questions this check serves: the section's own, in a stable seeded order, capped. */
export function pickForSection<T extends { ref?: string }>(
  pool: T[],
  headings: { depth: number; slug: string }[],
  sectionId: string,
): T[] {
  const owned = questionsForSection(pool, sectionOwners(headings), sectionId);
  return seededShuffle(owned, hashSeed(sectionId)).slice(0, QC_MAX);
}

const LETTERS = "ABCDEFGHIJ";
const letter = (i: number) => LETTERS[i] ?? String(i + 1);

/** "A", "A and C", "A, C and D". */
function joinLetters(idx: number[]): string {
  const ls = idx.map(letter);
  if (ls.length <= 1) return ls.join("");
  return `${ls.slice(0, -1).join(", ")} and ${ls[ls.length - 1]}`;
}

type Status = "loading" | "ready" | "error";

function QuickCheck(props: QuickCheckProps) {
  const { topicKey, sectionId, poolUrl, explanationsUrl, headings, opener } = props;
  const [domain, slug] = topicKey.split("/");
  const idBase = `qc-${sectionId}`;

  const [status, setStatus] = useState<Status>("loading");
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<Prepared[]>([]);
  const [cur, setCur] = useState(0);
  const [sel, setSel] = useState<number[][]>([]);
  const [locked, setLocked] = useState<boolean[]>([]);
  const [expl, setExpl] = useState<ExplanationMap | null>(null);
  const [explFailed, setExplFailed] = useState(false);
  const [rating, setRating] = useState<Confidence | null>(
    () => readConfidence(topicKey)[sectionId] ?? null,
  );
  const [announce, setAnnounce] = useState("");

  const alive = useRef(true);
  const explInFlight = useRef(false);
  const focusNext = useRef<"stem" | "feedback" | null>(null);
  const stemRef = useRef<HTMLParagraphElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // The pool: one cached fetch per page (`@lib/pool`). A failure is not cached.
  useEffect(() => {
    setStatus("loading");
    loadPool(poolUrl).then(
      (pool) => {
        if (!alive.current) return;
        const picked = pickForSection(Array.isArray(pool) ? pool : [], headings, sectionId);
        setItems(picked.map(prepare));
        setSel([]);
        setLocked([]);
        setCur(0);
        setStatus("ready");
        // Take focus only from the toggle the reader just pressed — never steal it
        // from somewhere they have since moved to.
        const active = document.activeElement;
        if (picked.length && (active === opener || active === document.body)) {
          focusNext.current = "stem";
        }
      },
      () => {
        if (alive.current) setStatus("error");
      },
    );
    // `headings` / `opener` are read once per load on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolUrl, sectionId, attempt]);

  // Another surface (the route panel, another tab via the loader) changed the mark.
  useEffect(() => {
    const sync = (e: Event) => {
      const d = (e as CustomEvent<{ topicKey?: string; sectionId?: string }>).detail;
      if (d && (d.topicKey !== topicKey || d.sectionId !== sectionId)) return;
      setRating(readConfidence(topicKey)[sectionId] ?? null);
    };
    document.addEventListener("ip:confidence", sync);
    return () => document.removeEventListener("ip:confidence", sync);
  }, [topicKey, sectionId]);

  // Focus moves are requested during an event and performed after the render.
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    (target === "stem" ? stemRef.current : feedbackRef.current)?.focus();
  });

  /** The 2 MB explanations map, fetched on the first answer and retried on a later one. */
  const ensureExplanations = useCallback(() => {
    if (expl || explInFlight.current) return;
    explInFlight.current = true;
    setExplFailed(false);
    loadExplanations(explanationsUrl).then(
      (map) => {
        explInFlight.current = false;
        if (alive.current) setExpl(map);
      },
      () => {
        explInFlight.current = false;
        if (alive.current) setExplFailed(true);
      },
    );
  }, [expl, explanationsUrl]);

  const lock = (i: number, chosen: number[]) => {
    const pq = items[i];
    if (!pq || locked[i] || chosen.length === 0) return;
    setSel((prev) => {
      const next = prev.slice();
      next[i] = chosen;
      return next;
    });
    setLocked((prev) => {
      const next = prev.slice();
      next[i] = true;
      return next;
    });
    recordAnswers([
      {
        id: pq.q.id,
        correct: selectionCorrect(pq, chosen),
        domain: pq.q.domain || domain,
        topic_slug: pq.q.topic_slug || slug,
      },
    ]);
    ensureExplanations();
    // The verdict + explanation come first in reading order; Next and the rating
    // footer follow it, one Tab away.
    focusNext.current = "feedback";
  };

  const toggleOption = (i: number, oi: number) => {
    if (locked[i]) return;
    setSel((prev) => {
      const next = prev.slice();
      const have = next[i] ?? [];
      next[i] = have.includes(oi) ? have.filter((x) => x !== oi) : [...have, oi];
      return next;
    });
  };

  const goNext = () => {
    if (cur < items.length - 1) {
      setCur(cur + 1);
      focusNext.current = "stem";
    }
  };

  const rate = (value: Confidence) => {
    const next = rating === value ? null : value;
    setConfidence(topicKey, sectionId, next);
    setRating(next);
    setAnnounce(next ? `Marked ${RATING_LABEL[next]}.` : "Rating cleared.");
    document.dispatchEvent(
      new CustomEvent("ip:confidence", { detail: { topicKey, sectionId, value: next } }),
    );
  };

  if (status === "loading") {
    return (
      <div class="qc-isl">
        <p class="qc-isl__msg" role="status">
          Loading questions…
        </p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div class="qc-isl">
        <p class="qc-isl__msg" role="alert">
          Couldn’t load the questions.{" "}
          <button type="button" class="qc-btn" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      </div>
    );
  }

  if (!items.length) {
    // The build-time tally said this section has questions, but the pool has none
    // for it now: say so, never invent a check.
    return (
      <div class="qc-isl">
        <p class="qc-isl__msg" role="status">
          No questions are attributed to this section yet.
        </p>
      </div>
    );
  }

  const pq = items[cur];
  const isLocked = !!locked[cur];
  const chosen = sel[cur] ?? [];
  const correct = isLocked && selectionCorrect(pq, chosen);
  const allDone = items.every((_, i) => locked[i]);
  const score = items.reduce((n, item, i) => (locked[i] && selectionCorrect(item, sel[i]) ? n + 1 : n), 0);
  const stemId = `${idBase}-stem-${cur}`;
  const hintId = `${idBase}-hint-${cur}`;
  const askId = `${idBase}-ask`;
  const right = [...pq.correctSet].sort((a, b) => a - b);

  const explanation = expl ? explanationFor(expl, pq.q.id) || pq.q.explanation || "" : pq.q.explanation || "";

  return (
    <div class="qc-isl" data-done={allDone ? "" : undefined}>
      <div class="qc-isl__bar">
        <span class="qc-isl__count">
          Question {cur + 1} of {items.length}
        </span>
        <span class="qc-segs" aria-hidden="true">
          {items.map((item, i) => (
            <span
              key={i}
              class="qc-segs__cell"
              data-state={
                locked[i]
                  ? selectionCorrect(item, sel[i])
                    ? "ok"
                    : "bad"
                  : i === cur
                    ? "cur"
                    : undefined
              }
            />
          ))}
        </span>
        {pq.q.difficulty && (
          <span class="qc-isl__diff" data-d={pq.q.difficulty}>
            {pq.q.difficulty}
          </span>
        )}
      </div>

      <p id={stemId} class="qc-isl__stem" tabIndex={-1} ref={stemRef}>
        {reflowText(pq.q.question.trim())}
      </p>
      {pq.isMulti && (
        <p id={hintId} class="qc-isl__hint">
          Select all that apply, then check your answer.
        </p>
      )}

      <div
        key={cur}
        class="qc-opts"
        role="group"
        aria-labelledby={stemId}
        aria-describedby={pq.isMulti ? hintId : undefined}
      >
        {pq.options.map((opt, oi) => {
          const isChosen = chosen.includes(oi);
          const isRight = pq.correctSet.has(oi);
          const verdict = isLocked
            ? isRight
              ? isChosen
                ? "correct"
                : "missed"
              : isChosen
                ? "wrong"
                : "dim"
            : undefined;
          const marks = (
            <>
              <span class="qc-opt__key" aria-hidden="true">
                {letter(oi)}
              </span>
              <span class="qc-opt__text">{opt}</span>
              {isLocked && isRight && <span class="qc-sr"> (correct answer)</span>}
              {isLocked && isChosen && !isRight && (
                <span class="qc-sr"> (your answer, incorrect)</span>
              )}
              {isLocked && (isRight || isChosen) && (
                <span class="qc-opt__mark" aria-hidden="true">
                  {isRight ? "✓" : "✗"}
                </span>
              )}
            </>
          );
          if (pq.isMulti) {
            return (
              <label
                key={oi}
                class="qc-opt"
                data-verdict={verdict}
                data-chosen={isChosen ? "" : undefined}
              >
                <input
                  type="checkbox"
                  class="qc-opt__box"
                  checked={isChosen}
                  aria-disabled={isLocked ? "true" : undefined}
                  onClick={(e) => {
                    // Locked: keep the box focusable for review, but frozen.
                    if (isLocked) e.preventDefault();
                  }}
                  onChange={() => toggleOption(cur, oi)}
                />
                {marks}
              </label>
            );
          }
          return (
            <button
              key={oi}
              type="button"
              class="qc-opt"
              data-verdict={verdict}
              data-chosen={isChosen ? "" : undefined}
              aria-pressed={isChosen}
              /* aria-disabled, not `disabled`: a locked option stays focusable so its
                 marked correctness can be reviewed (PracticeSession does the same). */
              aria-disabled={isLocked ? "true" : undefined}
              onClick={() => {
                if (!isLocked) lock(cur, [oi]);
              }}
            >
              {marks}
            </button>
          );
        })}
      </div>

      {pq.isMulti && !isLocked && (
        <div class="qc-isl__actions">
          <button
            type="button"
            class="qc-btn qc-btn--primary"
            disabled={chosen.length === 0}
            onClick={() => lock(cur, chosen)}
          >
            Check answer
          </button>
        </div>
      )}

      {isLocked && (
        <div
          class="qc-isl__feedback"
          data-verdict={correct ? "correct" : "wrong"}
          tabIndex={-1}
          ref={feedbackRef}
        >
          <p class="qc-isl__verdict">
            {correct
              ? "Correct"
              : right.length === 0
                ? "Incorrect"
                : right.length === 1
                  ? `Incorrect. The answer is ${letter(right[0])}: ${pq.options[right[0]]}`
                  : `Incorrect. The answers are ${joinLetters(right)}.`}
          </p>
          {explanation ? (
            <p class="qc-isl__exp">{reflowText(explanation.trim())}</p>
          ) : !expl && !explFailed ? (
            <p class="qc-isl__exp qc-isl__exp--quiet">Loading explanation…</p>
          ) : explFailed ? (
            <p class="qc-isl__exp qc-isl__exp--quiet">
              The explanation could not be loaded.{" "}
              <button type="button" class="qc-btn qc-btn--link" onClick={ensureExplanations}>
                Retry
              </button>
            </p>
          ) : null}
        </div>
      )}

      {isLocked && cur < items.length - 1 && (
        <div class="qc-isl__actions">
          <button type="button" class="qc-btn qc-btn--primary" onClick={goNext}>
            Next question
          </button>
        </div>
      )}

      {(allDone || rating !== null) && (
        <div class="qc-isl__foot">
          {allDone && (
            <p class="qc-isl__score">
              <b>
                {score} of {items.length}
              </b>{" "}
              correct
            </p>
          )}
          <p class="qc-isl__ask" id={askId}>
            How ready is this section?
          </p>
          <div class="qc-rate" role="group" aria-labelledby={askId}>
            {RATINGS.map((r) => (
              <button
                key={r.value}
                type="button"
                class="qc-rate__btn"
                data-value={r.value}
                aria-pressed={rating === r.value}
                onClick={() => rate(r.value)}
              >
                <span class="qc-rate__dot" aria-hidden="true" />
                {r.label}
              </button>
            ))}
          </div>
          <p class="qc-sr" aria-live="polite">
            {announce}
          </p>
        </div>
      )}
    </div>
  );
}

/** Render the island into a placeholder's `.qc__panel` (replacing its contents). */
export function mountQuickCheck(host: HTMLElement, props: QuickCheckProps): QuickCheckHandle {
  host.replaceChildren();
  render(<QuickCheck {...props} />, host);
  return {
    unmount() {
      render(null, host);
    },
  };
}
