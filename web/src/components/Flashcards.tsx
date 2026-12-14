/** @jsxImportSource preact */
import { render } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { explanationFor, loadExplanations, loadPool, type ExplanationMap } from "@lib/pool";
import { reflowText } from "@lib/reflow";
import { hashSeed } from "@lib/sample";
import { recordFlash } from "@lib/stores";
import { buildDeck, correctIndices } from "@lib/tools";
import type { Question } from "@lib/types";

/**
 * Flashcards — the self-graded recall deck (Task 1.6, spec §5).
 *
 * Lazy-imported by `src/scripts/tools.ts` the first time the Flashcards action
 * runs; `mountFlashcards(host)` renders a native modal `<dialog>` into a child of
 * the persisted `#tools-host` and returns an imperative controller, the same
 * pattern as `CommandPalette.tsx`. Each open remounts the body with a fresh seed.
 *
 * The deck is the page's slim pool (`[data-pool]`, fetched once through
 * `@lib/pool`'s shared cache), seeded-shuffled by `buildDeck`. Front: the
 * question. Back: the correct option(s) and the explanation, which is fetched
 * lazily on the first flip (the domain `_explanations.json` is ~2 MB). The card
 * is a `.d3-flip` (depth.css): a real turn, or an instant swap under reduced
 * motion. Got it / Again write `ip:flash:v1` through `recordFlash`, and ONLY
 * that store: a self-grade is the learner's opinion, never `ip:answers` evidence.
 *
 * Keyboard (only inside the open dialog; nothing global): Space or Enter flips
 * while the card itself has focus; Esc closes (the dialog's own cancel). Focus
 * goes to the card once the deck is ready, back to the card after each grade,
 * and to the opener on close.
 */

export interface FlashcardsOpenOptions {
  poolUrl: string;
  explanationsUrl: string;
  /** "<domain>/<slug>": seeds the shuffle. */
  topicKey: string;
  /** Shown in the dialog title. */
  title: string;
  /** Element to refocus on close. Defaults to the focused element at open time. */
  opener?: HTMLElement | null;
}

export interface FlashcardsController {
  open(opts: FlashcardsOpenOptions): void;
  close(): void;
  readonly isOpen: boolean;
}

type Load = { status: "loading" } | { status: "error" } | { status: "ready"; pool: Question[] };

const freshSeed = (topicKey: string) => hashSeed(`${topicKey}:${Date.now()}:${Math.random()}`);

