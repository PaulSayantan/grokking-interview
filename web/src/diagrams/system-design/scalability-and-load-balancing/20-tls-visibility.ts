/**
 * Replaces the TLS pass-through / termination sequence (concepts.md "TLS
 * decides what the balancer can see"). The diagram's alt / else branches are
 * frames; narration comes from that section's two numbered designs.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/20-tls-visibility",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "TLS pass-through versus termination at the proxy",
  source: { kind: "mermaid", hash: "50dc679fa894b0c9", heading: "TLS decides what the balancer can see" },
  participants: [
    { id: "c", label: "Client" },
    { id: "lb", label: "Load balancer" },
    { id: "b", label: "Backend" },
  ],
  intro:
    "TLS encryption hides the HTTP method, path, and headers. That creates two main designs: pass-through at an L4 balancer, or termination at an L7 proxy.",
  frames: [
    { label: "L4 TLS pass-through", from: 0, to: 3 },
    { label: "L7 TLS termination and re-encryption", from: 4, to: 8 },
  ],
  steps: [
    {
      from: "c",
      to: "lb",
      label: "Encrypted TLS records",
      caption: "TLS pass-through: the client's request reaches the L4 balancer as encrypted TLS records.",
    },
    {
      from: "lb",
      to: "b",
      label: "Same encrypted TLS records",
      caption: "The balancer forwards the same encrypted bytes to the backend without decrypting them.",
    },
    {
      kind: "note",
      over: ["lb"],
      text: "Sees flow metadata, not the HTTP path",
      caption: "The balancer cannot route by HTTP path because it cannot read the encrypted request.",
    },
    {
      from: "b",
      to: "c",
      label: "Backend owns the TLS session",
      reply: true,
      caption: "The backend terminates TLS, so the encrypted session runs end to end between client and backend.",
    },
    {
      from: "c",
      to: "lb",
      label: "Client TLS session",
      caption: "TLS termination: the L7 proxy ends the client's TLS session.",
    },
    {
      kind: "note",
      over: ["lb"],
      text: "Decrypt, inspect HTTP, choose route",
      caption:
        "The proxy reads the HTTP request, which enables content routing and a web application firewall. Plaintext exists at the proxy.",
    },
    {
      from: "lb",
      to: "b",
      label: "Separate backend TLS session",
      caption: "The proxy may open a new encrypted connection to the backend, separate from the client's session.",
    },
    {
      from: "b",
      to: "lb",
      label: "HTTP response over backend TLS",
      reply: true,
      caption: "The backend's HTTP response returns to the proxy over that backend TLS session.",
    },
    {
      from: "lb",
      to: "c",
      label: "HTTP response over client TLS",
      reply: true,
      caption: "The proxy sends the response on to the client over the client TLS session.",
    },
  ],
};

export default spec;
