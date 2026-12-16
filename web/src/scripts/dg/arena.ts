/** Balancer arena (render/sim-arena.ts): algorithm buttons, time scrubber and Play. */
import { TICKS, simulate, type Algorithm } from "../../diagrams/sim/arena";
import { out, press, q, qa, setCaption } from "./util";

const STEP_MS = 110;

export function init(fig: HTMLElement): void {
  const algs = qa<HTMLButtonElement>(fig, "button[data-alg]");
  const play = q<HTMLButtonElement>(fig, "button[data-play]");
  const range = q<HTMLInputElement>(fig, 'input[data-k="t"]');
  if (!range) return;
  let frames = simulate((fig.dataset.alg ?? "rr") as Algorithm);
  let timer: number | undefined;

  const draw = () => {
    const t = Number(range.value);
    const f = frames[t - 1];
    for (const col of qa<SVGGElement>(fig, "g.dg-ar-col")) {
      const b = Number(col.dataset.b);
      for (const blk of qa<SVGRectElement>(col, "rect.dg-ar-blk")) blk.classList.toggle("is-on", Number(blk.dataset.n) < f.long[b]);
      const sent = q(col, '[data-k="sent"]');
      if (sent) sent.textContent = String(f.sent[b]);
    }
    out(fig, "t-out", `${((t * 100) / 1000).toFixed(1)} s`);
    fig.dispatchEvent(new CustomEvent("dg:frame", { detail: { frames, t } }));
  };
  const stop = () => {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
    play?.setAttribute("aria-pressed", "false");
    if (play) play.textContent = "Play";
  };
  for (const b of algs) {
    b.addEventListener("click", () => {
      fig.dataset.alg = b.dataset.alg ?? "rr";
      frames = simulate(fig.dataset.alg as Algorithm);
      press(algs, b);
      setCaption(fig, b.dataset.caption);
      draw();
    });
  }
  range.addEventListener("input", () => (stop(), draw()));
  play?.addEventListener("click", () => {
    if (timer !== undefined) return stop();
    if (Number(range.value) >= TICKS) range.value = "1";
    play.setAttribute("aria-pressed", "true");
    play.textContent = "Pause";
    draw();
    timer = window.setInterval(() => {
      if (!fig.isConnected || Number(range.value) >= TICKS) return stop();
      range.value = String(Number(range.value) + 1);
      draw();
    }, STEP_MS);
  });
}