function Deck({ opts }: { opts: FlashcardsOpenOptions }) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [seed, setSeed] = useState(() => freshSeed(opts.topicKey));
  /** null = the whole pool; otherwise the ids of a "review the Again cards" round. */
  const [subset, setSubset] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  /** The back of the current card has been shown at least once (unlocks grading). */
  const [seen, setSeen] = useState(false);
  const [ok, setOk] = useState(0);
  const [again, setAgain] = useState<string[]>([]);
  const [exp, setExp] = useState<ExplanationMap | null>(null);
  const [expFailed, setExpFailed] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [said, setSaid] = useState("");
  const cardRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const focusCard = useRef(true);

  useEffect(() => {
    let live = true;
    setLoad({ status: "loading" });
    loadPool(opts.poolUrl)
      .then((pool) => live && setLoad({ status: "ready", pool: Array.isArray(pool) ? pool : [] }))
      .catch(() => live && setLoad({ status: "error" }));
    return () => {
      live = false;
    };
  }, [opts.poolUrl, attempt]);

  const deck = useMemo(() => {
    if (load.status !== "ready") return [];
    const keep = subset ? new Set(subset) : null;
    return buildDeck(keep ? load.pool.filter((q) => keep.has(q.id)) : load.pool, seed);
  }, [load, subset, seed]);

  /** Cards in the whole pool (what "Shuffle all" restarts with). */
  const fullCount = useMemo(
    () => (load.status === "ready" ? load.pool.filter((q) => correctIndices(q).length > 0).length : 0),
    [load],
  );

  const card: Question | undefined = deck[index];
  const finished = load.status === "ready" && deck.length > 0 && index >= deck.length;

  // The explanation map is fetched on the first flip, and retried on a later
  // flip if that fetch failed. It is cached page-wide by @lib/pool.
  useEffect(() => {
    if (!seen || !flipped || exp) return;
    let live = true;
    setExpFailed(false);
    loadExplanations(opts.explanationsUrl)
      .then((m) => live && setExp(m))
      .catch(() => live && setExpFailed(true));
    return () => {
      live = false;
    };
  }, [seen, flipped, index]);

  // Focus: the card when the deck is ready and after every grade; the summary's
  // first action when the deck ends.
  useEffect(() => {
    if (finished) {
      doneRef.current?.focus({ preventScroll: true });
      return;
    }
    if (card && focusCard.current) {
      focusCard.current = false;
      cardRef.current?.focus({ preventScroll: true });
    }
  }, [card, finished]);

  useEffect(() => {
    if (!animating) return;
    const t = window.setTimeout(() => setAnimating(false), 600);
    return () => window.clearTimeout(t);
  }, [animating]);

  const correct = card ? correctIndices(card) : [];

  function flip() {
    if (!card) return;
    const next = !flipped;
    setFlipped(next);
    setAnimating(true);
    if (next) setSeen(true);
    setSaid(
      next
        ? `Answer: ${correct.map((i) => card.options[i]).join("; ")}`
        : "Question side",
    );
  }

  function grade(gotIt: boolean) {
    if (!card || !seen) return;
    recordFlash(card.id, gotIt);
    if (gotIt) setOk((n) => n + 1);
    else setAgain((ids) => [...ids, card.id]);
    focusCard.current = true;
    setFlipped(false);
    setSeen(false);
    setIndex((i) => i + 1);
    setSaid(gotIt ? "Marked got it." : "Marked again.");
  }

  function restart(ids: string[] | null) {
    focusCard.current = true;
    setSubset(ids);
    setSeed(freshSeed(opts.topicKey));
    setIndex(0);
    setFlipped(false);
    setSeen(false);
    setOk(0);
    setAgain([]);
    setSaid(ids ? `Reviewing ${ids.length} cards again.` : "Deck shuffled.");
  }

  function onCardKey(e: KeyboardEvent) {
    // Scoped to the focused card: never a document-level key.
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) flip();
    }
  }

  const total = deck.length;
  const pos = Math.min(index + 1, total);
  const pct = total ? Math.round((Math.min(index, total) / total) * 100) : 0;

  let body;
  if (load.status === "loading") {
    body = <p class="fc-note">Loading this topic’s questions…</p>;
  } else if (load.status === "error") {
    body = (
      <div class="fc-note">
        <p>Couldn’t load this topic’s questions.</p>
        <button type="button" class="tool-btn" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      </div>
    );
  } else if (!total) {
    body = <p class="fc-note">This topic has no questions to turn into cards yet.</p>;
  } else if (finished) {
    body = (
      <div class="fc-done">
        <p class="fc-done-h">Deck complete</p>
        <p class="fc-done-p">
          <b>{ok}</b> got it · <b>{again.length}</b> again, out of {total}.
        </p>
        <div class="tool-row">
          {again.length > 0 ? (
            <button
              ref={doneRef}
              type="button"
              class="tool-btn tool-btn--primary"
              onClick={() => restart([...again])}
            >
              Review the {again.length} again
            </button>
          ) : null}
          <button
            ref={again.length ? undefined : doneRef}
            type="button"
            class={`tool-btn${again.length ? "" : " tool-btn--primary"}`}
            onClick={() => restart(null)}
          >
            Shuffle all {fullCount} cards
          </button>
        </div>
      </div>
    );
  } else if (card) {
    const multi = card.type === "multi";
    const explanation = exp ? explanationFor(exp, card.id) || card.explanation || "" : card.explanation || "";
    body = (
      <div class="fc-scene">
        <div
          ref={cardRef}
          class="fc-card d3-flip"
          data-flipped={flipped ? "1" : "0"}
          data-animating={animating ? "1" : undefined}
          tabIndex={0}
          role="group"
          aria-roledescription="flashcard"
          aria-labelledby={flipped ? "fc-pos fc-ans" : "fc-pos fc-q"}
          onClick={flip}
          onKeyDown={onCardKey}
        >
          <span id="fc-pos" class="sr-only">
            {`Card ${pos} of ${total}, ${flipped ? "answer" : "question"}:`}
          </span>
          <div class="d3-flip__inner">
            <div
              class="d3-flip__face d3-flip__front fc-face"
              aria-hidden={flipped ? "true" : "false"}
              // A boolean, not "": Preact assigns the `inert` PROPERTY, and "" is false.
              inert={flipped}
            >
              <div class="fc-meta">
                <span class="fc-lbl">Question</span>
                {card.difficulty ? <span class="fc-chip">{card.difficulty}</span> : null}
                {multi ? <span class="fc-chip">Select all that apply</span> : null}
              </div>
              <p id="fc-q" class="fc-q">
                {reflowText(card.question.trim())}
              </p>
              <p class="fc-hint" aria-hidden="true">
                <span class="fc-hint-key">
                  <span class="kc">Space</span> to flip
                </span>
                <span class="fc-hint-tap">Tap the card to flip</span>
              </p>
            </div>
            <div
              class="d3-flip__face d3-flip__back fc-face fc-face--back"
              aria-hidden={flipped ? "false" : "true"}
              inert={!flipped}
            >
              <div class="fc-meta">
                <span class="fc-lbl fc-lbl--ok">{correct.length > 1 ? "Answers" : "Answer"}</span>
              </div>
              <ul id="fc-ans" class="fc-ans">
                {correct.map((i) => (
                  <li key={i}>
                    <svg class="fc-tick" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                    <span>{card.options[i]}</span>
                  </li>
                ))}
              </ul>
              {explanation ? (
                <p class="fc-exp">{reflowText(explanation.trim())}</p>
              ) : seen && !exp && !expFailed ? (
                <p class="fc-exp fc-exp--muted">Loading explanation…</p>
              ) : expFailed ? (
                <p class="fc-exp fc-exp--muted">Couldn’t load the explanation. Flip again to retry.</p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const grading = Boolean(card) && !finished;

  return (
    <div class="tool-panel fc-panel">
      <div class="tool-head">
        <h2 id="fc-title" class="tool-title">
          <svg class="si" aria-hidden="true">
            <use href="#si-cards" />
          </svg>
          <span>Flashcards</span>{" "}
          <span class="fc-topic">· {opts.title}</span>
        </h2>
        {total && !finished ? (
          <span class="fc-count" aria-hidden="true">
            {pos} / {total}
          </span>
        ) : null}
        <button type="button" class="tool-x" data-tool-close aria-label="Close flashcards">
          <svg class="si" aria-hidden="true">
            <use href="#si-x" />
          </svg>
        </button>
      </div>
      {total ? (
        <div class="fc-meter" aria-hidden="true">
          <i style={{ width: `${finished ? 100 : pct}%` }} />
        </div>
      ) : null}
      <div class="tool-body fc-body">{body}</div>
      {grading ? (
        <div class="tool-foot fc-foot">
          <button type="button" class="tool-btn" onClick={flip}>
            <svg class="si" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2M20 4v4h-4M4 20v-4h4" />
            </svg>
            {flipped ? "Show question" : "Show answer"}
          </button>
          <span class="fc-tally" aria-label={`${ok} got it, ${again.length} again`}>
            <span class="fc-tally-ok">✓ {ok}</span>
            <span class="fc-tally-again">↻ {again.length}</span>
          </span>
          <span class="fc-grade">
            <button type="button" class="tool-btn" disabled={!seen} onClick={() => grade(false)}>
              Again
            </button>
            <button
              type="button"
              class="tool-btn tool-btn--primary"
              disabled={!seen}
              onClick={() => grade(true)}
            >
              Got it
            </button>
          </span>
        </div>
      ) : null}
      <p class="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  );
}

function FlashcardsDialog({
  open,
  seed,
  opts,
  onClose,
}: {
  open: boolean;
  seed: number;
  opts: FlashcardsOpenOptions | null;
  onClose: () => void;
}) {
  const dlg = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, seed]);

  return (
    <dialog
      ref={dlg}
      class="tool-dlg fc-dlg"
      aria-labelledby="fc-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        const t = e.target as Element | null;
        // The dialog box fills the viewport; a click outside the panel lands on it.
        if (t === dlg.current || t?.closest?.("[data-tool-close]")) onClose();
      }}
    >
      <style>{FLASHCARDS_CSS}</style>
      {open && opts ? <Deck key={seed} opts={opts} /> : null}
    </dialog>
  );
}

