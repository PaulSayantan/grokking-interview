/**
 * The font-pack table (`src/data/reader-packs.json`) and its typed wrapper.
 *
 * The table feeds three consumers that must agree: the TypeScript API used by
 * the layout and the Reader panel, the pre-paint script (stylesheet + preload
 * hrefs), and `scripts/build-font-packs.mjs` (which emits the @font-face rules
 * and the `html[data-font=…]` variables). These tests pin the table's shape and
 * its cross-references into `src/data/font-faces.json`.
 */
import { describe, it, expect } from "vitest";
import fontFaces from "../data/font-faces.json";
import {
  PACKS,
  PACK_IDS,
  DEFAULT_PACK,
  getPack,
  packStylesheetHref,
  packPreloadHrefs,
  fontStack,
  type PackId,
} from "./reader-packs";
import * as ids from "./reader-pack-ids";

/**
 * Every PackId exactly once. `Record<PackId, true>` makes the compiler reject a
 * missing or an extra key, so this object IS the union, checked at type level;
 * the test below compares it to the runtime table.
 */
const ALL_IDS: Record<PackId, true> = {
  redhat: true,
  inter: true,
  "inter-tuned": true,
  geist: true,
  plex: true,
  editorial: true,
  literata: true,
  atkinson: true,
  lexend: true,
  grotesk: true,
  fraunces: true,
  terminal: true,
};

type FaceTable = Record<string, { package: string; faces: { file: string; weight: string; style: string }[] }>;
const FACES = fontFaces as FaceTable;
const ROLES = ["ui", "body", "head", "mono"] as const;

/** [min, max] weight a family can render: a variable range ("300 700") or the span of its static faces. */
function weightSpan(family: string): [number, number] {
  const ws = FACES[family].faces.flatMap((f) => f.weight.split(/\s+/).map(Number));
  return [Math.min(...ws), Math.max(...ws)];
}

describe("pack table", () => {
  it("has 12 packs with unique ids equal to the PackId union", () => {
    expect(PACKS).toHaveLength(12);
    const ids = PACKS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(Object.keys(ALL_IDS).sort());
  });

  it("lists Red Hat first, and Red Hat is the default", () => {
    expect(PACKS[0].id).toBe("redhat");
    expect(DEFAULT_PACK).toBe("redhat");
    expect(PACKS[0].id).toBe(DEFAULT_PACK);
  });

  it("keeps the display order: redhat, then the gallery order", () => {
    expect(PACKS.map((p) => p.id)).toEqual([
      "redhat", "inter", "inter-tuned", "geist", "plex", "editorial",
      "literata", "atkinson", "lexend", "grotesk", "fraunces", "terminal",
    ]);
  });

  it("names a family that font-faces.json defines for every role of every pack", () => {
    for (const p of PACKS) {
      for (const role of ROLES) {
        expect(FACES, `${p.id}.${role} = ${p.roles[role]}`).toHaveProperty([p.roles[role]]);
      }
    }
  });

  it("only uses latin, normal-style woff2 faces", () => {
    for (const [family, def] of Object.entries(FACES)) {
      expect(def.faces.length, family).toBeGreaterThan(0);
      for (const f of def.faces) {
        expect(f.style, `${family} ${f.file}`).toBe("normal");
        expect(f.file, family).toMatch(/-latin-[a-z0-9]+-normal\.woff2$/);
        expect(f.weight, `${family} ${f.file}`).toMatch(/^\d{3}( \d{3})?$/);
      }
    }
  });

  it("lightens (never boldens) the body in dark, except the serif editorial pack", () => {
    // Dark-mode weight compensation: light-on-dark text blooms, so packs drop
    // 20-30 weight units in dark. The one deliberate exception comes from the
    // prototype (type-packs.js): editorial's thin serif body *gains* weight on
    // dark ("Serifs thin out on dark at small sizes; needs the dark weight boost").
    const BOOSTED: Partial<Record<PackId, number>> = { editorial: 30 };
    for (const p of PACKS) {
      const allowance = BOOSTED[p.id] ?? 0;
      expect(p.bodyWDark, p.id).toBeLessThanOrEqual(p.bodyW + allowance);
    }
    expect(getPack("redhat")?.bodyWDark).toBe(380);
  });

  it("asks only for weights its body and head faces can render", () => {
    for (const p of PACKS) {
      const [bmin, bmax] = weightSpan(p.roles.body);
      for (const w of [p.bodyW, p.bodyWDark]) {
        expect(w, `${p.id} body ${p.roles.body}`).toBeGreaterThanOrEqual(bmin);
        expect(w, `${p.id} body ${p.roles.body}`).toBeLessThanOrEqual(bmax);
      }
      const [hmin, hmax] = weightSpan(p.roles.head);
      for (const w of [p.headW, p.h3W]) {
        expect(w, `${p.id} head ${p.roles.head}`).toBeGreaterThanOrEqual(hmin);
        expect(w, `${p.id} head ${p.roles.head}`).toBeLessThanOrEqual(hmax);
      }
    }
  });

  it("gives every pack a plausible per-character width and complete tuning", () => {
    for (const p of PACKS) {
      expect(p.cw, p.id).toBeGreaterThan(0.4);
      expect(p.cw, p.id).toBeLessThan(0.56);
      expect(p.px, p.id).toBeGreaterThanOrEqual(16);
      expect(p.px, p.id).toBeLessThanOrEqual(20);
      expect(p.lh, p.id).toBeGreaterThan(1.4);
      expect(p.lh, p.id).toBeLessThan(1.9);
      expect(p.track, p.id).toMatch(/^-?\d*\.?\d+em$/);
      for (const s of [p.label, p.kind, p.name, p.tagline, p.best, p.bodyFeat, p.headFeat, p.headVar]) {
        expect(typeof s, p.id).toBe("string");
        expect(s.length, p.id).toBeGreaterThan(0);
      }
    }
  });

  it("marks only the Inter pack as today's site", () => {
    expect(PACKS.filter((p) => p.current).map((p) => p.id)).toEqual(["inter"]);
    expect(getPack("inter")?.kind).toBe("Today's site");
  });
});

