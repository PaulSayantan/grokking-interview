# Networking and Communication Protocols

The previous topic ended with 5,000 workers that each obey a `429` carrying `Retry-After: 2`, so all of them retry together every 2 seconds and the load arrives in synchronized waves. [Timeouts, retries with backoff and jitter, and circuit breaking](#timeouts-retries-with-backoff-and-jitter-and-circuit-breaking) settles what each client adds to that wait and how many retries it may make.

A reader in the Netherlands opens the 200M-DAU timeline, and its servers sit in California. One round trip between the two takes about 150 ms. A first visit pays a TCP handshake, a TLS 1.3 handshake and the HTTP request itself (HTTP/3 over QUIC, a transport built on UDP, changes that count later in this file): three round trips, or about 450 ms before the first byte arrives, plus any DNS lookup. Suppose the page targets a p99 of 200 ms. The network alone has then spent more than twice the budget. Which round trips can a design remove, which protocol fits each kind of traffic, and what should a client do when the network does not answer at all?

A **round-trip time (RTT)** is the time a message takes to reach the server plus the time the reply takes to come back. The figure counts the round trips that one fresh HTTPS request pays.

```mermaid
sequenceDiagram
    participant Client
    participant Server
    Client->>Server: DNS lookup (0-2 RTT, often cached)
    Client->>Server: TCP SYN / SYN-ACK / ACK (1 RTT)
    Client->>Server: TLS 1.3 ClientHello / ServerHello + Finished (1 RTT, or 0-RTT resume)
    Client->>Server: HTTP request / response (1 RTT + server think time)
```

Every RTT a design removes is latency the user stops seeing. HTTP/2 multiplexing, HTTP/3 over QUIC, TLS 1.3, connection reuse and CDNs each exist mainly to remove round trips from this path.

> [!TIP]
> **Reading map.** About 50 minutes. The file assumes only the request/response, socket and DNS basics the domain takes as given. If you already know TCP, TLS, DNS and the HTTP versions, start at [REST semantics and status codes](#rest-semantics-and-status-codes), because the idempotency and retry sections build on it. If you only need the resilience patterns, start at [Timeouts, retries with backoff and jitter, and circuit breaking](#timeouts-retries-with-backoff-and-jitter-and-circuit-breaking). [Modern patterns](#modern-patterns-event-driven-streaming-and-service-mesh) mostly points to the topics that teach those ideas in depth.

---

## OSI and TCP and IP layering model

*Used to decide what each layer and hop can inspect, route, encrypt, cache, or record, which fixes later routing and TLS choices.*

The layer a device works at decides what it can read in a packet, and so what it can decide.

An L4 load balancer receives a request for `/api/timeline` and cannot route it by that path, because it sees only IP addresses and ports. An L7 load balancer parses the HTTP request, so it sees the path, the headers and the cookies. It can send `/api` to one service and `/images` to another. "Can we route on the URL path?" and "does TLS terminate here?" are both questions about layers.

A network is built in layers. Each layer does one job and treats the layer below it as a pipe that moves bytes. The classic OSI model has 7 layers. The model in practical use is the 4-layer TCP/IP stack, and the figure maps one onto the other.

| OSI layers                          | TCP/IP practical layer | Examples                                 |
|-------------------------------------|------------------------|------------------------------------------|
| 7 Application, 6 Presentation, 5 Session | Application       | HTTP, gRPC, DNS, TLS(*), WebSocket       |
| 4 Transport                         | Transport              | TCP, UDP, QUIC(*)                        |
| 3 Network                           | Internet               | IP, ICMP, BGP routing                    |
| 2 Data Link, 1 Physical             | Link                   | Ethernet, Wi-Fi, MAC                     |

(*) TLS is often described as "layer 6-ish". QUIC blurs transport, security and session, because it runs over UDP and builds streams, encryption and loss recovery in user space.

The layer also sets the price. Devices at L3 and L4 are faster and cheaper per packet, and they work the same whatever protocol rides on top, but they are blind to what the application means. Devices at L7 can route on content, cache, authenticate and record what each request did. They pay for that in CPU, because they parse and often decrypt every request, and they add latency. The scalability topic compared [L4 and L7 load balancers](/study/system-design/scalability-and-load-balancing#load-balancer-fundamentals-l4-versus-l7) on exactly this axis.

The transport layer offers two contracts, and the choice between them decides what a single lost packet costs.

---

## TCP versus UDP

*Used to explain how one lost packet stalls HTTP/2 through head-of-line blocking, and to choose transport for APIs, real-time media, games, and QUIC.*

TCP buys reliable, ordered delivery and pays for it in setup time and in stalls after a loss. UDP buys low, predictable latency and leaves reliability to the application.

A game server sends 30 player-position updates a second. If one packet is lost on TCP, the client receives no later packet until the lost one is retransmitted, so it shows stale positions and then a burst. A position that arrives 300 ms late is worth less than no position, because a newer packet already carries a newer position. UDP hands the later packets over at once and lets the game drop the lost one.

TCP opens a connection with a 3-way handshake, SYN, SYN-ACK, ACK, which sets the sequence numbers both sides use. Data travels as a byte stream cut into segments. The receiver acknowledges segments, and the sender retransmits any segment that goes unacknowledged.

Two controls govern how fast TCP sends. Flow control uses the receive window the receiver advertises, so a fast sender cannot overwhelm a slow receiver. **Congestion control** stops senders from overwhelming the network between them. Its first phase, slow start, raises the send rate exponentially until it detects loss, then backs off and probes more cautiously in a phase called congestion avoidance. Algorithms differ in what they treat as the signal of congestion. CUBIC treats packet loss as the signal. BBR instead models the path's bandwidth and round-trip time directly, so it does not need a loss to find the right rate.

Ordered delivery is what makes a loss expensive. When one segment is lost, the receiver holds every later byte until the gap is filled, including bytes that already arrived. That stall is **head-of-line (HOL) blocking**.

UDP sends one datagram at a time, best-effort. It does no ordering, no retransmission and no congestion control. An application that sends a lot of UDP must therefore add its own congestion control, or it floods shared links and hurts everyone else on them. The UDP header is 8 bytes, against 20 or more for TCP.

| Property             | TCP                          | UDP                                  |
|----------------------|------------------------------|--------------------------------------|
| Connection           | Yes (handshake, ~1 RTT)      | None (0 RTT)                         |
| Reliability          | Guaranteed, retransmit       | None (app-level if needed)          |
| Ordering             | Strict byte order            | None                                 |
| Congestion/flow ctrl | Built in                     | None                                 |
| Head-of-line block   | Yes                          | No                                   |
| Header overhead      | 20-60 bytes                  | 8 bytes                              |
| Latency (tail)       | Higher (retransmit stalls)   | Lower, predictable                   |
| Use when             | Correctness > latency        | Latency > perfection, or multicast   |

TCP carries HTTP(S), gRPC, database connections and SSH. UDP carries DNS's small queries, real-time media such as VoIP, WebRTC and game state, QUIC and therefore HTTP/3, video streaming datagrams, and metrics or telemetry such as statsd, where dropping a sample is fine.

Pick TCP when correctness and ordering matter and an occasional latency spike is acceptable, as for APIs, file transfer and payments. Pick UDP in three cases. The first is when the application can tolerate a loss or reconstruct and interpolate around it, since a dropped video frame or game tick is better dropped than delivered 300 ms late. The second is broadcast or multicast, which TCP cannot do. The third is escaping TCP's HOL blocking, which is the whole reason QUIC runs on UDP.

> [!WARNING]
> "TCP is reliable, so it is the safe default for everything" misses a cost. TCP's retransmission plus in-order delivery is what causes HOL blocking, and HOL blocking shows up as tail latency. For real-time media, losing the packet is better than waiting for it.

HTTP/1.1 and HTTP/2 run on TCP, so both inherit its HOL blocking, each in a different place, and HTTP/3 moves to UDP to escape it.

---

## HTTP evolution: HTTP 1.1, HTTP 2, and HTTP 3 with QUIC

*Used to choose HTTP/2 or HTTP/3 from packet loss, mobility, connection behavior, and fallback needs, and to price the handshake the TLS section inherits.*

Each HTTP version removes a different bottleneck: HTTP/1.1 fights connection churn, HTTP/2 fights requests queuing on one connection, and HTTP/3 fights TCP itself.

A page needs dozens of small files from one origin. Over HTTP/1.1, each connection carries one request at a time, so the browser opens several connections and the files still wait in line behind each other.

HTTP/1.1 is a text protocol. Keep-alive reuses the TCP connection for the next request, but responses come back in order, so one slow response holds up every response behind it. That is HOL blocking at the HTTP level. Browsers work around it by opening about 6 parallel connections per origin, and sites spread their assets across extra hostnames, a trick called domain sharding, to get more connections. Pipelining, which sends several requests without waiting for each response, existed but was broken in practice. HOL blocking plus limited parallelism made page loads slow.

HTTP/2 switches to binary framing and adds **multiplexing**: many concurrent streams share ONE TCP connection, so the 6-connection workaround is no longer needed. It also adds HPACK header compression, server push, which is mostly deprecated now, and stream prioritization. Sharing one connection has a price. A single lost TCP segment stalls every stream on that connection, because TCP delivers no later byte until the gap is filled. That is TCP-level HOL blocking. On lossy networks such as mobile, HTTP/2 can therefore be worse than HTTP/1.1, whose multiple connections each stall only on their own losses.

### How HTTP/3 over QUIC removes the TCP stall

HTTP/3 runs over QUIC, and QUIC runs over UDP, not TCP. QUIC re-implements streams, reliability, ordering and congestion control in user space, and it builds in TLS 1.3. The design buys three things:

- No transport HOL blocking. Each stream is delivered independently, so a lost packet stalls only its own stream while the others proceed. Cloudflare puts it this way: a lost packet blocks all streams in HTTP/2, and only one stream in HTTP/3.
- A faster handshake. The transport and TLS handshakes are combined into 1 RTT for a new connection, and resumption allows 0-RTT, where the client sends data in its first packet.
- Connection migration, described in the next paragraph.

TCP identifies a connection by its **4-tuple**: source IP, source port, destination IP and destination port. Change any one of the four values and TCP treats the packets as a different connection, so the old connection is dead. QUIC identifies a connection by a Connection ID instead. A phone that switches from Wi-Fi to cellular gets a new IP address, and its QUIC connection survives the switch, which matters a great deal on mobile.

| Feature                | HTTP/1.1        | HTTP/2               | HTTP/3 (QUIC)          |
|------------------------|-----------------|----------------------|------------------------|
| Transport              | TCP             | TCP                  | UDP                    |
| Multiplexing           | No (1 at a time)| Yes (1 conn)         | Yes (independent)      |
| HOL blocking           | HTTP-level      | TCP-level            | None (per-stream)      |
| Header compression     | None            | HPACK                | QPACK                  |
| Handshake RTTs (new)   | TCP + TLS (2-3) | TCP + TLS (2-3)      | 1 (0 on resume)        |
| Conn migration         | No              | No                   | Yes (Connection ID)    |
| Best on                | legacy          | clean, high-BW nets  | lossy/mobile networks  |

Cloudflare measured an average time to first byte (TTFB) of about 176 ms over HTTP/3 against about 201 ms over HTTP/2 for small transfers, roughly 12% better. On large transfers, HTTP/2 with a tuned congestion controller, BBR, can edge ahead. That large-transfer result reflects the congestion controller, not the HTTP version: in those tests Cloudflare's HTTP/2 stack ran BBR, while its HTTP/3 stack ran CUBIC or New Reno. Net, HTTP/3 wins for many small objects, high loss and mobile.

HTTP/2 is the default for most server-to-server and browser traffic on good networks. It is simple and well supported, and multiplexing removes connection churn. HTTP/3 pays off on high packet loss, high latency and mobile, where TCP's HOL blocking hurts and connection migration matters. It has three costs. Middleboxes, the firewalls and proxies on the path, sometimes block or throttle UDP. QUIC runs in user space, so it spends more CPU per byte. Its tooling and observability are less mature. Because UDP is sometimes blocked, deployments advertise HTTP/3 with the `Alt-Svc` header and keep HTTP/2 over TCP as the fallback, so clients upgrade when they can and fall back when they cannot. Inside a private, low-loss datacenter LAN, HTTP/2, or gRPC over HTTP/2, is usually enough, because QUIC's loss-recovery advantage is small where little is lost.

Every version except HTTP/3 spends separate round trips on TLS, and the TLS handshake has its own costs and choices.

---

## TLS handshake and mTLS

*Used to price encryption in handshake round trips, place TLS termination against the trust boundary, and choose server-only TLS or mutual TLS.*

TLS 1.3 encrypts and authenticates a connection in 1 round trip, and the remaining design questions are where the encryption ends and whether the client proves who it is too.

TLS gives a connection three properties. Confidentiality comes from encryption. Integrity comes from tamper detection. Authentication means the client knows it is really talking to example.com. TLS is the "S" in HTTPS.

TLS 1.3 cut the full handshake to **1 RTT**:

1. The client sends `ClientHello` plus its key share, guessing which key-exchange group the server will accept.
2. The server replies with `ServerHello`, its key share, its certificate and `Finished`. Both sides now derive the shared secret through ECDHE, ephemeral Diffie-Hellman. Because the key-exchange keys are ephemeral, a server's long-term private key stolen later cannot decrypt traffic recorded earlier. That property is **forward secrecy**.
3. The client sends `Finished`, and application data flows.

On a repeat visit the client can send data in its very first flight, using a pre-shared key (PSK) from the earlier session. That is **0-RTT resumption**.

> [!WARNING]
> 0-RTT data is replayable. Anyone who copies the client's first flight can send it again, and the server may process it twice, because early data arrives before the server has added any fresh value of its own to the handshake, so a copy looks identical to the original. Use 0-RTT only for idempotent requests such as GET, never for a "transfer money" POST. TLS itself does not restrict 0-RTT to GET; the application has to.

TLS 1.2 needed 2 RTTs and allowed RSA key exchange, which has no forward secrecy. TLS 1.3 removed the old ciphers and made ephemeral (EC)DHE key exchange the only certificate-based key exchange, so a full handshake always has forward secrecy. PSK-only resumption can omit it. TLS 1.3 is the modern default.

Ordinary TLS authenticates only the server to the client. [Mutual TLS (mTLS)](/study/system-design/scalability-and-load-balancing#tls-decides-what-the-balancer-can-see), met in the scalability topic, also authenticates the client to the server: both sides present certificates. In a service mesh, every pod gets a short-lived certificate, and services accept only peers that hold a valid certificate from the internal CA. Identity becomes cryptographic, not "we trust the network". This is the backbone of zero-trust service-to-service authentication in meshes such as Istio and Linkerd, and in AWS App Mesh, which reached end of support on September 30, 2026. Short-lived certificates need automated issuance and rotation, for example SPIFFE/SPIRE, but a leaked key stops being useful quickly.

Where TLS terminates is a design lever with two settings. **TLS termination** at the load balancer or CDN edge offloads the crypto CPU and centralizes certificate management, but traffic inside your network is plaintext, so the internal network must be trusted. End-to-end TLS, or re-encrypting from the edge to the origin, costs more CPU and latency but keeps traffic encrypted all the way, which auditors and risk assessments for PCI- and HIPAA-regulated data often expect of internal traffic.

mTLS buys strong identity that does not depend on the network, plus encryption in transit. It costs certificate lifecycle and rotation work, extra handshake CPU and operational burden, so teams often offload it to a sidecar in a service mesh and keep application code clean. 0-RTT saves a round trip but opens a replay window, so guard it by allowing only idempotent methods. Session resumption, through session IDs, tickets or a PSK, avoids full handshakes for repeat clients, which is a large saving for CDNs that terminate millions of connections.

Before any handshake, the client must turn a hostname into an IP address, and that lookup is often the first latency and the first failure.

---

## DNS resolution

*Used to design global routing with GeoDNS and anycast, set cache lifetimes and private resolver access, and explain why DNS failover is slow.*

DNS is a heavily cached, distributed hierarchy, which makes it cheap and global but slow to change.

A team fails a region over by pointing its hostname at a new IP. The record has a 300-second TTL, so resolvers and clients that cached the old answer keep sending traffic to the dead IP for up to five minutes. Changing the record at the authoritative server does not shorten that for answers already cached.

DNS turns `api.example.com` into an IP address. A stub resolver on the client asks a recursive resolver, which walks the hierarchy from the root, to the TLD, to the authoritative server, caching answers at each hop.

```mermaid
flowchart LR
    A["Stub resolver"] --> B["Recursive resolver"]
    B --> C["Root (.)"]
    C --> D["TLD (.com)"]
    D --> E["Authoritative (example.com)"]
    E --> F["IP"]
```

The common record types are A for IPv4, AAAA for IPv6, CNAME for an alias, MX for mail, TXT, NS and SOA. Each record carries a [TTL](/study/system-design/caching-and-cdn#invalidation-strategies), the cache lifetime the caching topic uses for its entries. A low TTL means fast failover and change propagation but more query load. A high TTL means fewer queries, but stale entries linger during incidents and migrations.

DNS also works as a routing tool:

- GeoDNS, or latency-based routing, returns different IPs by client location, sending users to the nearest region or CDN PoP.
- Weighted or round-robin records give crude load balancing and canary splits.
- Health-checked failover means the authoritative provider stops handing out an unhealthy endpoint.
- DNS-based global traffic management services, such as Route 53, Cloudflare and Akamai, do all of the above.

DNS load balancing is cheap and global, but it is coarse and slow to react. Clients and resolvers cache answers, so a change takes up to the TTL to propagate, and traffic cannot be pulled away instantly. For fast failover, use a low TTL plus anycast, or move the decision into an L4 or L7 load balancer or into a client that retries. [Anycast](/study/system-design/scalability-and-load-balancing#route-a-stable-address-with-anycast), from the scalability topic, announces the same IP from many locations through BGP. That routes each client to a nearby PoP by network path and absorbs DDoS traffic across many sites, which is why public DNS services such as 1.1.1.1 and 8.8.8.8 and CDNs use it.

DNS over HTTPS and DNS over TLS (DoH and DoT) add privacy by encrypting queries to a resolver. They can also complicate enterprise DNS-based filtering, because a client configured to use an outside resolver no longer sends its queries to the enterprise's resolver.

> [!WARNING]
> A long TTL turns a dead IP into an outage amplifier. During failover, clients keep hitting the dead host until their cache expires, and no change at the DNS provider reaches them sooner.

Once the client reaches a server, the request itself needs a shared vocabulary for actions and outcomes.

---

## REST semantics and status codes

*Used to align methods and status codes with caching, clients, and monitoring, and to decide which responses may be retried.*

REST names resources with URLs and acts on them with a small set of HTTP methods, and the status code tells the client whether retrying can help.

A client library gets a `503` with a `Retry-After` header, and a moment later a `400`. The `503` says the server is overloaded or in maintenance and may succeed later, so the client should wait and retry. The `400` says the request itself is malformed, so a retry only wastes capacity.

REST models a system as resources, which are nouns, manipulated with HTTP methods, which are verbs. Two properties classify the methods. A method is safe if it changes no server-side state, so it is read-only. A method is idempotent if doing it N times has the same effect as doing it once.

| Method | Safe? | Idempotent? | Typical use                         |
|--------|-------|-------------|-------------------------------------|
| GET    | Yes   | Yes         | Read a resource                     |
| HEAD   | Yes   | Yes         | Read headers only                   |
| PUT    | No    | Yes         | Replace/create at a known URI       |
| DELETE | No    | Yes         | Remove a resource                   |
| POST   | No    | **No**      | Create / non-idempotent action      |
| PATCH  | No    | Not guaranteed | Partial update                   |

PUT is idempotent because it replaces the whole resource with the same representation each time. PATCH is not guaranteed to be, because a patch can describe a change, such as "append this item", that compounds when it is repeated.

Status codes come in families:

- **2xx success**: 200 OK, 201 Created (return `Location`), 202 Accepted (async, not done yet), 204 No Content.
- **3xx redirect**: 301 permanent, 302/307 temporary, 304 Not Modified (a conditional GET hit the client's cache, so no body is sent).
- **4xx client error (don't retry blindly)**: 400 Bad Request, 401 Unauthorized (authn), 403 Forbidden (authz), 404 Not Found, 409 Conflict, 422 Unprocessable, 429 Too Many Requests (rate limited, so honor `Retry-After`).
- **5xx server error (often retryable)**: 500 Internal, 502 Bad Gateway, 503 Service Unavailable (overloaded or in maintenance, and carries `Retry-After`), 504 Gateway Timeout.

The retry rule follows from the families. Retry on 429, 503 and 504, with backoff, and on network timeouts. Do NOT retry 4xx codes such as 400, 401, 403, 404 and 422, because the request itself is wrong and retrying it only wastes capacity. The `429` is what the [rate-limiting topic's](/study/system-design/rate-limiting-and-consistent-hashing#why-rate-limiting-exists) limiter returns.

REST over JSON is universal, cacheable, readable by a person and friendly to firewalls. It is also verbose and chatty, often needing N+1 round trips to assemble one view, and it has no strong schema. Those gaps are why gRPC and GraphQL exist. Correct status codes matter because clients, caches and monitoring all act on them: a `200` with an error in the body breaks client retry logic, gets cached as a success, and hides the failure from dashboards. Clients and dashboards act on the difference between 429, 503 and 500, so each code must mean what the list above says.

The retry rule assumed the request is safe to repeat, and for a POST that assumption fails.

---

## Idempotency and safe methods

*Used to make retried writes, webhook deliveries, and message processing safe from duplicate effects, which retries and consumers later assume.*

A client often cannot know whether its write succeeded, so a safe retry needs the server to recognize a repeat.

A client sends `POST /charge $50`. The server charges the card, but a network blip loses the response. The client cannot tell a lost request from a lost response, so it retries, and the card is charged twice. POST is not idempotent, so a naive retry is unsafe.

The standard fix is the [idempotency key](/study/system-design/microservices-monolith-api-design#idempotency-keys-for-retried-writes) the microservices topic introduced. The client generates a unique key, such as a UUID, per logical operation and sends it in a header: `Idempotency-Key` at Stripe and Adyen, `PayPal-Request-Id` at PayPal. The server stores `key → result`, with a TTL. The first request executes and records its result. Any retry with the same key gets the stored result back without executing again. Stripe, PayPal, Adyen and other payment APIs all work this way.

```
POST /charge  Idempotency-Key: abc-123
  server: seen abc-123?  no  -> execute, store result under abc-123, return 200
  (retry) same key       yes -> return stored 200 (do NOT charge again)
```

The key store must be durable, and the check plus the execution must be atomic. Otherwise two concurrent retries with the same key can both find the key unseen and both charge the card. A conditional write or a unique constraint on the key closes that race.

Some designs are idempotent without a key:

- Use PUT with a client-chosen ID instead of POST where possible, as in `PUT /orders/{uuid}`.
- Make operations absolute, "set balance to X" rather than "add X", where the domain allows it.
- Deduplicate at the consumer using a unique message ID. At-least-once delivery plus idempotent processing gives an exactly-once effect, which the queues topic calls [effectively-once](/study/system-design/message-queues-and-async#how-exactly-once-is-really-achieved). That is what "exactly once" means in practice; exactly-once delivery over an unreliable network is generally impossible.

Idempotency keys add storage and a lookup on every write, and they need careful concurrency control through locks or conditional writes. They are still the difference between "safe to retry" and "double charge". Absolute operations are cleaner, but not every operation can be written that way, so keys are the general fallback. The key's TTL needs matching to the retry window. Too short, and a late retry executes again; too long, and storage grows. Set it to cover the longest window in which a client may still retry.

Keys and retries cover requests the client pulls, but chat, feeds and live scores need the server to push.

---

## Real-time delivery: WebSockets, SSE, long polling, and webhooks

*Used to choose a push channel from message direction, latency, fan-out, receiver type, and who holds the connection.*

The right push mechanism follows from which way messages flow and who must hold a connection open.

A live stock-price dashboard pushes updates many times a second, and the browser almost never sends anything back. Plain HTTP is request/response, pulled by the client, so the server has no way to speak first. The features that need the server to push include chat, live scores, notifications, dashboards and collaborative editing. Five patterns exist, from the crudest to the most capable.

Short polling asks "anything new?" every N seconds. It is simple and works everywhere, but it wastes requests and adds up to N seconds of latency, so it suits only data that need not be fresh.

**Long polling** sends a request that the server holds open until data is available or a timeout fires. The server responds, and the client immediately sends the next request. That gives near-real-time delivery over plain HTTP, and it works through old proxies. It costs a held connection per client and reconnect overhead per message, and it gets awkward at scale. It is the classic fallback.

**Server-Sent Events (SSE)** stream a single long-lived HTTP response of type `text/event-stream`. SSE is server to client only and carries text only. Auto-reconnect and event IDs (`Last-Event-ID`) are built in, so a reconnecting client tells the server the last event it saw. SSE rides normal HTTP/1.1 or HTTP/2, so it works with existing infrastructure, and HTTP/2 removes the old 6-connection limit. It fits feeds, notifications, live dashboards and streaming LLM token output.

A **WebSocket** starts as an HTTP request, then `Upgrade`s to a persistent, full-duplex, bidirectional TCP connection. Each message has low overhead and may be binary or text. WebSockets fit chat, multiplayer games, collaborative editing and trading. The connection is stateful, which makes it harder to load-balance: it needs sticky routing or a shared pub/sub backplane such as Redis. It does not ride HTTP caching, it needs its own authentication, reconnect and heartbeat logic, and some proxies block it.

A **webhook** is server-to-server push: your service sends an HTTP POST with an event to a URL the consumer registered. Stripe, GitHub and Twilio notify their customers this way. Webhooks are asynchronous and decoupled, and they scale. The receiver must be publicly reachable and must verify signatures. It must also be idempotent, because senders retry webhooks and so deliver duplicates. The sender needs a retry and dead-letter strategy for deliveries that keep failing.

| Pattern      | Direction        | Transport      | Latency   | Scale cost        | Use when                          |
|--------------|------------------|----------------|-----------|-------------------|-----------------------------------|
| Short poll   | client pull      | HTTP           | up to N s | many wasted reqs  | trivial, low freshness            |
| Long poll    | client pull(held)| HTTP           | ~instant  | held conns        | simple near-real-time fallback    |
| SSE          | server → client  | HTTP stream    | ~instant  | 1 conn/client     | feeds, notifs, LLM token streams  |
| WebSocket    | bidirectional    | TCP (upgraded) | ~instant  | stateful conns    | chat, games, collab, trading      |
| Webhook      | server → server  | HTTP POST      | ~instant  | consumer-hosted   | 3rd-party/service event delivery  |

### Choosing a push channel and fanning out across connection servers

If the flow is only server to client, as for a dashboard, notifications or a GenAI token stream, SSE is simpler than WebSockets and reuses existing HTTP infrastructure and authentication, so prefer it. ChatGPT-style token streaming commonly uses SSE. If the client must send messages too, such as typing indicators, presence or game input, use WebSockets.

At large fan-out, any server must be able to push to any client, and a client is connected to only one connection server. Both SSE and WebSockets therefore need connection servers plus a pub/sub backplane such as Redis or Kafka, and a presence registry that records which connection server holds each user. Do not pin a user's state to one box; Discord and Slack run this way.

Webhooks integrate other systems, not browser UIs, so design them with retries, signatures and a dead-letter queue, and make receivers idempotent. Long polling and short polling survive as fallbacks where persistent connections are blocked.

Push and pull so far ran over HTTP or a connection upgraded from it; inside a datacenter, services often want a tighter contract and a smaller payload.

---

## gRPC and Protocol Buffers

*Used to choose gRPC for internal contracts and account for schema evolution, browser support, and long-lived connections pinned to one backend.*

gRPC trades human readability for small binary payloads, a strict schema and streaming, which pays inside a system and costs at its public edge.

An internal service that fetches user records over REST sends `{"id": 42, "name": "Ana"}` as JSON on every call. The field names travel as text each time, and both sides parse text. The [microservices topic](/study/system-design/microservices-monolith-api-design#api-styles-rest-graphql-and-grpc) compared gRPC with REST and GraphQL as API styles. The schema, wire format and transport underneath are the subject here.

gRPC is an RPC framework. You define services and messages once in a `.proto` schema:

```proto
service UserService { rpc GetUser(GetUserRequest) returns (User); }
message User { int64 id = 1; string name = 2; }
```

Code generation turns the schema into strongly typed client and server stubs in many languages. Protocol Buffers encode each field as a numeric tag plus a value, using varint encoding for integers. The result is far smaller and faster to parse than JSON. The tags also allow **schema evolution**: add new fields with new tag numbers, and never reuse or renumber an existing tag, so old and new code can read each other's messages. Old code ignores a field whose tag it does not know, and new code reading an old message sees the missing field as its default value, such as 0 or an empty string. gRPC runs over HTTP/2, which gives it multiplexing and four call types: unary, server-streaming, client-streaming and bidirectional streaming.

| Dimension        | gRPC (HTTP/2 + protobuf)      | REST + JSON                    |
|------------------|-------------------------------|--------------------------------|
| Payload size     | Small (binary)                | Larger (text)                  |
| Speed / CPU      | Fast parse, low overhead      | Slower, more CPU               |
| Schema/contract  | Strong (.proto), codegen      | Optional (OpenAPI), loose      |
| Streaming        | First-class (bidi)            | SSE/chunked workarounds        |
| Browser support  | Needs gRPC-Web + proxy        | Native everywhere              |
| Human-debuggable | No (binary)                   | Yes (curl, readable)           |
| Caching (HTTP)   | Not out of the box            | Native (GET + cache headers)   |

gRPC dominates internal east-west microservice traffic, the calls between services inside the datacenter, at companies such as Google, Netflix, Uber and Square. Public, edge and browser APIs stay on REST/JSON or GraphQL. gRPC-Web reaches browsers through a proxy such as Envoy. Protobuf is also the schema format for many Kafka and event pipelines.

Pick gRPC for internal service-to-service calls where you control both ends and want low latency, small payloads, strict contracts, code generation and streaming, as with chatty microservices at high QPS. Pick REST/JSON for public APIs, browser clients, third-party integrations, easy debugging and HTTP caching; its universality and readability are worth the overhead there. gRPC's costs are binary payloads that are hard to debug, a proto toolchain to maintain, a proxy for browsers, and HTTP caching and CDN behavior that do not apply directly. GraphQL is a third option when clients need flexible field selection and you want to end over-fetching and under-fetching, at the cost of harder caching and a more complex server.

gRPC, HTTP/2 and keep-alive all reuse connections, and how many connections a client holds open is its own sizing problem.

---

## Connection pooling and keep-alive

*Used to size pools from concurrency and diagnose queueing, dead sockets, resets, cold-start spikes, and backend pinning.*

Opening a connection costs one to three round trips, so clients reuse connections, and a pool's size must track concurrency, not peak QPS.

Take the timeline at its 80,000 peak reads per second, and suppose every read reaches the database (a cache in front would remove most of them) and holds a connection for 50 ms. [Little's Law](/study/system-design/message-queues-and-async#littles-law-and-why-a-busy-queue-explodes), concurrency = arrival rate × time in the system, gives 80,000 × 0.05 = 4,000 connections in use at any instant. Spread across the 63 app servers, that is about 64 per server, and 4,000 in total is far more than the few hundred connections a single Postgres server may handle well.

A new connection pays a TCP handshake of 1 RTT plus a TLS handshake of 1-2 RTT. Paying that per request adds latency and burns CPU, file descriptors and ports, so clients reuse connections instead.

**Keep-alive** is HTTP's persistent connection. With `Connection: keep-alive`, the default in HTTP/1.1, the TCP and TLS connection stays open to serve many sequential requests, which spreads the setup cost across all of them. HTTP/2 goes further, with one connection carrying many concurrent multiplexed streams.

A **connection pool** is a set of warm, reusable connections that a client keeps open; services and database drivers use pools most. A request borrows a connection, uses it and returns it. Sizing cuts both ways:

- Too small, and requests queue for a free connection, which shows up as latency and as timeouts under load.
- Too large, and you exhaust the server's connection limit, since each database connection costs memory or a thread, along with file descriptors and ephemeral ports.
- Size the pool from concurrency with Little's Law, `concurrency = arrival_rate × latency`, not from peak QPS. At 10,000 QPS with each request holding a connection for 50 ms, that is 500 concurrent connections. Databases often sit behind PgBouncer or a similar proxy, so thousands of app instances share a small number of real database connections.

Pooling and keep-alive cut latency and CPU sharply by avoiding handshakes, and they are nearly always worth it. They fail in three known ways.

- Idle-timeout mismatch. If the server or load balancer closes idle connections sooner than the client expects, the client reuses a dead socket and gets "connection reset" errors. Set the client's idle timeout below the server's keep-alive timeout.
- Cold pools. After a deploy or failover, empty pools cause a burst of simultaneous handshakes, a thundering herd. Warm pools before taking traffic, ramp traffic gradually with the load balancer's slow start, and add jitter to connection setup so instances do not all handshake at once.
- Pinned connections. Behind an L7 load balancer, per-connection stickiness can concentrate load. Long-lived HTTP/2 and gRPC connections pin to one backend, so connection age and rebalancing matter; use load balancing that sees individual requests.

Long-lived pooled connections change what a load balancer sees, and that shapes which balancer each protocol needs.

---

## Load balancing at L4 and L7

*Used to match connection-level or request-level balancing to the protocol, and to fix gRPC traffic pinned to one backend.*

The layer a balancer works at decides whether it balances connections or requests, and long-lived connections make that difference visible.

A team puts an L4 load balancer in front of 10 gRPC backends and finds 1 of them doing most of the work. Each gRPC client holds one long-lived HTTP/2 connection, and an L4 balancer chooses a backend once per connection, so every request from that client lands on the same server.

The [scalability topic](/study/system-design/scalability-and-load-balancing#load-balancer-fundamentals-l4-versus-l7) taught the two kinds of balancer, and their facts carry over. An L4 balancer routes by IP and port and forwards TCP or UDP connections without looking inside. It is very fast, works for any protocol, adds little latency and is cheap. It cannot route on a URL, cannot meaningfully terminate TLS, and cannot make a decision per request. AWS NLB, direct-server-return setups and Maglev-style balancers are examples. It suits extreme throughput, non-HTTP protocols, or the first tier of a stack.

An L7 balancer terminates the connection and parses HTTP. It can route by path, host, header or cookie, terminate TLS, keep sticky sessions, retry, rate-limit, rewrite headers and record each request. It spends more CPU and latency per request. AWS ALB, NGINX, Envoy and HAProxy in L7 mode are examples.

| Dimension          | L4 LB                    | L7 LB                          |
|--------------------|--------------------------|--------------------------------|
| Layer              | Transport (TCP/UDP)      | Application (HTTP/gRPC)        |
| Routing basis      | IP:port, connection      | Path, host, header, cookie     |
| TLS termination    | Pass-through/basic       | Yes (offload, inspect)         |
| Per-request logic  | No (per-connection)      | Yes (retry, rewrite, canary)   |
| Latency / CPU      | Lowest                   | Higher                         |
| Use when           | Raw throughput, non-HTTP | Smart routing, microservices   |

The common algorithms are round-robin, weighted, least-connections, least-response-time, consistent hashing and IP hash. Least-connections sends each new request to the backend with the fewest active connections, which copes with uneven request durations better than a fixed rotation. [Consistent hashing](/study/system-design/rate-limiting-and-consistent-hashing#consistent-hashing), from the previous topic, maps keys and backends onto one hash ring and routes each key to the next backend clockwise. Adding or removing a backend then moves only about 1/N of the keys, so a given key keeps landing on the same backend, which gives cache affinity and sticky routing without central state. Health checks eject bad backends, and connection draining removes a backend gracefully.

A common production stack puts L4 in front and L7 behind it, as NLB in front of ALB or Envoy: L4 for raw ingress scale and DDoS absorption with anycast, L7 for smart routing. L7 is required for path-based microservice routing, canary and blue-green releases by header, a WAF, and gRPC-aware balancing, so pay its CPU cost there. L4 is required for non-HTTP traffic, such as databases, custom TCP, and UDP or QUIC, and for the lowest latency. [Sticky sessions](/study/system-design/scalability-and-load-balancing#sticky-sessions-and-session-affinity), by cookie or IP affinity, help stateful and WebSocket workloads, but they spread load unevenly and complicate failover. Prefer stateless backends plus a shared session store, so the balancer can route any request to any node. For gRPC's pinned connections, use request-level L7 balancing, client-side load balancing, or a service mesh.

Balancers spread load inside a region, but a cross-planet round trip still costs about 150 ms, and moving content closer is what removes it.

---

## CDN and edge compute

*Used to remove the long-haul round trip and price what that costs in cache staleness, invalidation, personalization, and edge limits.*

A CDN removes the long-haul round trip by answering from a PoP near the user, and in exchange it adds a window in which users may see stale content.

A round trip across the planet takes about 150 ms, and physics sets that floor. A cache hit at a PoP near the user is served in about 10-30 ms, and the request never crosses the ocean or touches the origin.

A CDN is a global network of points of presence (PoPs) that cache static assets, such as images, JS and CSS, and video segments, near users. Requests reach the nearest PoP through anycast or GeoDNS. On a cache hit, the PoP serves the response from the edge. On a miss, the PoP fetches from the origin, or from a mid-tier shield, caches the response according to `Cache-Control` and `ETag`, and serves it. Cloudflare, Akamai, Fastly and CloudFront are the main providers. The [caching topic](/study/system-design/caching-and-cdn#cdn-edge-and-origin-push-versus-pull-cache-busting) covers edge caching in depth; the controls below are the ones a network design touches.

`Cache-Control: max-age` sets the lifetime, `s-maxage` sets it for shared caches, `ETag` with `If-None-Match` lets the origin answer a conditional request with a 304, and `stale-while-revalidate` serves the stale copy while refreshing it in the background. The cache key is whatever makes two responses identical, usually the URL plus the headers named in `Vary`. Invalidation is the hard part, and it has three options. TTL expiry is simple but leaves a stale window. Explicit purge is instant but needs coordination. Versioned URLs, such as `app.abc123.js`, make each deploy a new URL and so a new object, which needs no invalidation at all and is the best practice.

**Edge compute** runs code at the PoP itself, as with Cloudflare Workers, Lambda@Edge, Fastly Compute and Vercel Edge. Its uses include A/B testing, auth and token checks, header rewriting, personalization, geo-routing, bot filtering and assembling responses, all without a round trip to the origin. GenAI systems also use the edge, caching embeddings and responses and running small models near users.

CDNs cut latency and offload the origin, which matters most for read-heavy, static and video workloads. They add cost, an invalidation problem, and a consistency window in which users may see stale content for up to the TTL. Dynamic, personalized and authenticated content caches poorly, so use edge compute, micro-caching with a very short TTL, or cached fragments. Do not cache per-user data at a shared edge, because one user's data can leak to another. Edge compute removes a full origin round trip but runs in constrained runtimes, with limited CPU, memory and time and no full database access. It suits lightweight request manipulation and fails for heavy computation or state. The worst failure combines aggressive caching, a long TTL and a bad deploy: with a 24-hour TTL, the buggy page is served worldwide until a purge or expiry. Versioned URLs plus fast purge prevent it.

With hops, handshakes and caches priced one at a time, the next step adds them into one latency budget.

---

## Latency budgets and capacity estimation

*Used to test a hop list against a p99 target and turn a daily rate into QPS, bandwidth, storage, concurrency, and tail amplification.*

A **latency budget** is the total time a request may take, divided across the hops it must pass through, and the arithmetic below turns that budget into a check on the design.

A page must render in 200 ms at p99, and its path includes a DNS lookup, TLS, a load balancer and three service calls. The budget only closes if the design knows what each of those steps costs, and the table gives the orders of magnitude.

| Operation                              | Latency        |
|----------------------------------------|----------------|
| L1 cache reference                     | ~0.5 ns        |
| Main memory reference                  | ~100 ns        |
| Read 1 MB sequentially from memory     | ~250 µs        |
| SSD random read (4K)                   | ~150 µs        |
| Round trip within same datacenter      | ~0.5 ms        |
| Read 1 MB sequentially from SSD        | ~1 ms          |
| Disk seek (spinning)                   | ~10 ms         |
| Read 1 MB sequentially from disk       | ~20 ms         |
| Round trip CA ⇄ Netherlands            | ~150 ms        |

The [fundamentals topic's latency table](/study/system-design/fundamentals-and-framework#latency-numbers-every-engineer-should-know) is the fuller version. Two conclusions drive network design. Memory is about 100,000× faster than a disk seek (100 ns against 10 ms). A cross-continent RTT of about 150 ms dwarfs almost everything else, so minimize round trips across the WAN by batching, caching, colocating and using CDNs. Inside one datacenter, about 0.5 ms per hop means a call chain 10 hops deep already spends about 5 ms on the network alone.

Here is the 200 ms page broken down. DNS is cached, so it costs about 0. TLS resumes with 0-RTT, so it costs about 0. The load balancer adds about 1 ms. Three parallel service calls each hit a cache or a database for about 20 ms. Serialization and client rendering take the rest. This budget holds for a user whose TCP and TLS connections end at a PoP a few milliseconds away. The Netherlands reader's 450 ms in the opening closes the same way: with the handshakes ending at a nearby PoP, they cost milliseconds instead of 150 ms each. Run independent calls in parallel, because the budget is spent along the **critical path**, the longest chain of calls that must happen one after another, not the sum of all calls.

Tail latency, the p99 or p999, dominates the user's experience once a request fans out. Suppose each of 100 parallel calls has a 1% chance of landing in its p99 tail. The chance that every call stays fast is 0.99^100, about 0.37, so the chance that at least one call lands in its tail is 1 − 0.99^100, about 63%. The whole request then waits for that slowest call. Google's "The Tail at Scale" names this effect. Timeouts, tighter p99s on dependencies, and **hedged requests** contain it. A hedged request sends a duplicate to a second replica if the first has not answered after a delay, such as the p95 latency, and cancels whichever loses. Waiting until the p95 keeps the extra load to a few percent while still cutting the tail.

Back-of-envelope capacity follows the same arithmetic:

- QPS: 1 M requests/day ≈ 1e6 / 86400 ≈ **~12 QPS average**, and peak is often 2-5× the average. 100 M/day ≈ ~1160 QPS average. `1M/day ≈ 12 QPS` is the anchor for scaling any daily figure.
- Bandwidth: 10k QPS × 20 KB per response ≈ 200 MB/s ≈ **1.6 Gbps** of egress. Multiply by the fan-out.
- Storage: 1 KB/record × 1 M records/day × 365 ≈ 365 GB/year, before ×3 replication.
- Connections, by Little's Law: `concurrent conns = QPS × avg_latency_seconds`. 10k QPS × 0.05 s = 500 concurrent, which sizes the pools and thread counts.

Every design choice spends from a budget. A new network hop, such as a new microservice or an extra cache tier, costs round trips and adds tail risk. Batching, caching and colocating save round trips at the cost of complexity or staleness. State the budget, then justify each hop against it.

A budget assumes every hop answers; the next section covers what a client does when one does not.

---

## Timeouts, retries with backoff and jitter, and circuit breaking

*Used to bound calls that never return, spread retries, and protect dependencies so recovery does not become a retry-driven outage.*

Every remote call needs a bound on how long it waits, how often it retries and when it stops trying.

Return to the 5,000 workers that each received `Retry-After: 2`. If every worker waits exactly 2 seconds, all 5,000 retries land in the same instant, every 2 seconds. `Retry-After` says how long a client ought to wait before trying again, so treat it as the minimum and add a random offset on top. With a wait of 2 s plus a uniform random value between 0 and 2 s, the same 5,000 retries spread over a 2-second window, about 2,500 per second on average instead of 5,000 at once. Then cap each request at 2 or 3 retries, and stop retrying altogether when retries already make up more than a small share of traffic. Those are the three controls: jitter on the wait, a cap on attempts, and a retry budget.

Networks fail partially and unpredictably, and the controls below keep one slow or failing dependency from spreading. The [microservices topic](/study/system-design/microservices-monolith-api-design#resilience-patterns-circuit-breaker-bulkhead-backoff-and-jitter) introduced them as resilience patterns; the network-level detail follows.

Always set a timeout; never wait forever. Without one, a slow dependency holds your threads and connections until you run out, and it takes your service down too. Set each timeout from the latency budget, for example near the dependency's p99.9 rather than its average, and set connect and read timeouts separately. Propagate a **deadline** across the call chain, as gRPC deadlines and Go's `context.Context` do, so downstream services stop working on a request whose caller has already given up.

Retry only *transient* failures, such as timeouts, 503, 502 and connection resets. Do NOT retry deterministic 4xx errors such as 400, 403 and 404, where a retry cannot help. Retry only idempotent operations, or operations that carry an idempotency key. Cap the number of attempts at 2-3. Naive retries amplify load during an outage: a struggling service with three attempts per call receives 3× its traffic, which is a **retry storm**, and the extra load can keep it from ever recovering.

Exponential backoff spaces retries out, 1 s, 2 s, 4 s and so on, so a recovering service gets room. Jitter adds randomness to each wait, so thousands of clients do not retry in lockstep and create synchronized spikes. AWS's comparison found **full jitter**, which draws the whole wait at random, does the least client work, so it is a good default: `sleep = random(0, min(cap, base * 2^attempt))`.

```
attempt 0: wait random(0, 1s)
attempt 1: wait random(0, 2s)
attempt 2: wait random(0, 4s)   (capped)
```

> [!WARNING]
> "We added exponential backoff, so retries are spread out" is wrong without jitter. Every client that failed at the same moment computes the same 1 s, 2 s, 4 s schedule, so they still retry simultaneously, in synchronized waves. Backoff without jitter is a classic mistake.

### Failing fast with circuit breakers and bulkheads

A circuit breaker wraps a dependency and tracks its failures. It has three states:

- **Closed**: calls pass through, and failures are counted.
- **Open**: once failures cross a threshold, the breaker fails fast, without even trying the dependency, for a cooldown period. That sheds load from the sick dependency and returns fast errors or fallbacks to callers.
- **Half-open**: after the cooldown, a few trial calls go through. Success closes the breaker; failure opens it again.

The breaker stops a failing dependency from tying up all your threads, and it gives the dependency room to recover. Netflix Hystrix popularized the pattern; today it lives in libraries such as resilience4j and in proxies, as Envoy and Istio outlier detection.

Four related patterns complete the set. Bulkheads isolate a resource pool per dependency, so one dependency cannot starve the others. [Load shedding](/study/system-design/scalability-and-load-balancing#backpressure-and-load-shedding) and rate limiting reject work early under overload rather than collapse. Hedged requests, from the previous section, cut tail latency at the cost of extra load. Fallbacks serve cached or default data while a dependency is down.

Retries raise the success rate for transient blips but amplify load, so always pair them with backoff, jitter, a cap and a circuit breaker, and use them only for idempotent operations. Retrying non-idempotent writes without keys risks duplicates. A circuit breaker gives up a few requests while it is open in exchange for protecting the whole system and letting the dependency recover; it is essential above a certain scale and overkill for a tiny system. Aggressive timeouts free resources fast but can abort slow requests that would have succeeded, while loose timeouts risk exhausting resources, so tune them to the dependency's real p99.9. The modern guard against retry storms is a [retry budget](/study/system-design/message-queues-and-async#retry-amplification-retry-budgets-and-metastable-failures), client-side rate limiting on retries with a token bucket, which allows a retry only while retries stay under a small percentage of traffic.

Every control here acts inside one synchronous call; the last mechanisms take the call off the request path, or out of the application code.

---

## Modern patterns: event-driven, streaming, and service mesh

*Used to move work off the request path into events, and shared network policy out of application code into proxies when scale warrants it.*

Large systems move work off the request path into events, and move shared network logic out of the code into infrastructure.

An order service must trigger 4 consumers for each order: inventory, shipping, email and analytics. Traffic is spiky. Four synchronous calls tie the services together in time, since all must be up at once, and they mean the order fails whenever any of the four is down or slow. Publishing one `OrderPlaced` event to a broker lets each consumer react on its own schedule.

Services publish events to a broker, such as Kafka, Kinesis, SQS/SNS, RabbitMQ or Pulsar, and consumers react. That decouples producers from consumers, absorbs traffic spikes in a buffer, and enables fan-out. Delivery is typically at-least-once, so consumers must be idempotent. You gain elasticity and resilience. You give up synchronous simplicity and end-to-end latency guarantees, and you take on ordering, duplicates and eventual consistency. The [message-queues topic](/study/system-design/message-queues-and-async#why-asynchronous-messaging-and-when-it-hurts) covers each of those in depth.

Kafka-style logs are partitioned, ordered within a partition and replayable, and they power real-time pipelines, event sourcing and CDC. Change data capture (CDC) streams a database's changelog to other systems, as Debezium does by reading the WAL. It keeps caches, search indexes and data lakes in sync without dual writes; the queues topic's [outbox and CDC section](/study/system-design/message-queues-and-async#the-outbox-pattern-and-change-data-capture) explains why dual writes fail. CQRS splits the write model from read-optimized views, which events often feed.

In streaming, a fast producer can overwhelm a slow consumer. [Backpressure](/study/system-design/scalability-and-load-balancing#backpressure-and-load-shedding), through pull-based consumption, bounded queues or reactive streams, signals "slow down" instead of dropping data or running out of memory. It is the streaming version of TCP's flow control.

A [service mesh](/study/system-design/microservices-monolith-api-design#service-mesh-and-the-sidecar-pattern) runs a sidecar proxy, such as Envoy, next to each service. The sidecar handles mTLS, retries, timeouts, circuit breaking, load balancing and observability, so those concerns move out of application code into the platform; Istio, Linkerd and Consul are meshes, and AWS App Mesh was one until its end of support. A mesh applies one networking policy across every language and puts zero-trust mTLS everywhere. It costs a proxy hop per call, which adds latency and memory per pod, plus operational complexity. It pays off above a few dozen services and is overkill for a handful.

An API gateway is the north-south entry point, where traffic from outside enters. It handles authentication and authorization, rate limiting, routing, request aggregation and protocol translation, such as REST to gRPC. It complements the mesh rather than replacing it, because the mesh handles east-west traffic between services.

A [cell-based architecture](/study/system-design/scalability-and-load-balancing#cell-based-architecture) splits users across many isolated copies of the stack behind a thin routing layer. A failure, or a poison request (one that crashes whatever serves it), stays inside one cell instead of reaching the whole fleet. The new dependency is the routing layer, which must send each user to the right cell consistently and must itself stay highly available.

RAG systems add network hops: the app calls an embedding model, then a vector database for approximate nearest-neighbor search, then the LLM. Each hop is a network call with its own latency, timeout and retry profile, and the tokens stream back to the user over SSE. Model inference dominates these budgets, at hundreds of milliseconds to seconds, so caching embeddings and prompt responses, and a UX that streams first, matter most.

Use synchronous REST or gRPC when the caller needs an immediate answer and the flow is simple. Use asynchronous events when work can be decoupled, when spikes must be absorbed, or when many consumers must react, and accept eventual consistency and idempotent consumers as the price. Adopt a mesh when many services in many languages need consistent security, resilience and observability. Skip it for a monolith or a few services, where libraries do the job.

Each mechanism in this file was priced on its own; the summary below sets them side by side.

---

## Trade-offs and when to use what

*Used to compare every choice in this file in one place, each with what it buys and what it costs.*

Each line restates one choice from the sections above, with what it buys and what it gives up.

**Transport / protocol**
- TCP vs UDP: correctness+ordering (TCP) vs low/predictable latency, no HOL blocking, multicast (UDP).
- HTTP/1.1 vs /2 vs /3: legacy vs multiplex-on-good-networks vs no-HOL-blocking-on-lossy/mobile.
- REST vs gRPC vs GraphQL: REST is universal, cacheable, and easy to debug. gRPC is fast and typed, and it suits internal streaming. GraphQL lets clients select fields, which ends over-fetching and under-fetching, but it makes caching harder and adds complexity.

**Real-time**
- SSE (server→client, simple, HTTP-native, LLM token streams) vs WebSocket (bidirectional, stateful, chat/games) vs long polling (fallback) vs webhooks (server→server integration).

**Infrastructure**
- L4 LB (raw throughput, non-HTTP, lowest latency) vs L7 LB (smart routing, TLS, per-request logic).
- DNS LB (global, cheap, coarse/slow) vs LB/anycast (fast, regional/instant failover).
- TLS terminate at edge (offload, plaintext internal) vs end-to-end/mTLS (secure everywhere, more CPU).
- CDN cache (fast, offloads origin, staleness window) vs origin (fresh, dynamic, personalized).

**Resilience**
- Retries: recover transient errors BUT amplify load → always backoff + jitter + caps + idempotency.
- Circuit breaker: sacrifice some requests to protect the whole system + let dependency recover.
- Timeouts: tight (free resources fast, risk false aborts) vs loose (risk exhaustion). Tune to p99.9.
- Sync vs async: immediate answer + simplicity vs decoupling + spike absorption + eventual consistency.

> [!KEY-TAKEAWAY]
> Make each choice in the same order: state the constraints first (scale/QPS, latency budget, consistency need, budget, team maturity), then pick, then name what you gave up. A choice stated without its cost cannot be checked against those constraints.

---

## Common interview follow-up questions

*Used to rehearse the file's mechanisms as short questions, with the expected answer in brackets.*

1. Why can HTTP/2 be *slower* than HTTP/1.1 on a lossy mobile network? (TCP-level HOL blocking on a single shared connection vs 6 independent TCP connections.)
2. Your POST to charge a card times out. Did it succeed? How do you make retrying safe? (Unknown; idempotency keys + durable key→result store.)
3. When would you choose SSE over WebSockets for a live feature? (One-way server push like a dashboard or LLM token stream: simpler, HTTP-native, auto-reconnect.)
4. Design real-time chat for 10 M concurrent users. How do connection servers push to the right client? (WebSocket connection servers + pub/sub backplane like Redis/Kafka; presence registry.)
5. Where do you terminate TLS and why? (Edge for offload vs end-to-end/mTLS for zero-trust; depends on compliance and trust boundary.)
6. A dependency gets slow (not down). Why can that take *your* service down, and how do you prevent it? (Thread/connection exhaustion; timeouts + circuit breaker + bulkheads + load shedding.)
7. You add retries and the outage gets worse. Why? (Retry storm / load amplification; fix with backoff+jitter, caps, retry budgets, circuit breakers.)
8. gRPC or REST for a new public API? For an internal service? (REST public; gRPC internal.)
9. Estimate QPS, bandwidth, and connection count for 100 M requests/day at 20 KB each. (~1160 QPS avg, peak ×3-5; ~bandwidth = QPS×size; conns = QPS×latency.)
10. Why does a cross-continent request cost ~150 ms and what do you do about it? (Speed of light; CDN/edge, colocate, batch, reduce RTTs, async.)
11. What breaks when your DNS TTL is too high during a failover? (Clients cache the dead IP; use low TTL + anycast/health-checked failover.)
12. How does a service mesh change where retries/timeouts/mTLS live, and what does the sidecar cost? (They move into the sidecar proxy; it costs a proxy hop of latency, memory per pod, and operating the mesh.)
13. How do you sync a search index / cache from your database without dual writes? (CDC / event log.)
14. What's the difference between at-least-once + idempotent processing and true exactly-once? (The first gives an exactly-once effect; exactly-once delivery over a lossy network is generally impossible.)
15. How do connection pooling and Little's Law size your DB connections? (conns = QPS × latency; front with PgBouncer.)

## References

- Alex Xu, *System Design Interview* Vol. 1 & 2, and the ByteByteGo blog / newsletter (real-time patterns, API design, HTTP versions, retries, CDN).
- Martin Kleppmann, *Designing Data-Intensive Applications* (reliability, idempotency, at-least-once vs exactly-once, CDC, event logs, backpressure).
- Cloudflare Blog: "HTTP/3 vs HTTP/2" and QUIC/connection-migration articles (https://blog.cloudflare.com/http-3-vs-http-2/).
- AWS Architecture Blog / Builders' Library: "Exponential backoff and jitter" (full-jitter algorithm, https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/), "Timeouts, retries, and backoff with jitter," "Avoiding fallback in distributed systems," "Workload isolation using shuffle sharding."
- AWS documentation: AWS App Mesh end of support (September 30, 2026).
- "Latency Numbers Every Programmer Should Know" (Jeff Dean / Peter Norvig, community-updated gist: https://gist.github.com/jboner/2841832).
- Google, *The Tail at Scale* (Dean & Barroso): tail latency, hedged requests.
- RFCs / MDN: HTTP semantics (RFC 9110), HTTP/2 (RFC 9113), HTTP/3 (RFC 9114), QUIC (RFC 9000), TLS 1.3 (RFC 8446); MDN Web Docs for SSE, WebSockets, caching headers, status codes.
- gRPC.io docs and Protocol Buffers documentation (schema evolution, streaming RPC types).
- Stripe API docs: idempotency keys and webhook signing/retry design.
- The system-design-primer GitHub repo (donnemartin): DNS, CDN, LB, availability patterns.
- Envoy / Istio / Linkerd docs: service mesh, mTLS, outlier detection (circuit breaking).
- Engineering blogs: Discord (WebSockets at scale, Elixir), Netflix (Hystrix, Zuul, resilience), Uber (gRPC, service mesh), Meta (edge, QUIC), Fastly/Cloudflare (edge compute).
- YouTube: ByteByteGo, Hussein Nasser ("The Backend Engineering Show": TCP/UDP, HTTP/3, TLS), Gaurav Sen (system design), "Jordan has no life" (deep-dive design), System Design Interview.
