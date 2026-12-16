/**
 * New figure closing "DNS load balancing and GSLB (geo and global)": DNS
 * steering, a regional failure held back by the TTL, and Anycast route
 * withdrawal, as a 2D flow with a WebGL globe view (spec §3.4). Tokyo is the
 * section's example; every other site's location is illustrative, because
 * the section names no regions.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/new-gslb-globe",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Steering a Tokyo user: DNS answers and Anycast routes",
  source: { kind: "new", heading: "DNS load balancing and GSLB (geo and global)", placement: "end-of-section" },
  w: 690,
  h: 380,
  nodes: [
    { id: "client", x: 4, y: 118, w: 160, h: 56, shape: "pill", lines: ["Browser in Tokyo"] },
    { id: "resolver", x: 210, y: 16, w: 200, h: 64, lines: ["Recursive resolver", "caches the answer", "for the TTL"] },
    { id: "dns", x: 470, y: 16, w: 216, h: 64, lines: ["Authoritative DNS", "GSLB policy chooses", "a regional endpoint"] },
    { id: "regA", x: 470, y: 118, w: 216, h: 56, lines: ["Region A endpoint", "regional balancer"] },
    { id: "regB", x: 470, y: 216, w: 216, h: 56, lines: ["Region B endpoint", "regional balancer"] },
    { id: "popA", x: 210, y: 216, w: 200, h: 56, lines: ["Anycast PoP A", "announces the prefix"] },
    { id: "popB", x: 210, y: 306, w: 200, h: 64, lines: ["Anycast PoP B", "announces the same", "prefix"] },
  ],
  edges: [
    { from: "client", to: "resolver", label: "resolve", d: "M164 146 H186 V48 H208", lx: 193, ly: 108, lanchor: "start" },
    { from: "resolver", to: "dns", label: "look up" },
    { from: "client", to: "regA", d: "M164 136 H468" },
    { from: "client", to: "regB", d: "M164 163 H440 V244 H468" },
    { from: "client", to: "popA", d: "M84 174 V244 H208" },
    { from: "client", to: "popB", d: "M52 174 V338 H208" },
  ],
  narrow: {
    w: 340,
    h: 560,
    nodes: {
      client: { x: 40, y: 6, w: 260, h: 44 },
      resolver: { x: 40, y: 74, w: 260, h: 64 },
      dns: { x: 40, y: 162, w: 260, h: 64 },
      regA: { x: 40, y: 250, w: 260, h: 56 },
      regB: { x: 40, y: 330, w: 260, h: 56 },
      popA: { x: 40, y: 410, w: 260, h: 56 },
      popB: { x: 40, y: 490, w: 260, h: 64 },
    },
    edges: [
      null,
      null,
      { d: "M300 37 H312 V278 H302" },
      { d: "M300 19 H324 V358 H302" },
      { d: "M40 37 H28 V438 H38" },
      { d: "M40 19 H16 V522 H38" },
    ],
  },
  initial: "geo",
  modes: [
    {
      id: "geo",
      group: "DNS",
      label: "Geo answer",
      on: ["client", "resolver", "dns", "regA"],
      edges: [0, 1, 2],
      caption:
        "A browser in Tokyo asks a recursive resolver, which can return a cached answer or look it up. The authoritative DNS answers with a regional endpoint chosen by health, geography, measured latency, or weights.",
    },
    {
      id: "fail",
      group: "DNS",
      label: "Region A fails",
      on: ["client", "resolver", "regA"],
      edges: [0, 2],
      caption:
        "Region A fails a health check, but a conforming cache can reuse the record as fresh until its TTL ends. Users can take minutes to move even with a 60-second authoritative TTL.",
    },
    {
      id: "ttl",
      group: "DNS",
      label: "After the TTL",
      on: ["client", "resolver", "dns", "regB"],
      edges: [0, 1, 3],
      caption:
        "Once the cached answer expires, the resolver looks the record up again and gets Region B. An application can still reuse an existing connection after the TTL expires.",
    },
    {
      id: "anycast",
      group: "Anycast",
      label: "Anycast route",
      on: ["client", "popA"],
      edges: [4],
      caption:
        "With Anycast, several locations announce the same IP prefix through BGP. Routers choose a reachable route, which can lead to a nearby PoP by network path.",
    },
    {
      id: "withdraw",
      group: "Anycast",
      label: "PoP A withdraws",
      on: ["client", "popB"],
      edges: [5],
      caption:
        "If a failed PoP withdraws its route, traffic can move after networks learn the change, without another DNS lookup. The new PoP may lack connection state, so long-lived connections can reset.",
    },
  ],
  view3d: {
    family: "globe",
    sites: {
      client: { lat: 35.68, lon: 139.69, label: "Browser in Tokyo", eyebrow: "Client", anchor: [-0.06, 0.5] },
      resolver: { lat: 43.06, lon: 141.35, label: "Recursive resolver", eyebrow: "Resolver", illustrative: true, anchor: [0.5, 1.15] },
      dns: { lat: 45.6, lon: -121.2, label: "Authoritative DNS", eyebrow: "GSLB", illustrative: true },
      regA: { lat: 37.57, lon: 126.98, label: "Region A", eyebrow: "Endpoint", illustrative: true, anchor: [1.06, 0.5] },
      regB: { lat: -33.87, lon: 151.21, label: "Region B", eyebrow: "Endpoint", illustrative: true, anchor: [-0.06, 0.5] },
      popA: { lat: 25.03, lon: 121.56, label: "PoP A", eyebrow: "Anycast", illustrative: true, anchor: [1.06, 0.5] },
      popB: { lat: 22.32, lon: 114.17, label: "PoP B", eyebrow: "Anycast", illustrative: true, anchor: [1.06, 0.5] },
    },
    legs: {
      geo: [
        ["client", "resolver"],
        ["resolver", "dns"],
        ["client", "regA"],
      ],
      fail: [["client", "resolver"]],
      ttl: [
        ["client", "resolver"],
        ["resolver", "dns"],
        ["client", "regB"],
      ],
      anycast: [["client", "popA"]],
      withdraw: [["client", "popB"]],
    },
    failing: {
      fail: [["client", "regA"]],
      withdraw: [["client", "popA"]],
    },
  },
  text: [
    "A browser in Tokyo resolves api.example.com through a recursive resolver; the authoritative DNS (GSLB) answers with a regional endpoint.",
    "Region A fails a health check; cached answers keep pointing at Region A until the TTL ends.",
    "After the TTL, the resolver looks up again and gets Region B.",
    "Anycast: PoP A and PoP B announce the same prefix; when PoP A withdraws its route, traffic can move to PoP B without another DNS lookup.",
    "Only Tokyo is from the section; the other locations are illustrative.",
  ],
};

export default spec;
