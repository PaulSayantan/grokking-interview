/**
 * Backup and restore of every `ip:*` key (spec 2026-12-15 §3.5).
 *
 * All progress lives in one browser, so this file is the learner's only way to
 * move or keep it. The failures guarded here are the expensive ones: an export
 * that will not re-import, an import that writes a foreign key or a damaged
 * value, a "replace" that wipes progress and then fails halfway, or a restore
 * that touches the site's non-progress keys.
 */
import { describe, it, expect } from "vitest";
import {
  BACKUP_APP,
  BACKUP_VERSION,
  BACKUP_MAX_BYTES,
  collectBackup,
  validateBackup,
  parseBackup,
  applyBackup,
  backupFilename,
  type Backup,
} from "./backup";

// --- an in-memory Storage --------------------------------------------------------

class MemStorage implements Storage {
  protected map = new Map<string, string>();
  [name: string]: unknown;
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
  dump(): Record<string, string> {
    return Object.fromEntries([...this.map].sort(([a], [b]) => (a < b ? -1 : 1)));
  }
}

/** Throws QuotaExceededError on the Nth setItem (1-based), and only that one. */
class FullAfter extends MemStorage {
  private writes = 0;
  constructor(private failAt: number) {
    super();
  }
  setItem(k: string, v: string) {
    this.writes += 1;
    if (this.writes === this.failAt) throw new DOMException("full", "QuotaExceededError");
    super.setItem(k, v);
  }
}

function storageWith(entries: Record<string, string>, s: MemStorage = new MemStorage()): MemStorage {
  for (const [k, v] of Object.entries(entries)) s.setItem(k, v);
  return s;
}

const ANSWERS = JSON.stringify({ q1: { correct: true, domain: "alpha", topic_slug: "a1", ts: 1 } });
const SEED = {
  "ip:answers:v1": ANSWERS,
  "ip:streak:v1": JSON.stringify({ lastDay: "2026-12-14", current: 3, longest: 9 }),
  "ip:theme": "dark",
  "ip:practice:v1:/questions/alpha/a1.json": JSON.stringify({ attempts: 2, best: 8, bestPct: 80, lastPct: 70 }),
  "other-app": "keep me",
  theme: "light",
};
const NOW = new Date("2026-12-15T09:30:00.000Z");

function good(data: Record<string, string> = { "ip:answers:v1": ANSWERS }): Backup {
  return { app: BACKUP_APP, v: 1, exportedAt: NOW.toISOString(), data };
}

function expectError(r: ReturnType<typeof validateBackup>, match: RegExp) {
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toMatch(match);
}

// --- constants + filename ------------------------------------------------------------

describe("constants and filename", () => {
  it("pins the app id, version and size cap", () => {
    expect(BACKUP_APP).toBe("grokking-interview");
    expect(BACKUP_VERSION).toBe(1);
    expect(BACKUP_MAX_BYTES).toBe(5_000_000);
  });

  it("names the file by the LOCAL calendar day, zero-padded", () => {
    expect(backupFilename(new Date(2026, 0, 5, 23, 30))).toBe("grokking-interview-progress-2026-01-05.json");
    expect(backupFilename(new Date(2026, 11, 15, 0, 1))).toBe("grokking-interview-progress-2026-12-15.json");
  });

  it("defaults to today", () => {
    expect(backupFilename()).toMatch(/^grokking-interview-progress-\d{4}-\d{2}-\d{2}\.json$/);
  });
});

// --- collect ---------------------------------------------------------------------------

describe("collectBackup", () => {
  it("collects every ip: key, sorted, with raw string values", () => {
    const b = collectBackup(storageWith(SEED), NOW);
    expect(b).toEqual({
      app: "grokking-interview",
      v: 1,
      exportedAt: "2026-12-15T09:30:00.000Z",
      data: {
        "ip:answers:v1": SEED["ip:answers:v1"],
        "ip:practice:v1:/questions/alpha/a1.json": SEED["ip:practice:v1:/questions/alpha/a1.json"],
        "ip:streak:v1": SEED["ip:streak:v1"],
        "ip:theme": "dark",
      },
    });
    expect(Object.keys(b.data)).toEqual([...Object.keys(b.data)].sort());
  });

  it("leaves out non-ip keys", () => {
    const b = collectBackup(storageWith(SEED), NOW);
    expect(b.data).not.toHaveProperty("other-app");
    expect(b.data).not.toHaveProperty("theme");
  });

  it("leaves out an ip: key the importer would refuse, so an export always re-imports", () => {
    const b = collectBackup(storageWith({ "ip:answers:v1": ANSWERS, "ip:bad key": "x" }), NOW);
    expect(Object.keys(b.data)).toEqual(["ip:answers:v1"]);
    expect(validateBackup(JSON.parse(JSON.stringify(b))).ok).toBe(true);
  });

  it("is an empty backup for empty storage, and does not modify storage", () => {
    const s = storageWith({ theme: "light" });
    expect(collectBackup(s, NOW).data).toEqual({});
    expect(s.dump()).toEqual({ theme: "light" });
  });
});

