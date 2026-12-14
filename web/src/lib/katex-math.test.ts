import { describe, it, expect } from "vitest";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkKatex from "../../plugins/remark-katex.mjs";

function run(md: string) {
  const processor = unified().use(remarkParse).use(remarkKatex);
  return processor.runSync(processor.parse(md)) as any;
}
const html = (tree: any) => JSON.stringify(tree);

describe("remark-katex", () => {
  it("renders a ```math fence as display math", () => {
    const tree = run("```math\n\\frac{1}{s}\n```\n");
    expect(tree.children[0].type).toBe("html");
    expect(tree.children[0].value).toContain('class="math-display"');
    expect(tree.children[0].value).toContain("katex-display");
  });

  it("renders $`...`$ inline and strips both dollars", () => {
    const p = run("Speedup is $`1/s`$ at most.").children[0];
    expect(p.children.map((c: any) => c.type)).toEqual(["text", "html", "text"]);
    expect(p.children[0].value).toBe("Speedup is ");
    expect(p.children[2].value).toBe(" at most.");
    expect(p.children[1].value).toContain('class="katex"');
  });

  it("leaves money and ordinary inline code alone", () => {
    const tree = run("A $5 bet costs $0.008 = $176. Use `$2a$` vs `$2b$` hashes.");
    expect(html(tree)).not.toContain("katex");
    expect(html(tree)).toContain("$5 bet costs $0.008 = $176.");
  });

  it("fails loudly on bad TeX, naming the file", () => {
    const processor = unified().use(remarkParse).use(remarkKatex);
    const file: any = { path: "topics/x/concepts.md" };
    expect(() => processor.runSync(processor.parse("```math\n\\frac{1\n```\n"), file)).toThrow(/topics\/x\/concepts\.md/);
  });
});
