/**
 * rehype-section-checks — the section quick check's BUILD-TIME half (Task 1.4,
 * CONTRACT.md §15.6 "Section quick check").
 *
 * After every `## H2` section that has at least one authored question, it emits
 * the shared placeholder:
 *
 *   <div class="qc" data-qc-section="<h2-id>" data-qc-count="<n>" data-pagefind-ignore>
 *     <button type="button" class="qc__open" aria-expanded="false" aria-controls="qc-panel-<h2-id>">
 *       …Quick check · <shown> questions…
 *     </button>
 *     <div class="qc__panel" id="qc-panel-<h2-id>" hidden></div>
 *   </div>
 *
 * `src/scripts/quickcheck-loader.ts` lazy-mounts the island into `.qc__panel` on
 * click; until then nothing is fetched. `src/styles/quickcheck.css` gives the
 * collapsed block a FIXED height, so mounting can never shift the page.
 *
 * WHERE THE COUNT COMES FROM. `src/data/question-refs.json`, the per-topic ref tally
 * sync emits (`{ "<domain>/<slug>": { "concepts.md#<anchor>": n } }`), keyed by the
 * topic this file renders. The key is derived from the vfile path the content
 * collection renders from (`…/src/content/concepts/<domain>/<slug>.md`), falling back
 * to the `domain`/`slug` frontmatter sync prepends.
 *
 * THE OWNERSHIP RULE IS `sectionOwners` (`src/lib/quickcheck.ts`), restated in plain
 * JS because astro.config.mjs loads this file with Node, which cannot import TS:
 *   - an H2 owns itself;
 *   - an H3 (or deeper) belongs to the nearest preceding H2;
 *   - the H1 and anything before the first H2 own nothing (an H1 does not end a
 *     section, exactly as `sectionOwners` and `tallyStops` skip it).
 * `section-checks.test.ts` asserts this walk agrees with `sectionOwners` and with
 * `tallyStops` (the route panel's counts), so the number on the placeholder, the
 * number beside the route row, and the questions the island serves cannot disagree.
 *
 * `data-qc-count` is the section's FULL tally. The button names what the check will
 * actually serve, `min(n, QC_MAX)`: a label that promised 13 and showed 3 would be a
 * claim the page cannot keep (§13.2's honesty rule).
 *
 * WHERE IT GOES. At the end of the section, i.e. before the next H2 (or at the end
 * of the article), walking BACK over trailing `<hr>`s and whitespace so the rule that
 * separates two sections keeps separating them, and the check sits inside the
 * section it belongs to — the same walk rehype-prompts uses, so when a section also
 * has a think-prompt row the order is: content, prompt row, quick check, `<hr>`.
 *
 * WHAT IT NEVER TOUCHES. It only inserts root-level nodes. No heading id, heading
 * text, attribute or other node changes (the test renders a fixture with and
 * without the plugin and diffs the rest of the output). It runs after rehype-slug
 * (it needs the ids) and after rehype-prompts (whose `data-pd-words` count must never
 * include this button's text), and immediately BEFORE rehype-plates, which must stay
 * the last plugin (`contract.test.ts`). Plates wraps only root-level `pre`/`table`,
 * so it passes these `div`s through, and this walk reads only headings and `<hr>`s:
 * the two orders give identical output (asserted). The block is a `div`, which is
 * not in `BLOCK_SELECTOR` (`@lib/reading`), so the read detector's per-section
 * block count is unchanged.
 */
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Mirrors `src/lib/ref-prefix.ts` (the test asserts they are equal). */
export const REF_PREFIX = "concepts.md#";

/** The most questions one check serves. Mirrors `QC_MAX` in QuickCheck.tsx (asserted). */
export const QC_MAX = 3;

const DEFAULT_REFS_PATH = fileURLToPath(
  new URL("../src/data/question-refs.json", import.meta.url),
);

const HEADING = /^h([1-6])$/;
const TOPIC_PATH = /[\\/]content[\\/]concepts[\\/]([^\\/]+)[\\/]([^\\/]+)\.md$/;

// --- the tally, re-read only when sync rewrites it ----------------------------

const refsCache = new Map(); // path -> { mtimeMs, data }

function loadRefs(path) {
  let mtimeMs;
  try {
    mtimeMs = statSync(path).mtimeMs;
  } catch {
    return {};
  }
  const hit = refsCache.get(path);
  if (hit && hit.mtimeMs === mtimeMs) return hit.data;
  let data = {};
  try {
    data = JSON.parse(readFileSync(path, "utf8")) ?? {};
  } catch {
    data = {};
  }
  refsCache.set(path, { mtimeMs, data });
  return data;
}

