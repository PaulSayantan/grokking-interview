/**
 * Pure helpers for the Command learner tools (Task 1.6): the interview timer's
 * state machine, clock text and announcement thresholds; the flashcard deck; and
 * the back-of-envelope calculator's number formatting and presets.
 *
 * No DOM, no storage, no fetch: `src/scripts/tools.ts` (the vanilla shell
 * script), `Flashcards.tsx` and `Calculator.tsx` call these, and
 * `tools.test.ts` pins them. Storage stays in `stores.ts` (`ip:timer:v1`,
 * `ip:flash:v1`) and the estimate math in `boe.ts`.
 *
 * Import from "@lib/tools".
 */
import type { BoeInput } from "./boe";
import { seededShuffle } from "./sample";
import { timerRemaining, type TimerState } from "./stores";
import type { Question } from "./types";

// --- interview timer --------------------------------------------------------

/** The visual warning and the first `aria-live` announcement start here. */
export const TIMER_WARN_MS = 5 * 60_000;

export type TimerPreset = TimerState["preset"];
export type TimerStatus = "idle" | "running" | "paused" | "done";

const presetMs = (p: TimerPreset) => (p === 25 ? 25 : 45) * 60_000;

/** idle: never started or reset; running: counting down; paused; done: reached 0. */
export function timerStatus(s: TimerState, now: number): TimerStatus {
  if (Number.isFinite(s.endsAt)) return (s.endsAt as number) > now ? "running" : "done";
  if (Number.isFinite(s.pausedLeft)) return (s.pausedLeft as number) > 0 ? "paused" : "done";
  return "idle";
}

/** Start from idle or done (a fresh run), or resume from paused. Running is unchanged. */
export function startTimer(s: TimerState, now: number): TimerState {
  const status = timerStatus(s, now);
  if (status === "running") return s;
  const left = status === "paused" ? (s.pausedLeft as number) : presetMs(s.preset);
  return { v: 1, preset: s.preset, endsAt: now + left };
}

/** Freeze a running timer at what is left. Any other state is unchanged. */
export function pauseTimer(s: TimerState, now: number): TimerState {
  if (timerStatus(s, now) !== "running") return s;
  return { v: 1, preset: s.preset, pausedLeft: timerRemaining(s, now) };
}

/** Back to idle on the same preset. */
export function resetTimer(s: TimerState): TimerState {
  return { v: 1, preset: s.preset };
}

/** Choose a preset. Always lands idle: a preset change is a reset. */
export function withPreset(preset: TimerPreset): TimerState {
  return { v: 1, preset: preset === 25 ? 25 : 45 };
}

/**
 * `mm:ss`, rounding UP to the whole second, so a fresh 45-minute run reads
 * `45:00` and `00:00` appears only once the time is truly gone.
 */
export function formatClock(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 1000) : 0;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** Spoken text for a clock value, e.g. "4 minutes 30 seconds". */
export function spokenClock(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 1000) : 0;
  const m = Math.floor(total / 60);
  const s = total % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (!m) return part(s, "second");
  return s ? `${part(m, "minute")} ${part(s, "second")}` : part(m, "minute");
}

export type TimerAnnouncement = "warn" | "done";

/**
 * Which threshold, if any, the remaining time crossed between two ticks. A
 * crossing, not an equality, so a throttled background tab still announces;
 * and a value that was already past a threshold (a reload at 4:59) never
 * re-announces it. Reaching 0 wins over passing 5:00 in the same step.
 */
export function timerAnnouncement(prevMs: number, nextMs: number): TimerAnnouncement | null {
  if (!Number.isFinite(prevMs) || !Number.isFinite(nextMs)) return null;
  if (prevMs > 0 && nextMs <= 0) return "done";
  if (prevMs > TIMER_WARN_MS && nextMs <= TIMER_WARN_MS) return "warn";
  return null;
}

export const TIMER_ANNOUNCEMENTS: Record<TimerAnnouncement, string> = {
  warn: "Interview timer: 5 minutes left.",
  done: "Interview timer: time is up.",
};

