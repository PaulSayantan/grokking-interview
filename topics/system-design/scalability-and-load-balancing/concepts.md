# Scalability and Load Balancing

Scalability means handling more users, requests, or data by adding resources without a proportional increase in latency or cost per request. Load balancing makes horizontal scaling useful by spreading traffic across a fleet and routing around failed nodes. 

You will learn about sublinear gains, scaling choices, traffic steering, overload control, failure isolation, global routing, cells, and data-tier limits. It prepares you for caching by showing why one hot key can defeat an otherwise balanced fleet.

The request path connects the mechanisms in the order that traffic meets them:

```mermaid
flowchart TD
    Clients["clients"]
    DNS["DNS or GSLB: choose a region"]
    CDN["Anycast edge and CDN: cache, terminate TLS, scrub DDoS traffic"]
    L4["L4 load balancer: place connections"]
    L7["L7 proxy: route requests, retry, and enforce policy"]
    App["stateless application fleet"]
    Cache["cache: absorb repeated reads"]
    Queue["queue: smooth write spikes"]
    Data["data tier: primary, replicas, or shards"]
    Clients --> DNS --> CDN --> L4 --> L7 --> App
    App --> Cache --> Data
    App --> Queue --> Data
```

---

## Why scaling is sublinear, Amdahl and the Universal Scalability Law

The 200-million-DAU service from topic 1 needs 63 servers for 80,000 peak reads per second under its linear estimate. That estimate assumes each new server adds the same useful capacity. A shared write path, lock, counter, or coordinator breaks that assumption. The **serial fraction** is the share of work that only one worker can perform at a time.

Amdahl's Law turns that fraction into an upper bound. If `s` is the serial fraction and `N` is the number of workers, the best possible speedup is:

```text
speedup(N) = 1 / (s + (1 - s) / N)
as N approaches infinity, speedup approaches 1 / s
```

Suppose 5% of the work must run serially, so `s = 0.05`.

- With 1 worker, speedup is `1 / (0.05 + 0.95 / 1) = 1.0×`.
- With 10 workers, speedup is `1 / (0.05 + 0.95 / 10) = 6.9×`. The result is 31% below the ideal 10× gain.
- With 100 workers, speedup is `1 / (0.05 + 0.95 / 100) = 16.8×`.
- With infinitely many workers, speedup approaches `1 / 0.05 = 20×`.

The same bound changes the running fleet estimate. A 40-server fleet delivers at most 13.6 server-equivalents under this model. A 63-server fleet delivers 15.4, and 400 servers deliver 19.1. The 400-server forecast of 520,000 QPS therefore cannot hold when 5% of each request stays serial. The shared path caps the gain at 20×, regardless of the hardware count.

The data tier often concentrates this serial work. One primary may order writes. A lock may protect shared state. A transaction coordinator may wait for every participant. Removing that shared step lowers `s` and raises the ceiling.

### When coordination reverses the curve

A 63-node load test can slow down even when every node has spare CPU. Nodes may contend for one dependency. They may also exchange invalidations, gossip, or cross-shard messages. The **Universal Scalability Law (USL)** adds both costs to Amdahl's bound:

```text
capacity(N) = N / (1 + α(N - 1) + βN(N - 1))

α = contention from sharing a serial resource
β = coherency cost from pairwise coordination
```

**Contention** is the delay caused when workers wait for the same resource.

**Coherency cost** is the work required to keep workers' views consistent. With `N` nodes, there are `N(N - 1)` ordered node pairs that can exchange coordination traffic. That pair count grows in proportion to `N²`.

The USL curve first rises, then flattens, and can decline. Its peak occurs at:

```text
N* = sqrt((1 - α) / β)
```

The coefficients come from fitted load-test results. They summarize the measured workload and its shared dependencies. Each service and workload produces its own coefficients.

Consider a labeled illustration with `α = 0.005` and `β = 0.000001`. At 63 nodes, `capacity(63) = 47.95`, so the fleet delivers about 48 server-equivalents. The running example needs `80,000 / (2,000 × 0.65) = 61.5` server-equivalents at 65% target use. Under these fitted values, it takes about 90 servers to reach that capacity.

A second illustration uses `α = 0.01` and `β = 0.00001`. The curve peaks near 315 nodes, where capacity is about 61.4 server-equivalents. This fitted system never reaches the 61.5 needed by the running example. Added nodes increase coordination faster than useful work near the peak.

> [!KEY-TAKEAWAY]
> A 5% serial fraction caps ideal speedup at 20×. Measured contention and pairwise coordination can set a lower peak. Scaling works longer when you remove shared work and coordination before adding hardware.

These limits explain why the next choice, a larger machine or more machines, depends on where shared work lives.

---

## Horizontal versus vertical scaling

A Postgres database with heavy cross-row transactions often grows on one machine before it splits across machines. Vertical scaling makes that machine larger. Horizontal scaling adds machines and divides work among them, as introduced in [fundamentals and framework](/study/system-design/fundamentals-and-framework).

A vertical change may add vCPUs, RAM, faster NVMe storage, or a larger database instance. One historical AWS example moves from `m5.large` to `m5.24xlarge`. Available instance families change, but the scale-up mechanism stays the same. A database might move from 4 cores to 128 cores. The application usually needs no distribution logic. The resize usually requires a restart or failover and can cause downtime.

A horizontal change runs `N` replicas behind a load balancer. The platform adds or removes replicas as demand changes. The application must keep reconstructable client state outside each replica. That condition lets any replica serve the next request.

Most web and application tiers scale horizontally through Kubernetes Deployments, EC2 Auto Scaling Groups, or Lambda concurrency. Databases often scale vertically first because one node preserves simple ACID transactions. Teams shard only when one primary cannot hold the working set or sustain write demand.

| Dimension | Vertical scaling | Horizontal scaling |
| --- | --- | --- |
| Capacity ceiling | The largest available machine | More nodes can extend capacity |
| Application complexity | Little distribution logic | Load balancing, discovery, and distributed state |
| Fault tolerance | One machine can remain a SPOF | Losing one of `N` nodes can reduce capacity without ending service |
| Consistency | One source of truth is simpler | Replication and coordination add lag and failure cases |
| Cost curve | Large machines can carry a premium | Commodity nodes tend to add cost more evenly |
| Scaling event | Often needs a restart or failover | Can use a rolling change without downtime |
| Request path | Adds no network hop | Distribution can add network and coordination hops |

Scale vertically while one machine meets the requirement at an acceptable cost. This choice fits early systems and transaction-heavy databases. Scale horizontally after a ceiling, for fault tolerance, or for elastic response to spikes. A common mature posture uses a larger multi-AZ database and keeps the application stateless from the start.

A vertical primary without a working standby fails as one unit, which can cause a total outage. Horizontal fleets keep serving after one node fails, but they introduce other failure cases. One replica may fail while the rest serve traffic. A network partition can leave groups unable to communicate. An operation must be **idempotent** when safe retries may run it more than once without changing the result after the first success. A new replica also starts with an empty cache, so many simultaneous misses can overload the source. State placement determines whether adding application replicas remains easy.

---

## Stateless design and scaling the app tier

A user can log in through app node A and send the next request to node B. Both requests succeed when each node can rebuild the needed state. A stateless service, introduced in topic 1, keeps no private client state between requests. Any healthy instance can therefore serve any request.

Move durable or recoverable state out of the app process. Store uploads and working files in object storage such as S3. Put in-flight jobs on SQS or Kafka so another worker can process them again from a durable message. Keep shared sessions in Redis, Memcached, or DynamoDB when the server must own session state.

