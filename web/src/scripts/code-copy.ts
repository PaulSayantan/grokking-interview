/**
 * code-copy.ts — the language bar and Copy button on `.prose` code blocks
 * (Task 1.2, spec §4 "Prose"). Included once, by the study page.
 *
 * PROGRESSIVE ENHANCEMENT. The server HTML is a plain Shiki `<pre>`. This script
 * prepends a `<span class="code-bar">` to each one: the language (Shiki's
 * `data-language`, else a `language-*` class, else "text") and a real
 * `<button>`. Without JS there is no bar and no dead button. The bar goes INSIDE
 * the pre, not around or beside it; global.css's `.code-bar` comment says why
 * (the frozen `.prose > pre` bleed rule and the reading tracker's root-level
 * blocks both depend on the pre staying where it is). Every element is phrasing
 * content (`span`, `button`, `svg`), so the pre stays valid.
 *
 * IDEMPOTENT. A pre is marked `data-code-bar` once it has a bar and is skipped
 * after that. The click listener and the `astro:page-load` hook are bound once
 * per window (`__ipCodeCopy`), so running again after a ClientRouter swap, or
 * loading the module twice, adds nothing. One delegated listener serves every
 * block on every page, so a swapped-in page needs no rebinding.
 *
 * COPY. `navigator.clipboard.writeText` in a secure context; else a hidden
 * textarea and `execCommand("copy")`; else the code is selected so ⌘C / Ctrl+C
 * finishes the job, and the status says so. The text is the `<code>`'s
 * `textContent`, so the bar's own words are never copied.
 *
 * ANNOUNCEMENT. One polite `role="status"` region per document, created on the
 * FIRST copy, so a page nobody copies from gains no live region (CONTRACT.md
 * §11.7 keeps the reveal UI's as the page's only one by default). The button's
 * label also reads "Copied" for a moment. No key is bound: the button is a
 * button, so Enter and Space already work (spec §6, no single-key shortcuts).
 */

interface CodeCopyWindow extends Window {
  __ipCodeCopy?: boolean;
}

const PRE_SELECTOR = ".prose pre.astro-code, .prose pre[data-language]";
const STATUS_ID = "code-copy-status";
const RESET_MS = 1600;
const SVG_NS = "http://www.w3.org/2000/svg";

/** Per-button "Copied" reset timers. Kept off the DOM on purpose. */
const resetTimers = new WeakMap<HTMLButtonElement, number>();

function languageOf(pre: HTMLElement): string {
  const attr = pre.getAttribute("data-language")?.trim();
  if (attr) return attr;
  const classes = `${pre.className} ${pre.querySelector("code")?.className ?? ""}`;
  const m = classes.match(/(?:^|\s)language-([\w#+.-]+)/);
  return m ? m[1] : "text";
}

function copyIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", "code-bar__icon");
  const rect = document.createElementNS(SVG_NS, "rect");
  for (const [k, v] of Object.entries({ x: "8", y: "8", width: "13", height: "13", rx: "2" })) {
    rect.setAttribute(k, v);
  }
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2");
  svg.append(rect, path);
  return svg;
}

function enhance(): void {
  document.querySelectorAll<HTMLElement>(PRE_SELECTOR).forEach((pre) => {
    if (pre.classList.contains("mermaid") || pre.hasAttribute("data-code-bar")) return;
    if (!pre.querySelector("code")) return;

    const bar = document.createElement("span");
    bar.className = "code-bar";

    const lang = document.createElement("span");
    lang.className = "code-bar__lang";
    lang.textContent = languageOf(pre);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "code-bar__copy";
    btn.setAttribute("data-code-copy", "");
    const label = document.createElement("span");
    label.className = "code-bar__label";
    label.textContent = "Copy";
    // Accessible name "Copy code" (visible "Copy" first, so label-in-name holds).
    const hint = document.createElement("span");
    hint.className = "sr-only";
    hint.textContent = " code";
    btn.append(copyIcon(), label, hint);

    bar.append(lang, btn);
    pre.setAttribute("data-code-bar", "");
    pre.prepend(bar);
  });
}

function announce(message: string): void {
  let region = document.getElementById(STATUS_ID);
  if (!region) {
    region = document.createElement("div");
    region.id = STATUS_ID;
    region.className = "sr-only";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    region.setAttribute("aria-atomic", "true");
    document.body.append(region);
  }
  // Clear, then fill on a later tick: a region that was just inserted, or that
  // already holds the same sentence, is otherwise not re-announced.
  region.textContent = "";
  const target = region;
  window.setTimeout(() => {
    target.textContent = message;
  }, 100);
}

function legacyCopy(text: string): boolean {
  const previous = document.activeElement as HTMLElement | null;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.setAttribute("aria-hidden", "true");
  area.style.cssText =
    "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    // Deprecated, but it is the only path left when the async API is absent
    // (an insecure context) or refuses (a denied permission).
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  previous?.focus({ preventScroll: true });
  return ok;
}

async function writeClipboard(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy path.
    }
  }
  return legacyCopy(text);
}

function selectContents(node: Node): void {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** The same test BaseLayout's keycap uses ("⌘K" on Apple, "Ctrl K" elsewhere). */
function isApple(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
}

async function onClick(event: MouseEvent): Promise<void> {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const btn = target.closest<HTMLButtonElement>("button[data-code-copy]");
  if (!btn) return;
  const code = btn.closest("pre")?.querySelector("code");
  if (!code) return;

  const label = btn.querySelector(".code-bar__label");
  if (await writeClipboard(code.textContent ?? "")) {
    btn.setAttribute("data-copied", "");
    if (label) label.textContent = "Copied";
    announce("Copied to clipboard");
    window.clearTimeout(resetTimers.get(btn));
    resetTimers.set(
      btn,
      window.setTimeout(() => {
        btn.removeAttribute("data-copied");
        if (label) label.textContent = "Copy";
      }, RESET_MS),
    );
  } else {
    selectContents(code);
    announce(`Copy is not available here. The code is selected: press ${isApple() ? "Command" : "Control"} C.`);
  }
}

const w = window as CodeCopyWindow;
if (!w.__ipCodeCopy) {
  w.__ipCodeCopy = true;
  document.addEventListener("click", (event) => {
    void onClick(event);
  });
  document.addEventListener("astro:page-load", enhance);
}
// The first page may already have fired `astro:page-load` before this module
// ran; `enhance` is idempotent, so running it now as well is safe.
enhance();
