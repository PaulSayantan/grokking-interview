/**
 * The reader preference store (spec §3) and the pre-paint script that turns it
 * into `<html>` attributes before first paint (spec §5, plan contract C1).
 *
 *   ip:reader:v1  { v: 1, font, size, lh, cpl, theme, accent, corners,
 *                   compact, ligatures, motion }
 *
 * Same conventions as `stores.ts`: the `ip:` namespace, a version in the key, a
 * JSON value, every accessor SSR-safe (a fallback without `window` /
 * `localStorage`) and none ever throws. Whatever is stored is coerced field by
 * field on read, so a corrupt or hand-edited value falls back to the defaults
 * instead of wedging the page.
 *
 * MIGRATION (once, on the first read that finds no `ip:reader:v1`): `ip:theme`
 * "light"|"dark" becomes `theme` (an explicit choice stays explicit; absent is
 * "system") and `ip:prefs:v1.textSize` s|m|l becomes `size`. Once the new key is
 * written, `ip:theme` is removed; `ip:prefs:v1` keeps `zen` and `routeCollapsed`
 * (its `textSize` is legacy and no longer written).
 *
 * EVERYTHING VISUAL IS CSS keyed off the attributes `htmlState()` derives. Two
 * paths set them and must agree exactly:
 *  - `buildPrePaintScript()` returns a self-contained ES5 string that BaseLayout
 *    inlines in <head>. It mirrors `coerceReader` / `migrateLegacy` /
 *    `resolveTheme` / `htmlState`, links a non-default pack's stylesheet + font
 *    preloads while the parser is still in <head> (so they block first paint),
 *    and re-applies after every ClientRouter swap (`astro:after-swap`; the swap
 *    replaces <html>'s attributes and drops the inline `--reader-cpl`).
 *    `reader.test.ts` evaluates it in `node:vm` and compares it with `htmlState`.
 *  - `writeReader()` (every later change) persists, then `applyToRoot()`.
 *
 * `data-zen` is NOT this store's: it stays `ip:prefs:v1.zen`, owned by tools.ts.
 */
// The ids only, never `reader-packs.ts`: this module is in every page's shared
// bundle, and the pack table's JSON is not needed here (reader.test.ts asserts it).
import { DEFAULT_PACK, isPackId, packStylesheetHref, type PackId } from "./reader-pack-ids";

export const READER_KEY = "ip:reader:v1";
/** The pre-reader theme key. Read once by the migration, then removed. */
export const LEGACY_THEME_KEY = "ip:theme";
/** stores.ts' PREFS_KEY; only its legacy `textSize` is read here. */
export const LEGACY_PREFS_KEY = "ip:prefs:v1";

export const CPL_MIN = 45;
export const CPL_MAX = 130;
export const CPL_DEFAULT = 77;

export const SIZES = ["s", "m", "l", "xl"] as const;
export const LEADINGS = ["tight", "normal", "loose"] as const;
export const THEME_PREFS = ["system", "dark", "light", "sepia", "midnight"] as const;
export const ACCENTS = ["orange", "blue", "green", "violet", "rose", "mono"] as const;
export const CORNERS = ["sharp", "soft", "round"] as const;
export const MOTIONS = ["auto", "reduced"] as const;
/** The sizes the old `ip:prefs:v1.textSize` could hold. */
const LEGACY_SIZES = ["s", "m", "l"] as const;

export type ReaderSize = (typeof SIZES)[number];
export type ReaderLeading = (typeof LEADINGS)[number];
export type ThemePref = (typeof THEME_PREFS)[number];
/** A resolved theme: "system" has already been decided. */
export type ReaderTheme = Exclude<ThemePref, "system">;
export type Scheme = "dark" | "light";
export type Accent = (typeof ACCENTS)[number];
export type Corners = (typeof CORNERS)[number];
export type Motion = (typeof MOTIONS)[number];

export interface ReaderPrefs {
  v: 1;
  /** A font pack id (reader-pack-ids.ts). */
  font: PackId;
  size: ReaderSize;
  lh: ReaderLeading;
  /** Reading width in characters per line, an integer in CPL_MIN..CPL_MAX. */
  cpl: number;
  theme: ThemePref;
  accent: Accent;
  corners: Corners;
  compact: boolean;
  ligatures: boolean;
  /** "auto" follows prefers-reduced-motion; "reduced" forces it. */
  motion: Motion;
}