A signed token can move authentication state to the client. A **JSON Web Token (JWT)** is a signed credential that carries claims in JSON form. The server verifies the signature instead of reading a session on every request.

JWTs make immediate revocation harder. A **bearer token** authorizes whoever presents it, so theft transfers that authority. The token remains valid until expiry after logout or a password change.

A short-lived access token reduces this exposure window. A **refresh token** is a longer-lived credential that obtains a new access token without another login. A denylist can reject selected token IDs before expiry. Refresh and denylist checks restore some shared server state.

The resulting app node behaves like a function of the request and shared state. Kubernetes can reschedule it, and an Auto Scaling Group can replace it, without losing authoritative data. This matches the 12-factor app's process rule, which says processes are stateless and share nothing.

Statelessness buys elasticity and failover at the price of network calls to external stores. Those stores then need their own replication, partitioning, and capacity controls. Local state remains useful for disposable optimizations such as an LRU cache. Losing such state may cause a cache miss, but it must not corrupt a result.

Once any node can serve a request, a load balancer can choose which healthy node receives it.

---

## Load balancer fundamentals, L4 versus L7

The user whose requests can reach app node A or B now opens a TLS connection to `api.example.com`. The connection reaches one public endpoint, so something must choose a healthy backend instead of sending every connection to one node. That traffic distributor is a **load balancer**: it accepts or forwards traffic and spreads it across healthy backends. Its network layer determines which facts it can inspect and which routing choices it can make.

The TLS bytes are still encrypted when that connection arrives. A fast dispatcher can place the connection using only source and destination IP addresses, ports, and the TCP or UDP protocol, without reading the application payload. An **L4 load balancer** is that transport-layer dispatcher. It can preserve end-to-end TLS by forwarding encrypted bytes.

The first packet still names the balancer's virtual address rather than the chosen backend. One forwarding mode rewrites packet addresses so the request reaches that backend, then keeps the balancer on the return path to reverse the rewrite. **Network address translation (NAT)** is this address-rewriting mode. In NAT mode, the balancer stays on the request and response path.

Now picture a small request that produces a large response. With NAT, every response byte crosses the balancer even though the backend already knows the client address. Another mode sends the request through the balancer but lets the backend reply to the client without that return hop. **Direct server return (DSR)** is this one-way forwarding path. Avoiding the response path reduces work at the balancer.

One connection can cross two independent L4 balancers. Its first packet reaches balancer A, which chooses a backend and records that choice locally. A later packet reaches balancer B, whose local table has no entry for the flow. A fresh choice can send that connection's packets to a different backend. The fallback must return the same backend without sharing flow records. **Maglev** is a flow-placement scheme that combines local connection tracking with a common deterministic lookup table. Maglev first records a selected backend in a local connection-tracking table on each balancer, and the balancers do not share those per-flow entries. If a packet for the flow reaches another balancer, the deterministic lookup table provides the fallback choice. Every balancer builds the same table from the same backend set. A membership change rebuilds the table and changes some entries. Maglev accepts some flow disruption to keep load even.

Suppose `/checkout` must reach one fleet while `/images` reaches another, although both use `api.example.com`. IP addresses and ports cannot distinguish those requests. A proxy must terminate the client connection, understand HTTP or gRPC, and inspect each request before choosing a destination. An **L7 load balancer** is this application-protocol proxy. It can route by host, path, method, header, cookie, or traffic weight. It can also retry requests, enforce timeouts, buffer bodies, compress responses, and apply rate limits.

The `/checkout` path remains hidden inside encrypted TLS bytes until the proxy decrypts the client connection. Decrypting there makes HTTP inspection and a web application firewall possible. **TLS termination** is the point where the proxy ends that encrypted client session. The proxy becomes the point where plaintext exists, which gives attackers a richer target than an encrypted pass-through path. It can encrypt a separate backend connection.

A client certificate proves a bank client's identity during the original TLS handshake. TLS termination then ends that original session at the proxy, so the backend receives a different connection and cannot see that original proof. The backend can trust that identity only when the proxy verifies the certificate and carries it forward through an authenticated channel. **Mutual TLS (mTLS)** is a handshake in which the client certificate proves the client's identity.

```mermaid
sequenceDiagram
    participant Client
    participant Proxy
    participant Backend
    Client->>Proxy: prove the client identity
    Note over Proxy: end the original session
    Proxy->>Backend: carry the verified identity
```

| Property | L4 load balancer | L7 load balancer |
| --- | --- | --- |
| Visible data | IP addresses, ports, and transport protocol | HTTP path, headers, cookies, method, and body metadata |
| Unit of routing | Connection or flow | Request, stream, or connection, depending on protocol support |
| TLS | Can pass encrypted bytes through | Usually terminates TLS for inspection |
| Features | Fast forwarding and connection placement | Retries, rewrites, WAF, canaries, and content routing |
| Protocols | Generic TCP and UDP | HTTP/1.1, HTTP/2, gRPC, and WebSocket awareness |
| Typical added work | Tuned paths may add tens of microseconds | Parsing and TLS may add less than 1 ms to a few ms |
| Per-node work | Lower | Higher because it parses and may encrypt traffic |

A tuned L4 path may add tens of microseconds. An L7 proxy may add less than 1 millisecond to a few milliseconds because it parses application data and often terminates TLS. TLS work can dominate that L7 cost. Packet size, key type, cipher, hardware, kernel path, and proxy settings change every figure. AWS states that NLB can handle millions of requests per second. The statement describes the managed service. It sets no portable per-node limit. A full TLS handshake performs certificate and key exchange work. A resumed handshake reuses prior session material and costs less. RSA-2048 full handshakes can be far below tens of thousands per second on one core. Elliptic-curve handshakes have different costs.

Choose L4 for non-HTTP protocols, end-to-end TLS pass-through, or a path that needs minimal processing. Choose L7 for path routing, header-based canaries, per-request policy, retries, or a WAF. A common stack places an L4 fleet before an L7 Envoy fleet. A provider-operated L4 edge adds DDoS resilience when its edge capacity and filtering absorb or distribute attack traffic. It also adds raw throughput and routes around a failed proxy. Envoy handles application routing and policy.

L7 health can inspect an HTTP result, while L4 pass-through may know only that a TCP connection opened. That visibility difference makes backend health the next routing problem.

---

## Load balancing algorithms

Four healthy backends can still receive uneven work when requests differ in cost or duration. A routing algorithm chooses a backend for each connection or request. The right choice depends on request cost, measurement freshness, affinity, and membership churn.

Round robin rotates through backends in order. Weighted round robin gives more turns to faster or larger nodes. Both work well when request costs are similar, but neither observes a slow request already occupying a backend.

Least-connections sends new work to the backend with the fewest active connections. It helps with long-lived or uneven requests. Idle open connections can mislead it. Least-response-time routing uses latency or load measurements, but noisy or stale measurements can make placement oscillate.

The **power of two choices (P2C)** samples two random backends and picks the less loaded one. It reads two measurements and keeps no global ranking, so each choice uses `O(1)` selection state. Independent samples approximate global least-loaded routing. They also avoid the synchronized herd created when many balancers share one stale global winner and all choose it.

Hash routing maps a client IP or key to a backend. A naive rule such as `hash(key) % N` changes its modulus when `N` changes. Nearly every key can then map to a different node. The old entries remain in memory, but lookups miss because clients now ask other nodes. Those simultaneous misses can overload the origin.

