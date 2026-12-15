/**
 * `scripts/build-font-packs.mjs`: runs the real build into a temp dir and checks
 * the output a browser will fetch from `/fonts/`.
 *
 * The generated files are gitignored, so nothing else verifies them before a
 * deploy: a stylesheet that points at a file the build did not copy would 404
 * silently and the page would fall back to system fonts.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, rmSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildFontPacks } from "../../scripts/build-font-packs.mjs";
import { PACKS, fontStack } from "./reader-packs";

/** Contract C2: every variable a pack stylesheet defines. */
const C2_VARS = [
  "--font-ui", "--font-body", "--font-head", "--font-mono",
  "--pack-px", "--pack-lh", "--pack-bw", "--pack-bw-dark", "--pack-hw", "--pack-h3w",
  "--pack-track", "--pack-h2", "--pack-h3", "--pack-bfeat", "--pack-hfeat", "--pack-hvar",
  "--pack-cw",
];

let outDir = "";
const css: Record<string, string> = {};

beforeAll(() => {
  outDir = mkdtempSync(join(tmpdir(), "font-packs-"));
  buildFontPacks({ outDir });
  for (const p of PACKS) {
    const path = join(outDir, `${p.id}.css`);
    css[p.id] = existsSync(path) ? readFileSync(path, "utf8") : "";
  }
});

afterAll(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

/** Declarations of the `html[data-font="<id>"]` block, as a name -> value map. */
function packVars(id: string): Record<string, string> {
  const m = css[id].match(new RegExp(`html\\[data-font="${id}"\\][^{]*\\{([^}]*)\\}`));
  if (!m) throw new Error(`${id}.css has no html[data-font="${id}"] block`);
  const vars: Record<string, string> = {};
  for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[d[1]] = d[2].trim();
  return vars;
}

const fontFaces = (src: string) => [...src.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);

describe("buildFontPacks output", () => {
  it("writes exactly one stylesheet per pack", () => {
    const sheets = readdirSync(outDir).filter((f) => f.endsWith(".css")).sort();
    expect(sheets).toEqual(PACKS.map((p) => `${p.id}.css`).sort());
  });

  it("references only /fonts/ files that exist in the out dir", () => {
    for (const p of PACKS) {
      const urls = [...css[p.id].matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]);
      expect(urls.length, p.id).toBeGreaterThan(0);
      for (const u of urls) {
        expect(u, `${p.id}: ${u}`).toMatch(/^\/fonts\/[^/]+\.woff2$/);
        const file = join(outDir, u.slice("/fonts/".length));
        expect(existsSync(file), `${p.id}: ${u}`).toBe(true);
      }
    }
  });

  it("copies only referenced, real woff2 files", () => {
    const referenced = new Set(
      PACKS.flatMap((p) => [...css[p.id].matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map((m) => m[1])),
    );
    const copied = readdirSync(outDir).filter((f) => f.endsWith(".woff2"));
    expect(new Set(copied)).toEqual(referenced);
    for (const f of copied) {
      const buf = readFileSync(join(outDir, f));
      expect(buf.subarray(0, 4).toString("latin1"), f).toBe("wOF2");
      expect(statSync(join(outDir, f)).size, f).toBeGreaterThan(1000);
    }
  });

  it("declares the default pack's variables on html[data-font=\"redhat\"]", () => {
    expect(css.redhat).toContain('html[data-font="redhat"]');
    const vars = packVars("redhat");
    for (const v of C2_VARS) expect(vars, v).toHaveProperty([v]);
    expect(vars["--pack-px"]).toBe("18.5");
    expect(vars["--pack-bw-dark"]).toBe("380");
    expect(vars["--font-head"].startsWith('"Red Hat Display"')).toBe(true);
  });

  it("declares every C2 variable for every pack, matching the pack table", () => {
    for (const p of PACKS) {
      const vars = packVars(p.id);
      expect(Object.keys(vars).sort(), p.id).toEqual([...C2_VARS].sort());
      expect(vars["--font-ui"], p.id).toBe(fontStack("ui", p.roles.ui));
      expect(vars["--font-body"], p.id).toBe(fontStack("body", p.roles.body));
      expect(vars["--font-head"], p.id).toBe(fontStack("head", p.roles.head));
      expect(vars["--font-mono"], p.id).toBe(fontStack("mono", p.roles.mono));
      expect(Number(vars["--pack-px"]), p.id).toBe(p.px);
      expect(Number(vars["--pack-lh"]), p.id).toBe(p.lh);
      expect(Number(vars["--pack-bw"]), p.id).toBe(p.bodyW);
      expect(Number(vars["--pack-bw-dark"]), p.id).toBe(p.bodyWDark);
      expect(Number(vars["--pack-hw"]), p.id).toBe(p.headW);
      expect(Number(vars["--pack-h3w"]), p.id).toBe(p.h3W);
      expect(vars["--pack-track"], p.id).toBe(p.track);
      expect(Number(vars["--pack-h2"]), p.id).toBe(p.h2);
      expect(Number(vars["--pack-h3"]), p.id).toBe(p.h3);
      expect(vars["--pack-bfeat"], p.id).toBe(p.bodyFeat);
      expect(vars["--pack-hfeat"], p.id).toBe(p.headFeat);
      expect(vars["--pack-hvar"], p.id).toBe(p.headVar);
      expect(Number(vars["--pack-cw"]), p.id).toBe(p.cw);
    }
  });

  it("gives every @font-face font-display: swap, normal style, a weight and the latin range", () => {
    for (const p of PACKS) {
      const faces = fontFaces(css[p.id]);
      expect(faces.length, p.id).toBeGreaterThan(0);
      for (const f of faces) {
        expect(f, p.id).toMatch(/font-display:\s*swap;/);
        expect(f, p.id).toMatch(/font-style:\s*normal;/);
        expect(f, p.id).toMatch(/font-weight:\s*\d{3}( \d{3})?;/);
        expect(f, p.id).toMatch(/format\("woff2"\)/);
        expect(f, p.id).toMatch(/unicode-range:\s*U\+0000-00FF[^;]*;/);
      }
    }
  });

  it("declares faces only for the pack's own role families", () => {
    for (const p of PACKS) {
      const declared = new Set(
        fontFaces(css[p.id]).map((f) => f.match(/font-family:\s*"([^"]+)"/)?.[1]),
      );
      expect(declared, p.id).toEqual(new Set(Object.values(p.roles)));
    }
  });

  it("is idempotent: a second run into the same dir writes identical stylesheets", () => {
    const before = PACKS.map((p) => css[p.id]);
    buildFontPacks({ outDir });
    const after = PACKS.map((p) => readFileSync(join(outDir, `${p.id}.css`), "utf8"));
    expect(after).toEqual(before);
  });
});
