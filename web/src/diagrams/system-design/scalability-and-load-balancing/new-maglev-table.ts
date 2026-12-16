/**
 * New figure for "Maglev: make independent L4 balancers agree": two balancers
 * build the same lookup table from the same backend set, then rebuild it when
 * a backend leaves. Table size, backends and hash are illustrative.
 */
import type { MaglevSim } from "../../schema";

const spec: MaglevSim = {
  id: "scalability-and-load-balancing/new-maglev-table",
  topic: "scalability-and-load-balancing",
  family: "sim",
  sim: "maglev",
  title: "Identical lookup tables on independent balancers",
  source: { kind: "new", heading: "Maglev: make independent L4 balancers agree", placement: "end-of-section" },
  backends: ["A", "B", "C", "D", "E"],
  m: 31,
  remove: "E",
  flowSlot: 5,
  captions: {
    base: "Maglev builds a deterministic lookup table from the same backend set on every balancer. Flow X hashes to the same slot on balancer A and balancer B, so both choose backend C without sharing per-flow records.",
    removed:
      "When backend membership changes, each balancer rebuilds the table. E's slots must move and a few other slots shift too: the design limits how many flows move, but it cannot promise zero disruption.",
  },
  note: "Illustrative: five backends, a 31-slot table and a toy hash; production tables are much larger. A balancer still uses its local connection record first when one exists. Maglev handles transport flows; it is not an HTTP path router.",
};

export default spec;