export const READER_DEFAULTS: ReaderPrefs = Object.freeze({
  v: 1,
  font: DEFAULT_PACK,
  size: "m",
  lh: "normal",
  cpl: CPL_DEFAULT,
  theme: "system",
  accent: "orange",
  corners: "soft",
  compact: false,
  ligatures: false,
  motion: "auto",
}) as ReaderPrefs;

/** `meta[name=theme-color]` per resolved theme: each theme's page canvas (`--color-bg`). */
export const THEME_COLOR: Record<ReaderTheme, string> = Object.freeze({
  dark: "#08090a",
  light: "#f6f7f9",
  sepia: "#f4ecdc",
  midnight: "#000000",
});

export const READER_CHANGE_EVENT = "reader:change";

// --- coercion -------------------------------------------------------------------

function isObj(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

function oneOf<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return (list as readonly unknown[]).includes(v) ? (v as T) : fallback;
}

/**
 * Coerce anything into valid prefs. Each invalid or missing field falls back to
 * `fallback`'s value (the defaults unless given; `writeReader` passes the current
 * prefs, so a bad patch field is ignored rather than reset). `cpl` must be a
 * finite number; it is rounded and clamped to 45..130.
 */
export function coerceReader(raw: unknown, fallback: ReaderPrefs = READER_DEFAULTS): ReaderPrefs {
  const o = isObj(raw) ? raw : {};
  const b = fallback;
  const cpl =
    typeof o.cpl === "number" && Number.isFinite(o.cpl)
      ? Math.min(CPL_MAX, Math.max(CPL_MIN, Math.round(o.cpl)))
      : b.cpl;
  return {
    v: 1,
    font: isPackId(o.font) ? o.font : b.font,
    size: oneOf(o.size, SIZES, b.size),
    lh: oneOf(o.lh, LEADINGS, b.lh),
    cpl,
    theme: oneOf(o.theme, THEME_PREFS, b.theme),
    accent: oneOf(o.accent, ACCENTS, b.accent),
    corners: oneOf(o.corners, CORNERS, b.corners),
    compact: typeof o.compact === "boolean" ? o.compact : b.compact,
    ligatures: typeof o.ligatures === "boolean" ? o.ligatures : b.ligatures,
    motion: oneOf(o.motion, MOTIONS, b.motion),
  };
}

/**
 * The prefs the pre-reader keys imply, given a storage getter. Never throws:
 * a getter that throws or values that do not parse are simply ignored.
 */
export function migrateLegacy(get: (k: string) => string | null): ReaderPrefs {
  const safe = (k: string): string | null => {
    try {
      return get(k);
    } catch {
      return null;
    }
  };
  const theme = safe(LEGACY_THEME_KEY);
  let prefs: unknown = null;
  try {
    prefs = JSON.parse(safe(LEGACY_PREFS_KEY) || "null");
  } catch {
    prefs = null;
  }
  return coerceReader({
    ...READER_DEFAULTS,
    theme: theme === "light" || theme === "dark" ? theme : "system",
    size: isObj(prefs) ? oneOf(prefs.textSize, LEGACY_SIZES, "m") : "m",
  });
}

// --- storage (SSR-safe, never throws) ----------------------------------------------

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null; // a blocked-cookies SecurityError on the getter itself
  }
}

/**
 * The stored prefs, coerced. The first read that finds no `ip:reader:v1`
 * migrates: it writes the migrated prefs and, only if that write succeeded,
 * removes `ip:theme`. A present-but-corrupt value is the defaults (it does not
 * re-migrate: the user already has a reader store).
 */
export function readReader(): ReaderPrefs {
  const ls = storage();
  if (!ls) return coerceReader(null);
  let raw: string | null;
  try {
    raw = ls.getItem(READER_KEY);
  } catch {
    return coerceReader(null);
  }
  if (raw !== null) {
    try {
      return coerceReader(JSON.parse(raw));
    } catch {
      return coerceReader(null);
    }
  }
  const migrated = migrateLegacy((k) => ls.getItem(k));
  try {
    ls.setItem(READER_KEY, JSON.stringify(migrated));
    try {
      ls.removeItem(LEGACY_THEME_KEY);
    } catch {
      /* non-fatal: the new key wins from now on */
    }
  } catch {
    /* storage full / unavailable: keep ip:theme so the choice is not lost */
  }
  return migrated;
}