describe("reader-pack-ids (the JSON-free half the client bundle imports)", () => {
  it("lists exactly the table's ids, in display order", () => {
    expect(PACKS.map((p) => p.id)).toEqual([...ids.PACK_IDS]);
    expect([...ids.PACK_IDS].sort()).toEqual(Object.keys(ALL_IDS).sort());
  });

  it("is what reader-packs re-exports, unchanged", () => {
    expect(PACK_IDS).toBe(ids.PACK_IDS);
    expect(DEFAULT_PACK).toBe(ids.DEFAULT_PACK);
    expect(packStylesheetHref).toBe(ids.packStylesheetHref);
    expect(ids.DEFAULT_PACK).toBe(PACKS[0].id);
  });

  it("isPackId accepts exactly the pack ids", () => {
    for (const id of ids.PACK_IDS) expect(ids.isPackId(id)).toBe(true);
    for (const v of ["", "nope", "Redhat", "toString", "__proto__", 1, null, undefined, {}]) {
      expect(ids.isPackId(v), String(v)).toBe(false);
    }
  });
});

describe("getPack", () => {
  it("finds a pack by id and returns undefined for anything else", () => {
    expect(getPack("lexend")?.label).toBe("Lexend");
    expect(getPack("nope")).toBeUndefined();
    expect(getPack("")).toBeUndefined();
  });
});

describe("hrefs", () => {
  it("points each pack at its generated stylesheet", () => {
    expect(packStylesheetHref("lexend")).toBe("/fonts/lexend.css");
    expect(packStylesheetHref("redhat")).toBe("/fonts/redhat.css");
  });

  it("preloads exactly the Red Hat Text and Red Hat Display files for the default pack", () => {
    const hrefs = packPreloadHrefs("redhat");
    expect(hrefs).toHaveLength(2);
    for (const h of hrefs) expect(h).toMatch(/^\/fonts\/[^/]+\.woff2$/);
    const files = [
      ...FACES["Red Hat Text"].faces.map((f) => `/fonts/${f.file}`),
      ...FACES["Red Hat Display"].faces.map((f) => `/fonts/${f.file}`),
    ];
    expect([...hrefs].sort()).toEqual(files.sort());
  });

  it("dedupes when body and head share a family", () => {
    // Inter body + Inter head: one file, not two.
    expect(packPreloadHrefs("inter")).toEqual(["/fonts/inter-latin-wght-normal.woff2"]);
    // Literata body + Inter head: two different files.
    expect(packPreloadHrefs("literata")).toHaveLength(2);
  });

  it("never preloads the ui or mono faces of a pack", () => {
    // Fraunces: head Fraunces, body Instrument Sans; mono JetBrains Mono is not preloaded.
    const hrefs = packPreloadHrefs("fraunces");
    expect(hrefs.some((h) => h.includes("jetbrains"))).toBe(false);
    expect(hrefs).toHaveLength(2);
  });
});

describe("fontStack", () => {
  it("puts the family first and ends a mono stack with monospace", () => {
    const s = fontStack("mono", "Red Hat Mono");
    expect(s.startsWith('"Red Hat Mono"')).toBe(true);
    expect(s.endsWith("monospace")).toBe(true);
  });

  it("gives serif families a serif fallback", () => {
    for (const fam of ["Source Serif 4", "Literata", "Newsreader", "Fraunces"]) {
      const s = fontStack(fam === "Newsreader" || fam === "Fraunces" ? "head" : "body", fam);
      expect(s.startsWith(`"${fam}"`), fam).toBe(true);
      expect(s, fam).toContain("Georgia");
      expect(s.endsWith(", serif"), fam).toBe(true);
    }
  });

  it("gives sans families a sans fallback", () => {
    const s = fontStack("body", "Red Hat Text");
    expect(s).toBe('"Red Hat Text", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif');
  });

  it("falls back to monospace for a mono family in a non-mono role (terminal pack)", () => {
    expect(fontStack("head", "JetBrains Mono").endsWith("monospace")).toBe(true);
    expect(fontStack("ui", "JetBrains Mono").endsWith("monospace")).toBe(true);
  });
});
