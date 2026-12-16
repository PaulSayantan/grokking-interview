/**
 * New figure for "Put the latency numbers in order": the section's planning
 * table on one log scale. Ranges ("~16–100 µs") draw as a lighter segment
 * from the low to the high end. Compare captions quote the section's two
 * ratios and its "What it tells you" column. No human-scale view: the
 * source has none.
 */
import type { LadderSpec } from "../../schema";

const spec: LadderSpec = {
  id: "caching-and-cdn/new-latency-ladder",
  topic: "caching-and-cdn",
  family: "ladder",
  title: "Latency numbers in order, on one log scale",
  source: { kind: "new", heading: "Put the latency numbers in order", placement: "after-heading" },
  maxNs: 3e8,
  rows: [
    { op: "L1/L2 CPU cache reference", short: "L1/L2 CPU cache", ns: 1, real: "~1 ns" },
    { op: "Main memory (RAM) reference", short: "Main memory (RAM)", ns: 100, real: "~100 ns" },
    { op: "Read 1 MB sequentially from RAM", short: "Read 1 MB from RAM", ns: 3_000, nsMax: 10_000, real: "~3–10 µs" },
    { op: "SSD random read", ns: 16_000, nsMax: 100_000, real: "~16–100 µs" },
    { op: "Redis/Memcached GET, same DC", short: "Redis/Memcached GET", ns: 200_000, nsMax: 1_000_000, real: "~0.2–1 ms" },
    { op: "Round trip within one datacenter", short: "Datacenter round trip", ns: 500_000, real: "~0.5 ms" },
    { op: "Spinning-disk seek", ns: 5_000_000, nsMax: 10_000_000, real: "~5–10 ms" },
    { op: "RDBMS indexed query", ns: 1_000_000, nsMax: 10_000_000, real: "~1–10 ms" },
    { op: "Round trip from US East to Europe", short: "US East ↔ Europe", ns: 80_000_000, nsMax: 100_000_000, real: "~80–100 ms" },
    { op: "Round trip from the US to India/Australia", short: "US ↔ India/Australia", ns: 150_000_000, nsMax: 250_000_000, real: "~150–250 ms" },
  ],
  compares: [
    {
      id: "ram-disk",
      label: "RAM vs disk seek",
      rows: [1, 6],
      caption: "A 100 ns memory reference is about 100,000 times faster than a 10 ms disk seek.",
    },
    {
      id: "dc-wan",
      label: "Datacenter vs intercontinental",
      rows: [5, 8],
      caption: "A 0.5 ms datacenter round trip is about 200 times faster than a 100 ms intercontinental round trip.",
    },
    {
      id: "cache-db",
      label: "Remote cache vs database",
      rows: [4, 7],
      caption:
        "Even a nearby remote cache has network latency: network and system-call overhead often dominate a GET, while an indexed query varies widely and rises under load.",
    },
    {
      id: "cdn",
      label: "Why a CDN",
      rows: [9],
      caption: "A 150–250 ms round trip from the US to India or Australia is a major reason to use a CDN or edge service.",
    },
  ],
  note: 'Rough planning values, often called the "Jeff Dean numbers," updated for 2020s hardware. Compare orders of magnitude; measure your hardware, queries, network path, and load before sizing a system.',
};

export default spec;
