/** Scaling-curve simulation (render/sim-scaling.ts): model buttons and the server slider. */
import { formatInt, formatNum } from "../../diagrams/math";
import { capacity, scalingExtra, type ScalingModel } from "../../diagrams/sim/scaling";
import { nums, out, press, q, qa, setCaption } from "./util";

export function init(fig: HTMLElement): void {
  const buttons = qa<HTMLButtonElement>(fig, "button[data-model]");
  const range = q<HTMLInputElement>(fig, 'input[data-k="n"]');
  if (!range) return;
  const target = Number(range.dataset.target);
  const per = Number(range.dataset.per);
  let cur = buttons.find((b) => b.getAttribute("aria-pressed") === "true") ?? buttons[0];
  const plots = qa<SVGSVGElement>(fig, "svg[data-geom]").map((svg) => ({ svg, g: nums(svg.dataset.geom) }));

  const update = () => {
    const m = JSON.parse(cur.dataset.m ?? '{"kind":"linear"}') as ScalingModel;
    const n = Number(range.value);
    const c = capacity(m, n);
    for (const { svg, g } of plots) {
      const [x0, x1, yTop, yBot, maxN, yMax] = g;
      const x = (x0 + (n / maxN) * (x1 - x0)).toFixed(1);
      const y = (yBot - (Math.min(c, yMax) / yMax) * (yBot - yTop)).toFixed(1);
      q(svg, ".dg-dot")?.setAttribute("cx", x);
      q(svg, ".dg-dot")?.setAttribute("cy", y);
      const guide = q(svg, ".dg-guide");
      guide?.setAttribute("x1", x);
      guide?.setAttribute("x2", x);
      guide?.setAttribute("y1", y);
      for (const p of qa<SVGElement>(svg, "[data-model]")) p.classList.toggle("is-on", p.dataset.model === cur.dataset.model);
    }
    out(fig, "n-out", String(n));
    out(fig, "cap", formatNum(c));
    out(fig, "qps", formatInt(Math.round((c * per) / 100) * 100));
    out(fig, "extra", scalingExtra(m, target, Number(range.max)));
  };
  for (const b of buttons) {
    b.addEventListener("click", () => {
      cur = b;
      press(buttons, b);
      setCaption(fig, b.dataset.caption);
      update();
    });
  }
  range.addEventListener("input", update);
}