// --- validate ------------------------------------------------------------------------------

describe("validateBackup", () => {
  it("accepts a well-formed backup and reports its key count", () => {
    const r = validateBackup(good({ "ip:answers:v1": ANSWERS, "ip:theme": "dark" }));
    expect(r).toEqual({ ok: true, backup: good({ "ip:answers:v1": ANSWERS, "ip:theme": "dark" }), keys: 2 });
  });

  it("returns a fresh copy without unknown top-level fields", () => {
    const input = { ...good(), extra: "ignored" } as Record<string, unknown>;
    const r = validateBackup(input);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup).not.toHaveProperty("extra");
    (input.data as Record<string, string>)["ip:answers:v1"] = "changed";
    expect(r.backup.data["ip:answers:v1"]).toBe(ANSWERS);
  });

  it("rejects anything that is not an object", () => {
    for (const bad of [null, undefined, 42, "text", true, [good()]]) {
      expectError(validateBackup(bad), /not a progress backup/i);
    }
  });

  it("rejects another app's file", () => {
    expectError(validateBackup({ ...good(), app: "someone-else" }), /not a Grokking Interview backup/i);
    const { app: _app, ...noApp } = good();
    expectError(validateBackup(noApp), /not a Grokking Interview backup/i);
  });

  it("rejects an unknown or newer version, including a stringly '1'", () => {
    expectError(validateBackup({ ...good(), v: 2 }), /newer version/i);
    expectError(validateBackup({ ...good(), v: "1" }), /version/i);
    expectError(validateBackup({ ...good(), v: 0 }), /version/i);
  });

  it("rejects a missing or unparseable export date", () => {
    expectError(validateBackup({ ...good(), exportedAt: "yesterday-ish" }), /export date/i);
    expectError(validateBackup({ ...good(), exportedAt: 1765790000000 }), /export date/i);
  });

  it("rejects missing, non-object or empty data", () => {
    expectError(validateBackup({ ...good(), data: undefined }), /no progress data/i);
    expectError(validateBackup({ ...good(), data: ["ip:a"] }), /no progress data/i);
    expectError(validateBackup({ ...good(), data: "ip:a" }), /no progress data/i);
    expectError(validateBackup(good({})), /contains no saved progress/i);
  });

  it("rejects keys outside the ip: pattern", () => {
    for (const k of ["theme", "ip:", "IP:answers", "ip:has space", "ip:<script>", "ip:a\nb", `ip:${"a".repeat(201)}`, "__proto__x"]) {
      expectError(validateBackup(good({ "ip:answers:v1": ANSWERS, [k]: "1" })), /key/i);
    }
  });

  it("accepts every key shape the app writes, up to 200 characters after ip:", () => {
    const keys = ["ip:answers:v1", "ip:practice:v1:/questions/system-design/caching_and-cdn.slim.json", `ip:${"a".repeat(200)}`];
    const r = validateBackup(good(Object.fromEntries(keys.map((k) => [k, "1"]))));
    expect(r.ok && r.keys).toBe(3);
  });

  it("rejects non-string values", () => {
    for (const v of [1, true, null, { a: 1 }, ["x"]]) {
      expectError(validateBackup({ ...good(), data: { "ip:answers:v1": v } }), /not text/i);
    }
  });

  it("accepts JSON values and plain strings, and rejects a value that starts like JSON but is damaged", () => {
    expect(validateBackup(good({ "ip:a": "dark", "ip:b": "1", "ip:c": '"quoted"', "ip:d": "[1,2]", "ip:e": "" })).ok).toBe(true);
    expectError(validateBackup(good({ "ip:answers:v1": '{"q1":{"correct":tru' })), /damaged/i);
    expectError(validateBackup(good({ "ip:list": "[1,2" })), /damaged/i);
  });

  it("caps the total at BACKUP_MAX_BYTES of UTF-8, keys included", () => {
    const key = "ip:big"; // 6 bytes
    expect(validateBackup(good({ [key]: "x".repeat(BACKUP_MAX_BYTES - key.length) })).ok).toBe(true);
    expectError(validateBackup(good({ [key]: "x".repeat(BACKUP_MAX_BYTES - key.length + 1) })), /larger than/i);
    // 2.5M characters, but 5,000,004 bytes once "é" is UTF-8 encoded
    expectError(validateBackup(good({ "ip:a": "é".repeat(2_500_000) })), /larger than/i);
  });

  it("never throws, even on a hostile object", () => {
    const hostile = {
      app: BACKUP_APP,
      v: 1,
      exportedAt: NOW.toISOString(),
      get data(): never {
        throw new Error("boom");
      },
    };
    expect(() => validateBackup(hostile)).not.toThrow();
    expect(validateBackup(hostile).ok).toBe(false);
  });
});

