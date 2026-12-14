/**
 * /palette-index.json — the ⌘K palette's "Go to" list (Task 0.3).
 *
 * A static endpoint, prerendered from the build-time catalog: every authored
 * domain (→ /domain/<d>) followed by its topics (→ /topic/<d>/<s>) in catalog
 * order. The palette fetches it lazily on first open, so it adds nothing to page
 * load. Shape: `PaletteItem[]` from @lib/palette with kind "domain" | "topic".
 */
import type { APIRoute } from "astro";
import { getAuthoredDomains } from "@lib/catalog";
import type { PaletteItem } from "@lib/palette";

export const prerender = true;

function buildPaletteIndex(): PaletteItem[] {
  const out: PaletteItem[] = [];
  const domains = getAuthoredDomains();
  for (const d of domains) {
    out.push({
      id: `domain:${d.slug}`,
      kind: "domain",
      title: d.title,
      hint: `${d.subtopicCount} topics`,
      href: `/domain/${d.slug}`,
    });
  }
  for (const d of domains) {
    for (const g of d.groups) {
      const subs = [...g.subtopics].sort((a, b) => a.position - b.position);
      for (const s of subs) {
        out.push({
          id: `topic:${d.slug}/${s.slug}`,
          kind: "topic",
          title: s.title,
          hint: g.label ? `${d.title} · ${g.label}` : d.title,
          href: `/topic/${d.slug}/${s.slug}`,
        });
      }
    }
  }
  return out;
}

export const GET: APIRoute = () =>
  new Response(JSON.stringify(buildPaletteIndex()), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
