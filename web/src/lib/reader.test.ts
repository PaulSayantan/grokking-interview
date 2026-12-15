/**
 * The reader preference store (`ip:reader:v1`, spec §3) and its pre-paint script
 * (spec §5, plan contract C1/C4).
 *
 * The failures these guard never throw: a corrupt or hand-edited value that
 * wedges the page in a broken state, a migration that runs twice (and so undoes
 * a later choice), or a pre-paint script that disagrees with the TypeScript it
 * mirrors, which shows up only as a theme/font flash on reload. The script is a
 * STRING (it is inlined into <head> before any bundle loads), so it is tested by
 * evaluating it in `node:vm` against fake `window` / `document` / storage objects
 * and comparing what it sets on <html> with what `htmlState()` derives.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_PACK, PACKS, packPreloadHrefs, packStylesheetHref } from "./reader-packs";
import {
  CPL_DEFAULT,
  CPL_MAX,
  CPL_MIN,
  READER_DEFAULTS,
  READER_KEY,
  THEME_COLOR,
  applyToRoot,
  buildPrePaintScript,
  coerceReader,
  htmlState,
  migrateLegacy,
  readReader,
  resolveTheme,
  schemeOf,
  writeReader,
  type ReaderPrefs,
} from "./reader";

// --- fakes for the node environment -----------------------------------------

class MemStorage {
  map = new Map<string, string>();
  constructor(init: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(init)) this.map.set(k, v);
  }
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

class FakeEl {
  attrs = new Map<string, string>();
  props = new Map<string, string>();
  ownerDocument: FakeDoc | null = null;
  style = {
    setProperty: (k: string, v: string) => void this.props.set(k, String(v)),
    getPropertyValue: (k: string) => this.props.get(k) ?? "",
  };
  constructor(public tagName = "div") {}
  setAttribute(k: string, v: string) {
    this.attrs.set(k, String(v));
  }
  getAttribute(k: string) {
    return this.attrs.has(k) ? this.attrs.get(k)! : null;
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  get rel() {
    return this.getAttribute("rel") ?? "";
  }
  set rel(v: string) {
    this.setAttribute("rel", v);
  }
  get href() {
    return this.getAttribute("href") ?? "";
  }
  set href(v: string) {
    this.setAttribute("href", v);
  }
  cloneNode() {
    const c = new FakeEl(this.tagName);
    for (const [k, v] of this.attrs) c.attrs.set(k, v);
    return c;
  }
}

/** Just enough selector support for what reader.ts and the pre-paint script ask. */
function match(el: FakeEl, sel: string): boolean {
  if (sel === 'meta[name="theme-color"]') return el.tagName === "meta" && el.getAttribute("name") === "theme-color";
  if (sel === "link[data-pack]") return el.tagName === "link" && el.getAttribute("data-pack") !== null;
  let m = sel.match(/^link\[data-pack="([^"]+)"\]$/);
  if (m) return el.tagName === "link" && el.getAttribute("data-pack") === m[1];
  m = sel.match(/^link\[rel=stylesheet\]\[href="([^"]+)"\]$/);
  if (m) return el.tagName === "link" && el.rel === "stylesheet" && el.getAttribute("href") === m[1];
  throw new Error(`fake DOM: unsupported selector ${sel}`);
}

class FakeHead {
  children: FakeEl[] = [];
  appendChild(el: FakeEl) {
    this.children.push(el);
    return el;
  }
  querySelector(sel: string) {
    return this.children.find((c) => match(c, sel)) ?? null;
  }
}