interface FlashHostEl extends HTMLElement {
  __ipFlashcards?: FlashcardsController;
}

/** Mount (once per host element) and return the flashcards controller. */
export function mountFlashcards(host: HTMLElement): FlashcardsController {
  const h = host as FlashHostEl;
  if (h.__ipFlashcards) return h.__ipFlashcards;

  let isOpen = false;
  let seed = 0;
  let opts: FlashcardsOpenOptions | null = null;
  let opener: HTMLElement | null = null;

  const paint = () =>
    render(
      <FlashcardsDialog open={isOpen} seed={seed} opts={opts} onClose={() => ctl.close()} />,
      host,
    );

  const ctl: FlashcardsController = {
    get isOpen() {
      return isOpen;
    },
    open(next: FlashcardsOpenOptions) {
      if (isOpen) return;
      const focused = document.activeElement;
      opener =
        next.opener ??
        (focused instanceof HTMLElement && focused !== document.body ? focused : null);
      opts = next;
      isOpen = true;
      seed += 1;
      paint();
    },
    close() {
      if (!isOpen) return;
      isOpen = false;
      paint();
      const back = opener;
      opener = null;
      if (back && back.isConnected) back.focus({ preventScroll: true });
    },
  };

  h.__ipFlashcards = ctl;
  paint();
  return ctl;
}