/** `"<domain>/<slug>"` for the file being rendered, or null. */
export function topicKeyOf(file) {
  const path = typeof file?.path === "string" ? file.path : "";
  const m = path.match(TOPIC_PATH);
  if (m) return `${m[1]}/${m[2]}`;
  const fm = file?.data?.astro?.frontmatter;
  if (fm && typeof fm.domain === "string" && typeof fm.slug === "string" && fm.domain && fm.slug) {
    return `${fm.domain}/${fm.slug}`;
  }
  return null;
}

// --- tiny hast builders ---------------------------------------------------------

function h(tagName, properties, children = []) {
  return { type: "element", tagName, properties: properties || {}, children };
}
function t(value) {
  return { type: "text", value };
}
function isBlank(node) {
  return !!node && node.type === "text" && node.value.trim() === "";
}
function isHr(node) {
  return !!node && node.type === "element" && node.tagName === "hr";
}

/** The button's text: what the check will serve, never the full tally. */
export function qcLabel(n) {
  const shown = Math.min(Math.max(0, n), QC_MAX);
  return `Quick check · ${shown} question${shown === 1 ? "" : "s"}`;
}

/** The shared placeholder (plan, "Shared DOM/attribute contracts"). */
export function placeholderNode(sectionId, n) {
  const panelId = `qc-panel-${sectionId}`;
  return h(
    "div",
    {
      className: ["qc"],
      "data-qc-section": sectionId,
      "data-qc-count": String(n),
      // The study article is the site's one `data-pagefind-body`; a button label
      // is not a searchable claim about the topic.
      "data-pagefind-ignore": "",
    },
    [
      h(
        "button",
        {
          type: "button",
          className: ["qc__open"],
          "aria-expanded": "false",
          "aria-controls": panelId,
        },
        [
          h("span", { className: ["qc__icon"], "aria-hidden": "true" }, []),
          h("span", { className: ["qc__label"] }, [t(qcLabel(n))]),
          h("span", { className: ["qc__chev"], "aria-hidden": "true" }, []),
        ],
      ),
      h("div", { className: ["qc__panel"], id: panelId, hidden: true }, []),
    ],
  );
}

// --- the walk -----------------------------------------------------------------

/**
 * Root-level headings -> per-H2 question counts and section extents.
 * Exported for the test; the plugin is the only production caller.
 */
export function planSections(children, tally) {
  const heads = [];
  children.forEach((node, i) => {
    if (!node || node.type !== "element") return;
    const m = String(node.tagName).match(HEADING);
    if (!m) return;
    const id = node.properties?.id;
    heads.push({ i, depth: Number(m[1]), id: typeof id === "string" && id ? id : null });
  });

  // sectionOwners, restated: heading id -> owning H2 id.
  const owners = new Map();
  const h2s = [];
  let current = null;
  for (const hd of heads) {
    if (hd.depth < 2) continue; // the H1: owns nothing, ends nothing
    if (hd.depth === 2) {
      current = hd.id;
      h2s.push(hd);
      if (hd.id) owners.set(hd.id, hd.id);
      continue;
    }
    if (current !== null && hd.id) owners.set(hd.id, current);
  }

  const counts = new Map();
  for (const ref of Object.keys(tally || {})) {
    if (!ref.startsWith(REF_PREFIX)) continue;
    const owner = owners.get(ref.slice(REF_PREFIX.length));
    if (owner === undefined) continue;
    const n = Number(tally[ref]);
    if (!Number.isFinite(n) || n <= 0) continue;
    counts.set(owner, (counts.get(owner) ?? 0) + n);
  }

  return h2s.map((hd, k) => ({
    id: hd.id,
    start: hd.i,
    end: k + 1 < h2s.length ? h2s[k + 1].i : children.length,
    count: hd.id ? (counts.get(hd.id) ?? 0) : 0,
  }));
}

/**
 * rehype plugin. Options (tests only): `refs` (an inline tally object) or
 * `refsPath` (a JSON file); the default is `src/data/question-refs.json`.
 */
export default function rehypeSectionChecks(options = {}) {
  return (tree, file) => {
    if (!tree || !Array.isArray(tree.children)) return;
    const key = topicKeyOf(file);
    if (!key) return;
    const all = options.refs ?? loadRefs(options.refsPath ?? DEFAULT_REFS_PATH);
    const tally = all?.[key];
    if (!tally) return;

    const kids = tree.children;
    const pending = planSections(kids, tally).filter((s) => s.id && s.count >= 1);

    // Back to front, so earlier insertion points keep their indices.
    for (let k = pending.length - 1; k >= 0; k--) {
      const sec = pending[k];
      let at = sec.end;
      while (at - 1 > sec.start && (isBlank(kids[at - 1]) || isHr(kids[at - 1]))) at--;
      kids.splice(at, 0, placeholderNode(sec.id, sec.count), t("\n"));
    }
  };
}
