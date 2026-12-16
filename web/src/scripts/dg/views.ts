/**
 * View-switching simulations whose every state is pre-rendered at build time:
 * the hash ring (members × placement) and the Maglev table (all | removed).
 */
import { out, press, q, qa, setCaption } from "./util";

export function initRing(fig: HTMLElement): void {
  const members = qa<HTMLButtonElement>(fig, "button[data-members]");
  const place = qa<HTMLButtonElement>(fig, "button[data-place]");
  let m = "all";
  let p = "one";
  const show = () => {
    const key = `${m}-${p}`;
    fig.dataset.view = key;
    for (const v of qa<SVGGElement>(fig, "g.dg-ring-view")) v.classList.toggle("is-shown", v.dataset.view === key);
    const v = q<SVGGElement>(fig, `g.dg-ring-view[data-view="${key}"]`);
    setCaption(fig, v?.dataset.caption);
    out(fig, "moved", v?.dataset.moved ?? "0");
  };
  for (const b of members) b.addEventListener("click", () => ((m = b.dataset.members ?? "all"), press(members, b), show()));
  for (const b of place) b.addEventListener("click", () => ((p = b.dataset.place ?? "one"), press(place, b), show()));
}

export function initMaglev(fig: HTMLElement): void {
  const buttons = qa<HTMLButtonElement>(fig, "button[data-members]");
  for (const b of buttons) {
    b.addEventListener("click", () => {
      press(buttons, b);
      const key = b.dataset.members ?? "all";
      fig.dataset.state = key;
      for (const s of qa<HTMLElement>(fig, ".dg-mg-state")) s.classList.toggle("is-shown", s.dataset.state === key);
      setCaption(fig, q<HTMLElement>(fig, `.dg-mg-state[data-state="${key}"]`)?.dataset.caption);
    });
  }
}