/** Whether the OS asks for a light scheme (false when unknown, as today). */
export function systemPrefersLight(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: light)").matches
      : false;
  } catch {
    return false;
  }
}

/**
 * Merge a partial into the stored prefs (invalid fields are ignored), persist,
 * apply to `<html>` and dispatch `reader:change` on `document` with the result
 * as `detail`. Returns the result. SSR-safe; never throws.
 */
export function writeReader(patch: Partial<Omit<ReaderPrefs, "v">>): ReaderPrefs {
  const current = readReader();
  const next = coerceReader({ ...current, ...patch }, current);
  const ls = storage();
  if (ls) {
    try {
      ls.setItem(READER_KEY, JSON.stringify(next));
    } catch {
      /* storage full / unavailable: the page still updates, the choice is not kept */
    }
  }
  if (typeof document !== "undefined" && document.documentElement) {
    try {
      applyToRoot(document.documentElement, next, systemPrefersLight());
    } catch {
      /* a partial DOM (tests, very old engines) never breaks the caller */
    }
    try {
      if (typeof CustomEvent === "function") {
        document.dispatchEvent(new CustomEvent(READER_CHANGE_EVENT, { detail: next }));
      }
    } catch {
      /* ignore */
    }
  }
  return next;
}

// --- derivation -------------------------------------------------------------------

export function resolveTheme(pref: ThemePref, prefersLight: boolean): ReaderTheme {
  if (pref === "system") return prefersLight ? "light" : "dark";
  return pref;
}

/** Sepia is a light scheme, midnight a dark one (accent sets and scheme-keyed CSS). */
export function schemeOf(theme: ReaderTheme): Scheme {
  return theme === "light" || theme === "sepia" ? "light" : "dark";
}

/** The C1 attributes, the `--reader-cpl` value and the theme colour for some prefs. */
export function htmlState(
  prefs: ReaderPrefs,
  prefersLight: boolean,
): { attrs: Record<string, string>; cpl: number; themeColor: string } {
  const p = coerceReader(prefs);
  const theme = resolveTheme(p.theme, prefersLight);
  return {
    attrs: {
      "data-theme": theme,
      "data-scheme": schemeOf(theme),
      "data-theme-pref": p.theme,
      "data-accent": p.accent,
      "data-font": p.font,
      "data-text-size": p.size,
      "data-lh": p.lh,
      "data-corners": p.corners,
      "data-density": p.compact ? "compact" : "comfortable",
      "data-ligatures": p.ligatures ? "on" : "off",
      "data-motion": p.motion,
    },
    cpl: p.cpl,
    themeColor: THEME_COLOR[theme],
  };
}

/**
 * Set the C1 attributes + `--reader-cpl` on `root`, sync the theme-color meta,
 * and link the pack's stylesheet if this document does not have it yet (a live
 * font switch). Only values that differ are written, so re-applying the same
 * state queues no mutation records (the study page's mermaid observer re-renders
 * on every `data-theme` / `data-scheme` mutation).
 */
export function applyToRoot(root: HTMLElement, prefs: ReaderPrefs, prefersLight: boolean): void {
  const s = htmlState(prefs, prefersLight);
  for (const [name, value] of Object.entries(s.attrs)) {
    if (root.getAttribute(name) !== value) root.setAttribute(name, value);
  }
  const cpl = String(s.cpl);
  if (root.style.getPropertyValue("--reader-cpl") !== cpl) root.style.setProperty("--reader-cpl", cpl);

  const doc = root.ownerDocument ?? (typeof document !== "undefined" ? document : null);
  if (!doc) return;
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (meta && meta.getAttribute("content") !== s.themeColor) meta.setAttribute("content", s.themeColor);

  const font = s.attrs["data-font"] as PackId;
  if (!doc.querySelector(`link[data-pack="${font}"]`)) {
    const link = doc.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute("href", packStylesheetHref(font));
    link.setAttribute("data-pack", font);
    doc.head.appendChild(link);
  }
}

// --- the pre-paint script -----------------------------------------------------------