Consistent hashing, introduced in topic 1, places keys and nodes on a fixed ring. Each key goes to the first node clockwise from its hash. With evenly distributed keys and nodes, adding or removing one of `N` nodes remaps about `1/N` of the keys. Only keys on the changed ownership arcs move.

```mermaid
flowchart LR
    subgraph Ring["small ring 0..399, clockwise"]
        A["node A at 100"] --> B["node B at 200"] --> C["node C at 300"] --> A
    end
```

On this small illustrative ring, node B owns the arc `(100, 200]`, which contains 100 of 400 positions. A key at 150 lands on B. A key at 250 lands on C, and a key at 350 wraps to A. Removing B moves only B's arc to C. Adding node D at 250 moves `(200, 250]` from C to D.

One physical node at one ring point can own a much larger arc than another. **Virtual nodes (vnodes)** place each physical node at many ring points. The many smaller arcs smooth placement. When one physical node fails, its arcs normally transfer to many surviving nodes. This spreads the failed node's load across the survivor fleet.

### Keeping a hash ring within capacity

The current average is 100 load units per node. With `ε = 0.05`, the cap is `(1 + 0.05) × 100 = 105`. Suppose one node would receive a 106th unit while its clockwise neighbor has room. **Bounded-load consistent hashing** forwards that unit clockwise until it finds a node below the cap. The Greek letter `ε` names the allowed fraction above average load.

Whether this method splits one hot key depends on the placement unit. A key-placement design moves the whole key as one unit, so all requests for that key follow its current owner. A per-request design can send separate requests from one hot hash bucket to different servers. HAProxy's `hash-balance-factor` is one such per-request implementation. Any claim about hot-key splitting must therefore name the placement unit.

Maglev applies deterministic hashing to connection flows rather than cache keys. It records active choices in each balancer's local connection table. A packet that reaches another balancer falls back to the common lookup table. Rebuilding that table changes some fallback placements when membership changes.

| Algorithm | Best fit | State or signal | Affinity | Evenness | Rebalance cost | Main failure |
| --- | --- | --- | --- | --- | --- | --- |
| Round robin | Similar stateless requests | Backend list | None | Good for equal work | None | Ignores uneven work |
| Weighted round robin | Mixed backend capacity | Configured weights | None | Good when weights match capacity | None | Stale weights miss live load |
| Least connections | Long or variable connections | Active connection counts | None | Adapts to active work | None | Idle connections distort load |
| Least response time | Workloads where latency tracks load | Live measurements | None | Adapts to measured delay | None | Noise and delay cause oscillation |
| P2C | Large fleets needing cheap adaptive choices | Two sampled load values | None | Approaches global least-loaded routing with constant selection work | None | Two samples can miss an overloaded node |
| IP or key hash | Affinity without cookies | Hash function and backend count | Yes | Depends on key distribution | `% N` remaps nearly all keys | Skew creates hot owners |
| Consistent hashing | Caches and stateful key routing | Ring and vnodes | Yes | Vnodes smooth key ownership | About `1/N` keys for one-node churn | One hot key remains hot |
| Bounded-load hashing | Hash placement with a node cap | Ring, load, cap, and placement unit | Usually | Caps server load | Limited movement plus spillover | Behavior for one hot key depends on placement unit |
| Maglev | Independent L4 balancers | Local connection tracking plus replicated lookup table | Flow affinity | Table favors even backend use | Rebuild disrupts some flows | Local flow state can be lost |

Choose round robin for cheap, uniform requests. Use least-connections or P2C when durations vary. Choose consistent hashing when a cache key or tenant must return to the same owner. Use weights when backend capacities differ.

> [!INTERVIEW]
> Four new backends can remain idle after a gRPC fleet grows from four to eight. Assume 100 clients keep one long-lived connection each, with 25 on every old backend. HTTP/2, gRPC, and WebSockets can carry many requests over one pinned connection. Those connections stay on the old backends. Request-level balancing creates fresh choices per request or stream. A maximum connection age makes clients reconnect, and client-side balancing lets each client choose from the current backend set.

Algorithms place traffic only among backends that the balancer marks as usable. Stale health information can therefore defeat good placement.

---

## Health checks and failover

One process can accept TCP connections while every application request it serves returns `500`. The balancer needs evidence about whether a backend should stay in the routing pool. A **health check** supplies that evidence, from probes or from real requests.

Suppose no users are reaching a new backend yet. Production traffic cannot reveal that its handler returns `500`, so the balancer must create a small request and judge the response. This is active checking. An active check sends a probe such as `GET /healthz`. Operators configure an interval, timeout, unhealthy threshold, and healthy threshold. A common interval may fall between 5 and 30 seconds, but the correct value follows the service's detection target and false-positive tolerance. The unhealthy threshold removes a target after repeated failures; the healthy threshold restores it after repeated successes.

Now suppose `GET /healthz` stays fast while real checkout requests time out on one backend. Synthetic probes miss the failure, but the requests already passing through the balancer expose it. Observing those requests is passive checking, also called outlier detection. Repeated timeouts or `5xx` responses can eject one backend for a limited period. Envoy supports this pattern. It reacts to failures that a synthetic probe might miss, though it needs enough real traffic to form a useful signal.

A probe that calls the database can answer a useful question about the full request path. During one database outage, however, every app instance fails that same probe and the balancer ejects the whole fleet. A deep check calls a database or another shared dependency. Deep checks can detect dependency failure, but they can turn one database problem into fleet-wide ejection.

The membership decision still needs a local signal that distinguishes one broken process from a shared outage. A shallow membership check tests the local process and its ability to serve a minimal response. Keep the load-balancer membership check shallow and local. Observe deep dependencies separately, then return degraded or cached responses when possible.

If a correlated check failure leaves the balancer with zero targets, the service is down even if some instances could still serve partial responses. Retaining targets in that all-failed state is fail-open behavior. Some systems use this safety valve to preserve a chance of partial service during a correlated check failure.

A target can be marked unhealthy and removed from the pool, yet some clients keep sending it traffic because they cached an old answer. Moving traffic away after removal is failover. A fleet balancer can stop using one node within seconds. A multi-AZ target group can send traffic to another zone. Regional failover through DNS or GSLB takes longer because cached DNS answers can remain in use.

```mermaid
flowchart LR
    Detect["detect and remove the failed target (tens of seconds)"] --> Publish["publish the replacement route (tens of seconds)"] --> Expire["wait out cached answers (up to minutes)"]
```

Some clients hold an old DNS answer well past its advertised TTL, which is why this last step sets the real failover time.

Aggressive thresholds shorten detection time but can eject healthy nodes during brief packet loss or pauses. Conservative thresholds reduce flapping but expose users to a failed node longer. Probe traffic also consumes resources, especially when a deep endpoint queries the database.

A **grey failure** occurs when a node passes its check but mishandles some real traffic. Passive outlier detection can catch this mismatch through timeouts and errors. Health checks need enough depth to represent service, while keeping shared dependency failures out of membership decisions.

A healthy backend can still lose local session state when traffic moves, which creates the pressure for session affinity.

---

## Sticky sessions and session affinity

A shopping session begins on node A, and later requests keep returning to node A. A **sticky session**, also called session affinity, binds a client to one backend. This binding can preserve warm local data, but it makes the fleet less interchangeable.

An L7 balancer can set a cookie such as `AWSALB` or use an application cookie. Later requests present the cookie, and the balancer routes them to the recorded backend. An L4 or L7 balancer can instead hash the source IP. IP affinity is fragile because mobile addresses can change and many users can share one public address.

