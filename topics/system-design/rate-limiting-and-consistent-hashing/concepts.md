# Rate Limiting and Consistent Hashing

The previous topic ended with ten gateway instances, each enforcing `1000 req/s` per API key with its own in-memory counter, so one evenly balanced partner got through at about 10,000 requests per second. [Distributed rate limiting](#distributed-rate-limiting) settles how the fleet keeps one shared count and what every request pays for it.

A scraper starts calling the 200M-DAU timeline's read API with one stolen API key at 30,000 requests per second, on top of the normal peak of 80,000 reads per second. Nothing in the request path says no, so the extra load lands on the 63 app servers and the caches behind them. A **rate limiter** is the missing piece: a check on the request path that caps how many requests one client may make in a time window, such as 1,000 per second per API key. Its counters, like the cache entries behind them, live on many nodes, so something must also decide which node owns which key. With `hash(key) mod 4`, adding a fifth node sends 80% of keys to a different node. How does a fleet cap each client's rate cheaply and fairly, and how does it place keys so that one membership change moves only a small part of the keyspace?

> [!TIP]
> **Reading map.** About 50 minutes end to end. The two threads are independent: limiters run from [Why rate limiting exists](#why-rate-limiting-exists) to [Where to enforce rate limits](#where-to-enforce-rate-limits), and placement runs from [Consistent hashing](#consistent-hashing) to [Hot-spot and hot-key handling](#hot-spot-and-hot-key-handling). If you already know the five limiter algorithms, start at [Distributed rate limiting](#distributed-rate-limiting). If you already know the hash ring, start at [Virtual nodes](#virtual-nodes). [Modern patterns and where the field is heading](#modern-patterns-and-where-the-field-is-heading) is optional context.

---

## Why rate limiting exists

*Used to justify a cap on demand before expensive work, and to define what a rejected client sees, before any algorithm is chosen.*

A rate limiter turns unbounded, bursty or abusive demand into the bounded load the system was capacity-planned for, and it does so before any expensive work runs.

Picture a dependency that slows down for ten seconds. Clients time out and retry, so the request rate climbs exactly when capacity falls, and the service tips over, as the figure shows.

```mermaid
flowchart LR
    S["dependency slows down"] --> T["clients time out and retry"] --> R["request rate climbs"] --> Q["latency rises, queues fill and threads block"] --> D["service tips over"]
```

A limiter in front of the service rejects the excess cheaply and early, before the database query or the downstream call that the request would have triggered. The cap applies per identity: a user, an IP address, an API key, a tenant or a calling service.

Each benefit of the cap protects someone's interest, and grouping them by whose interest it is gives three groups.

- The system's interest comes first. A limiter stops overload and cascading failure from a spike, whether the spike is organic or a retry storm. It also blunts abuse, denial-of-service and brute-force attempts: login endpoints, OTP sends, password resets and scraping are all throttled per identity or per IP.
- Other tenants' interest is isolation. In a multi-tenant system, one tenant's runaway batch job should not starve everyone else. Per-tenant limits enforce that isolation against a noisy neighbor.
- The business's interest is money. Metered downstreams such as LLM tokens, SMS, third-party APIs and database IOPS cost money, and limits bound the spend. API tiers are sold as rate limits too: "100 req/s on the free tier, 10k on enterprise."

The limiter has three costs. Limits that are too tight, or that punish normal bursts, reject legitimate traffic. The check sits on the hot path, so it adds latency to every request. In a fleet, the instances must coordinate on one count, and [distributed rate limiting](#distributed-rate-limiting) prices that coordination.

A rejected request gets HTTP `429 Too Many Requests`, the status RFC 6585 defines for this case, usually with a `Retry-After` header that says how long to wait. A client that cannot see its budget learns the limit only by being rejected, so the IETF draft `draft-ietf-httpapi-ratelimit-headers` adds fields that tell it the budget before it runs out. Its current revision is draft-12, from November 2026. `RateLimit-Policy` states the policy, with `q` as the quota and `w` as the window in seconds. `RateLimit` reports the current state, with `a` as the quota still available. A third field, `RateLimit-Partition`, names the dimensions, such as the user or the method, that a policy's quota is split by. These two examples show the first two fields:

```http
RateLimit-Policy: burst;q=100;w=60,"daily";q=1000;w=86400
RateLimit: default;a=50;w=30
```

Earlier revisions of the draft used three separate fields, `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`. Many APIs still send those, or the older de facto `X-RateLimit-*` set. Thousands of clients that retry in the same instant cause a second spike, so a well-behaved client that receives a 429 waits and retries with exponential backoff plus jitter.

### What it costs: sizing the limiter store

The limit's theoretical ceiling is much larger than anything you provision. At 10 req/s per user and 1M active users, the ceiling is 10M req/s. Nobody provisions for that, because limits target the tail of abusers, and the average user sends far less.

The state is small. A token bucket, the next section, keeps tens of bytes per key. At about 100 B per key with overhead, 100M keys need about 10 GB, which fits in a small Redis cluster. That low storage cost drives most of the design choices below: memory is rarely the constraint, while accuracy, latency and coordination are.

The next section starts with the token bucket, which keeps two numbers per key and still lets a client burst.

---

## Token bucket

*Used as the default when a saved burst is acceptable, with constant per-key state and weighted request costs.*

A token bucket enforces an average rate while letting an idle client spend a saved-up burst, and it needs only two numbers per key.

A user opens the timeline app after an hour away. The client fires 15 requests in the first second (feed, notifications, profile, settings) and then settles at about 2 per second. A limit of "2 per second, at every instant" would reject 13 legitimate requests. The fix lets unused capacity accumulate. A bucket holds up to `B` tokens and refills at a steady `r` tokens per second. Each request takes one token, or `N` tokens for a weighted request. With a token available the request is allowed; with the bucket empty it is rejected with a 429, or queued. That scheme is the **token bucket**: a budget that refills at rate `r` up to a capacity `B`.

```mermaid
flowchart TD
    R["refill rate r tokens/sec"] --> T["tokens (capacity B, max burst)"]
    T -->|"request takes 1 token"| A["allowed"]
    T -->|"empty"| E["429"]
```

A timer per key across millions of keys would be costly, so no background thread adds tokens. The limiter stores two values per key, `(tokens, last_refill_ts)`, and computes the refill lazily when a request arrives:

```
now      = now()
elapsed  = now - last_refill_ts
tokens   = min(B, tokens + elapsed * r)
last_refill_ts = now
if tokens >= 1: tokens -= 1; allow
else: reject
```

Each check costs O(1) time and O(1) memory per key. That efficiency is a large part of why the token bucket is the most widely deployed limiting algorithm. A client that has been idle accumulates up to `B` tokens, can fire `B` requests at once, and is then held to the steady rate `r`. In the app-open case, `B = 15` and `r = 2` admits the opening burst and still caps the sustained rate. Real traffic is bursty, so absorbing short spikes without rejecting users is usually what you want.

AWS API Gateway (a burst plus a steady rate), Stripe's API, Amazon and Google client SDKs, the classic Guava `RateLimiter` and most cloud API quota systems use a token bucket or a close variant. Stripe's request rate limiter keeps one bucket per user in Redis. NGINX `limit_req` behaves like a token bucket only with `burst=` plus `nodelay`, as the leaky bucket section explains.

### What it costs: the burst you promised downstream

You pay a burst of up to `B` requests arriving at once, and you buy O(1) memory and CPU, a smooth steady-state rate and two knobs that are easy to tune, `r` and `B`. The bucket does not cap requests in every short instant. A public REST API that wants occasional rapid clicks but a sustained 20 req/s per key would set `r = 20/s` and a modest `B` such as 40. A full bucket then admits 40 requests in one instant, and 20 per second after that.

Weighted requests reuse the same two numbers. A request of weight `N` deducts `N` tokens, so a heavy search query that costs 5 drains the budget five times faster than a cheap read, and an LLM call can cost its token count.

Take the token bucket as the default for API limiting where some burst is fine and simplicity matters. Switch when the downstream cannot absorb `B` requests at once, because then the burst you allowed is the failure you cause.

When the downstream cannot take a burst at all, the limiter must release requests at a fixed pace, which is the leaky bucket.

---

## Leaky bucket

*Used when a burst-intolerant downstream must see a constant rate, by queueing or metering requests.*

A leaky bucket releases requests at a constant rate however bursty their arrival, so the downstream never sees a burst.

A payment processor accepts at most 100 requests per second and starts failing when requests arrive in bursts. In one second, 300 requests arrive. The fix puts them in a FIFO queue of capacity `B` that drains at a fixed rate `r`, like water leaking from a hole in a bucket. Requests that arrive while the queue is full overflow and are dropped. That scheme is the **leaky bucket**: a queue that empties at a constant rate, so its output rate stays flat whatever the input does.

```mermaid
flowchart TD
    In["requests in (bursty)"] --> Q["queue (capacity = B)"]
    Q -->|"leaks at fixed rate r (smooth output)"| P["processed"]
```

The leaky bucket comes in two variants. The queue-based shaper keeps a real FIFO, and a scheduler dispenses requests at rate `r`. Its output is perfectly smooth, and every queued request waits, so it adds queueing latency.

The meter variant keeps no queue at all. At 10 requests per second the allowed spacing is 100 ms, and the **GCRA** (Generic Cell Rate Algorithm), used in telecom and ATM networks and by `redis-cell`, stores a "theoretical arrival time" for the next allowed request. A request that arrives earlier than that time is rejected. The math is close to a token bucket's, framed as spacing between arrivals instead of a token count.

Network traffic shaping and policing in routers and ATM, Shopify's older API limiter (leaky-bucket flavored) and NGINX `limit_req` all use this model.

### Where it breaks: what NGINX means by leaky bucket

NGINX documents `limit_req` as "the leaky bucket method", and the `burst` and `nodelay` parameters decide which bucket you get.

| Setting | What happens to a request above the configured rate | Bucket you get |
|---|---|---|
| default (maximum burst is zero) | Rejected at once | Strict smoothing |
| `burst=5` | Delayed and released at the configured rate, and rejected only when more than 5 are waiting | Queue-based leaky bucket |
| `burst=5 nodelay` | The 5 excess requests pass immediately, while the rate still holds over time | Token-bucket behavior |

A rejected request gets `503` by default (`limit_req_status 503`), so set `limit_req_status 429` if clients should see the rate-limit status.

The leaky bucket's price is latency and lost requests. Queued requests wait, a full queue drops new requests silently, and idle clients cannot save up burst capacity the way a token bucket allows. Under bursty load, old requests are served before fresh ones, which raises latency and can feel unfair. In return the downstream sees perfectly smooth output, which a fragile legacy system, a payment processor or a metered API needs. Take it when a constant downstream rate matters more than latency. For user-facing APIs, where burst tolerance and low latency matter, the token bucket usually wins.

> [!KEY-TAKEAWAY]
> A token bucket limits the average rate and allows bursts up to `B`. A leaky bucket enforces a smooth constant rate and removes bursts.

A cheaper scheme keeps no clock or queue per key and only counts requests in calendar windows, which is the fixed window counter.

---

## Fixed window counter

*Used for cheap coarse hourly or daily quotas where a boundary burst of up to 2x is acceptable, and as the boundary-burst baseline.*

A fixed window counter is the cheapest limiter, one integer per key per window, and it can admit twice the limit across a window boundary.

Set a limit `L` of 100 requests per minute. The limiter divides time into fixed windows, such as each calendar minute, and keeps one counter per key per window. Each request increments the counter, and a request that pushes it past `L` is rejected. At the window boundary the counter resets to zero. That scheme is the **fixed window counter**. In Redis it is `INCR key:window` plus an `EXPIRE`, which is extremely cheap and simple.

The abrupt reset creates the flaw. A client sends `L` requests at 12:00:59 and another `L` at 12:01:00. Each window's count stays within `L`, yet `2L` requests arrived in about one second, straddling the boundary.

```mermaid
flowchart LR
    W1["window 12:00:00-12:00:59: count reaches L at 12:00:59"] --> W2["window 12:01:00-12:01:59: count resets to 0, L more at 12:01:00"]
```

So the effective short-term rate can be double the intended limit. A second effect follows from the same reset: every client's quota refills at the same instant, so traffic bunches up at each boundary, a small thundering herd.

Simple internal quotas, GitHub's older hourly API limit (which was effectively window-based) and many "X requests per hour" billing counters use this counter. You pay up to a 2× burst at window edges, and you buy minimal memory, a trivial implementation, a limit that is easy to explain ("1000/hour") and a cheap reset through TTL expiry. Take it for coarse quotas where the window is long relative to the burst you can accept, such as hourly or daily billing counters, or where precision does not matter. For precise enforcement over short windows, use a sliding window.

Removing the boundary artifact entirely means remembering each request's timestamp, which is the sliding window log.

---

## Sliding window log

*Used for exact rolling-window limits on low-volume security, fraud, and billing keys, and as the exact reference the cheaper counters approximate.*

A sliding window log is exact over every rolling window, and it pays for that with memory that grows with every request it admits.

A login endpoint allows 5 attempts per 15 minutes, and a false allow is unacceptable. The limiter stores a timestamp for every request in a sorted structure. To check a new request, it drops all timestamps older than `now - window` and counts the rest. The request is allowed if `count < L`. That scheme is the **sliding window log**, and it measures the exact rate over any rolling window, with no boundary artifact.

```
window = 60s.  Keep timestamps in last 60s.
On request:  purge < now-60s;  if size < L: add now, allow; else reject.
```

In Redis the log is a sorted set (`ZSET`) per key: `ZREMRANGEBYSCORE` purges old entries, `ZCARD` counts and `ZADD` records. The three run atomically inside a Lua script, a small program Redis runs as one step, because the `ZADD` depends on the `ZCARD` result and a plain `MULTI`/`EXEC` transaction cannot branch on it. The limit holds for every rolling window, so the 2× boundary problem disappears, and per-request weights fit naturally.

The cost grows with traffic. The log keeps one entry per request inside the window, so a key doing 10k req/min holds 10k timestamps. Across many keys the memory adds up, and the purge and count steps get heavier as load rises, which is the moment you least want extra work.

Security-sensitive endpoints (login attempts, OTP), precise billing enforcement and small-scale precise limits use the log, where correctness comes first and volumes are modest. Teams often start from the log as the reference implementation and simplify away from it at scale. You pay O(requests in window) memory and CPU per key, the most of any algorithm here, and you buy exact rolling-window accuracy. Take it for low-to-moderate volume where precision matters: auth, fraud and metered billing. At high scale, the sliding window counter keeps nearly that accuracy (Cloudflare measured 0.003% of decisions wrong) at a fraction of the cost.

Keeping nearly that accuracy at fixed-window cost needs an estimate built from two counters, which is the sliding window counter.

---

## Sliding window counter

*Used as the high-scale default that smooths the window boundary at O(1) cost when small decision errors are acceptable.*

A sliding window counter estimates the rolling count from two fixed-window counters, so it costs O(1) per key and still smooths the boundary burst.

Cloudflare's write-up gives a worked case. The limit is 50 requests per minute. The current minute started 15 seconds ago and has seen 18 requests; the previous minute saw 42. The previous window still overlaps the last 60 seconds by 45 of its 60 seconds, so the limiter counts 75% of it: `42 × 0.75 + 18 = 49.5`. One more request in the next second and the limiter starts rejecting. That scheme is the **sliding window counter**: the current window's count plus the previous window's count weighted by how much of it still overlaps the rolling window.

```
estimate = current_window_count
         + previous_window_count * (overlap fraction of previous window)

e.g. 30% into the current minute:
estimate = curr + prev * 0.70
```

Here is why this stops the boundary burst. A client sends `L` requests at 12:00:59 and `L` more at 12:01:00. At 12:01:00 the previous minute still counts at about 100%, so the estimate already stands near `L` and almost every request in the second batch is rejected.

The state is two integers per key, the current and previous window counts, plus arithmetic. That keeps O(1) memory and CPU, like the fixed window, while smoothing the boundary. Cloudflare analyzed 400 million requests from 270,000 distinct sources. The approximation wrongly allowed or rate-limited 0.003% of requests, and the approximate rate differed from the real rate by 6% on average. Three sources were allowed while slightly over the threshold, each less than 15% above it, and no source below the threshold was mitigated. All of that used far less memory than a log.

Cloudflare's rate limiter uses this counter, and Kong's Rate Limiting Advanced plugin uses a sliding window by default; many API gateways make it their default because it balances accuracy against cost.

### Where it breaks: a previous window that was not uniform

The estimate assumes the previous window's requests were spread evenly across it. Take a limit of 100 per minute, measured 30% into the current minute, at 12:01:18, so the estimate counts 70% of the previous window. If the previous window's 100 requests all arrived at 12:00:59, all of them fall inside the true rolling window from 12:00:18 to 12:01:18. The estimate counts 70 of them, so it under-counts by 30 and lets 30 extra requests through. If they all arrived at 12:00:00, none of them falls inside the rolling window, yet the estimate still counts 70, so it over-counts and rejects legitimate requests. Extreme spikiness inside the previous window can skew the estimate either way, and on real traffic the skew is small, as Cloudflare's numbers show.

> [!WARNING]
> "0.003% accurate" is easy to misread as "the estimated rate is within 0.003% of the true rate." In Cloudflare's sample, 0.003% of *decisions* were wrong, while the estimated rate itself was off by 6% on average. Both numbers are true because only a source whose real rate sits near the threshold can have its decision flipped by an estimate that is a few percent off. Sources far below or far above the threshold get the right decision despite the error.

You pay an approximation, slightly more logic than a fixed window and the uniformity assumption. You buy O(1) memory and CPU with the boundary burst smoothed, which is cheap in Redis. The sliding window counter is therefore the practical default for high-scale API limiting. Choose the log only when you need provable exactness, and choose the fixed window only for coarse quotas over long windows.

Picking among the five means weighing memory, burst behavior and accuracy, and the next section compares them side by side.

---

## Comparing the algorithms

*Used to pick one limiter from state cost, burst handling, smoothing, and required accuracy.*

The five algorithms differ on two axes that decide most choices: how much state each key costs, and what each one does to a burst.

| Algorithm | Memory/key | Burst behavior | Accuracy | Smoothing | Typical use |
|---|---|---|---|---|---|
| Token bucket | O(1) (2 numbers) | Allows burst up to B | Good | No (bursty by design) | Default API limiting (AWS, Stripe, NGINX with `nodelay`) |
| Leaky bucket | O(1) or O(queue) | No burst passes | Good | Yes (constant output) | Traffic shaping, fragile downstreams |
| Fixed window | O(1) (1 counter) | Up to 2× at boundary | Poor near edges | No | Coarse hourly/daily quotas |
| Sliding window log | O(requests in window) | None | Exact | No | Auth/security, precise billing (low volume) |
| Sliding window counter | O(1) (2 counters) | Minimal | 0.003% of decisions wrong in Cloudflare's sample | Partial | High-scale production default (Cloudflare, Kong) |

Read the table from the requirement that decides the choice:

- Burst tolerance plus simplicity points to the token bucket.
- Constant downstream pacing points to the leaky bucket.
- A dead-simple coarse quota points to the fixed window.
- Exactness at low volume points to the sliding window log.
- Accuracy at scale, cheaply, points to the sliding window counter.

Every algorithm above assumes one process holds the counter, and a fleet of gateways breaks that assumption.

---

## Distributed rate limiting

*Used to keep one shared count across a fleet, trading accuracy against latency and availability.*

A per-instance counter multiplies the limit by the number of instances, so a fleet needs a shared count, and every way of sharing it trades accuracy against latency and availability.

The previous topic's gateway shows the failure. Ten stateless instances sit behind a load balancer, and each enforces `1000 req/s` per API key in its own memory. The balancer spreads one partner's traffic evenly, so each instance sees about 1,000 per second and allows all of it. The partner gets about 10,000 requests per second. In general, a global limit of "1000 req/s" enforced by N independent instances becomes 1000 × N req/s, which is badly over-permissive. The fleet has to agree on one count, and the three options below place that count in different spots.

### Option A: Centralized store (Redis / Memcached)

Every instance reads and updates one shared counter in a central store, usually Redis. A fixed window needs only an atomic `INCR`. A token bucket or sliding window needs a read, a computation and a write, and those three steps race when two gateways run them at once.

Here is the race, shown in the figure. The partner's bucket holds 1 token. Gateways A and B each `GET` it before either writes, and both read 1. Each computes 1 minus 1 = 0, allows its request and `SET`s the bucket to 0. Two requests were admitted on one token, because B's write overwrote A's without seeing it.

```mermaid
sequenceDiagram
    participant A as Gateway A
    participant R as Redis
    participant B as Gateway B
    A->>R: GET bucket
    R-->>A: 1 token
    B->>R: GET bucket
    R-->>B: 1 token
    A->>R: SET bucket 0 (allow)
    B->>R: SET bucket 0 (allow)
```

The standard fix is a **Lua script**: a small program that Redis runs server-side as one atomic step, so the read, the computation and the write happen in one round trip with nothing in between. Redis documents that while a script runs, "all server activities are blocked during its entire runtime". Stripe's published limiter works this way: a `request_rate_limiter.lua` script makes the `redis.call` reads and writes, and the Ruby side runs it with `EVAL`. Redis requires every key a script touches to be passed in its `KEYS` argument, for correct execution in both standalone and clustered deployments.

```mermaid
flowchart TD
    I1["inst1"] --> R["Redis (counter) — atomic INCR / Lua"]
    I2["inst2"] --> R
    I3["inst3"] --> R
    IN["instN"] --> R
```

> [!WARNING]
> "Pipelining the GET and SET makes them one step." A pipeline only batches commands to save round trips. Another gateway's commands can still run between this gateway's `GET` and `SET`, so the lost update remains. Only a server-side script, or a `WATCH`-guarded transaction that aborts on a concurrent change, makes the check-and-update atomic.

The central count is accurate, because there is one source of truth for the whole fleet. Every request pays a network round trip on the hot path, roughly 0.2 to 1 ms within one availability zone and more across zones.

Redis is now a dependency of every request, so its outage forces a choice. The common choice for user-facing APIs is to **fail open**: allow every request while the store is unreachable, which keeps the API available and drops limit protection until the store returns. Stripe states that if Redis goes down, its limiters must fail open so the API stays functional. Most user-facing systems fail open with a local fallback limit.

The opposite choice is to **fail closed**: reject every request while the store is unreachable, which protects the downstream and turns a limiter outage into an API outage. Fail closed fits where exceeding the limit is worse than downtime, such as a fintech API that must never allow more than N withdrawals per account per minute.

One more failure is specific to the central store. A single very hot limiter key, such as a giant tenant's, funnels all its traffic to one Redis shard and one key, so that shard becomes the bottleneck. The fix is the [write sharding](/study/system-design/databases-sql-nosql-sharding-replication#hot-shards-and-hot-keys-detection-and-mitigation) the databases topic introduced: split the key into sub-buckets `key#0` to `key#K-1` on different shards, each enforcing `L/K` of the limit. The result is approximate, because one client's requests do not land evenly across the sub-buckets.

### Option B: Local counters only (no coordination)

Each of N nodes limits independently to `L/N`. The check adds no coordination latency and never depends on another node, so it is perfectly available. The split is inaccurate in two ways. First, load balancing is never perfectly even. With `L = 1000` across 10 nodes, each node allows 100 per second. If sticky sessions pin one client to 2 of the 10 nodes, that client gets at most 200 of its 1,000 per second, while the other nodes hold unused quota. Some nodes reject while others have spare capacity, so the fleet under-uses the true global limit and treats clients unfairly. Second, adding or removing nodes changes the effective per-node limit.

### Option C: Local + async sync (the common production pattern)

Each node keeps a local counter for speed and decides in memory. Every few hundred milliseconds it pushes its deltas to a central store, or gossips them to peers, and adjusts its local budget from the shared total. Large gateways work this way.

```mermaid
flowchart TD
    N["node local decision (fast, approximate)"] -->|"async flush/gossip every ~200ms-1s"| S["shared aggregate"]
    S -->|"corrects local budgets"| N
```

The count is eventually consistent. Between two syncs, each node decides from a stale shared total, so the fleet can overshoot the global limit within one sync interval.

In the worst case, every node decides from the same stale total and spends the whole remaining budget. Suppose the last sync told all 10 nodes that 100 requests of budget remain. Before the next sync, each node can admit all 100, so the fleet admits up to 1,000. That is N times the remaining budget, not N times the whole limit. The count converges at the next sync.

Shortening the interval, for example from 1 s to 100 ms, shrinks the window for overshoot but costs more sync traffic and more load on the aggregator. The local decision is an in-memory operation measured in microseconds, with no per-request network hop. If sync fails, nodes fall back to local limits, so the limiter degrades gradually.

Production systems sit at different points on this spectrum. Stripe runs token buckets in Redis through Lua scripts, which is Option A. Cloudflare's 2017 design counts inside each point of presence (PoP), the edge data center that receives a user's traffic, and shares no counts between PoPs. Anycast routing normally sends one IP address's traffic to the same PoP, so a per-PoP count is close to a global count for IP-keyed limits. Envoy, through Lyft's `ratelimit` service, has the proxy call a central gRPC rate-limit service backed by Redis. Kong, Amazon API Gateway and Google's systems offer both local and distributed (synchronized) modes.

### Comparison

| Approach | Accuracy | Added latency | Availability | Cost/complexity | When |
|---|---|---|---|---|---|
| Central store (Redis+Lua) | High (global) | +1 network RTT/req | Redis is critical dep | Medium | Need tight global limits, moderate QPS |
| Local only | Low (N× drift) | ~0 | Highest | Lowest | Rough limits, huge scale, per-node OK |
| Local + async sync | Medium-high (converges) | ~0 hot path | Graceful degradation | Higher | High scale + reasonably accurate global limit |

### What it costs: accuracy, latency and availability at once

No design gets a perfectly accurate global limit, zero added latency and full availability during a store outage at the same time. Perfect accuracy needs coordination, which adds a round trip, and a consistent store, which can be unavailable. The tension has the same shape as the [CAP theorem](/study/system-design/cap-theorem-and-consistency#cap-theorem-fundamentals): relaxing one goal is the price of the other two.

Two defaults follow. At high scale, use local decisions plus asynchronous aggregation, failing open. When limits must be tight and QPS is moderate, use a central Redis store with a Lua script. Take a design for 1M req/s across 50 gateways, with about 99% global accuracy and a 1 ms p99 budget for the added latency. It lands on the first default. Each gateway runs a local sliding window counter and aggregates every few hundred milliseconds, failing open if sync fails. The same design cannot promise that the global limit is never exceeded even momentarily. A requirement like that forces the central store.

Where in the request path the check runs changes both what it costs and what it knows.

---

## Where to enforce rate limits

*Used to place each limit on the path, from edge to service, where rejection cost and available business context match.*

An earlier check is cheaper because it drops a request before expensive work runs, and a later check is more precise because it knows the request's business cost.

```mermaid
flowchart LR
    C["client (1)"] --> E["CDN/edge (2)"]
    E --> G["API gateway / LB (3)"]
    G --> M["service mesh sidecar (4)"]
    M --> S["service (5)"]
    S --> D["datastore"]
```

Each numbered point in the figure answers the same two questions differently: how early does it drop a request, and how much does it know about that request?

1. A client-side limit in the SDK gives the best user experience, because it avoids wasted round trips. The client is untrusted, so attackers bypass it.
2. An edge or CDN limit (Cloudflare, CloudFront + WAF) is the cheapest place to drop abusive and DoS traffic, closest to the source, and it protects everything behind it. Its limits are coarse, keyed on IP or path, so the edge makes a strong first layer and a poor only layer.
3. The API gateway or load balancer is the most common enforcement point. One central policy applies uniformly there, limiter logic stays out of every service and load is shed before business logic runs, so the gateway is the default place for per-API-key limits.
4. A service mesh sidecar (Envoy + a rate-limit service) enforces per-service or per-route limits next to the service without limiter code in the application. Internal service-to-service calls never pass the edge or the gateway, so this layer is the one that limits them.
5. An in-service check in application code is the most precise, because it has the full business context: the user's tier, the endpoint's cost and feature flags. It couples limiter logic to each service and spends resources on a request before rejecting it.

Moving the check earlier, to the edge or gateway, buys a cheaper, central rejection and costs business context: the gateway may not know the user's tier or what the request costs to serve. Moving it later, into the service, buys per-endpoint precision and costs the resources spent handling requests that are then rejected, plus limiter logic scattered and duplicated across services.

> [!WARNING]
> "The SDK already rate-limits, so the server does not need to." The client is code that the caller controls. An attacker modifies or skips it, so a client-side limit improves behavior for honest clients and protects nothing.

A scripted client skips the SDK limit, the edge drops its flood by IP, and the gateway still caps each API key. That practice is **defense in depth**, enforcing limits in several layers so that each catches what the others cannot. Put coarse IP and DoS limits at the edge, per-API-key and per-tenant limits at the gateway, and fine-grained business limits in the service, such as "5 password resets/day" or a weighted cost per endpoint. No single layer carries the whole job.

The rest of the topic turns to the opener's second problem, deciding which node owns a key, starting with consistent hashing.

---

## Consistent hashing

*Used so one cache or shard membership change moves about K/N keys instead of nearly all of them.*

Consistent hashing moves about K/N of K keys when an N-node cluster gains a node, where `hash(key) mod N` moves nearly all of them.

A cache spreads K keys across N nodes with `hash(key) mod N`, and the layout is perfectly balanced until N changes. Going from 10 to 11 nodes turns `mod N` into `mod (N±1)`, here `mod 10` into `mod 11`, and about 10/11 of keys, roughly 91%, map to a different node. For a cache, that is a near-total miss storm and a likely [cache stampede](/study/system-design/caching-and-cdn#cache-stampede-thundering-herd-and-mitigations) on the origin. For a shard map, it means moving almost all the data. *Designing Data-Intensive Applications* warns against mod-N partitioning for exactly this reason.

[Consistent hashing](/study/system-design/scalability-and-load-balancing#consistent-hashing-move-only-a-small-part-of-the-keyspace), introduced in the load-balancing topic, places both nodes and keys on one fixed circular hash space, for example 0 to 2³²−1. A key belongs to the first node met going clockwise from the key's position. In the figure, key k1 goes next clockwise to node A, key k2 to node B and key k3 to node C.

```mermaid
flowchart LR
    k1["key k1"] -->|"next clockwise"| A["node A"]
    k2["key k2"] -->|"next clockwise"| B["node B"]
    k3["key k3"] -->|"next clockwise"| C["node C"]
    A --> |"clockwise"| B
    B --> |"clockwise"| C
    C --> |"clockwise"| A
```

Adding or removing a node remaps only the keys in one arc. Adding a node to N nodes moves about K/(N+1) keys, the share the new node claims, which is roughly K/N for large N. Adding 10 nodes to 100 that hold 1 billion keys moves about 10/110 of them, roughly 90 million.

| Scheme | Keys remapped when N → N+1 |
|---|---|
| `hash(key) mod N` | ~all K keys (≈ N/(N+1) fraction move) |
| Consistent hashing | ~K/N keys (only one node's arc) |

To find a key's owner, a client hashes the key and binary-searches a sorted array of ring positions for the first position at or after the key's hash, wrapping to the start at the end. That lookup is O(log N). On a membership change, only the changed node's neighbors are affected.

Amazon Dynamo (and DynamoDB internals), Cassandra, Riak and ScyllaDB partition data this way. Memcached clients use it through ketama. Redis Cluster uses 16384 hash slots, a fixed-slot variant of the same idea. Discord routes with it. Load balancers offer it as consistent-hash modes: Envoy's `ring_hash`, NGINX's `hash` and HAProxy. Consistent hashing is the backbone of horizontally partitioned data stores.

### Where it breaks: one point per node

With only N points on the ring, the arcs come out uneven. For N points placed at random, the longest arc is the one that matters. A standard result on random spacings says it averages `(1/N) × (1 + 1/2 + … + 1/N)` of the ring, about `(ln N)/N`. With 10 nodes that is about 0.29 of the ring against an average share of 0.1, so the busiest node owns about 2.9 times its fair share. Removal is worse. When a node dies, all its keys move to its single clockwise neighbor, which can overload that one node while the rest of the cluster is unaffected. The damage is greatest when the cluster runs near per-node capacity. At 80% utilization everywhere, the neighbor that inherits a whole node's keys reaches 160% and has no headroom.

Consistent hashing costs more than mod-N in several ways. The scheme is more complex, the naive ring is unbalanced and dumps a removed node's load on one neighbor, lookups are O(log N) instead of O(1), and rebalancing still moves some data. It buys minimal reshuffling on every resize, K/N keys instead of K, which makes elastic clusters practical and keeps caches warm. The scheme is also decentralized, because each client can compute ownership itself. Use it whenever nodes join and leave dynamically and data movement or cache invalidation must stay small: caches, sharded stores and stateful routing. If N is fixed forever and load is uniform, plain mod-N is simpler.

Evening out the arcs, and spreading a dead node's keys, takes many points per node, which is what virtual nodes add.

---

## Virtual nodes

*Used to even out ring ownership, spread a dead node's keys, and weight nodes by capacity.*

Virtual nodes shrink the spread of each node's share in proportion to one over the square root of the points per node, and they spread a dead node's keys across many survivors.

The load-balancing topic introduced [virtual nodes](/study/system-design/scalability-and-load-balancing#consistent-hashing-move-only-a-small-part-of-the-keyspace) as many ring positions per backend. Each physical node is placed at `V` differently hashed positions, for example 100 to 500 vnodes per node, so it owns many small arcs scattered around the ring. That change buys three things.

The first benefit is balance. A node with V points owns V arcs of random length, and its share of the ring is their sum. The relative standard deviation of that share is about 100% at V = 1, 10% at V = 100, 6.3% at V = 256 and 3.2% at V = 1,000.

The spread falls as 1/√V. The V lengths are independent, so their variances add. The spread of their sum therefore grows as √V while its average grows as V, and the ratio of the two shrinks as 1/√V. Imbalance falls quickly at first and slowly after a few hundred points. With 100 to 200 vnodes the spread is about 7% to 10%, and it reaches a few percent only near 1,000 points.

The second is smooth failure. When a physical node dies, each of its small arcs passes to a different neighbor, so its load spreads across the whole cluster instead of landing on one successor. A new node likewise takes small slices from many nodes.

The third is capacity weighting. With equal arcs, a machine with half the capacity of its peers would take the same share of keys and overload first. A bigger machine instead gets more vnodes and so a proportionally larger total arc. Envoy's ring hash places a host on the ring a number of times proportional to its weight. For host A at weight 1 and host B at weight 2, it might insert 100 entries for A and 200 for B.

```mermaid
flowchart TD
    A["physical node A"] --> A1["vnode A-1"]
    A --> A2["vnode A-2"]
    A --> A3["vnode A-3"]
    A1 -->|"node dies: arc absorbed"| B["neighbor B"]
    A2 -->|"node dies: arc absorbed"| C["neighbor C"]
    A3 -->|"node dies: arc absorbed"| D["neighbor D"]
```

### What it costs: more points, more metadata

The ring now holds V × N points, so it needs more memory, lookups get slightly slower and there is more ring state to gossip. The cluster also tracks more, smaller data ranges. Because balance improves only as 1/√V, very high V has diminishing returns and adds management overhead. Tuning V for the balance-versus-overhead point has historically landed between about 100 and 256 in systems such as Cassandra and ketama.

Cassandra, which calls its vnodes tokens, shows that a smarter placement needs far fewer points. Its current `cassandra.yaml` defaults `num_tokens` to 16 and documents a token allocation algorithm, `allocate_tokens_for_keyspace` or `allocate_tokens_for_local_replication_factor` (default 3), that chooses tokens to balance replicated load across the datacenter instead of placing them at random. Cassandra, Dynamo and ketama all use vnodes. Use vnodes whenever you run consistent hashing at scale, and tune V against the overhead.

Even a perfectly balanced ring overloads the node that owns a popular key, which is what bounded loads cap.

---

## Consistent hashing with bounded loads

*Used to cap any one node's load when balanced placement still leaves a hot owner.*

Bounded loads cap every node at (1 + ε) times the average load, so with ε = 0.25 and an average of 100 load units no node carries more than 125. The price is that some keys go to a node that is not their natural owner.

Vnodes balance load only statistically, and key popularity is not uniform: a viral key or a large tenant can still overload whichever node owns it. The load-balancing topic introduced [bounded-load consistent hashing](/study/system-design/scalability-and-load-balancing#keeping-a-hash-ring-within-capacity) as a capacity cap on the ring. Google researchers, working with Mikkel Thorup, published the algorithm in August 2016 as "Consistent Hashing with Bounded Loads" (CHWBL). Google Cloud Pub/Sub adopted it, and Vimeo's engineers implemented it in HAProxy, where it cut cache bandwidth by a factor of almost 8.

Each node gets a capacity of `(1 + ε) × average_load`. A key goes to its consistent-hash owner unless that node is already at capacity; otherwise it walks clockwise to the next node with spare capacity. With an average of 100 load units and `ε = 0.25`, the cap is 125, so the 126th unit aimed at a full node moves on to its neighbor. The maximum load on any node is bounded, and most keys still sit on their natural owner, which preserves cache locality and limits movement. As the load-balancing topic warned, check whether the implementation places keys, requests or connections, because a whole hot key placed as one unit still lands on one node.

### What it costs: the epsilon knob

The paper shows that each insertion or removal of a key or node moves O(1/ε²) other keys, in expectation and for ε ≤ 1, and that count does not depend on the total number of keys or nodes. The bound makes `ε` the trade-off dial. A small ε gives tighter balance and more overflow, so more keys sit on non-owner nodes and move on updates, and cache locality suffers. A larger ε gives more stability and looser balance. The system must also track live per-node load to know which nodes are full.

Use bounded loads when you load-balance requests to stateful backends and a hot key or backend would otherwise overload one node, as at Vimeo and in Cloud Pub/Sub. For partitioning data at rest, where nothing tracks live load, vnodes usually suffice.

A different scheme drops the ring altogether and scores every node per key, which is rendezvous hashing.

---

## Rendezvous hashing

*Used when N is modest and balanced ownership with a ranked replica list matters more than ring metadata.*

Rendezvous hashing balances keys without a ring or virtual nodes by scoring every node for each key, and it pays O(N) per lookup for that.

A client library talks to 30 backend nodes and needs, for every key, a ranked list of the top 3 replicas, with no ring or vnode table to maintain. For a given key it computes `hash(key, node_i)` for every node and picks the node with the highest score as the owner. The top two scores give two replicas, and so on. That scheme is **rendezvous hashing**, also called Highest Random Weight (HRW) hashing: each key goes to the node whose combined hash with that key scores highest.

```
owner(key) = argmax over nodes n of  hash(key, n)
```

Removing a node moves only the keys that had that node as their top score, and each of those moves to its next-highest node. Say one key scores 91 on node A, 77 on node B and 40 on node C. Removing A moves the key to B. Removing C moves nothing, because C was never this key's top score. Every other key's ranking is unchanged, so the disruption is as small as with consistent hashing. Three differences from the ring follow:

- The hashing itself is uniform, so each node is equally likely to hold the top score for a given key, and balance needs no ring and no vnodes.
- Sorting a key's scores gives an ordered preference list of ranked replicas.
- There is no ring metadata to maintain, so the scheme is simpler to reason about.

Ceph's CRUSH uses the idea conceptually, and so do some CDN cache selection, Microsoft's caching and client-side shard selection where N is modest and a ranked replica list matters more than ring bookkeeping.

### Where it breaks: thousands of nodes

Each lookup hashes the key against every node, so it costs O(N), against O(log N) for a ring. At 30 nodes that is 30 hashes, which is cheap and often faster in practice than ring bookkeeping. For dozens to low hundreds of nodes the cost is usually fine. At 3,000 nodes it is 3,000 hashes per lookup, while a ring with 100 vnodes per node, 300,000 points, finds the owner in about 18 binary-search steps. A hot path that selects a shard per request among thousands of nodes therefore favors the ring. The usual way to keep rendezvous hashing viable at large N is hierarchy: score a small set of groups first, then score only the nodes inside the winning group.

You pay O(N) per lookup and poorer scaling to huge node counts without that extra structure. You buy uniform balance with no vnode tuning, minimal-disruption remapping, natural ordered replica lists and simple weighted selection. Take rendezvous hashing for modest N, ranked replicas or weighted selection, and freedom from ring and vnode complexity. Prefer the ring with vnodes when N is very large and lookup cost dominates.

Knowing the schemes does not say where each one runs, so the next section follows them into caches, sharded databases and load balancers.

---

## Consistent hashing in caches, sharding, and load balancing

*Used to apply stable placement to caches, replicated shards, and stateful load balancing, and to show what each setting adds on top of the bare ring.*

The same placement idea runs in memcached clients, Redis Cluster's 16384 slots, Dynamo-style stores and Envoy's `ring_hash`, and each place adds one mechanism the bare ring lacks.

In distributed caches, a memcached or Redis client picks which cache node holds a key without asking a coordinator. When a node joins or leaves, only about K/N of the cache is invalidated instead of everything. Ketama (libketama) is the classic memcached implementation. Redis Cluster takes a pragmatic variant: 16384 fixed hash slots, `CRC16(key) mod 16384`, mapped to nodes. The slot count never changes, so a key's slot never changes either. Resizing moves whole slots between nodes and rehashes no keys, which keeps most keys in place.

In sharded databases, Dynamo, Cassandra and Riak place data on a consistent-hash ring with vnodes. Replication writes each key to R nodes, because a single copy is lost when its node dies. With R = 3, a key owned by node C goes to C and the next two distinct physical nodes clockwise, say D and E. Those nodes form the key's **preference list**: the ordered set of nodes responsible for a key. In general the list is the owner plus the next R−1 distinct physical nodes, and the walk skips vnodes that belong to a physical node already on the list. Adding capacity streams only the arcs the new node claims.

For load balancing to stateful backends, Envoy's `ring_hash` and `maglev`, NGINX's `hash` and HAProxy's consistent hashing route a client or session to the same backend every time. That routing keeps sticky sessions and warm per-backend caches while tolerating backend churn. Adding bounded loads keeps hotspots off any one backend.

### What it costs: Maglev versus ring hash

Envoy's documentation compares its two consistent-hash balancers. [Maglev](/study/system-design/scalability-and-load-balancing#maglev-make-independent-l4-balancers-agree), from the load-balancing topic, uses a fixed lookup table of 65537 entries by default. Against a ring hash with a large ring of 256K entries, Maglev builds its table about 10 times faster and selects a host about 5 times faster. Maglev is less stable when hosts change, and simulations show about double the keys move when hosts are removed, and a larger `table_size`, the number of entries in the lookup table, reduces the disruption. With a well-partitioned ring hash, adding or removing one host from N affects only 1/N of requests, and Envoy advises setting `minimum_ring_size` and `maximum_ring_size` explicitly. Take Maglev when lookup and rebuild speed matter most, and ring hash when keeping keys in place matters most.

Across all three places, consistent hashing gives stable, decentralized routing that tolerates churn. Its costs are balance that is statistical instead of perfect and hotspot risk from skewed key popularity. Vnodes address the balance and bounded loads cap the hotspots.

Neither fix splits one popular key, so skewed access needs its own techniques.

---

## Hot-spot and hot-key handling

*Used when one key draws more than its node can serve, so no hash can split it, through splitting, replication, coalescing, or load-aware routing.*

No hash function splits one popular key, so a key drawing 24,000 reads per second against a 20,000-read node needs a technique that copies it, splits it, absorbs its repeats or caps its owner's load.

A celebrity user, a viral video or a Black-Friday product sends a disproportionate share of traffic to one key, and all of it maps to one node. That key is a [hot key](/study/system-design/caching-and-cdn#hot-keys-and-sharding): in the caching topic's running case, one key drew 24,000 of the timeline's 80,000 peak reads per second against a node that serves 20,000. The techniques below differ in what they change about the key:

- Spreading the key across nodes. Key splitting appends a suffix bucket, `key#0..key#K`, so one logical key becomes K physical keys on different nodes. For a write-hot counter, each sub-key holds a share of the count, writes go to one sub-key, and reads fan out and sum. This differs from the caching topic's key splitting, which stores K full copies for a read-hot, write-rare key. Replicating a hot key stores it on several nodes and reads from any of them, spending storage and consistency for spread.
- Absorbing repeat requests before they reach the owner. A local cache in the app tier (a near cache) serves repeats. When a hot entry expires, hundreds of concurrent misses would each fetch it from the origin, so single-flight request coalescing makes one cache miss trigger only one origin fetch, which prevents a cache stampede.
- Capping or steering the owner's load. Bounded loads cap per-node load so overflow spills to neighbors. Adaptive vnode reassignment detects a hot range, such as one that draws far more traffic than its neighbors, and splits it or moves it to a lighter node. Load balancers can also hash each request to two candidate nodes and send it to the less loaded one.

That last technique is the **power of two choices**: sample two candidates, pick the lighter. For n requests placed on n servers, Azar, Broder, Karlin and Upfal showed why it works so well. With one random choice, the busiest server's load grows like `ln n / ln ln n`; with two choices it grows like `ln ln n / ln 2`, an exponential improvement from one extra sample. Mitzenmacher later showed the same gain for queueing systems, where each arriving request joins the shorter of two random queues.

Each technique has a price. Splitting a counter into K sub-keys spreads its write load and makes every read fan out to all K sub-keys and sum them. Replication spreads reads and adds the work of keeping copies fresh, or tolerating staleness. Coalescing adds a small wait for the requests that join an in-flight fetch and protects the origin a great deal. Choose by the key's read/write ratio and consistency needs: a write-hot counter calls for splitting into shares, and a read-hot entry calls for replication or a local cache.

The same limiters and placement schemes reappear in newer systems, from edge networks to LLM gateways, and the next section follows them there.

---

## Modern patterns and where the field is heading

*Used to reuse local counting and stable placement at the edge, in billing, in LLM serving, and in cell-based systems.*

Newer systems reuse this topic's two building blocks, a count kept close to the request and a deterministic key-to-node mapping. What changes is where the count lives, what one request costs, what the limit is, or where a key lands.

Where the count lives keeps moving toward the request. Edge platforms such as Cloudflare Workers, Lambda@Edge and Fastly Compute enforce limits at hundreds of PoPs near users. The usual pattern at that scale is local counting per PoP with asynchronous aggregation, which is the local-plus-sync pattern at global scale, trading exactness for latency. A service mesh with an external rate-limit service, such as Envoy's global rate limiting, keeps policy out of application code with a central gRPC service backed by Redis, so every proxy applies one policy. **CDC** (change data capture, streaming each database change as an event) and event-driven quota reconciliation split the two jobs. The hot path makes fast local approximations, because billing totals must be exact and a per-request database write is too slow. Meanwhile usage events flow to a stream such as Kafka and are aggregated asynchronously into the accurate billing and quota totals.

What one request costs is no longer always 1. LLM and GenAI APIs limit by **tokens per minute (TPM)**, the model tokens a client may consume per minute, alongside requests per minute (RPM). A weighted token bucket charges each request its token count. OpenAI and Bedrock expose TPM and RPM limits, Anthropic splits tokens into input and output tokens per minute, and internal gateways enforce per-team token budgets the same way.

What the limit is can also be learned. An **adaptive concurrency limit** infers the safe number of in-flight requests from observed latency, and lowers that number when latency rises. It takes its signal from TCP Vegas, a congestion controller that backs off when delay grows. It takes the shape of each change from AIMD, additive increase and multiplicative decrease: grow the limit slowly, and cut it sharply on trouble. Netflix's `concurrency-limits` library works this way. It targets goodput, the useful work completed, and tunes itself to real capacity instead of holding a fixed number. Stripe runs a concurrent-requests limiter of the same kind, and its blog illustrates the idea with a cap of 20 API requests in progress at once.

Where a key lands is decided by consistent hashing in two newer settings. In a [cell-based architecture](/study/system-design/scalability-and-load-balancing#cell-based-architecture), consistent hashing on the tenant or customer ID routes each tenant to one isolated cell, a full stack of its own. That isolation bounds the blast radius of a failure or a noisy tenant. Rate limits are enforced per cell, and AWS promotes the pattern for fault isolation. In LLM serving, consistent hashing on the session or prompt prefix routes repeat requests to the same GPU node so they reuse its **KV cache**, the attention keys and values the model already computed for that prefix, which saves recomputing them.

The trade-offs across all of these reduce to the same few axes, which the next section sets out with a rule for choosing on each.

---

## Trade-offs and when to use what

*Used to choose a design from explicit accuracy, latency, availability, and complexity requirements, and to name which axis it gives up.*

Every choice in this topic gives up something on a shared set of axes, and a defensible pick names what it gives up. A central Redis store gives up about 1 ms per request, local counters give up exactness, and fail-open gives up protection during an outage. The axes are accuracy or consistency, latency, availability, and cost or complexity.

To choose a rate-limit algorithm:

- Bursty API traffic, where you want simple, efficient burst tolerance, calls for the token bucket.
- A fragile or metered downstream that must be fed at a constant pace calls for the leaky bucket.
- A coarse hourly or daily quota, where precision is unimportant, calls for the fixed window.
- Security, auth or billing limits that need exactness at low volume call for the sliding window log.
- High scale with accuracy but without the log's cost calls for the sliding window counter, the production default.

To distribute the count:

- A tight global limit at moderate QPS, where a Redis dependency is acceptable, calls for a central Redis store with an atomic Lua script.
- Massive scale, where an approximate global limit is acceptable and latency is critical, calls for local counters with async sync, failing open.
- Rough per-node capping alone calls for local counters only.

To place the check:

- DoS and abuse volume belongs at the edge or CDN, which drops it early and cheaply.
- Uniform per-tenant or per-API-key policy belongs at the API gateway, the default.
- Business-context-rich, per-endpoint cost belongs in the service, on top of the other layers.

To choose a hashing scheme:

- Dynamic membership, minimal data movement and large N call for consistent hashing with virtual nodes.
- A per-node load cap that keeps hotspots off load-balanced backends calls for consistent hashing with bounded loads.
- Modest N with ranked replicas and no ring bookkeeping calls for rendezvous (HRW) hashing.
- N fixed forever with uniform load calls for plain mod-N, the simplest option.

> [!INTERVIEW]
> For any design in this topic: which axis does it give up (accuracy, latency, availability or cost), and which stated requirement makes that the right axis to give up?

---

## Common interview follow-up questions

1. Why does `hash(key) mod N` behave badly when you add a node, and exactly how many keys
   move with consistent hashing? (≈K/N vs ≈K.)
2. What problem do virtual nodes solve, and what's the downside of using thousands of
   them?
3. Token bucket vs leaky bucket: when would you choose each? What does each do to bursts?
4. How does the fixed-window counter allow 2× the intended rate, and how does the sliding
   window counter fix it while staying O(1)?
5. In distributed rate limiting, how do you keep a global limit accurate across N
   gateways? Walk through central-Redis vs local+sync and the accuracy/latency/
   availability trade-offs.
6. Your Redis limiter store goes down: fail open or fail closed? How do you decide?
7. Where do you enforce limits: edge, gateway, or service? Why layer them?
8. How do you use a Redis Lua script to make a token-bucket check atomic, and why is
   plain GET-then-SET wrong?
9. A single tenant/key is a hotspot overloading one shard. What are your options
   (splitting, replication, bounded loads, coalescing)?
10. Rendezvous vs consistent hashing: when is O(N) lookup acceptable and what do you gain?
11. How would you rate-limit an LLM API by tokens (TPM) rather than requests, and route
    for KV-cache affinity?
12. Explain consistent hashing with bounded loads and the role of the ε parameter.
13. How does Redis Cluster's 16384-slot model relate to consistent hashing, and why slots
    instead of hashing keys directly to nodes?
14. Design a rate limiter for 1M req/s across 50 gateways with a global 429 accuracy
    target of ~99% and a p99 added latency budget of 1 ms. What do you build?
15. How does an adaptive concurrency limiter differ from a fixed-rate limiter, and when is
    it better?

---

## References

*Foundational only. Sources for numbers already used above; no later claim depends on reading them.*

- Alex Xu, *System Design Interview, Vol. 1* — "Design a Rate Limiter" and "Design a
  Consistent Hashing" chapters (ByteByteGo).
- ByteByteGo blog & YouTube: "Rate Limiting Fundamentals", "Consistent Hashing"
  (bytebytego.com, YouTube channel ByteByteGo).
- Cloudflare Engineering blog: "How we built rate limiting capable of scaling to millions
  of domains" and the sliding-window-counter accuracy analysis (400 million requests, 0.003%
  of decisions wrong, 6% average rate difference).
  https://blog.cloudflare.com/counting-things-a-lot-of-different-things/
- Stripe Engineering blog: "Scaling your API with rate limiters" (token bucket + Redis +
  Lua; four limiter types; fail open on Redis errors). https://stripe.com/blog/rate-limiters
  and the implementation gist https://gist.github.com/ptarjan/e38f45f2dfe601419ca3af937fff574d
- Redis documentation, "Scripting with Lua" (atomic script execution; keys passed as `KEYS`
  arguments). https://redis.io/docs/latest/develop/programmability/eval-intro/
- NGINX `ngx_http_limit_req_module` documentation (leaky bucket method, `burst`, `nodelay`,
  `limit_req_status` default 503). https://nginx.org/en/docs/http/ngx_http_limit_req_module.html
- Kong, "Rate limiting window types" (sliding window as the default).
  https://developer.konghq.com/gateway/rate-limiting/window-types
- Kleppmann, *Designing Data-Intensive Applications* (DDIA) — Ch. 6 Partitioning
  (consistent hashing, rebalancing) and replication.
- Amazon Dynamo paper (DeCandia et al., 2007) — consistent hashing, virtual nodes,
  preference lists.
- Google Research: "Consistent Hashing with Bounded Loads" (2016) and the Vimeo/HAProxy
  writeup on applying it. https://research.google/blog/consistent-hashing-with-bounded-loads/
  and https://arxiv.org/abs/1608.01350
- Thaler & Ravishankar, "Using Name-Based Mappings to Increase Hit Rates" — rendezvous
  (HRW) hashing.
- Mitzenmacher, "The Power of Two Choices in Randomized Load Balancing" (IEEE TPDS, 2001).
- Azar, Broder, Karlin and Upfal, "Balanced Allocations" (SIAM J. Comput. 29(1), 1999) — the n-balls-into-n-bins result for one choice and two choices.
- Apache Cassandra `cassandra.yaml` reference (`num_tokens` default 16, token allocation).
  https://cassandra.apache.org/doc/latest/cassandra/managing/configuration/cass_yaml_file.html
- Lyft/Envoy `ratelimit` service docs; Envoy global rate limiting and `ring_hash`/
  `maglev` load balancer docs (Maglev table size 65537, build and lookup speed, key movement).
  https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/upstream/load_balancing/load_balancers
- Netflix `concurrency-limits` (adaptive limiting) GitHub and tech blog.
- IETF `draft-ietf-httpapi-ratelimit-headers` (RateLimit-Policy and RateLimit fields,
  draft-12, November 2026). https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/
- RFC 6585, "Additional HTTP Status Codes" (429 Too Many Requests).
- system-design-primer (GitHub, donnemartin).
- YouTube: Gaurav Sen "Consistent Hashing"; Hussein Nasser on rate limiting/Redis;
  "Jordan has no life" system-design series.
