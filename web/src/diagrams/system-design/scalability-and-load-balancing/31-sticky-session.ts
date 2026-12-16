/**
 * Replaces the sticky-session sequence (concepts.md "Sticky sessions and
 * session affinity"). Step captions come from that section's cart example,
 * its cookie paragraph, and its reassignment paragraph.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/31-sticky-session",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "Affinity keeps the cart until its node fails",
  source: { kind: "mermaid", hash: "5dbeb371504605f9", heading: "Sticky sessions and session affinity" },
  participants: [
    { id: "c", label: "Browser" },
    { id: "l", label: "Load balancer" },
    { id: "a", label: "Node A" },
    { id: "b", label: "Node B" },
  ],
  intro:
    "Session affinity, also called a sticky session, keeps routing a client's requests to the same backend while that backend is eligible. Here node A keeps the cart in its own memory.",
  steps: [
    { from: "c", to: "l", label: "Add item to cart", caption: "A shopper adds an item to a cart." },
    { from: "l", to: "a", label: "Choose node A", caption: "The load balancer places the request on node A." },
    {
      from: "a",
      to: "l",
      label: "Save cart in local memory",
      reply: true,
      caption: "Node A saves the cart in memory. No other node has a way to read A's memory.",
    },
    {
      from: "l",
      to: "c",
      label: "Return response with affinity cookie",
      reply: true,
      caption: "At Layer 7, the load balancer can issue its own cookie, such as AWSALB, or use an application cookie.",
    },
    {
      from: "c",
      to: "l",
      label: "View cart with cookie",
      caption: "The browser sends the cookie on later requests.",
    },
    {
      from: "l",
      to: "a",
      label: "Route back to A",
      caption: "The balancer uses the cookie to select the original backend, node A.",
    },
    {
      from: "a",
      to: "l",
      label: "Cart contains the item",
      reply: true,
      caption: "Because the request reached A again, the cart in A's memory still contains the item.",
    },
    { from: "l", to: "c", label: "Show cart", reply: true, caption: "The browser shows the cart." },
    {
      kind: "note",
      over: ["l", "a"],
      text: "Node A fails and leaves the pool",
      tone: "bad",
      caption: "Affinity usually expires after a configured period, but a failed or removed backend can force reassignment sooner.",
    },
    { from: "c", to: "l", label: "View cart again", caption: "The browser asks for the cart again." },
    {
      from: "l",
      to: "b",
      label: "Choose a healthy node",
      caption: "A is no longer eligible, so the balancer reassigns the session to a healthy node, B.",
    },
    {
      from: "b",
      to: "l",
      label: "Cart state is unavailable",
      reply: true,
      caption: "Moving the request leaves any state stored only on A behind. B has no way to read A's memory.",
    },
    {
      from: "l",
      to: "c",
      label: "Return result from B",
      reply: true,
      caption: "B may show an empty cart. If the cart lived in a shared store, B could read it after reassignment.",
    },
  ],
};

export default spec;
