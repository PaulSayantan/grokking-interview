import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import preact from "@astrojs/preact";
import sitemap from "@astrojs/sitemap";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import remarkGfm from "remark-gfm";
import rehypeCallouts from "./plugins/rehype-callouts.mjs";
import remarkMermaid from "./plugins/rehype-mermaid.mjs";
import remarkKatex from "./plugins/remark-katex.mjs";
import rehypeLede from "./plugins/rehype-lede.mjs";
import rehypePrompts from "./plugins/rehype-prompts.mjs";
import rehypePlates from "./plugins/rehype-plates.mjs";
import rehypeSectionChecks from "./plugins/rehype-section-checks.mjs";

// Static site (output: "static" is the Astro default — no SSR adapter).
// `site` is used for canonical URLs / sitemaps; override via env for prod.
// `base` is left at "/" so it deploys cleanly at a domain root on Netlify/Vercel.
export default defineConfig({
  site: process.env.SITE_URL || "https://grokking-interview.vercel.app",
  output: "static",
  integrations: [
    tailwind({ applyBaseStyles: false }),
    // `compat: true` aliases react/react-dom -> preact/compat so any library
    // that imports from "react" resolves against Preact.
    preact({ compat: true }),
    // Emits /sitemap-index.xml + /sitemap-0.xml at build using `site` above.
    // Excludes the raw question JSON (that lives under /questions/, not a route)
    // — only real HTML routes are enumerated. robots.txt points crawlers here.
    sitemap(),
  ],
  markdown: {
    // GFM (tables in comparison sections) is enabled by default in Astro; we add
    // remark-gfm explicitly so the pipeline is unambiguous and portable.
    // remarkMermaid rewrites ```mermaid code nodes into raw <pre class="mermaid">
    // HTML BEFORE Shiki runs, so Shiki never tries to highlight the graph source.
    // remarkKatex renders ```math fences and $`...`$ inline math to KaTeX HTML at
    // build time, also before Shiki (see plugins/remark-katex.mjs for the syntax).
    remarkPlugins: [remarkGfm, remarkMermaid, remarkKatex],
    // rehype-slug generates github-slugger-compatible ids on headings so that
    // `concepts.md#some-heading` refs line up with in-page anchors.
    // rehype-autolink-headings wraps each heading in an anchor affordance.
    rehypePlugins: [
      rehypeSlug,
      [
        rehypeAutolinkHeadings,
        {
          behavior: "wrap",
          properties: { className: ["heading-anchor"] },
        },
      ],
      // Turns "> [!TIP]" GitHub-alert blockquotes into styled callout boxes.
      rehypeCallouts,
      // --- clarity effort (CONTRACT.md §1). ORDER IS LOAD-BEARING. -----------
      // Both run AFTER rehype-slug + autolink-headings, because both need the
      // heading `id`s (prompts place a row by anchor; lede splits a seam heading's
      // text while leaving its id untouched).
      //
      // rehype-lede marks each section's first paragraph and each tier-3 seam. It
      // must run BEFORE rehype-prompts so it never mistakes an injected prompt row
      // for prose.
      rehypeLede,
      // rehype-prompts injects the think-prompt rows from the topic's prompts.yaml
      // sidecar (read via file.data.astro.frontmatter.prompts). A no-op on the ~460
      // topics that carry no sidecar.
      rehypePrompts,
      // Section quick checks (CONTRACT.md §15.6, Task 1.4) — AFTER rehype-prompts:
      // it needs rehype-slug's ids, and its button text must never reach
      // rehype-prompts' `data-pd-words`. It inserts only root-level `div.qc`
      // placeholders, which rehype-plates passes through untouched (it wraps only
      // `pre`/`table`), so running it here — keeping plates LAST, as
      // `contract.test.ts` requires — gives byte-identical output to running it
      // after plates. It reads src/data/question-refs.json, keyed by the file's
      // `<domain>/<slug>`; the ownership rule is `sectionOwners` (@lib/quickcheck).
      rehypeSectionChecks,
      // GRAFT 2 (CONTRACT.md §13.1) — root-level code fences and tables become
      // numbered plates. LAST, and after Shiki (which @astrojs/markdown-remark runs
      // before every user rehype plugin), so it reads the `data-language` Shiki
      // emitted and numbers the final tree. It walks `tree.children` only, so a
      // `pre` inside a callout is untouched, and mermaid is still a raw node here.
      rehypePlates,
    ],
    // Shiki is Astro's built-in syntax highlighter.
    // `defaultColor: false` disables inline color styles entirely — Shiki
    // emits only `--shiki-light` / `--shiki-dark` / `--shiki-light-bg` /
    // `--shiki-dark-bg` CSS vars on each token. Our stylesheet reads whichever
    // pair matches the site's `[data-theme]`, so the site's toggle drives the
    // code theme (not the OS `prefers-color-scheme`), and first paint matches
    // the toggle state with no flicker.
    shikiConfig: {
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
      wrap: true,
      // Some content uses fenced-block languages Shiki has no grammar for
      // (PromQL, LogQL, Rego, .dockerignore). Aliasing them to a loaded language
      // silences the "language doesn't exist, falling back to plaintext" build
      // warnings while keeping the descriptive ```promql etc. labels in the
      // markdown source. `bash`/`yaml` give sensible token coloring here
      // (dockerignore is glob/comment lines, like bash/gitignore).
      langAlias: {
        promql: "yaml",
        logql: "yaml",
        rego: "bash",
        dockerignore: "bash",
      },
    },
  },
  // NOTE on Content-Security-Policy: we do NOT use Astro's experimental hash-based
  // CSP here. It force-hashes every <style> element Astro emits, and per the CSP
  // spec a hash in `style-src` makes `'unsafe-inline'` be IGNORED — which would
  // block the many inline style="" design-token attributes across the pages AND
  // the styles mermaid/Pagefind inject at runtime, visually breaking the site.
  // Instead the CSP is delivered as a real response header (public/vercel.json,
  // packaged by scripts/vercel-output.mjs) where we control every directive
  // precisely. See there.
});
