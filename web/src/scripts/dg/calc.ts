/** Calculator simulations: fleet capacity, flash-sale overload and the token bucket. */
import { formatInt, formatNum } from "../../diagrams/math";
import { concurrency, servers } from "../../diagrams/sim/capacity";
import { admitted, backlog, burst } from "../../diagrams/sim/overload";
import { nums, out, press, q, qa, setCaption } from "./util";

const val = (root: ParentNode, k: string) => Math.max(0, Number(q<HTMLInputElement>(root, `input[data-k="${k}"]`)?.value) || 0);
const set = (root: ParentNode, k: string, v: number) => {
  const el = q<HTMLInputElement>(root, `input[data-k="${k}"]`);
  if (el) el.value = String(v);
};

export function initCapacity(fig: HTMLElement): void {
  const [fleet, little] = qa<HTMLElement>(fig, ".dg-sim-panel");
  if (!fleet || !little) return;
  const calcFleet = () => {
    const r = servers(val(fleet, "peak"), val(fleet, "per"), val(fleet, "target") / 100, Math.round(val(fleet, "spares")));
    out(fleet, "planned", formatNum(r.perPlanned));
    out(fleet, "serving", formatInt(r.serving));
    out(fleet, "total", formatInt(r.total));
  };
  const calcLittle = () => {
    const r = concurrency(val(little, "rps"), val(little, "lat"), val(little, "limit"));
    out(little, "inflight", formatNum(r.inFlight));
    out(little, "instances", formatInt(r.instances));
  };
  for (const i of qa<HTMLInputElement>(fleet, "input")) i.addEventListener("input", () => (press(qa(fleet, "button[data-preset]"), null), calcFleet()));
  for (const i of qa<HTMLInputElement>(little, "input")) i.addEventListener("input", () => (press(qa(little, "button[data-little]"), null), calcLittle()));
  const presets = qa<HTMLButtonElement>(fleet, "button[data-preset]");
  for (const b of presets) {
    b.addEventListener("click", () => {
      const [peak, per, target, spares] = nums(b.dataset.v);
      set(fleet, "peak", peak);
      set(fleet, "per", per);
      set(fleet, "target", Math.round(target * 1000) / 10);
      set(fleet, "spares", spares);
      press(presets, b);
      out(fleet, "fleet-cap", b.dataset.caption ?? "");
      calcFleet();
    });
  }
  const lp = qa<HTMLButtonElement>(little, "button[data-little]");
  for (const b of lp) {
    b.addEventListener("click", () => {
      const [rps, lat, limit] = nums(b.dataset.v);
      set(little, "rps", rps);
      set(little, "lat", lat);
      set(little, "limit", limit);
      press(lp, b);
      out(little, "little-cap", b.dataset.caption ?? "");
      calcLittle();
    });
  }
}

export function initOverload(fig: HTMLElement): void {
  const buttons = qa<HTMLButtonElement>(fig, "button[data-policy]");
  const range = q<HTMLInputElement>(fig, 'input[data-k="t"]');
  if (!range) return;
  const cap = Number(range.dataset.cap);
  const arr = Number(range.dataset.arr);
  const plots = qa<SVGSVGElement>(fig, "svg[data-geom]").map((svg) => ({ svg, g: nums(svg.dataset.geom) }));
  const update = () => {
    const t = Number(range.value);
    const shed = fig.dataset.policy === "shed";
    const waiting = shed ? 0 : backlog(arr, cap, t);
    for (const { svg, g } of plots) {
      const [x0, x1, , yBot, tMax, yMax] = g;
      const yTop = g[2];
      const x = (x0 + (t / tMax) * (x1 - x0)).toFixed(1);
      const y = (yBot - (waiting / yMax) * (yBot - yTop)).toFixed(1);
      q(svg, ".dg-dot")?.setAttribute("cx", x);
      q(svg, ".dg-dot")?.setAttribute("cy", y);
      const guide = q(svg, ".dg-guide");
      guide?.setAttribute("x1", x);
      guide?.setAttribute("x2", x);
      guide?.setAttribute("y1", y);
      for (const p of qa<SVGPathElement>(svg, ".dg-ov-line")) p.classList.toggle("is-on", p.dataset.policy === fig.dataset.policy);
    }
    out(fig, "t-out", `${t} s`);
    out(fig, "backlog", formatInt(waiting));
    out(fig, "rejected", formatInt(shed ? admitted(arr, cap).reject : 0));
  };
  for (const b of buttons) {
    b.addEventListener("click", () => {
      fig.dataset.policy = b.dataset.policy ?? "accept";
      press(buttons, b);
      setCaption(fig, b.dataset.caption);
      update();
    });
  }
  range.addEventListener("input", update);
}

export function initBucket(fig: HTMLElement): void {
  const range = q<HTMLInputElement>(fig, 'input[data-k="burst"]');
  if (!range) return;
  const size = Number(range.dataset.size);
  const rate = Number(range.dataset.rate);
  range.addEventListener("input", () => {
    const n = Number(range.value);
    const b = burst(n, size, rate);
    out(fig, "burst-out", `${n} requests`);
    for (const [k, ok] of [
      ["tb", b.bucket],
      ["q", b.quota],
    ] as const) {
      q<HTMLElement>(fig, `.dg-meter[data-k="${k}"]`)?.style.setProperty("--ok", `${n ? ((ok / n) * 100).toFixed(1) : 0}%`);
      out(fig, `${k}-ok`, formatInt(ok));
      out(fig, `${k}-no`, formatInt(n - ok));
    }
  });
}