export interface PrePaintPack {
  id: string;
  /** The pack stylesheet (`packStylesheetHref`). */
  href: string;
  /** woff2 URLs to preload when the pack is linked before first paint. */
  preload: string[];
}

/**
 * The inline <head> script (ES5, no dependencies): resolve the stored prefs (or
 * migrate the legacy keys, persisting the result exactly like `readReader`),
 * set the C1 attributes + `--reader-cpl` + the theme-color meta, and link the
 * chosen pack. While the document is still loading that link (plus its body /
 * heading font preloads) is parser-inserted, so it blocks first paint like the
 * default pack's static link; later it is appended. The only markup it can
 * insert is built from `opts` (build-time constants), selected by a pack id that
 * has already been checked against `opts.packs`, so no stored value ever reaches
 * the markup.
 *
 * It keeps its apply function on `window.__readerApply` and binds, once per
 * window (`window.__readerBound`):
 *  - `astro:before-swap`: stamp the attributes + `--reader-cpl` onto the
 *    incoming document's <html> (the swap copies them across in one step, so no
 *    observer ever sees an <html> without them), and copy every loaded
 *    `link[data-pack]` into its <head>, so the swap keeps the existing (loaded)
 *    element instead of dropping it and re-linking afterwards (a font flash);
 *  - `astro:after-swap`: re-apply (the theme-color meta, a pack link, and any
 *    attribute the swap still lost).
 */