Affinity usually expires after a configured duration. Removing a backend also forces the client onto another node. Any authoritative state held only on the old node disappears at that point.

| Concern | Sticky local state | Stateless app with external state |
| --- | --- | --- |
| Load distribution | Long sessions can skew a node | Requests can spread across the fleet |
| Scale and deploy | Draining must move or end sessions | Nodes can enter or leave freely |
| Node failure | Local session data can disappear | Another node can read shared state |
| Request latency | A warm local cache can be faster | Shared state adds a network hop |
| Application work | Local memory is simple | State needs serialization and an external store |

A WebSocket remains pinned to one backend because one TCP connection has one destination. Keep recoverable WebSocket state outside that process so a reconnect can continue elsewhere. Local caches are also safe when a miss affects performance rather than correctness.

Source-IP affinity can create severe clumping behind **carrier-grade NAT (CGNAT)**, where an ISP gives many subscribers one public IP. Thousands of clients may hash to one backend. Cookie affinity distinguishes those clients but still keeps the uneven-session and failover costs.

Use affinity when the protocol pins a connection or when a measured local-cache benefit exceeds the cost of uneven load and harder failover. Prefer shared sessions or signed tokens when autoscaling, rolling deploys, and node loss matter more. A proxy often implements affinity, but its direction determines whose identity it hides.

---

## Reverse proxy versus forward proxy

A reverse proxy stands before backend servers such as `app-1` and `app-2`. A forward proxy carries a request from a client such as `laptop-1`. A reverse proxy fronts servers. A forward proxy fronts clients.

A **reverse proxy** presents a server-side endpoint to clients and hides the backend fleet. NGINX, Envoy, ALB, and Cloudflare can terminate client connections, route requests, balance load, cache responses, compress data, and apply a WAF. Backends see the reverse proxy as their immediate peer unless trusted forwarding metadata preserves client details.

A **forward proxy** accepts requests from clients and fetches destinations on their behalf. Corporate egress proxies, Squid, and VPN egress points use this direction for access control, filtering, caching, or a shared outbound identity. Destination servers see the proxy's network identity rather than a direct client connection.

```mermaid
flowchart LR
    subgraph Forward["Forward proxy hides clients"]
        FClient["client"] --> FProxy["forward proxy"] --> FServers["internet servers"]
    end
    subgraph Reverse["Reverse proxy hides servers"]
        RClients["internet clients"] --> RProxy["reverse proxy"] --> RServers["backend servers"]
    end
```

A reverse proxy centralizes inbound TLS and routing, which keeps application nodes simpler. It adds a network hop and can become a bottleneck or SPOF. A fleet of reverse proxies behind an L4 balancer removes that single-instance dependency. A forward proxy controls egress. Public inbound traffic uses a reverse proxy or load balancer.

Reverse proxies can also answer requests from cache, avoiding work in every tier behind them.

---

## Caching and CDNs to reduce load

A live event sends 100,000 viewers a 5 Mbps stream. Serving every stream from the origin requires `100,000 × 5 Mbps = 500,000 Mbps`, or **500 Gbps** of origin egress. Edge caches can serve repeated bytes near viewers and remove most of that demand from the origin.

The cheapest request for the origin is one an earlier cache answers. It avoids application and database work. It also avoids the network round trip to the origin. Browser, edge, proxy, application, and database caches remove progressively less upstream work. In-memory application-cache reads can take less than 1 ms, while database reads often take several milliseconds. Hardware, network distance, query shape, and load determine the measured difference. For read-heavy repeated data, caching is often the largest capacity gain from one change.

A **content delivery network (CDN)** runs edge caches across many locations.

A **point of presence (PoP)** is one such edge location where the provider receives and serves traffic. Providers may operate hundreds of PoPs. Provider, geography, peering, and workload determine the exact count and user latency. Values such as 10 to 30 ms describe possible nearby-edge latency.

Cache-aside lets the application read the cache, load a miss from the source, and then store it. Read-through puts that loading behavior in the cache layer. Write-through updates cache and source in the write path. Write-back accepts a cache write first and sends it to durable storage later.

TTL places a maximum age on a cached entry when every cache follows it. Explicit invalidation can remove the entry sooner. A CDC event can derive that invalidation from a committed database change, which avoids a separate application write to the cache. Consumers can still lag or fail, so the invalidation path needs retries and replay. Missing one event leaves stale data until another update or expiry repairs it.

A popular entry can expire while thousands of requests arrive. Every request then misses and hits the origin, creating a **cache stampede**, also called a thundering herd. Single-flight request coalescing lets one request refill the entry while others wait for its result. Staggered TTLs and pre-warming reduce synchronized expiry.

Read-heavy catalogs and feeds often tolerate a measured stale window and benefit from CDN plus application caching. Per-user data often has little reuse across users, so it may produce few cache hits. Strongly consistent or write-heavy data changes faster than a stale window allows. Cache those workloads only with an explicit freshness rule and reliable invalidation, or leave them uncached. Popular shared items give the largest offload, but one extremely hot key still has a placement limit.

Caches absorb demand, while changing demand still requires a policy for adding and removing compute.

---

## Auto-scaling policies

A sale starts at noon and traffic rises twentyfold before new virtual machines finish booting. Autoscaling adjusts capacity as demand changes, but every policy acts through a delayed measurement and startup path. Operators choose the autoscaling signal, target, limits, and timing.

**Target tracking** changes instance count to keep a metric near a chosen value, such as 60% CPU or 1,000 requests per target. It works like a thermostat. Step scaling instead maps thresholds to fixed changes, such as adding two instances above 80% CPU.

Scheduled scaling adds capacity before a known event or daily peak. Predictive scaling forecasts a pattern and provisions ahead of it. Both reduce startup lag when the pattern holds. An unplanned spike or bad forecast still needs reactive protection.

Useful signals include CPU, memory, requests per second, p99 latency, concurrent connections, and queue depth per worker. CPU can miss a database-bound or lock-bound service. Queue depth often fits asynchronous workers because it measures unfinished work. Noisy latency can cause unstable decisions unless the controller smooths the signal.

Virtual machines may need roughly 1 to 5 minutes to boot and warm in some environments. Containers can start in seconds, depending on image and application startup. Managed serverless capacity can have near-zero fleet boot lead time from the application's perspective. Individual requests can still pay a cold-start delay. Measure these times for the real deployment because the ranges are not guarantees.

Warm-up and cooldown windows prevent rapid reversal. Minimum capacity preserves a baseline. Maximum capacity protects downstream systems from an app tier that can open more database connections than the database can serve. Headroom must cover arrivals during the measured boot and warm-up time. If the controller measures again before new instances register and contribute metrics, it may start another batch. This delayed feedback can overshoot the required capacity.

Reactive scaling absorbs sustained demand after capacity arrives. Scheduled capacity is better for the known noon sale. A service with daily traffic can combine scheduled scaling with target tracking. An asynchronous pipeline can track backlog per worker.

Scale-in needs connection draining and lifecycle hooks. The balancer stops assigning new requests, then waits for in-flight work before termination. Without draining, scale-in cuts active requests. Short cooldowns can also create flapping, where the fleet repeatedly adds and removes instances around one threshold.

Autoscaling the app tier can overload one shared database. A maximum fleet size, connection limits, caching, and backpressure keep that shared tier within capacity. During the startup delay, the service must control incoming work rather than wait for new nodes.

---

## Backpressure and load shedding

