/**
 * Reader font packs: the typed view of `src/data/reader-packs.json`.
 *
 * A pack names four role families (`ui` chrome, `body` prose, `head` headings,
 * `mono` code + micro-labels) plus the tuning that makes each face read at the
 * same size and line length as the others (`px` body size at M, `lh`, body /
 * dark-body / heading weights, tracking, heading ratios, OpenType features,
 * variation settings, and `cw`, the face's em-width per character on real prose).
 *
 * The same JSON is read by `scripts/build-font-packs.mjs`, which copies the woff2
 * files named in `src/data/font-faces.json` into `public/fonts/` and writes one
 * `public/fonts/<id>.css` per pack: its `@font-face` rules plus an
 * `html[data-font="<id>"]` block defining the contract-C2 variables. The build
 * builds its font stacks with the same fallback rules as `fontStack()` below;
 * `font-build.test.ts` asserts the two agree.
 *
 * The ids, the default and the stylesheet href live in `reader-pack-ids.ts`
 * (import-free, so `reader.ts` keeps this JSON out of the client bundle) and are
 * re-exported here unchanged.
 *
 * Pure data + string helpers: SSR-safe, no DOM, no storage.
 */
import packsJson from "../data/reader-packs.json";
import facesJson from "../data/font-faces.json";
import { DEFAULT_PACK, PACK_IDS, isPackId, packStylesheetHref, type PackId } from "./reader-pack-ids";

export { DEFAULT_PACK, PACK_IDS, isPackId, packStylesheetHref, type PackId };

export type FontRole = "ui" | "body" | "head" | "mono";

export interface Pack {
  id: PackId;
  /** Short tile label ("Red Hat"). */
  label: string;
  /** Tile kind line ("Superfamily", "Today's site"). */
  kind: string;
  /** Full family line ("Red Hat Display / Text / Mono"). */
  name: string;
  tagline: string;
  best: string;
  /** Family names as declared in font-faces.json (no fallbacks). */
  roles: { ui: string; body: string; head: string; mono: string };
  /** Body px at the M reader size (unitless). */
  px: number;
  /** Body line-height at "normal" leading. */
  lh: number;
  bodyW: number;
  /** Body weight in dark / midnight (light-on-dark blooms). */
  bodyWDark: number;
  headW: number;
  h3W: number;
  /** h2 tracking, in em ("-0.015em"); h3 uses a fraction of it. */
  track: string;
  /** h2 / h3 size as a ratio of the body size. */
  h2: number;
  h3: number;
  /** `font-feature-settings` for prose / headings ("normal" or a feature list). */
  bodyFeat: string;
  headFeat: string;
  /** `font-variation-settings` for headings ("normal" or e.g. `"SOFT" 60`). */
  headVar: string;
  /** Em-width per character on real prose: drives `--measure` from `--reader-cpl`. */
  cw: number;
  /** The pack that matches the pre-reader site (Inter). */
  current?: boolean;
}

interface FontFaceDef {
  file: string;
  /** "300 700" for a variable face, "400" for a static one. */
  weight: string;
  style: string;
}
interface FontFamilyDef {
  package: string;
  faces: FontFaceDef[];
}

/** Display order: Red Hat (the default) first, then the gallery order (= PACK_IDS). */
export const PACKS: readonly Pack[] = packsJson as readonly Pack[];

const FACES: Readonly<Record<string, FontFamilyDef>> = facesJson;

/** Mirrored in scripts/build-font-packs.mjs (font-build.test.ts checks parity). */
const SANS_FALLBACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF_FALLBACK = 'ui-serif, Georgia, "Times New Roman", serif';
const MONO_FALLBACK = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
const SERIF_FAMILIES: ReadonlySet<string> = new Set(["Source Serif 4", "Literata", "Newsreader", "Fraunces"]);
/** Any family some pack uses for code is a monospace face, whatever role it fills (terminal's ui/head). */
const MONO_FAMILIES: ReadonlySet<string> = new Set(PACKS.map((p) => p.roles.mono));

export function getPack(id: string): Pack | undefined {
  return PACKS.find((p) => p.id === id);
}

/**
 * woff2 URLs worth preloading for a pack: its body and heading faces, deduped
 * (body first). UI and mono faces are left to load on demand.
 */
export function packPreloadHrefs(id: PackId): string[] {
  const pack = getPack(id);
  if (!pack) return [];
  const hrefs: string[] = [];
  for (const family of [pack.roles.body, pack.roles.head]) {
    for (const face of FACES[family]?.faces ?? []) {
      const href = "/fonts/" + face.file;
      if (!hrefs.includes(href)) hrefs.push(href);
    }
  }
  return hrefs;
}

/** A full `font-family` stack: the family, then fallbacks for its kind of face. */
export function fontStack(role: FontRole, family: string): string {
  const fallback =
    role === "mono" || MONO_FAMILIES.has(family)
      ? MONO_FALLBACK
      : SERIF_FAMILIES.has(family)
        ? SERIF_FALLBACK
        : SANS_FALLBACK;
  return `"${family}", ${fallback}`;
}
