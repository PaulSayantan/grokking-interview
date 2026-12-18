/**
 * New figure for "Retry amplification, retry budgets and metastable failures":
 * layered retries (3 × 3 × 3 = 27 at the deepest service), one layer's load at
 * a 50% failure chance (1 + 0.5 + 0.25 = 1.75 attempts, 17,500/s at 10,000/s),
 * a 10% retry budget (11,000/s) and an 8,000/s downstream (admit 7,000 + 700).
 */
import type { RetryAmpSim } from "../../schema";

const spec: RetryAmpSim = {
  id: "message-queues-and-async/new-retryamp",
  topic: "message-queues-and-async",
  family: "sim",
  sim: "retryamp",
  title: "How many attempts reach the bottom?",
  source: { kind: "new", heading: "Retry amplification, retry budgets and metastable failures", placement: "end-of-section" },
  layers0: 3,
  attempts0: 3,
  failure0: 0.5,
  originals0: 10000,
  budget: 0.1,
  capacity: 8000,
  captions: {
    layers: "Attempts multiply when each upper-layer retry starts a fresh lower-layer retry sequence. Giving one layer ownership of retries keeps the multiplier at that layer.",
    load: "Even one layer can add a lot of work. Failures in an outage are often correlated, so use measured success and retry rates rather than an independent failure chance.",
    budget: "A retry budget limits retry load across requests. Lower layers must avoid independent retries if you want the same ceiling at the deepest service.",
    capacity: "If the downstream can finish only 8,000 attempts per second, the retry budget alone still leaves too much work. Admitting 7,000 original requests plus up to 700 retries would fit.",
  },
  note: "Three layers of three attempts, the 50% failure chance, 10,000 requests/s, the 10% budget and the 8,000/s downstream are the section's examples. Failures are independent per attempt here, a simplification.",
};

export default spec;