Consider a fleet that safely serves 2,000 requests per second before a flash sale raises arrivals to 6,000 RPS. Assume new instances need 90 seconds to boot, so auto-scaling cannot add capacity during that window. The extra 4,000 requests per second create about 360,000 waiting requests in those 90 seconds if nothing rejects or drains them. The backlog keeps growing while arrivals remain above service capacity.

When arrivals exceed service rate, the queue grows. Little's Law gives the size of the work already inside the system. At 2,000 RPS and 50 ms, `L = 2,000 × 0.05 = 100` requests are in flight. At 6,000 RPS with the same service time, the fleet would need 300 in-flight slots. The overload then feeds itself through a timeout and retry loop:

```mermaid
flowchart LR
    Grow["queue grows<br/>arrivals exceed service rate"]
    Retry["clients give up and retry<br/>waits pass client timeouts"]
    Waste["wasted completions<br/>servers finish work nobody awaits"]
    Grow --> Retry
    Retry --> Waste
    Retry -->|"retries add arrivals"| Grow
```

Retries add arrivals without adding useful completed responses. The service can collapse into completing almost no useful work while every machine remains busy.

The fleet survives by refusing selected requests before they consume its remaining capacity. **Load shedding** is this deliberate rejection of work before overload consumes the fleet. Shedding matters when capacity cannot start fast enough or when an overloaded downstream belongs to another team.

If all 6,000 RPS enter the fleet, the 2,000 RPS of useful work is buried under waiting requests. A gate at the edge can stop accepting more work once accepted demand reaches safe capacity and return `429 Too Many Requests` for the excess. We call this capacity gate before the serving fleet **edge admission control**.

Suppose anonymous refreshes, background jobs, paid requests, and interactive requests all arrive together. Rejecting them indiscriminately can discard high-value work while low-value work occupies the fleet. Classifying requests lets the service reject anonymous or background work before paid or interactive work, an order known as **prioritized shedding**. It also rejects retries before first attempts when the system can identify them. Dropping 10% of low-value demand may preserve fast service for the remaining 90%.

A client may send a short burst even though its long-term request rate is safe. A strict limiter that allows exactly 100 requests every second (illustrative numbers) would reject the 150th request of that safe burst. A limit that stores unused permission can admit the burst while still enforcing a fixed refill rate. A **token bucket** adds tokens at a fixed rate and lets each accepted request spend one. Saved tokens permit a bounded burst.

A burst may still reach a downstream faster than that downstream can work. Holding the burst and releasing its requests at one steady rate smooths the arrival pattern; a **leaky bucket** works this way. The steady release smooths bursts but can add queueing delay.

Now picture a producer continuing to send work after a consumer has filled every available slot. The consumer needs to tell the producer to slow down or stop instead of silently accumulating more work. That upstream signal, saying the consumer cannot accept more work, is **backpressure**.

A queue can smooth a short write spike into the database's sustainable drain rate, but the queue must have a bound. A queue with no limit moves overload into memory or storage and lets waiting time grow without limit. Capping the queue forces producers to pause or receive a rejection when it fills. This finite waiting area is a **bounded queue**.

On one connection, a fast sender can place data faster than a slow receiver can acknowledge it. **TCP flow control** limits the amount of unacknowledged data, which forces the sender to wait for the receiver.

A message producer can likewise outrun a consumer when it keeps publishing without permission. In a **credit-based protocol**, the consumer grants a fixed allowance of items or bytes, and the producer waits when that allowance is spent.

A slow or failing dependency creates another overload path. Callers wait, thread and connection slots fill, and new calls add pressure to the same dependency. Temporarily stopping those calls releases the occupied slots and gives the dependency a cooldown period. A **circuit breaker** is a fail-fast guard around a dependency that does this.

```mermaid
flowchart LR
    Stop["stop adding pressure<br/>open state: fail fast or use a fallback"]
    Test["test recovery<br/>half-open state: admit a few probes"]
    Restore["restore normal traffic<br/>normal calls resume"]
    Stop -->|"cooldown period ends"| Test
    Test -->|"probes succeed"| Restore
```

In the stop adding pressure phase, fast failure releases thread and connection slots. This keeps the wait time `W` from filling the system with more in-flight work under Little's Law. A sensitive or stuck breaker can still deny a recovered dependency.

For the 6,000 RPS sale, the fleet can admit about 2,000 RPS and reject the excess. It can also enqueue bounded, delay-tolerant work and drain it after capacity arrives. Accepting every request restarts the timeout and retry loop that can collapse useful work.

Shedding trades completed requests for predictable latency and survival. A limit set too low wastes capacity; one set too high fails to protect the service. The next layer can steer demand across regions, but cached global routing decisions add their own delay.

---

## DNS load balancing and GSLB (geo and global)

A user in Tokyo asks DNS for `api.example.com`, and the answer directs that client toward one regional endpoint. **Global Server Load Balancing (GSLB)** steers clients across regions or global entry points by health, location, latency, or configured weight. It operates before the regional L4 and L7 layers.

DNS round robin returns several address records and has no direct view of backend health or current load unless another system filters the records. Geo or latency routing selects an endpoint near the resolver or one measured as fast. Weighted routing can send 5%, then 25%, then 100% of answers to a new region. Health-checked failover removes an endpoint from new DNS answers after its check fails.

DNS decisions remain coarse because recursive resolvers and clients cache answers. A TTL tells a conforming cache how long an answer remains valid. Some clients, local caches, and resolver chains impose their own minimums or reuse connections after DNS changes. Failover can therefore take minutes even when the authoritative record uses a 60-second TTL. Lower TTLs also raise DNS query volume.

**Anycast** lets many locations announce the same IP prefix. Border Gateway Protocol (BGP) distributes those route announcements between networks. Routers choose a reachable path under BGP policy, often taking a nearby network path to one PoP. Withdrawing a failed location's route moves later traffic toward another announcement without waiting for DNS cache expiry.

Anycast can fail over within seconds in some deployments, but convergence time depends on routing policy and failure scope. Route changes can move a long-lived flow to another PoP, where connection state is absent. That can reset or break the flow. A provider such as Cloudflare, Google Cloud Global Load Balancing, or AWS Global Accelerator supplies the network operation that most application teams cannot run directly.

DNS-based GSLB works with any IP protocol and offers explicit regional weights. Its cached answers react slowly. Anycast gives one stable IP and network-layer failover. BGP policy chooses the PoP and may change it. Combining coarse GeoDNS policy with an Anycast entry point can keep regional control while moving later connections faster after a route withdrawal.

Geo routing must also respect data placement. The shortest network path can end in a geographically farther location. A nearby endpoint may lack a user's data or may violate residency rules. Corporate and VPN resolvers can make GeoDNS infer the resolver's location instead of the user's location.

Global steering chooses a region; redundancy inside and across those regions determines what survives a failure.

---

## Multi-AZ and multi-region architecture

Three application groups run in three Availability Zones, so one zone-scale failure leaves two groups serving. An **Availability Zone (AZ)** contains one or more separate data centers within a cloud region. AWS designs AZs with independent power, cooling, and physical security, and connects them through redundant low-latency networks. A region contains several AZs in one geographic area.

A multi-AZ service spreads compute across at least two or three zones. Its load balancer routes around an unhealthy zone. A database can keep a synchronous standby or replica in another zone when measured network latency makes synchronous writes acceptable. Inter-AZ latency may be near 1 to 2 ms in some regions and paths, but applications must measure their own path.