export function buildPrePaintScript(opts: { packs: PrePaintPack[]; defaultPack: string }): string {
  const packs: Record<string, { href: string; preload: string[] }> = {};
  for (const p of opts.packs) packs[p.id] = { href: p.href, preload: [...p.preload] };
  const constants = {
    key: READER_KEY,
    legacyTheme: LEGACY_THEME_KEY,
    legacyPrefs: LEGACY_PREFS_KEY,
    defaults: { ...READER_DEFAULTS, font: opts.defaultPack },
    ids: opts.packs.map((p) => p.id),
    packs,
    sizes: SIZES,
    lhs: LEADINGS,
    themes: THEME_PREFS,
    accents: ACCENTS,
    corners: CORNERS,
    motions: MOTIONS,
    legacySizes: LEGACY_SIZES,
    cpl: [CPL_MIN, CPL_MAX],
    colors: THEME_COLOR,
  };
  // `<` escaped so no constant can ever close the <script> element.
  const json = JSON.stringify(constants).replace(/</g, "\\u003c");
  return [
    "(function () {",
    "  var C = " + json + ";",
    "  var w = window, d = document;",
    "  function has(a, v) { for (var i = 0; i < a.length; i++) if (a[i] === v) return true; return false; }",
    "  function one(v, a, f) { return has(a, v) ? v : f; }",
    "  function coerce(r) {",
    "    var D = C.defaults, o = r && typeof r === 'object' && !Array.isArray(r) ? r : {}, c = o.cpl;",
    "    return {",
    "      v: 1,",
    "      font: one(o.font, C.ids, D.font),",
    "      size: one(o.size, C.sizes, D.size),",
    "      lh: one(o.lh, C.lhs, D.lh),",
    "      cpl: typeof c === 'number' && isFinite(c) ? Math.min(C.cpl[1], Math.max(C.cpl[0], Math.round(c))) : D.cpl,",
    "      theme: one(o.theme, C.themes, D.theme),",
    "      accent: one(o.accent, C.accents, D.accent),",
    "      corners: one(o.corners, C.corners, D.corners),",
    "      compact: typeof o.compact === 'boolean' ? o.compact : D.compact,",
    "      ligatures: typeof o.ligatures === 'boolean' ? o.ligatures : D.ligatures,",
    "      motion: one(o.motion, C.motions, D.motion)",
    "    };",
    "  }",
    "  function store() { try { return w.localStorage || null; } catch (e) { return null; } }",
    "  function migrate(ls) {",
    "    var D = C.defaults, o = {}, k, t = null, p = null;",
    "    for (k in D) o[k] = D[k];",
    "    try { t = ls.getItem(C.legacyTheme); } catch (e) {}",
    "    try { p = JSON.parse(ls.getItem(C.legacyPrefs) || 'null'); } catch (e) {}",
    "    o.theme = t === 'light' || t === 'dark' ? t : 'system';",
    "    o.size = p && typeof p === 'object' && !Array.isArray(p) ? one(p.textSize, C.legacySizes, 'm') : 'm';",
    "    return coerce(o);",
    "  }",
    "  function read() {",
    "    var ls = store(), raw, p;",
    "    if (!ls) return coerce(null);",
    "    try { raw = ls.getItem(C.key); } catch (e) { return coerce(null); }",
    "    if (raw !== null && raw !== undefined) { try { return coerce(JSON.parse(raw)); } catch (e) { return coerce(null); } }",
    "    p = migrate(ls);",
    "    try { ls.setItem(C.key, JSON.stringify(p)); try { ls.removeItem(C.legacyTheme); } catch (e) {} } catch (e) {}",
    "    return p;",
    "  }",
    "  function light() {",
    "    try { return !!(w.matchMedia && w.matchMedia('(prefers-color-scheme: light)').matches); } catch (e) { return false; }",
    "  }",
    "  function link(id) {",
    "    var pk = has(C.ids, id) ? C.packs[id] : null, h, i, l;",
    "    if (!pk || d.querySelector('link[data-pack=\"' + id + '\"]')) return;",
    "    if (d.readyState === 'loading') {",
    "      h = '<link rel=\"stylesheet\" href=\"' + pk.href + '\" data-pack=\"' + id + '\">';",
    "      for (i = 0; i < pk.preload.length; i++) {",
    "        h += '<link rel=\"preload\" href=\"' + pk.preload[i] + '\" as=\"font\" type=\"font/woff2\" crossorigin=\"anonymous\">';",
    "      }",
    "      d.write(h);",
    "    } else {",
    "      l = d.createElement('link');",
    "      l.setAttribute('rel', 'stylesheet');",
    "      l.setAttribute('href', pk.href);",
    "      l.setAttribute('data-pack', id);",
    "      d.head.appendChild(l);",
    "    }",
    "  }",
    "  function stamp(root, p, t) {",
    "    var k, a = {",
    "      'data-theme': t,",
    "      'data-scheme': t === 'light' || t === 'sepia' ? 'light' : 'dark',",
    "      'data-theme-pref': p.theme,",
    "      'data-accent': p.accent,",
    "      'data-font': p.font,",
    "      'data-text-size': p.size,",
    "      'data-lh': p.lh,",
    "      'data-corners': p.corners,",
    "      'data-density': p.compact ? 'compact' : 'comfortable',",
    "      'data-ligatures': p.ligatures ? 'on' : 'off',",
    "      'data-motion': p.motion",
    "    };",
    "    for (k in a) if (root.getAttribute(k) !== a[k]) root.setAttribute(k, a[k]);",
    "    if (root.style) root.style.setProperty('--reader-cpl', String(p.cpl));",
    "  }",
    "  function theme(p) { return p.theme === 'system' ? (light() ? 'light' : 'dark') : p.theme; }",
    "  function apply() {",
    "    var p = read(), t = theme(p), m;",
    "    stamp(d.documentElement, p, t);",
    "    m = d.querySelector('meta[name=\"theme-color\"]');",
    "    if (m) m.setAttribute('content', C.colors[t]);",
    "    link(p.font);",
    "  }",
    "  function keep(e) {",
    "    var nd = e && e.newDocument, ls, i, href, p;",
    "    if (!nd || !nd.head) return;",
    "    if (nd.documentElement) { p = read(); stamp(nd.documentElement, p, theme(p)); }",
    "    ls = d.querySelectorAll('link[data-pack]');",
    "    for (i = 0; i < ls.length; i++) {",
    "      href = ls[i].getAttribute('href');",
    "      if (href && !nd.head.querySelector('link[rel=stylesheet][href=\"' + href + '\"]')) nd.head.appendChild(ls[i].cloneNode(false));",
    "    }",
    "  }",
    "  w.__readerApply = function () { try { apply(); } catch (e) {} };",
    "  w.__readerApply();",
    "  if (!w.__readerBound) {",
    "    w.__readerBound = true;",
    "    d.addEventListener('astro:after-swap', function () { if (w.__readerApply) w.__readerApply(); });",
    "    d.addEventListener('astro:before-swap', function (e) { try { keep(e); } catch (x) {} });",
    "  }",
    "})();",
  ].join("\n");
}
