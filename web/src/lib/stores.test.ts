/**
 * Learner-tool stores (prefs, confidence, saved, notes, flashcards, timer).
 *
 * Like `reading.test.ts`, these guard failures that never throw: a corrupt value
 * that wedges a tool, a topic-keyed store that grows without bound, a note that
 * silently exceeds its cap, or a timer that reports a negative countdown.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MAX_TRACKED_TOPICS } from "./reading";
import {
  PREFS_KEY,
  CONFIDENCE_KEY,
  SAVED_KEY,
  NOTES_KEY,
  NOTES_MAX,
  FLASH_KEY,
  TIMER_KEY,
  readPrefs,
  writePrefs,
  readConfidence,
  setConfidence,
  readyCount,
  readSaved,
  toggleSaved,
  readNote,
  writeNote,
  listTopics,
  recordFlash,
  readFlash,
  readTimer,
  writeTimer,
  timerRemaining,
  type TimerState,
} from "./stores";

// --- a minimal localStorage for the node environment ----------------------

class MemStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  clear() {
    this.map.clear();
  }
}

let mem: MemStorage;

beforeEach(() => {
  mem = new MemStorage();
  // stores.ts guards on `window.localStorage`, so both must exist.
  (globalThis as unknown as { window: unknown }).window = { localStorage: mem };
  (globalThis as unknown as { localStorage: unknown }).localStorage = mem;
});

afterEach(() => {
  vi.useRealTimers();
});

function dropStorage() {
  delete (globalThis as unknown as Record<string, unknown>).window;
  delete (globalThis as unknown as Record<string, unknown>).localStorage;
}

const raw = (key: string) => JSON.parse(mem.getItem(key) ?? "null");

// --- keys ------------------------------------------------------------------

describe("keys", () => {
  it("are ip:-namespaced and versioned", () => {
    expect(PREFS_KEY).toBe("ip:prefs:v1");
    expect(CONFIDENCE_KEY).toBe("ip:confidence:v1");
    expect(SAVED_KEY).toBe("ip:saved:v1");
    expect(NOTES_KEY).toBe("ip:notes:v1");
    expect(FLASH_KEY).toBe("ip:flash:v1");
    expect(TIMER_KEY).toBe("ip:timer:v1");
    expect(NOTES_MAX).toBe(20_000);
  });
});

// --- prefs -----------------------------------------------------------------

describe("prefs", () => {
  const DEFAULTS = { v: 1, textSize: "m", zen: false, routeCollapsed: false };

  it("defaults when nothing is stored", () => {
    expect(readPrefs()).toEqual(DEFAULTS);
  });

  it("corrupt JSON falls back to the defaults", () => {
    mem.setItem(PREFS_KEY, "{not json");
    expect(readPrefs()).toEqual(DEFAULTS);
    mem.setItem(PREFS_KEY, '"a string"');
    expect(readPrefs()).toEqual(DEFAULTS);
  });

  it("repairs each hostile field independently", () => {
    mem.setItem(
      PREFS_KEY,
      JSON.stringify({ v: 9, textSize: "xl", zen: "yes", routeCollapsed: true }),
    );
    expect(readPrefs()).toEqual({ ...DEFAULTS, routeCollapsed: true });
  });

  it("writePrefs merges a partial, persists it and returns the result", () => {
    expect(writePrefs({ textSize: "l" })).toEqual({ ...DEFAULTS, textSize: "l" });
    expect(writePrefs({ zen: true })).toEqual({ ...DEFAULTS, textSize: "l", zen: true });
    expect(readPrefs()).toEqual({ ...DEFAULTS, textSize: "l", zen: true });
    expect(raw(PREFS_KEY)).toEqual({ ...DEFAULTS, textSize: "l", zen: true });
  });

  it("writePrefs ignores invalid values instead of resetting the field", () => {
    writePrefs({ textSize: "s" });
    const bad = { textSize: "xl", zen: 1 } as unknown as Parameters<typeof writePrefs>[0];
    expect(writePrefs(bad)).toEqual({ ...DEFAULTS, textSize: "s" });
  });
});

// --- confidence ------------------------------------------------------------

describe("confidence", () => {
  it("sets, reads and counts ready sections per topic", () => {
    setConfidence("d/a", "s1", "ready");
    setConfidence("d/a", "s2", "shaky");
    setConfidence("d/a", "s3", "ready");
    setConfidence("d/b", "s1", "review");
    expect(readConfidence("d/a")).toEqual({ s1: "ready", s2: "shaky", s3: "ready" });
    expect(readyCount("d/a")).toBe(2);
    expect(readConfidence("d/b")).toEqual({ s1: "review" });
    expect(readyCount("d/b")).toBe(0);
    expect(readyCount("d/none")).toBe(0);
  });

  it("overwrites a section's rating, and null clears it", () => {
    setConfidence("d/a", "s1", "review");
    setConfidence("d/a", "s1", "ready");
    expect(readConfidence("d/a")).toEqual({ s1: "ready" });
    setConfidence("d/a", "s1", null);
    expect(readConfidence("d/a")).toEqual({});
    // Clearing the last rating drops the topic record entirely.
    expect(raw(CONFIDENCE_KEY).t["d/a"]).toBeUndefined();
  });

  it("corrupt JSON and hostile values read as empty, never throw", () => {
    mem.setItem(CONFIDENCE_KEY, "{oops");
    expect(readConfidence("d/a")).toEqual({});
    expect(readyCount("d/a")).toBe(0);
    mem.setItem(
      CONFIDENCE_KEY,
      JSON.stringify({ v: 1, t: { "d/a": { ts: 1, d: { s1: "ready", s2: "great", s3: 7 } } } }),
    );
    expect(readConfidence("d/a")).toEqual({ s1: "ready" });
    // Writing after corruption recovers a valid store.
    mem.setItem(CONFIDENCE_KEY, "{oops");
    setConfidence("d/a", "s1", "shaky");
    expect(readConfidence("d/a")).toEqual({ s1: "shaky" });
  });
});

// --- saved -----------------------------------------------------------------

describe("saved", () => {
  it("toggleSaved returns the new state; twice leaves the section absent", () => {
    expect(toggleSaved("d/a", "s1")).toBe(true);
    expect(toggleSaved("d/a", "s2")).toBe(true);
    expect(readSaved("d/a")).toEqual(["s1", "s2"]);
    expect(toggleSaved("d/a", "s1")).toBe(false);
    expect(readSaved("d/a")).toEqual(["s2"]);
    expect(readSaved("d/a")).not.toContain("s1");
  });

  it("corrupt JSON reads as empty; duplicates and non-strings are dropped", () => {
    mem.setItem(SAVED_KEY, "[[[");
    expect(readSaved("d/a")).toEqual([]);
    mem.setItem(
      SAVED_KEY,
      JSON.stringify({ v: 1, t: { "d/a": { ts: 1, d: ["s1", "s1", 3, "s2"] } } }),
    );
    expect(readSaved("d/a")).toEqual(["s1", "s2"]);
  });
});

// --- notes -----------------------------------------------------------------

describe("notes", () => {
  it("round-trips a note per topic", () => {
    writeNote("d/a", "remember CAP");
    writeNote("d/b", "other");
    expect(readNote("d/a")).toBe("remember CAP");
    expect(readNote("d/b")).toBe("other");
    expect(readNote("d/none")).toBe("");
  });

  it("truncates to NOTES_MAX", () => {
    writeNote("d/a", "x".repeat(NOTES_MAX + 500));
    expect(readNote("d/a")).toHaveLength(NOTES_MAX);
  });

  it('"" deletes the note', () => {
    writeNote("d/a", "draft");
    writeNote("d/a", "");
    expect(readNote("d/a")).toBe("");
    expect(raw(NOTES_KEY).t["d/a"]).toBeUndefined();
  });

  it("corrupt JSON reads as empty", () => {
    mem.setItem(NOTES_KEY, "nope");
    expect(readNote("d/a")).toBe("");
    mem.setItem(NOTES_KEY, JSON.stringify({ v: 1, t: { "d/a": { ts: 1, d: 42 } } }));
    expect(readNote("d/a")).toBe("");
  });
});

// --- listing (the enumerator /progress uses) --------------------------------

describe("listTopics", () => {
  it("lists each store's topics, most recently touched first", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    setConfidence("d/a", "s1", "ready");
    toggleSaved("d/b", "s1");
    writeNote("d/c", "first");
    vi.setSystemTime(2_000);
    setConfidence("d/b", "s1", "shaky");
    writeNote("d/a", "second");
    vi.setSystemTime(3_000);
    setConfidence("d/a", "s2", "review"); // touching d/a again makes it the newest

    expect(listTopics("confidence")).toEqual([
      { key: "d/a", ts: 3_000 },
      { key: "d/b", ts: 2_000 },
    ]);
    expect(listTopics("saved")).toEqual([{ key: "d/b", ts: 1_000 }]);
    expect(listTopics("notes")).toEqual([
      { key: "d/a", ts: 2_000 },
      { key: "d/c", ts: 1_000 },
    ]);
  });

  it("lists only records that read back non-empty through the accessors", () => {
    mem.setItem(
      CONFIDENCE_KEY,
      JSON.stringify({ v: 1, t: { "d/ok": { ts: 5, d: { s1: "ready" } }, "d/bad": { ts: 9, d: { s1: "meh" } }, "d/x": 7 } }),
    );
    mem.setItem(
      SAVED_KEY,
      JSON.stringify({ v: 1, t: { "d/ok": { ts: 5, d: ["s1"] }, "d/empty": { ts: 9, d: [] } } }),
    );
    mem.setItem(
      NOTES_KEY,
      JSON.stringify({ v: 1, t: { "d/ok": { ts: "soon", d: "hi" }, "d/blank": { ts: 9, d: "" }, "d/num": { ts: 9, d: 42 } } }),
    );
    expect(listTopics("confidence")).toEqual([{ key: "d/ok", ts: 5 }]);
    expect(listTopics("saved")).toEqual([{ key: "d/ok", ts: 5 }]);
    // A corrupt `ts` reads as 0 (sorted last), the record itself is kept.
    expect(listTopics("notes")).toEqual([{ key: "d/ok", ts: 0 }]);
    for (const { key } of listTopics("confidence")) expect(Object.keys(readConfidence(key))).not.toHaveLength(0);
    for (const { key } of listTopics("saved")) expect(readSaved(key)).not.toHaveLength(0);
    for (const { key } of listTopics("notes")) expect(readNote(key)).not.toBe("");
  });

  it("an empty or corrupt store lists nothing", () => {
    expect(listTopics("confidence")).toEqual([]);
    mem.setItem(SAVED_KEY, "nope");
    expect(listTopics("saved")).toEqual([]);
    mem.setItem(NOTES_KEY, JSON.stringify({ v: 1, t: ["d/a"] }));
    expect(listTopics("notes")).toEqual([]);
  });

  it("writes nothing", () => {
    writeNote("d/a", "n");
    const before = mem.getItem(NOTES_KEY);
    listTopics("notes");
    listTopics("saved");
    expect(mem.getItem(NOTES_KEY)).toBe(before);
    expect(mem.getItem(SAVED_KEY)).toBeNull();
  });
});

// --- pruning (every topic-keyed store) -------------------------------------

describe("topic-keyed stores prune to MAX_TRACKED_TOPICS by ts", () => {
  type Op = (topic: string) => void;
  /** [name, key, first write, a second write that keeps the topic, presence check] */
  const cases: [string, string, Op, Op, (topic: string) => boolean][] = [
    [
      "confidence",
      CONFIDENCE_KEY,
      (t) => setConfidence(t, "s1", "ready"),
      (t) => setConfidence(t, "s2", "shaky"),
      (t) => readyCount(t) === 1,
    ],
    [
      "saved",
      SAVED_KEY,
      (t) => void toggleSaved(t, "s1"),
      (t) => void toggleSaved(t, "s2"),
      (t) => readSaved(t).includes("s1"),
    ],
    [
      "notes",
      NOTES_KEY,
      (t) => writeNote(t, "n"),
      (t) => writeNote(t, "n2"),
      (t) => readNote(t) !== "",
    ],
  ];

  it.each(cases)("%s: writing topic MAX+1 drops the least-recently-touched", (_n, key, write, touch, has) => {
    vi.useFakeTimers();
    for (let i = 0; i < MAX_TRACKED_TOPICS; i++) {
      vi.setSystemTime(1_000 + i);
      write(`d/t${i}`);
    }
    expect(Object.keys(raw(key).t)).toHaveLength(MAX_TRACKED_TOPICS);

    // Touch the oldest so it becomes the newest; t1 is now the oldest.
    vi.setSystemTime(5_000);
    touch("d/t0");
    vi.setSystemTime(6_000);
    write(`d/t${MAX_TRACKED_TOPICS}`);

    expect(Object.keys(raw(key).t)).toHaveLength(MAX_TRACKED_TOPICS);
    expect(has(`d/t${MAX_TRACKED_TOPICS}`)).toBe(true);
    expect(has("d/t0")).toBe(true);
    expect(has("d/t1")).toBe(false);
    expect(has("d/t2")).toBe(true);
  });
});