Topic 1 defined RPO and RTO. Synchronous replication can support an RPO near zero because the write waits for another copy. The wait adds latency. Failover still needs detection, leader selection, and client reconnection, so RTO can range from seconds to minutes.

A multi-region service protects against a regional loss or places service near global users. Active-passive keeps one serving region and a warm or cold standby. Replication is usually asynchronous, and DNS or GSLB activates the standby. Active-active accepts traffic in several regions and needs regional ownership or multi-writer conflict handling.

Cross-region round trips may take roughly 50 to 150 ms or more, depending on the locations and route. Waiting for them on each write can violate latency targets. Asynchronous replication avoids that wait, but a failover can lose writes that had not reached the surviving region.

### Repairing concurrent writes after a partition

At 10:00 UTC, region A accepts the profile name “Ana,” while region B accepts “Anya” for the same user. The network link between them is unavailable, so neither region sees the other update. Both versions exist when the link returns. The system needs one declared reconciliation rule.

Last-write-wins selects the value with the greatest timestamp or logical version. Clock error can put events in the wrong order. Even a correct order can discard one person's concurrent intent. A conflict-free replicated data type, or CRDT, defines operations that reach the same final value in every replica. A set that preserves independent additions is one example. An application merge uses domain rules, such as retaining two separate cart additions. Some conflicts lack a safe automatic rule and need human review.

| Aspect | Multi-AZ, one region | Multi-region active-passive | Multi-region active-active |
| --- | --- | --- | --- |
| Survives | An AZ or data-center failure | A whole-region failure after failover | A region failure while other regions serve |
| Replication | Synchronous can support RPO near zero | Usually asynchronous, with RPO from seconds to minutes | Regional ownership or multi-writer replication |
| Write latency | Regional network cost | Local active-region writes | Local writes create conflicts; synchronous writes add distance |
| Consistency | Strong consistency can be practical | Standby can lag | Reads can be stale and writes can conflict |
| Cost | Duplicate capacity across AZs, roughly 2 to 3 times one zone's need | High cost from standby capacity that sits mostly idle, plus data transfer | Highest cost from full serving stacks everywhere, plus coordination |
| Complexity | One regional failure domain | Promotion, DNS, and standby operation | Conflict handling and multi-region operation |
| Failover time | Often seconds after detection and reconnection | Often minutes for DNS, warm-up, and promotion | Near zero for traffic already served elsewhere, but repair remains |

A shared global control plane, DNS dependency, or database can remain a global SPOF. Region labels do not remove shared fate. Active-active can also enter **split-brain** when both regions accept authority during a partition and treat the other region as failed. Reconciliation then has to repair conflicting writes. Teams must test failover through game days because an untested standby can have stale configuration or missing capacity.

A cross-region design cannot guarantee low local write latency, strong global consistency, and continued writes through a region-separating partition at the same time. Synchronous coordination keeps one value but adds the inter-region round trip and may reject writes during a partition. Local asynchronous writes stay fast and available, but they create lag or conflicts.

Multi-AZ is the usual default for services that need availability within one region. Multi-region follows a stated need for regional disaster recovery, data residency, or global latency. Prefer active-passive unless local writes in several regions or regional write scale justifies active-active. Active-passive keeps conflict handling smaller. Active-active pays for local writes with reconciliation and eventual consistency.

Surviving a zone still requires enough remaining capacity, which turns redundancy into a sizing calculation.

---

## N plus one redundancy and capacity planning

The two application groups that survive the AZ loss from the previous section must carry the failed group's traffic immediately. The same sizing question applies to single servers. In the 200-million-DAU example, 62 servers carry 80,000 peak reads per second under the linear per-server estimate. If one of those 62 fails at peak, the remaining fleet no longer has the stated capacity. The 63rd server in topic 1's total is the spare that covers this loss. **N+1 redundancy** means `N` units can serve demand and one additional unit can fail without reducing required capacity.

If two units fail, a fleet with only one spare falls below the required `N` serving units. Adding two spares gives **N+2**, which survives two unit losses.

A failure that removes an entire required fleet, such as a power loss at the site that hosts it, exceeds either unit-spare allowance. A **2N design** duplicates the full required fleet. These labels describe independent units, so two nominal copies on one rack or one shared power path do not provide 2N failure protection.

A team sizing only from 2,000 RPS may keep the same fleet while latency rises from 50 ms to 200 ms. Thread and connection pools then fill even though the arrival rate did not change. Multiplying arrival rate by time in the system exposes that concurrent work. Topic 1 called this relationship Little's Law, which connects arrival rate, time in the system, and concurrent work:

```text
L = λ × W
```

At `λ = 2,000 RPS` and `W = 50 ms = 0.05 s`, the system holds `L = 100` requests on average. If one instance safely carries about 40 busy request threads, `100 / 40` requires 3 instances before redundancy. If latency rises to 200 ms at the same arrival rate, concurrency rises to `2,000 × 0.2 = 400`. A separate case at `3,000 RPS` and 40 ms gives `3,000 × 0.04 = 120` concurrent requests.

Another team receives demand in requests per minute but has a server limit in requests per second. Comparing those numbers directly produces the wrong server count. Divide the minute rate by 60 before dividing by per-server capacity. This **plain rate conversion** puts demand and capacity in the same unit. `2,000,000 requests/minute ÷ 60 = 33,333.3 RPS`. At 500 RPS per server, `ceil(33,333.3 / 500) = 67` servers carry the load. One spare makes 68.

Capacity plans should use a latency distribution and a target load rather than relying only on the average. A high-percentile latency event can fill thread and connection pools even when average latency looks safe. The chosen percentile and safety margin must follow the SLO, the target value the team has committed to for that metric, and measured traffic.

### Sizing for the instant of failure

Three AZs each carry about one-third of peak traffic. To survive one AZ loss, each remaining AZ must be sized for 50% of peak. Before failure, each uses about `33.3 / 50 = 66.7%` of its provisioned capacity. The fleet therefore keeps about one-third of its total capacity available for the loss.

If all `N` equal units are already full, losing one would overload the survivors. Each survivor must instead have room to absorb `100% × N / (N - 1)` of its former load. This is the **general one-failure rule**: reserve enough headroom for the failed unit's share. With two AZs, the factor is `2 / 1 = 2`, so each must hold 100% of peak and normally run at 50%. With five equal AZs, the factor is `5 / 4 = 1.25`. Each holds 25% of peak, normally carries 20%, and runs at 80%, so only about 20% is held back instead of about 33% across three AZs. More AZs require less spare capacity because each failed share is smaller.

When an AZ disappears, capacity needed in the first seconds cannot wait for a control plane to notice the loss and boot replacements. **Static stability** means the overall system keeps working when a dependency becomes impaired. The serving path must avoid a control-plane action during that event. For an AZ loss, pre-provisioned survivor capacity is the practical form of static stability. Autoscaling can restore long-term headroom later.

More spare capacity raises availability and cost. Fewer spares reduce cost but can overload survivors at peak. High-dependency control planes may use N+2 or more failure domains. Standard services often combine N+1 capacity with at least three AZs and autoscaling for sustained recovery.

Correlated failures can defeat this math. A shared database, one configuration push, or a common network dependency can remove several nominal units together. A larger fleet limits capacity loss, while cells limit how many customers share one failure.

---

## Cell-based architecture

The larger fleet from the previous section can limit capacity loss, but a bad deploy can still reach every customer in one shared stack. A multi-tenant service needs that failure to affect no more than 5% of customers. Running at least 20 self-contained copies creates that upper bound when placement is even. A **cell** is one such copy, including compute and data, that serves a subset of customers or keys.