// --- parse ---------------------------------------------------------------------------------

describe("parseBackup", () => {
  it("parses then validates a file's text", () => {
    const r = parseBackup(JSON.stringify(good()));
    expect(r).toEqual({ ok: true, backup: good(), keys: 1 });
  });

  it("tolerates a leading byte-order mark", () => {
    expect(parseBackup("\uFEFF" + JSON.stringify(good())).ok).toBe(true);
  });

  it("rejects text that is not JSON, without throwing", () => {
    for (const t of ["", "not json", "{", "<html></html>"]) {
      expect(() => parseBackup(t)).not.toThrow();
      expectError(parseBackup(t), /not valid JSON|empty/i);
    }
  });

  it("passes validation errors through", () => {
    expectError(parseBackup(JSON.stringify({ ...good(), app: "x" })), /not a Grokking Interview backup/i);
    expectError(parseBackup("[]"), /not a progress backup/i);
  });

  it("refuses an absurdly large file before parsing it", () => {
    expectError(parseBackup(" ".repeat(3 * BACKUP_MAX_BYTES)), /too large/i);
  });

  it("rejects a non-string argument", () => {
    expectError(parseBackup(undefined as unknown as string), /not valid JSON|empty/i);
  });
});

// --- apply ------------------------------------------------------------------------------------

describe("applyBackup", () => {
  const incoming = good({ "ip:answers:v1": "{}", "ip:notes:v1": '{"v":1,"t":{}}' });

  it("replace: removes ip:* keys the backup lacks, writes all, reports net removals", () => {
    const s = storageWith(SEED);
    expect(applyBackup(incoming, s, "replace")).toEqual({ written: 2, removed: 3 });
    expect(s.dump()).toEqual({
      "ip:answers:v1": "{}",
      "ip:notes:v1": '{"v":1,"t":{}}',
      "other-app": "keep me",
      theme: "light",
    });
  });

  it("replace is the default mode", () => {
    const s = storageWith(SEED);
    applyBackup(incoming, s);
    expect(s.getItem("ip:streak:v1")).toBeNull();
  });

  it("merge: writes over existing keys and keeps the rest", () => {
    const s = storageWith(SEED);
    expect(applyBackup(incoming, s, "merge")).toEqual({ written: 2, removed: 0 });
    expect(s.dump()).toEqual({ ...SEED, "ip:answers:v1": "{}", "ip:notes:v1": '{"v":1,"t":{}}' });
  });

  it("never touches non-ip keys, even in an unvalidated backup", () => {
    const s = storageWith(SEED);
    const sneaky = good({ "ip:answers:v1": "{}", theme: "hacked", "other-app": "hacked" });
    expect(applyBackup(sneaky, s, "replace")).toEqual({ written: 1, removed: 3 });
    expect(s.getItem("theme")).toBe("light");
    expect(s.getItem("other-app")).toBe("keep me");
  });

  it("round trip: collect → file → parse → replace reproduces every ip: key", () => {
    const from = storageWith(SEED);
    const to = storageWith({ "ip:stale:v1": "old", theme: "dark-other" });
    const parsed = parseBackup(JSON.stringify(collectBackup(from, NOW)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.keys).toBe(4);
    applyBackup(parsed.backup, to, "replace");
    const ipOnly = (d: Record<string, string>) => Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith("ip:")));
    expect(ipOnly(to.dump())).toEqual(ipOnly(from.dump()));
    expect(to.getItem("theme")).toBe("dark-other");
  });

  it("a write failure rolls storage back to exactly what it was, then throws", () => {
    for (const mode of ["replace", "merge"] as const) {
      const s = storageWith(SEED);
      const before = s.dump();
      // SEED takes 6 writes to load; the 8th write is the backup's 2nd key.
      const full = storageWith(SEED, new FullAfter(8));
      expect(() => applyBackup(incoming, full, mode)).toThrow(/previous progress was put back/i);
      expect(full.dump()).toEqual(before);
    }
  });

  it("rejects an unknown mode before touching storage", () => {
    const s = storageWith(SEED);
    expect(() => applyBackup(incoming, s, "wipe" as "merge")).toThrow(/mode/i);
    expect(s.dump()).toEqual(storageWith(SEED).dump());
  });
});
