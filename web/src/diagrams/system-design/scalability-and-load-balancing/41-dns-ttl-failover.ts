/**
 * Replaces the DNS failover timeline (concepts.md "DNS load balancing and
 * GSLB (geo and global)"). The 60-second TTL is the diagram's own value; step
 * captions come from that section's prose and its DNS policy table.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/41-dns-ttl-failover",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "DNS failover waits for the cached answer to expire",
  source: { kind: "mermaid", hash: "820fce88ce04c5ed", heading: "DNS load balancing and GSLB (geo and global)" },
  participants: [
    { id: "c", label: "Client" },
    { id: "r", label: "Recursive resolver" },
    { id: "d", label: "Authoritative DNS" },
  ],
  intro:
    "The example shows only the DNS lookup path. Region A fails a health check while a resolver still holds its answer, cached with a 60-second TTL.",
  steps: [
    {
      from: "c",
      to: "r",
      label: "Resolve api.example.com",
      caption: "The client asks a recursive resolver for api.example.com. The resolver can return a cached answer or look it up.",
    },
    {
      from: "r",
      to: "d",
      label: "Look up regional address",
      caption: "The service's authoritative DNS can choose to answer with a regional endpoint.",
    },
    {
      from: "d",
      to: "r",
      label: "Region A, TTL 60 seconds",
      reply: true,
      caption: "It answers Region A with a 60-second TTL. A DNS TTL limits how long a conforming cache can reuse the record as fresh.",
    },
    {
      from: "r",
      to: "c",
      label: "Region A",
      reply: true,
      caption: "The client then connects to that endpoint, and a regional L4 or L7 balancer picks a backend.",
    },
    {
      kind: "note",
      over: ["d"],
      text: "Region A fails a health check",
      tone: "bad",
      caption:
        "Health-checked failover removes an unhealthy endpoint from new authoritative answers while an eligible alternative is available.",
    },
    {
      from: "c",
      to: "r",
      label: "Resolve again while answer is cached",
      caption: "The client resolves again before the TTL runs out, so the resolver can return its cached answer.",
    },
    {
      from: "r",
      to: "c",
      label: "Cached Region A address",
      reply: true,
      caption: "The cached record is still fresh, so this client still gets Region A even though Region A failed its health check.",
    },
    {
      kind: "note",
      over: ["r"],
      text: "Cached answer expires",
      caption: "Now the cache can no longer reuse the record. Lower TTLs can shorten ordinary cache reuse and increase DNS query volume.",
    },
    {
      from: "r",
      to: "d",
      label: "Look up regional address again",
      caption: "The resolver asks the authoritative DNS again.",
    },
    {
      from: "d",
      to: "r",
      label: "Region B",
      reply: true,
      caption: "This time the authoritative DNS answers Region B.",
    },
    {
      from: "r",
      to: "c",
      label: "Region B",
      reply: true,
      caption:
        "The client gets Region B. An application can still reuse an existing connection, so users can take minutes to move even with a 60-second authoritative TTL.",
    },
  ],
};

export default spec;