Twenty healthy cells are useless to tenant 417 if the entry point cannot find that tenant's cell. A small front door maps a stable key, such as tenant ID, to the right destination. This front door is the **thin cell router**: the small serving-path component that selects a cell. The router stays small because every request depends on it. It avoids dependencies on cell data and changes rarely.

If the router also creates cells, records placement, and moves tenants, an operational failure can block the serving path. Keeping those jobs in another component removes them from request handling. A **separate control plane** is that operational component. It creates cells, records each tenant's cell in a **placement store**, and migrates tenants without joining the serving path.

```mermaid
flowchart TD
    Router["thin cell router"]
    Cell1["Cell 1: app and data"]
    Cell2["Cell 2: app and data"]
    Cell20["Cell 20: app and data"]
    Router --> Cell1
    Router --> Cell2
    Router --> Cell20
    Failure["bad deploy in Cell 2: at most 5% affected"]
    Cell2 -.-> Failure
```

Cell isolation buys a bounded failure scope but creates operating costs:

| Gain | Cost |
| --- | --- |
| One cell failure affects about `1/K` of evenly placed customers | Operators run and observe many stacks |
| Deployment waves stop after the first bad cells | The router and placement store remain shared |
| A hot tenant or a request that crashes workers stays within assigned cells | Global queries and joins need a cross-cell path |
| Each cell scales to its own tested limit | Placement, rebalancing, and tenant migration are hard |
| Failure tests have a bounded target | Every cell carries spare capacity, which fragments headroom |

If the placement control plane becomes impaired, a router that must query it cannot reach any healthy cell. One shared control-plane failure then makes every healthy cell unreachable. The cell router and placement store therefore also need static stability. They keep routing with preloaded placement data when their control plane is impaired.

### Reducing overlap with shuffle sharding

Eight worker cells offer 28 distinct two-cell pairs because `C(8, 2) = 28`. If two customers receive the same pair and both cells fail, both customers lose all service. Giving each customer a small random subset reduces the chance of that complete overlap. **Shuffle sharding** is this assignment of each customer to a small random subset, such as 2 of 8 cells. Two independent customers have a `1 / 28`, or about 3.6%, chance of receiving the same pair when every pair is equally likely.

Suppose one customer sends a malformed payload that sends a worker into a loop every time a cell processes it. A **poison request** is a request like this one, which triggers excessive work or a bug whenever a service processes it. If that customer's poison requests exhaust both assigned cells, another customer loses all service only when its assigned pair matches those two failed cells.

A customer with one healthy assigned cell can continue if the router sends requests to healthy members of the pair. Sharing one failed cell can still reduce capacity, so partial overlaps matter too. The Builders' Library article “Workload isolation using shuffle-sharding” describes this Route 53 design.

A bad release in one cell stays bounded only if it does not reach every other cell at once. **Wave deployment** releases to bounded groups of cells in turn, so a bad release stops before every cell receives it.

A **whale** is one tenant whose load can exceed the expected per-cell share, so tenant placement must account for it. If a whale fills one cell, other customers in that cell lose capacity while other cells still have room. **Tenant migration** is the coordinated move of one tenant and its state from one cell to another.

The move runs four coordinated phases, in the order shown below.

```mermaid
flowchart LR
    Copy["Copy tenant state"] --> Writes["Control writes during handoff"] --> Route["Switch tenant routing"] --> Verify["Verify new copy before cleanup"]
```

Cross-cell joins remain expensive because they contact several independent stores. Cells fit large multi-tenant systems with a measured blast-radius requirement. Their operating cost can exceed their benefit in a small system.

Cells isolate application and data stacks, but each cell still needs a plan for scaling its stateful data tier.
---

## Scaling the data tier

Suppose an app fleet grows from one node to ten while every node keeps the same connection-pool size. Its possible database connections then grow tenfold. More generally, adding ten nodes to an existing fleet of `N` nodes multiplies that limit by `(N + 10) / N`. The app tier can therefore grow while one database primary becomes the bottleneck. Data scaling must preserve storage, durability, and the consistency required by each operation.

Start by making one database larger while it still meets cost and capacity needs. This keeps local transactions and joins simple. Read replicas then copy primary changes to read-only nodes. They scale reads but leave writes on the primary.

Asynchronous replicas can lag. A user may write through the primary and immediately read an older value from a replica. Route read-your-writes traffic to the primary for the freshest copy. Another option records the write's replication position, such as a log sequence number. The read then waits until a replica has applied at least that position. Each choice spends primary capacity or read latency to provide fresher reads.

Caching absorbs repeated hot reads, while queues smooth writes. A queue accepts a burst and lets consumers drain at the database's sustainable rate. Batching several writes can raise throughput by sharing network and commit overhead. It also delays the oldest item while the batch fills.

Functional partitioning moves different domains or tables into separate databases, such as users and orders. Each domain gains an independent capacity boundary. Transactions and joins that cross those boundaries become distributed operations.

Horizontal sharding splits rows by a shard key. Hash sharding tends to spread keys evenly but scatters range queries. Range sharding keeps nearby keys together but can overload a current time range. Tenant or geographic sharding preserves locality but can create a whale shard. Directory-based sharding supports flexible placement, while its lookup directory becomes a dependency.

| Shard strategy | Distribution | Range queries | Main hotspot | Rebalancing |
| --- | --- | --- | --- | --- |
| Hash key | Usually even for diverse keys | Scattered | One hot key | Hard with `% N`; less movement with consistent hashing |
| Range key | Depends on split points | Efficient within ranges | Recent or popular range | Split and move ranges |
| Directory lookup | Controlled by placement data | Depends on placement | Directory or assigned shard | Flexible, with lookup dependency |
| Geography or tenant | Local to user or owner | Efficient within owner | Whale tenant or region | Migrate owner data |

Naive `hash(key) % N` remaps nearly every key when `N` changes. Consistent hashing limits movement during resharding, as described earlier. Neither method divides requests for one hot key. That key remains limited by one owner's capacity.

### Keeping derived stores in step

A database commit creates one row change, and four derived systems need that result. One product write may need to update a search index, cache, analytics stream, and read model. Writing to each system directly can partially succeed and leave them inconsistent. **Change Data Capture (CDC)** reads committed database changes, often from the same transaction log the database uses for recovery. It publishes each committed change to downstream consumers. Search, cache, analytics, and read-model consumers all receive one ordered source event instead of relying on separate application writes. Retries and replay can recover a failed consumer, which reduces silent drift. CDC still has lag and requires idempotent consumers. Debezium can publish these changes to Kafka.

**Command Query Responsibility Segregation (CQRS)** uses separate write and read representations. Commands update the source of truth. Events or CDC build denormalized read views. Read and write sides can scale for different access patterns, but the read view can lag the accepted write.

**Event sourcing** stores domain events as the source of truth and derives current state by replay or projection. It supports audit and replay. Current-state queries need projections, and schema evolution must preserve the meaning of old events.

Purpose-built read stores can follow those streams. Search may use Elasticsearch, time-series queries may use a TSDB, and graph traversal may use a graph database. Every added store creates another lag, replay, monitoring, and failure path.

### Coordinating writes across shards

A transaction updates inventory on shard A and an order on shard B. **Two-phase commit (2PC)** first asks each participant to prepare. A prepared participant reserves its resources and promises that it can commit. The coordinator records one commit or abort decision after collecting the votes. Every participant needs that decision before it can release the reservation. If the coordinator or network fails after prepare, a participant may keep locks while it waits to learn the decision.

