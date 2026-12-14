/**
 * Track and route position for a domain: where it sits in its track, and the
 * NAMED domain the reader goes to next.
 *
 * The module keeps the name it had when it was the build-time half of the `.atl`
 * ("atlas") foundation (CONTRACT.md §13, superseded). Phase 2 of the Command
 * redesign deleted that foundation and, with it, this file's channel-colour
 * helpers (`atlasChannel*`, which resolved the `--atl-ch` property). What is left
 * is pure track arithmetic over `@lib/channels` and the catalog, used by /domain
 * (the hero's `domain nn of NN` chip and the route onward), /topic and /study (the
 * next domain at the end of a domain). Renaming the file would churn three page
 * imports for no gain.
 *
 * Import from "@lib/atlas". Build-time only: nothing here ships to the client.
 */
import { TRACKS, trackFor } from "./channels";
import { getAuthoredDomains } from "./catalog";

/**
 * WHERE THIS DOMAIN SITS, stated as a place rather than a percentage.
 *
 * The position is taken WITHIN THE TRACK, not across all twenty domains, for
 * one reason: `TRACKS[].domains` is an editorially ordered list ("Domain slugs,
 * in display order") whereas the catalog's own domain order is the order sync
 * happened to emit. "Domain 01 of 05 · Platform & Ops" is therefore a true
 * statement about a sequence somebody designed; "domain 12 of 20" would be a
 * true statement about an accident.
 *
 * `total` counts only AUTHORED domains, so a track that later lists a
 * coming-soon slug cannot inflate the denominator behind a reader's back.
 */
export interface AtlasTrackPosition {
  /** 1-based position among the track's authored domains. */
  index: number;
  total: number;
  /** The track's plain-English name. */
  label: string;
  /** Anchor for the track head on `/catalog`. */
  href: string;
}

export function atlasTrackPosition(domainSlug: string): AtlasTrackPosition | null {
  const track = trackFor(domainSlug);
  if (!track) return null;
  const authored = new Set(getAuthoredDomains().map((d) => d.slug));
  const domains = track.domains.filter((s) => authored.has(s));
  const index = domains.indexOf(domainSlug);
  if (index < 0) return null;
  return {
    index: index + 1,
    total: domains.length,
    label: track.label,
    href: `/catalog#track-${track.key}`,
  };
}

/**
 * The NAMED route out of a domain page — the rule (atlas's originally, kept by
 * the Command pages, §15.10–§15.12) that every page ends in a destination with a
 * name, never a bare "back to top".
 *
 * The next authored domain in the same track; at the end of a track, the first
 * authored domain of the NEXT track (wrapping at the last), which is why
 * `sameTrack` is reported rather than inferred — the card has to say "Next in
 * Platform & Ops" or "New track · Language & Runtime" and those are different
 * sentences. Returns null only if the corpus has exactly one authored domain.
 */
export interface AtlasNextDomain {
  slug: string;
  /** Is this still the same track the reader is on? */
  sameTrack: boolean;
  /** The destination's track name. */
  trackLabel: string;
  /** 1-based position of the destination within its own track. */
  index: number;
  total: number;
}

export function atlasNextDomain(domainSlug: string): AtlasNextDomain | null {
  const authored = new Set(getAuthoredDomains().map((d) => d.slug));
  const tracks = TRACKS.map((t) => ({
    track: t,
    domains: t.domains.filter((s) => authored.has(s)),
  })).filter((t) => t.domains.length > 0);

  const at = tracks.findIndex((t) => t.domains.includes(domainSlug));
  if (at < 0) return null;

  const here = tracks[at];
  const i = here.domains.indexOf(domainSlug);

  // Still inside this track: the very next leg of the same journey.
  if (i + 1 < here.domains.length) {
    return {
      slug: here.domains[i + 1],
      sameTrack: true,
      trackLabel: here.track.label,
      index: i + 2,
      total: here.domains.length,
    };
  }

  // End of the track: hand off to the next one, wrapping so the last domain of
  // the last track still has somewhere to go.
  const next = tracks[(at + 1) % tracks.length];
  if (next.domains[0] === domainSlug) return null; // a one-domain corpus
  return {
    slug: next.domains[0],
    sameTrack: next.track.key === here.track.key,
    trackLabel: next.track.label,
    index: 1,
    total: next.domains.length,
  };
}
