/**
 * The learner tools' pure helpers (Task 1.6): the timer state machine, its clock
 * text and its two `aria-live` thresholds (5:00 and 0:00), the flashcard deck,
 * and the calculator's formatting and presets.
 */
import { describe, it, expect } from "vitest";
import { estimate } from "./boe";
import type { TimerState } from "./stores";
import {
  BOE_PRESETS,
  TIMER_ANNOUNCEMENTS,
  TIMER_WARN_MS,
  buildDeck,
  correctIndices,
  formatAmount,
  formatClock,
  formatCompact,
  matchPreset,
  msUntilNextTick,
  pauseTimer,
  resetTimer,
  spokenClock,
  startTimer,
  timerAnnouncement,
  timerStatus,
  timerTone,
  withPreset,
} from "./tools";

const NOW = 1_700_000_000_000;
const MIN = 60_000;

describe("timer state machine", () => {
  const idle: TimerState = { v: 1, preset: 45 };

  it("idle → running for the preset's full length", () => {
    const run = startTimer(idle, NOW);
    expect(run).toEqual({ v: 1, preset: 45, endsAt: NOW + 45 * MIN });
    expect(timerStatus(run, NOW)).toBe("running");
    expect(startTimer({ v: 1, preset: 25 }, NOW).endsAt).toBe(NOW + 25 * MIN);
  });

  it("running → paused keeps exactly what is left, and resume continues from it", () => {
    const run = startTimer(idle, NOW);
    const paused = pauseTimer(run, NOW + 10 * MIN);
    expect(paused).toEqual({ v: 1, preset: 45, pausedLeft: 35 * MIN });
    expect(timerStatus(paused, NOW + 99 * MIN)).toBe("paused");
    const resumed = startTimer(paused, NOW + 20 * MIN);
    expect(resumed.endsAt).toBe(NOW + 20 * MIN + 35 * MIN);
  });

  it("start on a running timer and pause on a non-running one are no-ops", () => {
    const run = startTimer(idle, NOW);
    expect(startTimer(run, NOW + MIN)).toBe(run);
    expect(pauseTimer(idle, NOW)).toBe(idle);
  });

  it("reaches done at 0; starting again is a fresh run", () => {
    const run = startTimer(idle, NOW);
    expect(timerStatus(run, NOW + 45 * MIN)).toBe("done");
    expect(timerStatus(run, NOW + 50 * MIN)).toBe("done");
    expect(startTimer(run, NOW + 50 * MIN).endsAt).toBe(NOW + 50 * MIN + 45 * MIN);
    expect(timerStatus({ v: 1, preset: 45, pausedLeft: 0 }, NOW)).toBe("done");
  });

  it("reset and a preset change both land idle", () => {
    const run = startTimer(idle, NOW);
    expect(resetTimer(run)).toEqual({ v: 1, preset: 45 });
    expect(withPreset(25)).toEqual({ v: 1, preset: 25 });
    expect(withPreset(7 as never)).toEqual({ v: 1, preset: 45 });
  });

  it("tone: idle, live, warn at or under 5:00, done at 0", () => {
    const run = startTimer(idle, NOW);
    expect(timerTone(idle, NOW)).toBe("idle");
    expect(timerTone(run, NOW)).toBe("live");
    expect(timerTone(run, NOW + 40 * MIN - 1)).toBe("live");
    expect(timerTone(run, NOW + 40 * MIN)).toBe("warn");
    expect(timerTone(pauseTimer(run, NOW + 41 * MIN), NOW + 99 * MIN)).toBe("warn");
    expect(timerTone(run, NOW + 45 * MIN)).toBe("done");
  });
});

describe("formatClock / spokenClock", () => {
  it("rounds up to the whole second", () => {
    expect(formatClock(45 * MIN)).toBe("45:00");
    expect(formatClock(25 * MIN)).toBe("25:00");
    expect(formatClock(5 * MIN)).toBe("05:00");
    expect(formatClock(5 * MIN - 1)).toBe("05:00");
    expect(formatClock(4 * MIN + 59_000)).toBe("04:59");
    expect(formatClock(1)).toBe("00:01");
  });

  it("never shows a negative or NaN clock", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(-500)).toBe("00:00");
    expect(formatClock(Number.NaN)).toBe("00:00");
  });

  it("speaks minutes and seconds", () => {
    expect(spokenClock(45 * MIN)).toBe("45 minutes");
    expect(spokenClock(MIN + 1000)).toBe("1 minute 1 second");
    expect(spokenClock(30_000)).toBe("30 seconds");
    expect(spokenClock(0)).toBe("0 seconds");
  });
});

