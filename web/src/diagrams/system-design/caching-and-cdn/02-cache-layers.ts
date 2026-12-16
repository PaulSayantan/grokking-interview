/**
 * Replaces the client-to-storage layer chain (concepts.md "Cache layers from
 * client to database"). Node text keeps the source's layer numbers; each
 * "Hit at" caption quotes that layer's own subsection. The chain reads in
 * three rows, left to right, joined through the channels between them; phones
 * stack it in one column.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/02-cache-layers",
  topic: "caching-and-cdn",
  family: "flow",
  title: "A map of possible cache layers",
  source: { kind: "mermaid", hash: "dad394fdca2aeb06", heading: "Cache layers from client to database" },
  w: 610,
  h: 256,
  nodes: [
    { id: "browser", x: 4, y: 8, w: 204, h: 48, shape: "pill", lines: ["1. Browser or mobile client"] },
    { id: "cdn", x: 244, y: 8, w: 112, h: 48, lines: ["2. CDN edge"] },
    { id: "proxy", x: 392, y: 8, w: 214, h: 48, lines: ["3. Reverse proxy or gateway"] },
    { id: "l1", x: 4, y: 96, w: 160, h: 56, lines: ["4a. Application L1", "local process memory"] },
    { id: "l2", x: 200, y: 96, w: 160, h: 56, lines: ["4b. Application L2", "Redis or Memcached"] },
    { id: "db", x: 4, y: 192, w: 200, h: 56, lines: ["5. Database buffer pool", "or derived read data"] },
    { id: "os", x: 240, y: 196, w: 140, h: 48, lines: ["6. OS page cache"] },
    { id: "disk", x: 416, y: 196, w: 160, h: 48, shape: "store", lines: ["Persistent storage"] },
  ],
  edges: [
    { from: "browser", to: "cdn" },
    { from: "cdn", to: "proxy" },
    // Row ends drop through the channel to the next row's first box.
    { from: "proxy", to: "l1", d: "M499 56 V76 H84 V94" },
    { from: "l1", to: "l2" },
    { from: "l2", to: "db", d: "M280 152 V172 H104 V190" },
    { from: "db", to: "os" },
    { from: "os", to: "disk" },
  ],
  narrow: "stack",
  initial: "map",
  modes: [
    {
      id: "map",
      group: "Show",
      label: "All layers",
      on: ["browser", "cdn", "proxy", "l1", "l2", "db", "os", "disk"],
      caption:
        "These are separate caches. Each has a different owner, sharing scope, and freshness policy; pick a layer to see what a hit there saves.",
    },
    {
      id: "browser",
      group: "Hit at",
      label: "Browser",
      on: ["browser"],
      caption:
        "A browser hit costs no network request. The copy is usually private to the user's browser profile, and a server cannot reliably force-delete a copy it already handed out.",
    },
    {
      id: "cdn",
      group: "Hit at",
      label: "CDN",
      on: ["browser", "cdn"],
      caption:
        "A CDN can serve static assets and suitably cacheable API responses from points of presence (PoPs) near users. This reduces cross-region latency and origin bandwidth.",
    },
    {
      id: "proxy",
      group: "Hit at",
      label: "Proxy",
      on: ["browser", "cdn", "proxy"],
      caption:
        "A reverse proxy usually serves one datacenter or region. Microcaching with a very short TTL, such as 1 s, can collapse a burst into roughly one origin fetch per key per proxy cache, when requests are coalesced.",
    },
    {
      id: "l1",
      group: "Hit at",
      label: "L1",
      on: ["browser", "cdn", "proxy", "l1"],
      caption:
        "An in-process cache lives in the application's own heap, with no network hop. Each instance has its own copy: with 63 instances, there may be 63 different copies of user:42.",
    },
    {
      id: "l2",
      group: "Hit at",
      label: "L2",
      on: ["browser", "cdn", "proxy", "l1", "l2"],
      caption:
        "A distributed cache such as Redis or Memcached is shared across the application fleet. It adds a network hop, but all instances can reuse the same entries.",
    },
    {
      id: "db",
      group: "Hit at",
      label: "Database",
      on: ["browser", "cdn", "proxy", "l1", "l2", "db"],
      caption:
        "The database already caches hot data pages, such as PostgreSQL shared_buffers or the InnoDB buffer pool, so a query may read RAM rather than disk. Materialized views and read replicas also speed reads, but their refresh and consistency rules differ from a simple key-value cache.",
    },
    {
      id: "os",
      group: "Hit at",
      label: "OS cache",
      on: ["browser", "cdn", "proxy", "l1", "l2", "db", "os"],
      caption:
        "The operating system keeps recently accessed file pages in its page cache. This lets file and storage reads avoid physical I/O.",
    },
  ],
};

export default spec;
