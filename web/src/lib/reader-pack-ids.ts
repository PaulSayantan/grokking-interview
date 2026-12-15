/**
 * The font pack ids and stylesheet URL, without the pack table.
 *
 * `reader.ts` ships in every page's shared client bundle (via
 * `src/scripts/tools.ts`), and it needs only the valid ids, the default and the
 * stylesheet href. The full table (`reader-packs.ts` over
 * `src/data/reader-packs.json`, ~11 KB) is for the font build and the
 * server-rendered layout, so it stays out of that bundle. `reader-packs.ts`
 * re-exports everything here (its API is unchanged), and `reader-packs.test.ts`
 * asserts `PACKS.map(p => p.id)` equals `PACK_IDS`.
 *
 * Import-free on purpose (`reader.test.ts` asserts it), like `ref-prefix.ts`.
 */

/** Every pack id, in display order: Red Hat (the default) first, then the gallery order. */
export const PACK_IDS = [
  "redhat",
  "inter",
  "inter-tuned",
  "geist",
  "plex",
  "editorial",
  "literata",
  "atkinson",
  "lexend",
  "grotesk",
  "fraunces",
  "terminal",
] as const;

export type PackId = (typeof PACK_IDS)[number];

export const DEFAULT_PACK: PackId = "redhat";

/** Whether `v` is a pack id (an own entry of PACK_IDS, so never "toString"). */
export function isPackId(v: unknown): v is PackId {
  return typeof v === "string" && (PACK_IDS as readonly string[]).includes(v);
}

/** The generated per-pack stylesheet (`@font-face` + `html[data-font]` variables). */
export function packStylesheetHref(id: PackId): string {
  return "/fonts/" + id + ".css";
}
