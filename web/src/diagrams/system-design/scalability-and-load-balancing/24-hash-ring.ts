/**
 * Replaces the consistent-hashing flowchart with an interactive ring
 * (concepts.md "Consistent hashing: move only a small part of the keyspace").
 * Positions 100 / 200 / 300 and keys 150 / 250 / 350 are the section's example;
 * the other keys and the virtual-node positions are illustrative.
 */
import type { RingSim } from "../../schema";

const spec: RingSim = {
  id: "scalability-and-load-balancing/24-hash-ring",
  topic: "scalability-and-load-balancing",
  family: "sim",
  sim: "ring",
  title: "A consistent-hashing ring: who owns each key",
  source: { kind: "mermaid", hash: "f0dc0a98d1a8e218", heading: "Consistent hashing: move only a small part of the keyspace" },
  size: 400,
  nodes: [
    { id: "A", pos: 100 },
    { id: "B", pos: 200 },
    { id: "C", pos: 300 },
  ],
  keys: [
    { pos: 150, label: true },
    { pos: 250, label: true },
    { pos: 350, label: true },
    { pos: 20 },
    { pos: 55 },
    { pos: 85 },
    { pos: 120 },
    { pos: 180 },
    { pos: 215 },
    { pos: 270 },
    { pos: 290 },
    { pos: 320 },
    { pos: 375 },
    { pos: 395 },
  ],
  remove: "B",
  vnodes: 4,
  modulo: { key: 14, from: 4, to: 5, keys: 20 },
  captions: {
    base: "Keys and backend positions share a fixed ring of 400 positions. A key moves clockwise to the first backend it meets: 150 goes to B, 250 to C, and 350 wraps around to A.",
    removed:
      "If B disappears, only keys in B's ownership range move to C. With evenly spread nodes and keys, removing one of N backends moves about 1/N of the keys rather than nearly all of them.",
    vnodes:
      "Virtual nodes place each backend at many ring positions, so ownership is smoother. Physical backends alone may land unevenly on the ring.",
    vnodesRemoved:
      "With virtual nodes, B's ranges are scattered, so when B fails its keys spread across several survivors instead of all landing on C.",
    modulo:
      "Changing the divisor changes the answer for most keys, so a scale-out can trigger widespread cache misses or data movement.",
  },
  note: "Illustrative: the ring has 400 positions as in the section; the unlabelled keys and the virtual-node positions are made up to show the pattern. Consistent hashing gives affinity, not health, and one hot key still has one owner.",
};

export default spec;
