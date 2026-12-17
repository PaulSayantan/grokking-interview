/**
 * Replaces the CAP partition flowchart (concepts.md "CAP theorem
 * fundamentals"): two payment replicas in Virginia, one in Oregon, and the
 * link between the regions fails. Modes take each answer to "What does Oregon
 * promise?". The globe traces the client's read to Oregon and the broken
 * Virginia–Oregon link; the client's placement is illustrative. Phones: one
 * centred column; the CP branch drops straight down, the AP branch runs down a
 * right gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "cap-theorem-and-consistency/01-cap-partition",
  topic: "cap-theorem-and-consistency",
  family: "flow",
  title: "What does Oregon promise when the link fails?",
  source: { kind: "mermaid", hash: "0f0cbad9e2b01006", heading: "CAP theorem fundamentals" },
  w: 600,
  h: 296,
  nodes: [
    { id: "link", x: 180, y: 4, w: 240, h: 40, shape: "pill", lines: ["Virginia and Oregon lose contact"] },
    { id: "read", x: 165, y: 72, w: 270, h: 44, lines: ["Client asks Oregon for the balance"] },
    { id: "choice", x: 185, y: 144, w: 230, h: 52, shape: "decision", lines: ["What does Oregon promise?"] },
    { id: "c", x: 20, y: 236, w: 210, h: 56, lines: ["Wait or reject", "if it cannot safely read"] },
    { id: "a", x: 370, y: 236, w: 210, h: 56, tone: "warn", lines: ["Return local balance", "possibly stale"] },
  ],
  edges: [
    { from: "link", to: "read", d: "M300 44 V70" },
    { from: "read", to: "choice", d: "M300 116 V142" },
    { from: "choice", to: "c", label: "Preserve linearizability", d: "M185 170 H125 V234", lx: 177, ly: 162, lanchor: "end" },
    { from: "choice", to: "a", label: "Keep the read available", d: "M415 170 H475 V234", lx: 423, ly: 162, lanchor: "start" },
  ],
  narrow: {
    w: 340,
    h: 420,
    nodes: {
      link: { x: 30, y: 4, w: 240, h: 40 },
      read: { x: 15, y: 72, w: 270, h: 44 },
      choice: { x: 35, y: 144, w: 230, h: 52 },
      c: { x: 45, y: 252, w: 210, h: 56 },
      a: { x: 45, y: 352, w: 210, h: 56 },
    },
    edges: [
      { d: "M150 44 V70" },
      { d: "M150 116 V142" },
      { d: "M150 196 V250", lx: 158, ly: 228, lanchor: "start" },
      { d: "M265 170 H318 V380 H257", lx: 328, ly: 275, lrot: true },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Oregon promises",
      label: "Both choices",
      on: ["link", "read", "choice", "c", "a"],
      caption:
        "Virginia can still accept a debit if its two replicas form a majority. Oregon has the old balance and cannot tell whether a debit just happened.",
    },
    {
      id: "cp",
      group: "Oregon promises",
      label: "Linearizability (CP)",
      on: ["link", "read", "choice", "c"],
      caption:
        "A CP operation refuses or delays work it cannot perform safely: a read after the debit cannot return the earlier balance. A timeout or refusal caused by the partition gives up availability for that request.",
    },
    {
      id: "ap",
      group: "Oregon promises",
      label: "Availability (AP)",
      on: ["link", "read", "choice", "a"],
      caption:
        "An AP operation keeps serving through the partition and can return stale data. Oregon must answer even if it cannot contact Virginia.",
    },
  ],
  view3d: {
    family: "globe",
    sites: {
      link: { lat: 38.9, lon: -77.5, label: "Virginia: two replicas", eyebrow: "Majority", anchor: [-0.06, 1.15] },
      read: { lat: 37.8, lon: -122.4, label: "Client", eyebrow: "Read", illustrative: true, anchor: [1.06, -0.3] },
      choice: { lat: 45.6, lon: -121.2, label: "Oregon: one replica", eyebrow: "Cut off", anchor: [1.06, 1.15] },
    },
    legs: {
      all: [["read", "choice"]],
      cp: [["read", "choice"]],
      ap: [["read", "choice"]],
    },
    failing: {
      all: [["link", "choice"]],
      cp: [["link", "choice"]],
      ap: [["link", "choice"]],
    },
  },
  text: [
    "Virginia and Oregon lose contact → Client asks Oregon for the balance",
    "Client asks Oregon for the balance → What does Oregon promise?",
    "What does Oregon promise? → Wait or reject if it cannot safely read (Preserve linearizability)",
    "What does Oregon promise? → Return local balance, possibly stale (Keep the read available)",
    "Globe: the client's read reaches Oregon while the Virginia–Oregon link is down. The client's placement is illustrative.",
  ],
};

export default spec;