// --- flashcards ------------------------------------------------------------

describe("flash", () => {
  it("counts ok/again per question and stamps last", () => {
    recordFlash("q1", true, 100);
    recordFlash("q1", false, 200);
    recordFlash("q1", true, 300);
    recordFlash("q2", false, 400);
    expect(readFlash()).toEqual({
      q1: { ok: 2, again: 1, last: 300 },
      q2: { ok: 0, again: 1, last: 400 },
    });
  });

  it("defaults now to Date.now()", () => {
    vi.useFakeTimers();
    vi.setSystemTime(12_345);
    recordFlash("q1", true);
    expect(readFlash().q1.last).toBe(12_345);
  });

  it("corrupt JSON reads as empty; hostile entries are repaired", () => {
    mem.setItem(FLASH_KEY, "{bad");
    expect(readFlash()).toEqual({});
    mem.setItem(
      FLASH_KEY,
      JSON.stringify({ v: 1, q: { q1: { ok: "3", again: -2, last: 9 }, q2: "x" } }),
    );
    expect(readFlash()).toEqual({ q1: { ok: 0, again: 0, last: 9 } });
  });
});

// --- timer -----------------------------------------------------------------

describe("timer", () => {
  it("defaults to an idle 45-minute preset", () => {
    expect(readTimer()).toEqual({ v: 1, preset: 45 });
  });

  it("corrupt or hostile state falls back safely", () => {
    mem.setItem(TIMER_KEY, "nope");
    expect(readTimer()).toEqual({ v: 1, preset: 45 });
    mem.setItem(TIMER_KEY, JSON.stringify({ v: 1, preset: 60, endsAt: "soon" }));
    expect(readTimer()).toEqual({ v: 1, preset: 45 });
  });

  it("round-trips running and paused states", () => {
    writeTimer({ v: 1, preset: 25, endsAt: 99_000 });
    expect(readTimer()).toEqual({ v: 1, preset: 25, endsAt: 99_000 });
    writeTimer({ v: 1, preset: 45, pausedLeft: 1_234 });
    expect(readTimer()).toEqual({ v: 1, preset: 45, pausedLeft: 1_234 });
  });

  it("timerRemaining: running → endsAt - now, floored at 0", () => {
    const s: TimerState = { v: 1, preset: 45, endsAt: 10_000 };
    expect(timerRemaining(s, 4_000)).toBe(6_000);
    expect(timerRemaining(s, 10_000)).toBe(0);
    expect(timerRemaining(s, 50_000)).toBe(0);
  });

  it("timerRemaining: paused → pausedLeft", () => {
    expect(timerRemaining({ v: 1, preset: 45, pausedLeft: 90_000 }, 1e12)).toBe(90_000);
  });

  it("timerRemaining: idle → preset minutes", () => {
    expect(timerRemaining({ v: 1, preset: 45 }, 0)).toBe(45 * 60_000);
    expect(timerRemaining({ v: 1, preset: 25 }, 0)).toBe(25 * 60_000);
  });
});

