import { describe, expect, it } from "vitest";
import { optionText, reflowText } from "./reflow";

describe("reflowText (display-only re-flow of hard-wrapped YAML text)", () => {
  it("joins the soft-wrapped lines of a prose paragraph with one space", () => {
    expect(
      reflowText(
        "What is the primary reason a CDN reduces\nlatency in a way that an in-memory\ncache cannot?",
      ),
    ).toBe("What is the primary reason a CDN reduces latency in a way that an in-memory cache cannot?");
  });

  it("keeps blank lines as paragraph breaks", () => {
    expect(reflowText("One\ntwo.\n\nThree\nfour.")).toBe("One two.\n\nThree four.");
  });

  it("keeps fenced code verbatim, blank lines included", () => {
    const src = "Given this step,\nwhat happens?\n\n```yaml\n- uses: a\n\n  with:\n    key: b\n```\nAfter\nthe fence.";
    expect(reflowText(src)).toBe(
      "Given this step, what happens?\n\n```yaml\n- uses: a\n\n  with:\n    key: b\n```\nAfter the fence.",
    );
  });

  it("keeps indented lines on their own line", () => {
    const src = "Given this Terraform,\nwhich finding?\n\nresource \"x\" {\n  type = \"ingress\"\n}";
    expect(reflowText(src)).toBe(
      "Given this Terraform, which finding?\n\nresource \"x\" {\n  type = \"ingress\"\n}",
    );
  });

  it("starts a new line at every list item, and joins a list item's own continuation", () => {
    expect(reflowText("Pick one:\n- first\noption\n- second\n1. third\n2) fourth")).toBe(
      "Pick one:\n- first option\n- second\n1. third\n2) fourth",
    );
  });

  it("leaves unfenced code lines that end in ; : { } (or close a bracket) unjoined", () => {
    const src = "Consider:\nList<Integer> nums = List.of(1, 2);\nint r = nums.stream().reduce(10, Integer::sum);\nWhy is 10 a bug?";
    expect(reflowText(src)).toBe(src);
    expect(reflowText("if (x) {\nrun();\n}")).toBe("if (x) {\nrun();\n}");
  });

  it("joins a line that ends in '=' (an operator split across the wrap)", () => {
    expect(reflowText("@Transactional(noRollbackFor =\nIllegalStateException.class)?")).toBe(
      "@Transactional(noRollbackFor = IllegalStateException.class)?",
    );
  });

  it("is a no-op on single-line text and normalises CRLF", () => {
    expect(reflowText("Already one line.")).toBe("Already one line.");
    expect(reflowText("a\r\nb")).toBe("a b");
    expect(reflowText("")).toBe("");
  });
});

describe("optionText (display text for an authored option)", () => {
  it("passes strings through", () => {
    expect(optionText("no-store")).toBe("no-store");
  });

  it("re-joins an unquoted YAML `key: value` option that parsed as a mapping", () => {
    expect(optionText({ "Set Cache-Control": "no-store on every asset" })).toBe(
      "Set Cache-Control: no-store on every asset",
    );
    expect(optionText({ 'Return 200 OK carrying a {"rateLimited"': 'true} flag' })).toBe(
      'Return 200 OK carrying a {"rateLimited": true} flag',
    );
    expect(optionText({ "email_verified": true })).toBe("email_verified: true");
  });

  it("never throws on odd shapes", () => {
    expect(optionText(null)).toBe("");
    expect(optionText(undefined)).toBe("");
    expect(optionText(42)).toBe("42");
    expect(optionText(["a", "b"])).toBe("a, b");
  });
});