describe("timerAnnouncement — the aria-live thresholds", () => {
  it("announces once on crossing 5:00", () => {
    expect(timerAnnouncement(TIMER_WARN_MS + 1, TIMER_WARN_MS)).toBe("warn");
    expect(timerAnnouncement(TIMER_WARN_MS + 900, TIMER_WARN_MS - 100)).toBe("warn");
    // Already under (a reload at 4:59) or still above: nothing.
    expect(timerAnnouncement(TIMER_WARN_MS, TIMER_WARN_MS - 1000)).toBeNull();
    expect(timerAnnouncement(TIMER_WARN_MS + 2000, TIMER_WARN_MS + 1000)).toBeNull();
  });

  it("a throttled tab that jumps over 5:00 still announces it", () => {
    expect(timerAnnouncement(6 * MIN, 4 * MIN)).toBe("warn");
  });

  it("announces 0:00 once, and 0 wins over 5:00 in the same step", () => {
    expect(timerAnnouncement(1000, 0)).toBe("done");
    expect(timerAnnouncement(10 * MIN, 0)).toBe("done");
    expect(timerAnnouncement(0, 0)).toBeNull();
    expect(timerAnnouncement(Number.NaN, 0)).toBeNull();
  });

  it("has the spoken text for both", () => {
    expect(TIMER_ANNOUNCEMENTS.warn).toMatch(/5 minutes left/);
    expect(TIMER_ANNOUNCEMENTS.done).toMatch(/time is up/);
  });

  it("schedules the next tick when the displayed second changes", () => {
    expect(msUntilNextTick(299_500)).toBe(505);
    expect(msUntilNextTick(300_000)).toBe(1005);
    expect(msUntilNextTick(0)).toBe(1000);
  });
});

describe("flashcard deck", () => {
  const q = (id: string, extra: Record<string, unknown>) => ({
    id,
    question: id,
    options: ["a", "b", "c", "d"],
    domain: "d",
    topic_slug: "t",
    ...extra,
  });

  it("correctIndices: single, multi (deduped, sorted), and invalid", () => {
    expect(correctIndices(q("s", { answer: 2 }))).toEqual([2]);
    expect(correctIndices(q("m", { type: "multi", answers: [3, 0, 3] }))).toEqual([0, 3]);
    expect(correctIndices(q("x", { answer: 9 }))).toEqual([]);
    expect(correctIndices(q("y", { type: "multi", answers: [-1, 1.5] }))).toEqual([]);
  });

  it("buildDeck drops ungradable cards and is reproducible per seed", () => {
    const pool = [
      q("a", { answer: 0 }),
      q("b", { answer: 1 }),
      q("bad", { answer: 7 }),
      q("c", { type: "multi", answers: [1, 2] }),
      q("d", { answer: 3 }),
    ];
    const one = buildDeck(pool, 42).map((c) => c.id);
    expect(one).toHaveLength(4);
    expect(one).not.toContain("bad");
    expect([...one].sort()).toEqual(["a", "b", "c", "d"]);
    expect(buildDeck(pool, 42).map((c) => c.id)).toEqual(one);
    expect(buildDeck([], 1)).toEqual([]);
  });
});

describe("calculator formatting", () => {
  it("formatCompact: k / M / B with three significant figures", () => {
    expect(formatCompact(2.4e9)).toBe("2.4B");
    expect(formatCompact(27_777.78)).toBe("27.8k");
    expect(formatCompact(83_333.33)).toBe("83.3k");
    expect(formatCompact(1_200_000)).toBe("1.2M");
    expect(formatCompact(999.6)).toBe("1k");
    expect(formatCompact(651.04)).toBe("651");
    expect(formatCompact(66)).toBe("66");
    expect(formatCompact(0)).toBe("0");
    expect(formatCompact(Number.NaN)).toBe("0");
  });

  it("formatAmount: grouped, fixed unit", () => {
    expect(formatAmount(651.04)).toBe("651");
    expect(formatAmount(5.086)).toBe("5.09");
    expect(formatAmount(1_831.05)).toBe("1,831");
    expect(formatAmount(3_263.35)).toBe("3,263");
    expect(formatAmount(12.34)).toBe("12.3");
    expect(formatAmount(0)).toBe("0");
    expect(formatAmount(0.001)).toBe("<0.01");
  });

  it("the default preset is the worked example: 83.3k peak QPS → 66 servers", () => {
    const [feed] = BOE_PRESETS;
    expect(feed.input).toEqual({
      dauMillions: 200,
      reqPerUserPerDay: 12,
      peakMultiplier: 3,
      payloadKb: 8,
      writePct: 10,
      serverQps: 1270,
    });
    const o = estimate(feed.input);
    expect(formatCompact(o.peakQps)).toBe("83.3k");
    expect(formatAmount(o.bandwidthGbps)).toBe("5.09");
    expect(o.servers).toBe(66);
  });

  it("matchPreset finds an exact preset and nothing for edited inputs", () => {
    expect(matchPreset({ ...BOE_PRESETS[1].input })?.id).toBe("shortener");
    expect(matchPreset({ ...BOE_PRESETS[0].input, serverQps: 1000 })).toBeUndefined();
    expect(new Set(BOE_PRESETS.map((p) => p.id)).size).toBe(BOE_PRESETS.length);
  });
});
