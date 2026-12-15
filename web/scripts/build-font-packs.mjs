#!/usr/bin/env node
/**
 * build-font-packs.mjs — prebuild step (runs after sync-content in `dev`, `build`
 * and `check`; on its own via `npm run fonts`).
 *
 * Self-hosts the reader font packs. CSP is `font-src 'self' data:`, so no font
 * may come from a CDN. For every pack in `src/data/reader-packs.json` it:
 *
 *   1. copies the woff2 files of the pack's role families (ui / body / head /
 *      mono, as listed in `src/data/font-faces.json`) from
 *      `node_modules/<package>/files/` into `public/fonts/`, and
 *   2. writes `public/fonts/<packId>.css`: one `@font-face` per face, plus one
 *      `html[data-font="<packId>"]` block defining the contract-C2 variables
 *      (`--font-ui/-body/-head/-mono` stacks and the `--pack-*` tuning).
 *
 * The default pack (the first in the table, Red Hat) also matches
 * `html:not([data-font])`, so its faces still apply when the pre-paint script
 * never ran (JavaScript off).
 *
 * Every face is checked against the package's own CSS: the woff2 must be
 * declared there with the same weight range, and its `unicode-range` is copied
 * from that declaration (latin subset only). A mismatch fails the build rather
 * than shipping a face the browser would render with the wrong weights.
 *
 * Output is generated (gitignored) and deterministic: re-running rewrites
 * identical files, and unchanged files are not touched. Nothing is ever deleted
 * (`public/fonts/` also holds hand-made, committed assets).
 *
 * Font stacks follow the same fallback rules as `fontStack()` in
 * `src/lib/reader-packs.ts`; `src/lib/font-build.test.ts` asserts they agree.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PACKS_JSON = join(WEB, "src/data/reader-packs.json");
const FACES_JSON = join(WEB, "src/data/font-faces.json");
const URL_BASE = "/fonts/";

/* Mirrors src/lib/reader-packs.ts. */
const SANS_FALLBACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF_FALLBACK = 'ui-serif, Georgia, "Times New Roman", serif';
const MONO_FALLBACK = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
const SERIF_FAMILIES = new Set(["Source Serif 4", "Literata", "Newsreader", "Fraunces"]);

/** @type {readonly ["ui", "body", "head", "mono"]} */
const ROLES = ["ui", "body", "head", "mono"];

/** @param {string} path */
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

/** @param {string} s */
const squash = (s) => s.replace(/\s+/g, " ").trim();

/**
 * Every `@font-face` in a fontsource package's CSS that points at a local woff2,
 * keyed by file name. The first declaration carrying a `unicode-range` wins
 * (single-subset CSS such as `latin-400.css` omits it; `400.css` has it).
 *
 * @param {string} pkgDir
 * @returns {Map<string, { weight?: string, style?: string, unicodeRange?: string }>}
 */