class FakeDoc {
  readyState = "loading";
  documentElement = new FakeEl("html");
  head = new FakeHead();
  written: string[] = [];
  listeners: Record<string, ((e: unknown) => void)[]> = {};
  events: { type: string; detail: unknown }[] = [];
  constructor() {
    this.documentElement.ownerDocument = this;
    const meta = new FakeEl("meta");
    meta.setAttribute("name", "theme-color");
    meta.setAttribute("content", "#08090a");
    this.head.appendChild(meta);
    // BaseLayout links the default pack statically, before the pre-paint script.
    const link = new FakeEl("link");
    link.rel = "stylesheet";
    link.href = packStylesheetHref(DEFAULT_PACK);
    link.setAttribute("data-pack", DEFAULT_PACK);
    this.head.appendChild(link);
  }
  /** The parser-inserted path the script takes while the document is loading. */
  write(s: string) {
    this.written.push(s);
  }
  createElement(tag: string) {
    return new FakeEl(tag);
  }
  querySelector(sel: string) {
    return this.head.querySelector(sel);
  }
  querySelectorAll(sel: string) {
    return this.head.children.filter((c) => match(c, sel));
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    (this.listeners[type] ??= []).push(fn);
  }
  dispatchEvent(e: { type: string; detail?: unknown }) {
    this.events.push({ type: e.type, detail: e.detail });
    return true;
  }
  fire(type: string, e: unknown = { type }) {
    for (const fn of this.listeners[type] ?? []) fn(e);
  }
}

function fakeWindow(storage: MemStorage, prefersLight: boolean) {
  return {
    localStorage: storage,
    matchMedia: (q: string) => ({ matches: q === "(prefers-color-scheme: light)" ? prefersLight : false }),
  } as Record<string, unknown>;
}

const g = globalThis as unknown as Record<string, unknown>;
let mem: MemStorage;
let doc: FakeDoc;

function installGlobals(prefersLight = false) {
  mem = new MemStorage();
  doc = new FakeDoc();
  g.window = fakeWindow(mem, prefersLight);
  g.localStorage = mem;
  g.document = doc;
}

function dropGlobals() {
  delete g.window;
  delete g.localStorage;
  delete g.document;
}

beforeEach(() => installGlobals());
afterEach(() => dropGlobals());

const stored = () => JSON.parse(mem.getItem(READER_KEY) ?? "null");

// --- constants -----------------------------------------------------------------

describe("constants", () => {
  it("the key, the width range and the defaults are the spec's", () => {
    expect(READER_KEY).toBe("ip:reader:v1");
    expect([CPL_MIN, CPL_MAX, CPL_DEFAULT]).toEqual([45, 130, 77]);
    expect(READER_DEFAULTS).toEqual({
      v: 1,
      font: "redhat",
      size: "m",
      lh: "normal",
      cpl: 77,
      theme: "system",
      accent: "orange",
      corners: "soft",
      compact: false,
      ligatures: false,
      motion: "auto",
    });
    expect(READER_DEFAULTS.font).toBe(DEFAULT_PACK);
  });

  it("theme-color is each theme's page canvas", () => {
    expect(THEME_COLOR).toEqual({ dark: "#08090a", light: "#f6f7f9", sepia: "#f4ecdc", midnight: "#000000" });
  });
});

// --- the shared client bundle -------------------------------------------------------