// --- SSR / no storage ------------------------------------------------------

describe("no localStorage", () => {
  it("every accessor returns fallbacks and never throws", () => {
    dropStorage();
    expect(readPrefs()).toEqual({ v: 1, textSize: "m", zen: false, routeCollapsed: false });
    expect(writePrefs({ zen: true }).zen).toBe(true);
    expect(() => setConfidence("d/a", "s1", "ready")).not.toThrow();
    expect(readConfidence("d/a")).toEqual({});
    expect(readyCount("d/a")).toBe(0);
    // Nothing could be persisted, so the honest new state is "not saved".
    expect(toggleSaved("d/a", "s1")).toBe(false);
    expect(readSaved("d/a")).toEqual([]);
    expect(() => writeNote("d/a", "x")).not.toThrow();
    expect(readNote("d/a")).toBe("");
    for (const store of ["confidence", "saved", "notes"] as const) {
      expect(listTopics(store)).toEqual([]);
    }
    expect(() => recordFlash("q1", true)).not.toThrow();
    expect(readFlash()).toEqual({});
    expect(() => writeTimer({ v: 1, preset: 25 })).not.toThrow();
    expect(readTimer()).toEqual({ v: 1, preset: 45 });
  });
});

// --- isolation -------------------------------------------------------------

describe("self-report never reaches the retrieval signals", () => {
  it("stores.ts does not import progress.ts", () => {
    // Confidence ratings and flashcard self-grades are the learner's opinion, not
    // retrieval; they must never feed computeMastery / the SRS schedule / the streak.
    const src = readFileSync(fileURLToPath(new URL("./stores.ts", import.meta.url)), "utf8");
    expect(src).not.toMatch(/from ["']\.\/progress["']/);
    expect(src).not.toMatch(/from ["']@lib\/progress["']/);
  });
});
