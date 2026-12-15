/**
 * The seven tracks ("channels") that group the 20 authored domains on the
 * landing page and on `/catalog`, and that `@lib/atlas` walks for the named
 * route onward. Build-time only — nothing here ships to the client.
 *
 * Why seven and not twenty: twenty domains in one list is noise; twenty in
 * seven named tracks is information. The grouping is the editorial spine of
 * `02 The library` on `/` and of the `/catalog` sections.
 *
 * A TRACK CARRIES NO COLOUR. Until Phase 3 each track had a `token`, a CSS
 * custom-property reference that the instrument pages (CONTRACT §12) drew as a
 * hairline. Direction C has one orange (§15.2), so nothing read it any more,
 * and Task 3.4 deleted the field with the rest of the instrument system. A
 * track is named in words everywhere it appears.
 *
 * Import from "@lib/channels".
 */
import { getAuthoredDomains } from "./catalog";

export interface Track {
  /** Internal id only — never rendered. */
  key: string;
  /** Rendered: plain words. No "CH-01" style codes. */
  label: string;
  /** One short sentence. Replaces the truncated blurb column. */
  blurb: string;
  /** Domain slugs, in display order. */
  domains: string[];
}

export const TRACKS: Track[] = [
  {
    key: "design",
    label: "Design",
    blurb: "Architecture, trade-offs and the whiteboard round.",
    domains: ["system-design", "lld-and-ood", "system-design-case-studies"],
  },
  {
    key: "frameworks",
    label: "Frameworks",
    blurb: "The Spring and JPA stack, end to end.",
    domains: ["spring-boot", "spring-core", "hibernate-jpa"],
  },
  {
    key: "interfaces",
    label: "Interfaces",
    blurb: "How services talk — HTTP, gRPC, the wire.",
    domains: ["rest-api-design", "grpc", "networking"],
  },
  {
    key: "platform",
    label: "Platform & Ops",
    blurb: "Ship it, run it, keep it up.",
    domains: [
      "docker",
      "kubernetes",
      "devops-cicd",
      "reliability-ops",
      "observability",
    ],
  },
  {
    key: "runtime",
    label: "Language & Runtime",
    blurb: "The JVM, and the code you write on it.",
    domains: ["java-jvm", "dsa-coding"],
  },
  {
    key: "assurance",
    label: "Assurance",
    blurb: "Proving it works, and proving it's safe.",
    domains: ["testing", "security"],
  },
  {
    key: "craft",
    label: "Craft & Data",
    blurb: "Storage, queues, and the human round.",
    domains: ["interview-craft", "messaging-databases"],
  },
];

/** The track a domain belongs to, or undefined if it is unmapped. */
export function trackFor(slug: string): Track | undefined {
  return TRACKS.find((t) => t.domains.includes(slug));
}

/**
 * Every problem with the mapping, as human-readable strings. Pure so it can be
 * unit-tested in both directions; `assertTrackCoverage()` is the throwing form.
 *
 * Catches all three ways the mapping can rot:
 *  - a newly authored domain nobody added to a track (it would silently vanish
 *    from the index),
 *  - a slug listed in two tracks (it would render twice),
 *  - a slug in a track that no longer exists in the catalog (a typo or a rename).
 */
export function trackCoverageErrors(authoredSlugs: string[]): string[] {
  const errors: string[] = [];
  const known = new Set(authoredSlugs);

  const unmapped = authoredSlugs.filter((s) => !trackFor(s));
  if (unmapped.length) {
    errors.push(`channels.ts is missing: ${unmapped.join(", ")}`);
  }

  const seen = new Set<string>();
  const dupes = new Set<string>();
  const unknown: string[] = [];
  for (const t of TRACKS) {
    for (const s of t.domains) {
      if (seen.has(s)) dupes.add(s);
      seen.add(s);
      if (!known.has(s)) unknown.push(`${s} (in "${t.key}")`);
    }
  }
  if (dupes.size) {
    errors.push(`channels.ts lists twice: ${[...dupes].join(", ")}`);
  }
  if (unknown.length) {
    errors.push(`channels.ts references unknown domains: ${unknown.join(", ")}`);
  }

  return errors;
}

/**
 * Build-time completeness gate. Throws — so an authoring session that adds a
 * 21st domain fails the build with a precise message instead of quietly
 * dropping it out of the library index.
 */
export function assertTrackCoverage(authoredSlugs: string[]): void {
  const errors = trackCoverageErrors(authoredSlugs);
  if (errors.length) throw new Error(errors.join("; "));
}

// Self-check, evaluated the moment any page imports this module, so the gate
// cannot be forgotten by a future consumer. Build-time only.
assertTrackCoverage(getAuthoredDomains().map((d) => d.slug));
