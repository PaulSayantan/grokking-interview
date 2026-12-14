/**
 * Display-only re-flow for authored question stems and explanations.
 *
 * `questions.yaml` stores stems and explanations as YAML block scalars that are
 * hard-wrapped near 72–80 columns (about two thirds of all stems). The practice
 * card renders them with `white-space: pre-wrap`, which some stems need for the
 * code they carry, so in any column narrower than the source wrap every hard
 * break prints as a ragged "staircase". `reflowText` joins the soft-wrapped
 * lines of each prose paragraph with a single space and keeps everything else
 * exactly as authored:
 *   - blank lines (paragraph breaks) stay;
 *   - fenced code (``` or ~~~), blank lines included, stays verbatim;
 *   - a line that starts with whitespace (indented code, YAML) stays on its own line;
 *   - a list item (`- `, `* `, `+ `, `1. `, `1) `) starts a new line;
 *   - a line ending in `:` `;` `{` or `}` ends its run, and so does the line
 *     before one starting with `}` `)` or `]` (unfenced code such as
 *     `List<Integer> out = …;` keeps its line breaks).
 *
 * Pure and import-free (safe for client bundles). It changes only the string
 * that is displayed; grading, ids and stored answers never see it.
 */
const FENCE = /^\s*(```|~~~)/;
const LIST_ITEM = /^([-*+]|\d+[.)])\s/;
const ENDS_RUN = /[:;{}]$/;
const CLOSES = /^[}\])]/;

export function reflowText(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let run: string | null = null; // the prose line being joined
  let inFence = false;
  const flush = () => {
    if (run !== null) out.push(run);
    run = null;
  };
  for (const line of lines) {
    if (FENCE.test(line)) {
      flush();
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence || line.trim() === "" || /^\s/.test(line)) {
      flush();
      out.push(line);
      continue;
    }
    if (run !== null && (LIST_ITEM.test(line) || CLOSES.test(line) || ENDS_RUN.test(run.trimEnd()))) {
      flush();
    }
    run = run === null ? line : `${run.trimEnd()} ${line}`;
  }
  flush();
  return out.join("\n");
}

/**
 * Display text for one authored option.
 *
 * Options are meant to be strings, but an unquoted YAML option such as
 * `- Set Cache-Control: no-store on every asset` parses as a one-key mapping
 * (26 options corpus-wide when this was written). Rendering that object as a
 * Preact child throws and takes the whole quiz down. This joins a mapping back
 * into its source text (`key: value`), so the learner sees what was authored.
 * Grading never reads option text (it compares indices), so this is display only.
 */
export function optionText(option: unknown): string {
  if (typeof option === "string") return option;
  if (option == null) return "";
  if (Array.isArray(option)) return option.map(optionText).join(", ");
  if (typeof option === "object") {
    return Object.entries(option as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${optionText(v)}`)
      .join(", ");
  }
  return String(option);
}
