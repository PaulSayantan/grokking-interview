/**
 * New figure for "Latency numbers every engineer should know". Rows, ratios
 * and the human-scale column come from the appendix section "Latency ratios
 * and request-path implications".
 */
import type { LadderSpec } from "../../schema";

const spec: LadderSpec = {
  id: "fundamentals-and-framework/new-latency-ladder",
  topic: "fundamentals-and-framework",
  family: "ladder",
  title: "Latency numbers on one log scale",
  source: { kind: "new", heading: "Latency numbers every engineer should know", placement: "end-of-section" },
  rows: [
    { op: "L1 cache reference", ns: 0.5, real: "0.5 ns", human: "0.5 s" },
    { op: "Branch misprediction", ns: 5, real: "5 ns", human: "5 s" },
    { op: "L2 cache reference", ns: 7, real: "7 ns", human: "7 s" },
    { op: "Mutex lock and unlock", ns: 25, real: "25 ns", human: "25 s" },
    { op: "Main-memory reference", ns: 100, real: "100 ns", human: "about 1.7 min" },
    { op: "Compress 1 KB with Zippy or Snappy", short: "Compress 1 KB (Snappy)", ns: 3_000, real: "3 µs", human: "about 50 min" },
    { op: "Send 1 KB over a 1 Gbps network", short: "Send 1 KB over 1 Gbps", ns: 10_000, real: "10 µs", human: "about 2.75 hr" },
    { op: "Read 4 KB at random from an SSD", short: "Random 4 KB SSD read", ns: 150_000, real: "150 µs", human: "about 1.7 days" },
    { op: "Read 1 MB sequentially from RAM", short: "Read 1 MB from RAM", ns: 250_000, real: "250 µs", human: "about 3 days" },
    { op: "Round trip within one data center", short: "Data-center round trip", ns: 500_000, real: "0.5 ms", human: "about 6 days" },
    { op: "Read 1 MB sequentially from an SSD", short: "Read 1 MB from SSD", ns: 1_000_000, real: "1 ms", human: "about 11.5 days" },
    { op: "Seek on a spinning hard disk", short: "Hard-disk seek", ns: 10_000_000, real: "10 ms", human: "about 4 months" },
    { op: "Read 1 MB sequentially from a hard disk", short: "Read 1 MB from disk", ns: 20_000_000, real: "20 ms", human: "about 7.5 months" },
    { op: "Round trip from California to the Netherlands", short: "Round trip CA → NL", ns: 150_000_000, real: "150 ms", human: "about 5 years" },
  ],
  budget: { ns: 200_000_000, label: "200 ms p99 budget" },
  compares: [
    {
      id: "budget",
      label: "The budget",
      rows: [13],
      caption: "One cross-continent round trip can consume 150 ms of a 200 ms p99 budget before the service does any work.",
    },
    {
      id: "ram-ssd",
      label: "RAM vs SSD",
      rows: [4, 7],
      caption: "A 100 ns RAM access and a 150 µs random SSD read are about 1,500 times apart.",
    },
    {
      id: "ram-disk",
      label: "RAM vs disk seek",
      rows: [4, 11],
      caption: "A 100 ns RAM access and a 10 ms hard-disk seek are 100,000 times apart.",
    },
    {
      id: "ram-wan",
      label: "RAM vs cross-continent",
      rows: [4, 13],
      caption: "The 150 ms cross-continent trip is 1,500,000 times the RAM access.",
    },
    {
      id: "ssd-disk",
      label: "SSD vs disk seek",
      rows: [7, 11],
      caption: "The random SSD read and the hard-disk seek are about 67 times apart.",
    },
  ],
  humanCaption:
    "Multiply every latency by 10⁹: an L1 cache reference takes half a second, while one California–Netherlands round trip takes about five years.",
  note: "A teaching snapshot from a circa-2012 table: keep the orders of magnitude, then measure the device, load, and route your system uses.",
};

export default spec;