function packageFaceIndex(pkgDir) {
  /** @type {Map<string, { weight?: string, style?: string, unicodeRange?: string }>} */
  const index = new Map();
  for (const name of readdirSync(pkgDir).filter((f) => f.endsWith(".css")).sort()) {
    const css = readFileSync(join(pkgDir, name), "utf8");
    for (const block of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
      const body = block[1];
      const src = body.match(/url\(\s*['"]?\.\/files\/([^'")]+\.woff2)['"]?\s*\)/);
      if (!src) continue;
      /** @param {string} prop */
      const get = (prop) => {
        const m = body.match(new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;]+);`));
        return m ? squash(m[1]) : undefined;
      };
      const prev = index.get(src[1]);
      if (prev?.unicodeRange) continue;
      index.set(src[1], { weight: get("font-weight"), style: get("font-style"), unicodeRange: get("unicode-range") });
    }
  }
  return index;
}

/**
 * Same rules as `fontStack()` in src/lib/reader-packs.ts.
 *
 * @param {string} role
 * @param {string} family
 * @param {Set<string>} monoFamilies
 */
function fontStack(role, family, monoFamilies) {
  const fallback =
    role === "mono" || monoFamilies.has(family)
      ? MONO_FALLBACK
      : SERIF_FAMILIES.has(family)
        ? SERIF_FALLBACK
        : SANS_FALLBACK;
  return `"${family}", ${fallback}`;
}

/** @param {string} path @param {string} text */
function writeIfChanged(path, text) {
  if (existsSync(path) && readFileSync(path, "utf8") === text) return;
  writeFileSync(path, text);
}

/** @param {string} from @param {string} to */
function copyIfChanged(from, to) {
  if (existsSync(to) && readFileSync(to).equals(readFileSync(from))) return;
  copyFileSync(from, to);
}

/**
 * Build every pack stylesheet and copy its faces.
 *
 * @param {{ outDir?: string }} [options] `outDir` is resolved against `web/`
 *   (default `public/fonts`); an absolute path is used as is.
 * @returns {{ outDir: string, packs: string[], files: string[], bytes: number }}
 */
export function buildFontPacks({ outDir = "public/fonts" } = {}) {
  const out = resolve(WEB, outDir);
  /** @type {Array<{ id: string, roles: Record<string, string>, px: number, lh: number, bodyW: number, bodyWDark: number, headW: number, h3W: number, track: string, h2: number, h3: number, bodyFeat: string, headFeat: string, headVar: string, cw: number }>} */
  const packs = readJson(PACKS_JSON);
  /** @type {Record<string, { package: string, faces: Array<{ file: string, weight: string, style: string }> }>} */
  const families = readJson(FACES_JSON);
  if (!Array.isArray(packs) || packs.length === 0) throw new Error(`${relative(WEB, PACKS_JSON)} has no packs`);

  const monoFamilies = new Set(packs.map((p) => p.roles.mono));
  /** @type {Map<string, Map<string, { weight?: string, style?: string, unicodeRange?: string }>>} */
  const indexes = new Map();
  /** @type {Map<string, number>} */
  const copied = new Map();
  mkdirSync(out, { recursive: true });

  for (const [n, pack] of packs.entries()) {
    const css = [
      `/* Generated by scripts/build-font-packs.mjs from src/data/reader-packs.json +`,
      `   src/data/font-faces.json. Do not edit; run \`npm run fonts\`. */`,
    ];

    const packFamilies = [...new Set(ROLES.map((r) => pack.roles[r]))];
    for (const family of packFamilies) {
      const def = families[family];
      if (!def) throw new Error(`pack "${pack.id}" uses "${family}", which font-faces.json does not define`);
      const pkgDir = join(WEB, "node_modules", def.package);
      if (!existsSync(pkgDir)) throw new Error(`${def.package} is not installed (needed for "${family}"); run npm install`);
      let index = indexes.get(def.package);
      if (!index) indexes.set(def.package, (index = packageFaceIndex(pkgDir)));

      for (const face of def.faces) {
        const from = join(pkgDir, "files", face.file);
        if (!existsSync(from)) throw new Error(`${def.package}/files/${face.file} does not exist ("${family}")`);
        const declared = index.get(face.file);
        if (!declared?.unicodeRange) {
          throw new Error(`${def.package} CSS declares no unicode-range for ${face.file} ("${family}")`);
        }
        if (declared.weight !== squash(face.weight)) {
          throw new Error(
            `"${family}" ${face.file}: font-faces.json weight "${face.weight}" but the package CSS says "${declared.weight}"`,
          );
        }
        if (face.style !== "normal" || declared.style !== "normal") {
          throw new Error(`"${family}" ${face.file}: only normal-style faces are shipped`);
        }

        if (!copied.has(face.file)) {
          copyIfChanged(from, join(out, face.file));
          copied.set(face.file, readFileSync(from).length);
        }
        css.push(
          `@font-face {`,
          `  font-family: "${family}";`,
          `  src: url("${URL_BASE}${face.file}") format("woff2");`,
          `  font-weight: ${squash(face.weight)};`,
          `  font-style: normal;`,
          `  font-display: swap;`,
          `  unicode-range: ${declared.unicodeRange};`,
          `}`,
        );
      }
    }

    const stack = (/** @type {string} */ role) => fontStack(role, pack.roles[role], monoFamilies);
    /** @type {Array<[string, string | number]>} */
    const vars = [
      ["--font-ui", stack("ui")],
      ["--font-body", stack("body")],
      ["--font-head", stack("head")],
      ["--font-mono", stack("mono")],
      ["--pack-px", pack.px],
      ["--pack-lh", pack.lh],
      ["--pack-bw", pack.bodyW],
      ["--pack-bw-dark", pack.bodyWDark],
      ["--pack-hw", pack.headW],
      ["--pack-h3w", pack.h3W],
      ["--pack-track", pack.track],
      ["--pack-h2", pack.h2],
      ["--pack-h3", pack.h3],
      ["--pack-bfeat", pack.bodyFeat],
      ["--pack-hfeat", pack.headFeat],
      ["--pack-hvar", pack.headVar],
      ["--pack-cw", pack.cw],
    ];
    const selector = n === 0 ? `html[data-font="${pack.id}"],\nhtml:not([data-font])` : `html[data-font="${pack.id}"]`;
    css.push(`${selector} {`, ...vars.map(([k, v]) => `  ${k}: ${v};`), `}`, ``);

    writeIfChanged(join(out, `${pack.id}.css`), css.join("\n"));
  }

  const files = [...copied.keys()].sort();
  return { outDir: out, packs: packs.map((p) => p.id), files, bytes: [...copied.values()].reduce((a, b) => a + b, 0) };
}

const invokedDirectly =
  process.argv[1] !== undefined && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  try {
    const r = buildFontPacks();
    console.log(
      `[fonts] ${r.packs.length} pack stylesheets + ${r.files.length} woff2 (${Math.round(r.bytes / 1024)} KB) -> ${relative(WEB, r.outDir)}/`,
    );
  } catch (err) {
    console.error("[fonts] FAILED:", err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