A **saga** breaks the operation into local transactions. A successful inventory reservation may become visible before the order step finishes. Users can therefore observe a partial business operation until later steps or compensation complete. Each committed step triggers the next. If a later step fails, compensating actions attempt to undo earlier business effects, such as releasing reserved inventory. Compensation may fail and may produce a different valid state from the state before the saga. Sagas expose eventual consistency and need idempotent retries. An idempotent retry can run more than once without repeating the business effect after its first success.

Reads that cannot tolerate replica lag can return to the primary. Cross-shard joins can run in the application or an analytical system, at added latency and complexity. A bad shard key, dual-write drift, and resharding under load remain common failure modes.

Use a larger primary, replicas, and cache before sharding when they meet the requirement. Use queues or batching when delayed writes are acceptable. Sharding becomes necessary when write rate or storage must exceed one node's ceiling. It removes single-node ACID across shards, so cross-shard atomic work needs 2PC, a saga, or a domain redesign. Add CQRS, CDC, event sourcing, or sagas only for access and coordination needs that simpler storage cannot meet.

The available techniques now form a decision sequence based on the requirement and the price the system can pay.

---

## Trade-offs and when to use what (summary)

A 2,000-tenant SaaS platform needs a different answer from a small transaction-heavy database. Start with the requirement that forces a change, then choose the smallest mechanism that satisfies it. The table keeps each benefit beside its main cost.

| Requirement | First choice | Price or boundary |
| --- | --- | --- |
| Early system with cross-row transactions | Vertical database scaling plus multi-AZ | Simple consistency, with a machine ceiling and shared-primary risk |
| Elastic, fault-tolerant app tier | Stateless horizontal fleet with autoscaling | External state and distributed failure handling |
| Raw throughput, non-HTTP, or TLS pass-through | L4 load balancer such as NLB or Maglev | No content-based routing |
| Path routing, canaries, retries, or WAF | L7 proxy such as ALB, Envoy, or NGINX | TLS termination and more work per request |
| Variable or long-lived work | Least-connections or P2C | Fresh load signals or sampled state |
| Stable key ownership | Consistent hashing with vnodes | Hot keys and ring operation |
| Fast removal of faulty nodes | Passive outlier detection plus shallow active checks | Detection thresholds can flap or lag |
| Global entry and fast path failover | Provider-operated Anycast plus geo policy | BGP chooses the path and can move long flows |
| Low-cost regional disaster recovery | Health-checked DNS to an active-passive region | DNS cache and warm-up increase RTO |
| Region-failure survival or data residency | Multi-region active-passive first | Async replication creates an RPO window; active-active adds conflicts |
| Survive one AZ loss | N+1 capacity across at least three AZs | Paid headroom |
| No more than 5% tenant impact | At least 20 cells with deployment waves | More stacks, fragmented capacity, and tenant migration |
| Scale database reads | Read replicas plus cache | Replica lag and stale cache entries |
| Scale writes or storage beyond one node | Horizontal sharding | Cross-shard operations and resharding |
| Separate write and read access patterns | CQRS plus CDC-fed read stores | Eventual consistency and more systems |
| Absorb delayed write spikes | Bounded queue and controlled drain | Added completion latency |

For the 2,000-tenant platform, cells by tenant can bound failures and isolate whales. The router remains thin, and tenant migration handles skew. A smaller platform should wait until blast radius or per-tenant isolation justifies those operating costs.

A sound sequence keeps the app tier stateless, protects the data tier, and adds distribution only after a measured requirement crosses the simpler design's limit.

---

## Common interview follow-up questions

1. Your app tier scales, but the site still fails under load. Which shared bottleneck should you inspect first? Protect the database with connection limits and backpressure, then add cache, replicas, or sharding as demand requires.
2. How does adding a node to a consistent-hash ring differ from changing `hash(key) % N`? The ring moves one ownership arc, while a new modulus can remap nearly every key and stampede the origin.
3. Why can deep health checks make a dependency failure larger? Every backend can fail the same check and leave the balancer with no targets.
4. A requirement says regional failover within 60 seconds, but DNS clients reuse old answers for five minutes. Which path avoids waiting for DNS expiry? Provider-operated Anycast or connection-level global routing can move new traffic sooner.
5. When can sticky sessions be acceptable? Connection pinning or a valuable disposable local cache may justify them, while deploy draining, uneven load, and node-state loss remain costs.
6. How do you limit a bad deploy to 5% of customers? Use at least 20 evenly sized cells and deploy in waves, with shuffle sharding where smaller overlap helps.
7. Why can a user miss a write on a read replica? Replication lag leaves the replica behind; a primary read or session-aware consistency can preserve read-your-writes behavior.
8. How much of provisioned capacity does each of three AZs use before one-zone failure? Each carries one-third of peak while holding half. The load is about 66.7%.
9. How can active-active regions repair concurrent writes after a partition? Choose an explicit last-write-wins, CRDT, or application merge rule and accept its data semantics.
10. Why place L4 before an L7 proxy fleet? L4 distributes connections across independent L7 nodes, while L7 handles request-aware policy.
11. What can reduce write pressure before sharding? Batching, bounded queues, caching where safe, and functional partitioning may extend one primary.
12. How can batching increase throughput while also increasing latency? Batches share network and commit work, but each item waits for the batch to fill.
13. Why can throughput flatten or fall as nodes are added? Amdahl caps gains from serial work, and USL adds contention and pairwise coordination.
14. At 3,000 RPS and 40 ms average latency, how much work is in flight? Little's Law gives `3,000 × 0.04 = 120` concurrent requests before a safety margin.
15. What protects a fleet during a 90-second, threefold spike? Admission control, prioritized shedding, bounded queues, and circuit breakers keep accepted demand within service rate.
16. Why can new gRPC backends remain idle after scale-out? Existing long-lived connections stay pinned; request-level balancing, client-side balancing, or maximum connection age creates new placements.

## References

- Amazon Web Services, “Reducing the Scope of Impact with Cell-Based Architecture,” AWS Well-Architected guidance.
- Amazon Builders' Library, “Workload isolation using shuffle-sharding.”
- David Yanacek, Amazon Builders' Library, “Implementing health checks.”
- Martin Kleppmann, *Designing Data-Intensive Applications*, chapters on replication, partitioning, transactions, and derived data.
- Google, “Maglev: A Fast and Reliable Software Network Load Balancer,” NSDI 2016.
- Mirrokni, Thorup, and Zadimoghaddam, “Consistent Hashing with Bounded Loads,” arXiv 2016; SODA 2018.
- Michael T. Nygard, *Release It!*, material on circuit breakers and failure isolation.
- AWS documentation for Elastic Load Balancing, Route 53 routing and health checks, EC2 Auto Scaling, and Global Accelerator.
- Envoy documentation for outlier detection and load-balancing policies.
- Mike Furr, Amazon Builders' Library, “Static stability using Availability Zones.”
- The Twelve-Factor App, “VI. Processes.”
- Alex Xu, *System Design Interview*, Volumes 1 and 2, and ByteByteGo material on load balancing and scaling.
- donnemartin/system-design-primer, sections on load balancing, caching, sharding, proxies, and DNS.
- ByteByteGo, Gaurav Sen, Hussein Nasser, and Jordan Has No Life video explanations on load balancing, consistent hashing, proxies, sharding, CQRS, CDC, and replication.