// --- styles (on the global tokens and BaseLayout's `.tool-*` dialog skin) -----

const FLASHCARDS_CSS = `
.fc-panel { width: min(680px, 100%); }
.fc-topic {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--color-text-muted);
  letter-spacing: 0.04em;
}
.fc-count {
  flex: none;
  padding: 0 6px;
  font: 500 12px/1 var(--tool-mono);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}
.fc-meter { flex: none; height: 2px; background: var(--color-border); }
.fc-meter i {
  display: block;
  height: 100%;
  background: var(--grad-primary, var(--color-primary));
  box-shadow: 0 0 8px color-mix(in oklab, var(--color-primary) 60%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
  .fc-meter i { transition: width 0.25s cubic-bezier(0.2, 0.8, 0.2, 1); }
}
.fc-body { padding: 18px; }
.fc-note { display: grid; justify-items: start; gap: 12px; margin: 0; padding: 28px 4px; color: var(--color-text-muted); }
.fc-note p { margin: 0; }
.fc-card {
  display: block;
  border-radius: var(--radius-lg, 0.875rem);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.fc-card:focus-visible { outline-offset: 4px; border-radius: var(--radius-lg, 0.875rem); }
.fc-face {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 240px;
  max-height: min(52vh, 440px);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 18px 20px 16px;
  border: 1px solid var(--color-border-2, var(--color-border));
  border-radius: var(--radius-lg, 0.875rem);
  background: var(--color-surface);
  box-shadow: inset 0 1px 0 var(--color-sheen, transparent), var(--shadow-1);
}
.fc-face--back {
  border-color: color-mix(in oklab, var(--color-primary) 32%, var(--color-border-2, var(--color-border)));
  background:
    radial-gradient(120% 70% at 50% 0%, var(--color-glow, transparent), transparent 70%),
    var(--color-surface);
}
.fc-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.fc-lbl {
  margin-right: 4px;
  font: 600 11px/1 var(--tool-mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-faint, var(--color-text-muted));
}
.fc-lbl--ok { color: var(--color-correct); }
.fc-chip {
  padding: 3px 7px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface-2);
  font: 500 11px/1.2 var(--tool-mono);
  color: var(--color-text-muted);
}
.fc-q {
  flex: 1;
  margin: 0;
  color: var(--color-text);
  font-size: 1.0625rem;
  font-weight: 600;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.fc-hint { margin: 0; color: var(--color-text-faint, var(--color-text-muted)); font-size: 12px; }
.fc-hint-key { display: inline-flex; align-items: center; gap: 6px; }
.fc-hint-tap { display: none; }
@media (pointer: coarse) {
  .fc-hint-key { display: none; }
  .fc-hint-tap { display: inline; }
}
.fc-ans { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.fc-ans li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid color-mix(in oklab, var(--color-correct) 35%, var(--color-border));
  border-radius: var(--radius-md, 0.625rem);
  background: var(--color-correct-soft, transparent);
  color: var(--color-text);
  font-size: 0.9688rem;
  font-weight: 500;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.fc-tick {
  flex: none;
  width: 18px;
  height: 18px;
  margin-top: 2px;
  fill: none;
  stroke: var(--color-correct);
  stroke-width: 2.25;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.fc-exp {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.9375rem;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.fc-exp--muted { color: var(--color-text-faint, var(--color-text-muted)); font-style: italic; }
.fc-foot { justify-content: space-between; }
.fc-tally {
  display: inline-flex;
  gap: 10px;
  font: 500 12px/1 var(--tool-mono);
  font-variant-numeric: tabular-nums;
}
.fc-tally-ok { color: var(--color-correct); }
.fc-tally-again { color: var(--color-warn, var(--color-accent)); }
.fc-grade { display: inline-flex; gap: 8px; }
.fc-done { display: grid; justify-items: center; gap: 12px; padding: 28px 8px; text-align: center; }
.fc-done-h { margin: 0; color: var(--color-text); font-size: 1.25rem; font-weight: 600; }
.fc-done-p { margin: 0 0 6px; color: var(--color-text-muted); }
.fc-done-p b { color: var(--color-text); font-variant-numeric: tabular-nums; }
@media (max-width: 559px) {
  .fc-body { padding: 12px; }
  .fc-face { min-height: 200px; max-height: 48vh; padding: 16px; }
  .fc-foot > .tool-btn:first-child { flex: 1 1 100%; }
  .fc-grade { flex: 1; justify-content: flex-end; }
  .fc-grade .tool-btn { flex: 1; }
}
`;