/** The pill's visual state: warn at or under 5:00 while a run is live; done at 0. */
export function timerTone(s: TimerState, now: number): "idle" | "live" | "warn" | "done" {
  const status = timerStatus(s, now);
  if (status === "done") return "done";
  if (status === "idle") return "idle";
  return timerRemaining(s, now) <= TIMER_WARN_MS ? "warn" : "live";
}

/** ms until the displayed second changes (the clock rounds up), plus a small guard. */
export function msUntilNextTick(remainingMs: number): number {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 1000;
  const frac = remainingMs % 1000;
  return (frac === 0 ? 1000 : frac) + 5;
}

// --- flashcards -------------------------------------------------------------

type Gradable = Pick<Question, "type" | "options" | "answer" | "answers">;

/** 0-based indices of the correct option(s), valid and in option order. */
export function correctIndices(q: Gradable): number[] {
  const n = Array.isArray(q.options) ? q.options.length : 0;
  const valid = (i: unknown): i is number =>
    typeof i === "number" && Number.isInteger(i) && i >= 0 && i < n;
  if (q.type === "multi") {
    const raw = Array.isArray(q.answers) ? q.answers : [];
    return [...new Set(raw.filter(valid))].sort((a, b) => a - b);
  }
  return valid(q.answer) ? [q.answer] : [];
}

/** The deck: every question that has at least one valid correct option, seeded-shuffled. */
export function buildDeck<T extends Gradable>(pool: readonly T[], seed: number): T[] {
  const usable = (Array.isArray(pool) ? pool : []).filter(
    (q) => q && typeof q === "object" && correctIndices(q).length > 0,
  );
  return seededShuffle(usable, seed >>> 0);
}

// --- back-of-envelope calculator --------------------------------------------

function trimZeros(s: string): string {
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/** Three significant figures (fewer when the trailing digits are zeros). */
function sig3(x: number): string {
  const digits = x >= 99.95 ? 0 : x >= 9.995 ? 1 : 2;
  return trimZeros(x.toFixed(digits));
}

const SUFFIXES: [number, string][] = [
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "k"],
];

/** A count or a rate: 2.4e9 → "2.4B", 27,777.8 → "27.8k", 651 → "651", 0 → "0". */
export function formatCompact(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  for (const [div, suffix] of SUFFIXES) {
    // 999.6 rounds to "1000"; promote it to the next unit instead ("1k").
    if (n >= div * 0.9995) return sig3(n / div) + suffix;
  }
  if (n < 0.005) return "<0.01";
  return sig3(n);
}

const grouped = (digits: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** An amount in a fixed unit, grouped: 1831.05 → "1,831", 5.086 → "5.09", 0 → "0". */
export function formatAmount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n < 0.005) return "<0.01";
  const digits = n >= 99.95 ? 0 : n >= 9.995 ? 1 : 2;
  return grouped(digits).format(n);
}

export interface BoePreset {
  id: string;
  label: string;
  input: BoeInput;
}

/** The calculator's presets. The first is the default and the worked example in `boe.test.ts`. */
export const BOE_PRESETS: readonly BoePreset[] = [
  {
    id: "feed",
    label: "Social feed",
    input: { dauMillions: 200, reqPerUserPerDay: 12, peakMultiplier: 3, payloadKb: 8, writePct: 10, serverQps: 1270 },
  },
  {
    id: "shortener",
    label: "URL shortener",
    input: { dauMillions: 100, reqPerUserPerDay: 10, peakMultiplier: 2, payloadKb: 0.5, writePct: 10, serverQps: 2000 },
  },
  {
    id: "chat",
    label: "Chat",
    input: { dauMillions: 500, reqPerUserPerDay: 40, peakMultiplier: 2, payloadKb: 1, writePct: 50, serverQps: 5000 },
  },
  {
    id: "photos",
    label: "Photo sharing",
    input: { dauMillions: 50, reqPerUserPerDay: 20, peakMultiplier: 3, payloadKb: 300, writePct: 5, serverQps: 800 },
  },
];

/** The preset whose inputs equal `input` exactly, if any (drives `aria-pressed`). */
export function matchPreset(input: BoeInput): BoePreset | undefined {
  const keys = Object.keys(input) as (keyof BoeInput)[];
  return BOE_PRESETS.find((p) => keys.every((k) => p.input[k] === input[k]));
}
