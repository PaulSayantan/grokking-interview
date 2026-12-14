import katex from "katex";
import { visit } from "unist-util-visit";

/**
 * remark-katex — render math to KaTeX HTML at BUILD time (no client JS).
 *
 * Syntax is GitHub's, so concepts.md also renders on github.com:
 *   display:  a fenced block with info string `math`
 *   inline:   $`a^2 + b^2`$   (dollar, backtick, TeX, backtick, dollar)
 *
 * ponytail: bare `$...$` is deliberately NOT supported. ~136 prose lines use `$`
 * for money ("$5 bet", "$0.008 = $176/month"); remark-math would turn those into
 * garbage math. The backtick form cannot collide: the TeX is an inlineCode node.
 *
 * A TeX error fails the build with the file path, like the concepts-entry guard.
 * Runs as a REMARK plugin before Shiki, so Shiki never sees a `math` fence.
 */
function render(tex, displayMode, file) {
  try {
    return katex.renderToString(tex, { displayMode, throwOnError: true, output: "htmlAndMathml" });
  } catch (err) {
    throw new Error(`[remark-katex] ${file?.path ?? "unknown file"}: ${err.message}\n  TeX: ${tex}`);
  }
}

export default function remarkKatex() {
  return (tree, file) => {
    visit(tree, "code", (node) => {
      if (node.lang !== "math") return;
      node.type = "html";
      node.value = `<div class="math-display">${render(node.value || "", true, file)}</div>`;
      delete node.lang;
      delete node.meta;
    });

    visit(tree, "inlineCode", (node, index, parent) => {
      if (!parent || index == null) return;
      const prev = parent.children[index - 1];
      const next = parent.children[index + 1];
      if (prev?.type !== "text" || next?.type !== "text") return;
      if (!prev.value.endsWith("$") || !next.value.startsWith("$")) return;
      prev.value = prev.value.slice(0, -1);
      next.value = next.value.slice(1);
      parent.children[index] = { type: "html", value: render(node.value, false, file) };
    });
  };
}