describe("bundle weight", () => {
  /** Every module specifier a source file imports or re-exports (comments ignored). */
  function specifiers(rel: string): string[] {
    const src = readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    return [...src.matchAll(/\b(?:import|export)\b[^;'"]*?\bfrom\s*["']([^"']+)["']|\bimport\s*\(?\s*["']([^"']+)["']/g)]
      .map((m) => m[1] ?? m[2]);
  }

  it("reader.ts imports only reader-pack-ids, never the pack table or its JSON", () => {
    // tools.ts (every page's shared bundle) imports reader.ts. The pack table
    // (~11 KB of JSON) is for the build and the server-rendered layout only.
    expect(specifiers("./reader.ts")).toEqual(["./reader-pack-ids"]);
  });

  it("reader-pack-ids.ts imports nothing", () => {
    expect(specifiers("./reader-pack-ids.ts")).toEqual([]);
  });
});

// --- coerceReader -----------------------------------------------------------------

describe("coerceReader", () => {
  it("anything that is not an object is the defaults", () => {
    for (const raw of [null, undefined, 0, "x", [], true]) {
      expect(coerceReader(raw)).toEqual(READER_DEFAULTS);
    }
  });

  it("every invalid field falls back to its own default", () => {
    expect(
      coerceReader({
        v: 9,
        font: "comic-sans",
        size: "xxl",
        lh: "double",
        cpl: "wide",
        theme: "solarized",
        accent: "teal",
        corners: "pointy",
        compact: "yes",
        ligatures: 1,
        motion: "none",
      }),
    ).toEqual(READER_DEFAULTS);
  });

  it("valid fields survive, and the result is always v: 1", () => {
    const p = {
      v: 7,
      font: "lexend",
      size: "xl",
      lh: "loose",
      cpl: 110,
      theme: "sepia",
      accent: "violet",
      corners: "round",
      compact: true,
      ligatures: true,
      motion: "reduced",
    };
    expect(coerceReader(p)).toEqual({ ...p, v: 1 });
  });

  it("cpl is clamped to 45..130 and rounded to an integer", () => {
    expect(coerceReader({ cpl: 200 }).cpl).toBe(130);
    expect(coerceReader({ cpl: 10 }).cpl).toBe(45);
    expect(coerceReader({ cpl: 77.6 }).cpl).toBe(78);
    expect(coerceReader({ cpl: "x" }).cpl).toBe(77);
    expect(coerceReader({ cpl: Number.NaN }).cpl).toBe(77);
    expect(coerceReader({ cpl: Number.POSITIVE_INFINITY }).cpl).toBe(77);
  });

  it("an unknown font is the default pack; every real pack id is kept", () => {
    expect(coerceReader({ font: "nope" }).font).toBe("redhat");
    for (const p of PACKS) expect(coerceReader({ font: p.id }).font).toBe(p.id);
  });

  it("never returns the shared defaults object", () => {
    const a = coerceReader(null);
    a.size = "xl";
    expect(READER_DEFAULTS.size).toBe("m");
  });
});

// --- migrateLegacy ----------------------------------------------------------------

describe("migrateLegacy", () => {
  const from = (map: Record<string, string>) => (k: string) => (k in map ? map[k] : null);

  it("an explicit ip:theme stays explicit; absent is system", () => {
    expect(migrateLegacy(from({ "ip:theme": "light" })).theme).toBe("light");
    expect(migrateLegacy(from({ "ip:theme": "dark" })).theme).toBe("dark");
    expect(migrateLegacy(from({})).theme).toBe("system");
    expect(migrateLegacy(from({ "ip:theme": "sepia" })).theme).toBe("system");
  });

  it("ip:prefs:v1.textSize s|m|l becomes size", () => {
    expect(migrateLegacy(from({ "ip:prefs:v1": JSON.stringify({ v: 1, textSize: "l" }) })).size).toBe("l");
    expect(migrateLegacy(from({ "ip:prefs:v1": JSON.stringify({ textSize: "s" }) })).size).toBe("s");
    expect(migrateLegacy(from({ "ip:prefs:v1": JSON.stringify({ textSize: "xl" }) })).size).toBe("m");
  });

  it("garbage is the defaults, and a throwing getter never escapes", () => {
    expect(migrateLegacy(from({ "ip:theme": "{", "ip:prefs:v1": "{not json" }))).toEqual(READER_DEFAULTS);
    expect(migrateLegacy(from({ "ip:prefs:v1": "[1,2]" }))).toEqual(READER_DEFAULTS);
    expect(
      migrateLegacy(() => {
        throw new Error("SecurityError");
      }),
    ).toEqual(READER_DEFAULTS);
  });

  it("everything else is the defaults", () => {
    expect(
      migrateLegacy(from({ "ip:theme": "light", "ip:prefs:v1": JSON.stringify({ textSize: "l", zen: true }) })),
    ).toEqual({ ...READER_DEFAULTS, theme: "light", size: "l" });
  });
});

// --- readReader / writeReader -------------------------------------------------------

describe("readReader", () => {
  it("the first read migrates once: writes ip:reader:v1 and removes ip:theme", () => {
    mem.setItem("ip:theme", "light");
    mem.setItem("ip:prefs:v1", JSON.stringify({ v: 1, textSize: "l", zen: true, routeCollapsed: false }));
    const first = readReader();
    expect(first).toEqual({ ...READER_DEFAULTS, theme: "light", size: "l" });
    expect(stored()).toEqual(first);
    expect(mem.getItem("ip:theme")).toBeNull();
    // ip:prefs:v1 keeps zen/routeCollapsed (and its now-legacy textSize).
    expect(JSON.parse(mem.getItem("ip:prefs:v1")!).zen).toBe(true);

    // A later legacy write (an old tab) must not re-migrate over the new store.
    mem.setItem("ip:theme", "dark");
    mem.setItem("ip:prefs:v1", JSON.stringify({ textSize: "s" }));
    expect(readReader()).toEqual(first);
    expect(mem.getItem("ip:theme")).toBe("dark");
  });

  it("empty storage migrates to the defaults (system theme)", () => {
    expect(readReader()).toEqual(READER_DEFAULTS);
    expect(stored()).toEqual(READER_DEFAULTS);
  });

  it("coerces what is stored, and corrupt JSON is the defaults (no re-migration)", () => {
    mem.setItem(READER_KEY, JSON.stringify({ v: 1, font: "geist", cpl: 999, accent: "teal" }));
    expect(readReader()).toEqual({ ...READER_DEFAULTS, font: "geist", cpl: 130 });
    mem.setItem(READER_KEY, "{corrupt");
    mem.setItem("ip:theme", "light");
    expect(readReader()).toEqual(READER_DEFAULTS);
    expect(mem.getItem("ip:theme")).toBe("light");
  });

  it("keeps ip:theme when the new store could not be written", () => {
    mem.setItem("ip:theme", "light");
    mem.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(readReader().theme).toBe("light");
    expect(mem.getItem("ip:theme")).toBe("light");
  });

  it("is SSR-safe: no window / storage → defaults, never throws", () => {
    dropGlobals();
    expect(readReader()).toEqual(READER_DEFAULTS);
  });

  it("a storage getter that throws (blocked cookies) is the defaults", () => {
    g.window = {
      get localStorage(): never {
        throw new Error("SecurityError");
      },
    };
    expect(readReader()).toEqual(READER_DEFAULTS);
  });
});

describe("writeReader", () => {
  it("merges, coerces, persists, applies to <html> and dispatches reader:change", () => {
    const next = writeReader({ font: "lexend", cpl: 300, theme: "sepia" });
    expect(next).toEqual({ ...READER_DEFAULTS, font: "lexend", cpl: 130, theme: "sepia" });
    expect(stored()).toEqual(next);
    const html = doc.documentElement;
    expect(html.getAttribute("data-theme")).toBe("sepia");
    expect(html.getAttribute("data-scheme")).toBe("light");
    expect(html.getAttribute("data-font")).toBe("lexend");
    expect(html.style.getPropertyValue("--reader-cpl")).toBe("130");
    expect(doc.events).toEqual([{ type: "reader:change", detail: next }]);

    // A second write merges onto the first.
    const again = writeReader({ size: "xl" });
    expect(again).toEqual({ ...next, size: "xl" });
    expect(html.getAttribute("data-text-size")).toBe("xl");
  });

  it("an invalid patch field is ignored, not stored", () => {
    writeReader({ accent: "blue" });
    const bad = { accent: "teal", compact: "yes" } as unknown as Parameters<typeof writeReader>[0];
    expect(writeReader(bad)).toEqual({ ...READER_DEFAULTS, accent: "blue" });
    expect(stored()).toEqual({ ...READER_DEFAULTS, accent: "blue" });
  });

  it("is SSR-safe and never throws without a DOM or storage", () => {
    dropGlobals();
    expect(writeReader({ size: "l" })).toEqual({ ...READER_DEFAULTS, size: "l" });
  });
});

// --- theme resolution and attribute derivation ---------------------------------------

describe("resolveTheme / schemeOf", () => {
  it("system follows the OS, dark when it does not say light", () => {
    expect(resolveTheme("system", true)).toBe("light");
    expect(resolveTheme("system", false)).toBe("dark");
  });

  it("an explicit theme passes through", () => {
    for (const t of ["dark", "light", "sepia", "midnight"] as const) {
      expect(resolveTheme(t, true)).toBe(t);
      expect(resolveTheme(t, false)).toBe(t);
    }
  });

  it("sepia reads as light, midnight as dark", () => {
    expect(schemeOf("dark")).toBe("dark");
    expect(schemeOf("midnight")).toBe("dark");
    expect(schemeOf("light")).toBe("light");
    expect(schemeOf("sepia")).toBe("light");
  });
});

const C1_ATTRS = [
  "data-theme",
  "data-scheme",
  "data-theme-pref",
  "data-accent",
  "data-font",
  "data-text-size",
  "data-lh",
  "data-corners",
  "data-density",
  "data-ligatures",
  "data-motion",
];

describe("htmlState", () => {
  it("derives every C1 attribute, the cpl and the theme colour", () => {
    expect(htmlState(READER_DEFAULTS, false)).toEqual({
      attrs: {
        "data-theme": "dark",
        "data-scheme": "dark",
        "data-theme-pref": "system",
        "data-accent": "orange",
        "data-font": "redhat",
        "data-text-size": "m",
        "data-lh": "normal",
        "data-corners": "soft",
        "data-density": "comfortable",
        "data-ligatures": "off",
        "data-motion": "auto",
      },
      cpl: 77,
      themeColor: "#08090a",
    });
  });

  it("maps the booleans and resolves the theme", () => {
    const p: ReaderPrefs = {
      ...READER_DEFAULTS,
      theme: "midnight",
      compact: true,
      ligatures: true,
      motion: "reduced",
      cpl: 110,
    };
    const s = htmlState(p, true);
    expect(Object.keys(s.attrs).sort()).toEqual([...C1_ATTRS].sort());
    expect(s.attrs["data-theme"]).toBe("midnight");
    expect(s.attrs["data-scheme"]).toBe("dark");
    expect(s.attrs["data-theme-pref"]).toBe("midnight");
    expect(s.attrs["data-density"]).toBe("compact");
    expect(s.attrs["data-ligatures"]).toBe("on");
    expect(s.attrs["data-motion"]).toBe("reduced");
    expect(s.cpl).toBe(110);
    expect(s.themeColor).toBe("#000000");
    expect(htmlState({ ...READER_DEFAULTS }, true).themeColor).toBe("#f6f7f9");
    expect(htmlState({ ...READER_DEFAULTS, theme: "sepia" }, false).themeColor).toBe("#f4ecdc");
  });
});

describe("applyToRoot", () => {
  it("sets C1, --reader-cpl and the theme-color meta", () => {
    const p: ReaderPrefs = { ...READER_DEFAULTS, theme: "sepia", cpl: 95 };
    applyToRoot(doc.documentElement as unknown as HTMLElement, p, false);
    const s = htmlState(p, false);
    for (const [k, v] of Object.entries(s.attrs)) expect(doc.documentElement.getAttribute(k)).toBe(v);
    expect(doc.documentElement.style.getPropertyValue("--reader-cpl")).toBe("95");
    expect(doc.querySelector('meta[name="theme-color"]')!.getAttribute("content")).toBe("#f4ecdc");
  });

  it("links a non-default pack's stylesheet once, and never re-links the default", () => {
    const root = doc.documentElement as unknown as HTMLElement;
    const before = doc.head.children.length;
    applyToRoot(root, READER_DEFAULTS, false);
    expect(doc.head.children.length).toBe(before);
    applyToRoot(root, { ...READER_DEFAULTS, font: "geist" }, false);
    applyToRoot(root, { ...READER_DEFAULTS, font: "geist" }, false);
    const links = doc.querySelectorAll("link[data-pack]").filter((l) => l.getAttribute("data-pack") === "geist");
    expect(links).toHaveLength(1);
    expect(links[0].rel).toBe("stylesheet");
    expect(links[0].getAttribute("href")).toBe("/fonts/geist.css");
  });

  it("re-applying the same state touches nothing (no MutationObserver churn)", () => {
    const root = doc.documentElement;
    applyToRoot(root as unknown as HTMLElement, READER_DEFAULTS, false);
    let writes = 0;
    const set = root.setAttribute.bind(root);
    root.setAttribute = (k: string, v: string) => {
      writes++;
      set(k, v);
    };
    applyToRoot(root as unknown as HTMLElement, READER_DEFAULTS, false);
    expect(writes).toBe(0);
  });
});

// --- the pre-paint script -------------------------------------------------------------

const PRE_PAINT_OPTS = {
  packs: PACKS.map((p) => ({ id: p.id, href: packStylesheetHref(p.id), preload: packPreloadHrefs(p.id) })),
  defaultPack: DEFAULT_PACK,
};
const PRE_PAINT = buildPrePaintScript(PRE_PAINT_OPTS);

interface Env {
  win: Record<string, unknown>;
  doc: FakeDoc;
  ls: MemStorage;
  ctx: vm.Context;
}

function env(init: Record<string, string> = {}, prefersLight = false): Env {
  const ls = new MemStorage(init);
  const d = new FakeDoc();
  const win = fakeWindow(ls, prefersLight);
  const ctx = vm.createContext({ window: win, document: d });
  return { win, doc: d, ls, ctx };
}

function run(e: Env) {
  vm.runInContext(PRE_PAINT, e.ctx);
}

/** What the TypeScript side says <html> should look like for a stored raw value. */
function expected(rawStored: unknown, prefersLight = false) {
  return htmlState(coerceReader(rawStored), prefersLight);
}

function expectRoot(e: Env, s: ReturnType<typeof htmlState>) {
  for (const [k, v] of Object.entries(s.attrs)) {
    expect(e.doc.documentElement.getAttribute(k), k).toBe(v);
  }
  expect(e.doc.documentElement.style.getPropertyValue("--reader-cpl")).toBe(String(s.cpl));
  expect(e.doc.querySelector('meta[name="theme-color"]')!.getAttribute("content")).toBe(s.themeColor);
}

describe("buildPrePaintScript", () => {
  it("is a self-contained ES5 IIFE that is safe to inline in <head>", () => {
    expect(PRE_PAINT.trim().startsWith("(function")).toBe(true);
    expect(PRE_PAINT).not.toMatch(/=>|`|\blet\s|\bconst\s|\bclass\s/);
    expect(PRE_PAINT).not.toMatch(/<\/script|<!--/i);
    expect(() => new vm.Script(PRE_PAINT)).not.toThrow();
    // Deterministic, so the CSP hash generated from dist/ is stable.
    expect(buildPrePaintScript(PRE_PAINT_OPTS)).toBe(PRE_PAINT);
  });

  it("still works with its newlines collapsed (no ASI or line-comment reliance)", () => {
    const flat = PRE_PAINT.replace(/\n\s*/g, " ");
    const raw = { font: "atkinson", theme: "midnight", cpl: 120, ligatures: true };
    const e = env({ [READER_KEY]: JSON.stringify(raw) });
    vm.runInContext(flat, e.ctx);
    expectRoot(e, expected(raw));
    expect(e.doc.written.join("")).toContain('href="/fonts/atkinson.css"');
  });

  it("(a) empty storage: the htmlState of the defaults, and nothing written", () => {
    const e = env();
    run(e);
    expectRoot(e, expected(null));
    expect(e.doc.written).toEqual([]);
  });

  it("(a') empty storage follows a light OS", () => {
    const e = env({}, true);
    run(e);
    expectRoot(e, expected(null, true));
    expect(e.doc.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("(b) stored lexend + sepia + xl + cpl 110", () => {
    const raw = { v: 1, font: "lexend", theme: "sepia", size: "xl", cpl: 110 };
    const e = env({ [READER_KEY]: JSON.stringify(raw) });
    run(e);
    expectRoot(e, expected(raw));
    expect(e.doc.documentElement.getAttribute("data-scheme")).toBe("light");
  });

  it("(c) corrupt JSON: the defaults", () => {
    const e = env({ [READER_KEY]: "{oops", "ip:theme": "light" });
    run(e);
    expectRoot(e, expected(null));
  });

  it("mirrors coerceReader field by field", () => {
    const cases: unknown[] = [
      { cpl: 200 },
      { cpl: 10 },
      { cpl: 77.6 },
      { cpl: "x" },
      { font: "nope", accent: "teal", corners: "pointy" },
      { theme: "midnight", accent: "mono", corners: "sharp", lh: "tight" },
      { compact: "yes", ligatures: 1, motion: "none", size: "xxl" },
      { compact: true, ligatures: true, motion: "reduced", lh: "loose", corners: "round" },
      [1, 2, 3],
      "a string",
      42,
    ];
    for (const raw of cases) {
      for (const light of [false, true]) {
        const e = env({ [READER_KEY]: JSON.stringify(raw) }, light);
        run(e);
        expectRoot(e, expected(raw, light));
      }
    }
  });

  it("migrates the legacy keys exactly like readReader, once", () => {
    const legacy = { "ip:theme": "light", "ip:prefs:v1": JSON.stringify({ v: 1, textSize: "l", zen: true }) };
    const e = env(legacy);
    run(e);
    const want = migrateLegacy((k) => (k in legacy ? legacy[k as keyof typeof legacy] : null));
    expectRoot(e, htmlState(want, false));
    expect(JSON.parse(e.ls.getItem(READER_KEY)!)).toEqual(want);
    expect(e.ls.getItem("ip:theme")).toBeNull();
  });

  it("writes the stylesheet + font preloads for a non-default pack while loading", () => {
    const e = env({ [READER_KEY]: JSON.stringify({ font: "lexend" }) });
    run(e);
    const html = e.doc.written.join("");
    const links = html.match(/<link\b[^>]*>/g) ?? [];
    const sheet = links.filter((l) => /rel="stylesheet"/.test(l));
    expect(sheet).toHaveLength(1);
    expect(sheet[0]).toContain('href="/fonts/lexend.css"');
    expect(sheet[0]).toContain('data-pack="lexend"');
    const preloads = links.filter((l) => /rel="preload"/.test(l));
    const hrefs = packPreloadHrefs("lexend");
    expect(hrefs.length).toBeGreaterThan(0);
    expect(preloads).toHaveLength(hrefs.length);
    for (const href of hrefs) {
      const tag = preloads.find((l) => l.includes(`href="${href}"`));
      expect(tag, href).toBeDefined();
      expect(tag).toMatch(/as="font"/);
      expect(tag).toMatch(/type="font\/woff2"/);
      expect(tag).toMatch(/crossorigin/);
    }
    // Nothing appended: the parser-inserted write is the render-blocking path.
    expect(e.doc.head.children.filter((c) => c.getAttribute("data-pack") === "lexend")).toHaveLength(0);
  });

  it("writes nothing for the default pack", () => {
    const e = env({ [READER_KEY]: JSON.stringify({ font: "redhat", theme: "light" }) });
    run(e);
    expect(e.doc.written).toEqual([]);
  });

  it("appends (never writes markup) once the document has loaded", () => {
    const e = env({ [READER_KEY]: JSON.stringify({ font: "plex" }) });
    e.doc.readyState = "complete";
    run(e);
    expect(e.doc.written).toEqual([]);
    const plex = e.doc.head.children.filter((c) => c.getAttribute("data-pack") === "plex");
    expect(plex).toHaveLength(1);
    expect(plex[0].getAttribute("href")).toBe("/fonts/plex.css");
  });

  it("registers exactly one astro:after-swap listener, even if run twice", () => {
    const e = env();
    run(e);
    run(e);
    expect(e.doc.listeners["astro:after-swap"]).toHaveLength(1);
    expect(e.doc.listeners["astro:before-swap"]).toHaveLength(1);
    expect(typeof e.win.__readerApply).toBe("function");
    expect(e.win.__readerBound).toBe(true);
  });

  it("re-applies after a ClientRouter swap wiped <html>'s attributes", () => {
    const e = env({ [READER_KEY]: JSON.stringify({ font: "geist", theme: "midnight", cpl: 60 }) });
    run(e);
    // swapRootAttributes() drops every attribute (style included) from <html>,
    // and the new <head> carries only the default pack's link.
    e.doc.documentElement.attrs.clear();
    e.doc.documentElement.props.clear();
    e.doc.head.children = e.doc.head.children.filter((c) => c.getAttribute("data-pack") !== "geist");
    e.doc.readyState = "complete";
    e.ls.setItem(READER_KEY, JSON.stringify({ font: "geist", theme: "light", cpl: 60 }));
    e.doc.fire("astro:after-swap");
    expectRoot(e, expected({ font: "geist", theme: "light", cpl: 60 }));
    expect(e.doc.head.children.filter((c) => c.getAttribute("data-pack") === "geist")).toHaveLength(1);
    expect(e.doc.written).toHaveLength(1); // only the first, loading-time write
  });

  it("carries loaded pack stylesheets into the incoming document before the swap", () => {
    const e = env({ [READER_KEY]: JSON.stringify({ font: "fraunces" }) });
    e.doc.readyState = "complete";
    run(e);
    const incoming = new FakeDoc(); // has only the default pack's link
    e.doc.fire("astro:before-swap", { type: "astro:before-swap", newDocument: incoming });
    const carried = incoming.head.children.filter((c) => c.getAttribute("data-pack") === "fraunces");
    expect(carried).toHaveLength(1);
    expect(carried[0].rel).toBe("stylesheet");
    expect(carried[0].getAttribute("href")).toBe("/fonts/fraunces.css");
    // The default pack's link is already in the incoming head: not duplicated.
    expect(incoming.head.children.filter((c) => c.getAttribute("data-pack") === DEFAULT_PACK)).toHaveLength(1);
  });

  it("stamps the attributes onto the incoming <html>, so the swap copies them across", () => {
    const raw = { theme: "sepia", size: "l", cpl: 95, compact: true };
    const e = env({ [READER_KEY]: JSON.stringify(raw) });
    run(e);
    const incoming = new FakeDoc();
    e.doc.fire("astro:before-swap", { type: "astro:before-swap", newDocument: incoming });
    const s = expected(raw);
    for (const [k, v] of Object.entries(s.attrs)) expect(incoming.documentElement.getAttribute(k), k).toBe(v);
    expect(incoming.documentElement.style.getPropertyValue("--reader-cpl")).toBe("95");
  });

  it("never throws: no storage, no matchMedia, a throwing localStorage getter", () => {
    const d = new FakeDoc();
    const ctx = vm.createContext({
      window: {
        get localStorage(): never {
          throw new Error("SecurityError");
        },
      },
      document: d,
    });
    expect(() => vm.runInContext(PRE_PAINT, ctx)).not.toThrow();
    for (const [k, v] of Object.entries(expected(null).attrs)) {
      expect(d.documentElement.getAttribute(k), k).toBe(v);
    }
  });
});
