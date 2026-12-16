/**
 * New figure closing the algorithm walk-through (end of "Power of two
 * choices"): the same illustrative request stream placed by round robin,
 * weighted round robin, least connections and P2C. Captions come from the
 * algorithm sections; the stream itself is illustrative (see the note).
 */
import type { ArenaSim } from "../../schema";

const spec: ArenaSim = {
  id: "scalability-and-load-balancing/new-balancer-arena",
  topic: "scalability-and-load-balancing",
  family: "sim",
  sim: "arena",
  title: "Four algorithms, one request stream",
  source: { kind: "new", heading: "Power of two choices: sample instead of ranking the whole fleet", placement: "end-of-section" },
  initial: "rr",
  // 3D: backends across, recent ticks receding in depth (spec §3.4 "bars").
  view3d: { family: "bars" },
  algorithms: [
    {
      id: "rr",
      label: "Round robin",
      caption:
        "Round robin sends each new request to the next backend in order. It cannot see that A remains busy, so in this stream every long request lands on A while the others finish quickly.",
    },
    {
      id: "wrr",
      label: "Weighted RR",
      caption:
        "With weights A=1, B=1, C=1, D=2, D receives two-fifths of the requests. The weights describe expected capacity rather than current load.",
    },
    {
      id: "lc",
      label: "Least connections",
      caption:
        "Least connections sends new work to the backend with the fewest active connections, so a backend holding long-lived work receives less while the others catch up.",
    },
    {
      id: "p2c",
      label: "P2C",
      caption:
        "Power of two choices picks two backends at random and sends the request to the less loaded one: two load readings per decision instead of a fleet-wide ranking.",
    },
  ],
  note: "Illustrative simulation with a fixed seed: 2 requests every 100 ms for 6 seconds; every eighth request runs 30 seconds (the section's example duration) and the rest finish at once. Towers count long requests still in flight.",
};

export default spec;
