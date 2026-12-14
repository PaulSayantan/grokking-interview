/**
 * `@lib/atlas` — a domain's place in its track, and the named route onward.
 *
 * Phase 2 (Task 2.3) deleted the module's channel-colour helpers with the `.atl`
 * foundation they fed, and their tests with them (`atlasChannel`,
 * `atlasChannelStyle`, `atlasChannelLabel`). `atlas-css.test.ts` asserts that the
 * module now exports only the two route helpers below.
 */
import { describe, it, expect } from "vitest";
import { TRACKS } from "./channels";
import { getAuthoredDomains } from "./catalog";
import { atlasNextDomain, atlasTrackPosition } from "./atlas";

/**
 * The /domain hero chip prints "Platform & Ops · domain 01 of 05". Both numbers
 * are read by a learner as a promise about a sequence, so both are asserted:
 * an off-by-one index or a denominator that counts an unauthored slug is a page
 * that lies quietly.
 */
describe("atlasTrackPosition", () => {
  const authored = getAuthoredDomains().map((d) => d.slug);

  it("places a domain within its own track, 1-based", () => {
    const docker = atlasTrackPosition("docker")!;
    expect(docker.label).toBe("Platform & Ops");
    // channels.ts orders the track docker → kubernetes → devops-cicd → …
    expect(docker.index).toBe(1);
    expect(docker.total).toBe(5);
    expect(atlasTrackPosition("kubernetes")!.index).toBe(2);
    expect(atlasTrackPosition("observability")!.index).toBe(5);
  });

  it("links the waypoint at the track head that actually exists on /catalog", () => {
    // catalog.astro renders `<h2 id={`track-${t.key}`}>` per track group.
    expect(atlasTrackPosition("docker")!.href).toBe("/catalog#track-platform");
  });

  it("every authored domain has a position, and it is inside its own bounds", () => {
    for (const slug of authored) {
      const p = atlasTrackPosition(slug);
      expect(p, `${slug} has no track position`).toBeTruthy();
      expect(p!.index).toBeGreaterThanOrEqual(1);
      expect(p!.index).toBeLessThanOrEqual(p!.total);
      expect(p!.total).toBeLessThanOrEqual(authored.length);
    }
  });

  it("counts only authored domains, so the denominator cannot inflate", () => {
    const total = TRACKS.reduce(
      (n, t) => n + t.domains.filter((s) => authored.includes(s)).length,
      0,
    );
    expect(total).toBe(authored.length);
  });

  it("returns null for an untracked slug rather than guessing", () => {
    expect(atlasTrackPosition("not-a-domain")).toBeNull();
  });
});

/**
 * "Every page ends in a NAMED route onward" is only true if this never returns
 * null and never returns the page you are already on.
 */
describe("atlasNextDomain", () => {
  const authored = getAuthoredDomains().map((d) => d.slug);

  it("continues inside the track when there is more of it", () => {
    const n = atlasNextDomain("docker")!;
    expect(n.slug).toBe("kubernetes");
    expect(n.sameTrack).toBe(true);
    expect(n.trackLabel).toBe("Platform & Ops");
    expect(n.index).toBe(2);
    expect(n.total).toBe(5);
  });

  it("hands off to the next track at the end of one, and says so", () => {
    // observability is last in Platform & Ops; Language & Runtime follows.
    const n = atlasNextDomain("observability")!;
    expect(n.sameTrack).toBe(false);
    expect(n.trackLabel).toBe("Language & Runtime");
    expect(n.slug).toBe("java-jvm");
    expect(n.index).toBe(1);
  });

  it("wraps at the very last domain, so no page is a dead end", () => {
    const lastTrack = TRACKS[TRACKS.length - 1];
    const last = lastTrack.domains[lastTrack.domains.length - 1];
    const n = atlasNextDomain(last)!;
    expect(n).toBeTruthy();
    expect(n.slug).toBe(TRACKS[0].domains[0]);
  });

  it("every authored domain routes onward to a DIFFERENT authored domain", () => {
    for (const slug of authored) {
      const n = atlasNextDomain(slug);
      expect(n, `${slug} is a dead end`).toBeTruthy();
      expect(n!.slug, `${slug} routes onward to itself`).not.toBe(slug);
      expect(authored, `${slug} routes onward to an unauthored domain`).toContain(n!.slug);
      expect(n!.index).toBeGreaterThanOrEqual(1);
      expect(n!.index).toBeLessThanOrEqual(n!.total);
    }
  });

  it("returns null for an untracked slug", () => {
    expect(atlasNextDomain("not-a-domain")).toBeNull();
  });
});
