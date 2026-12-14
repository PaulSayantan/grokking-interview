# Caching and CDN

The previous topic ended with one hot key taking 24,000 of the 200M-DAU timeline's 80,000 peak reads per second, on a cache node measured at 20,000. [Hot keys and sharding](#hot-keys-and-sharding) settles that overflow, once the patterns it depends on are in place.

At that 80,000-read peak, a cache that answers 95% of reads leaves 4,000 reads per second for the database. A cache can turn a p99 of 200 ms into 2 ms, cut database load by 90% or more, and let a handful of boxes serve millions of QPS. Every cache is also a **denormalized copy** of the truth, a second copy of data kept somewhere faster. A second copy brings a consistency problem, an invalidation problem, and new failure modes: stampedes, hot keys, split brain and poisoning. Caching is a bet that the cost of a stale read is lower than the cost of a slow read. For each cache layer and pattern, what does that bet buy, what does it cost, and when does the alternative win?

---

## Latency numbers and why we cache

*Used to estimate what a cache hit saves, from a CDN's distance saving to an in-memory cache's disk saving, and whether hit-ratio gains justify the extra copy.*

Caching pays because a small, fast store in front of a large, slow one catches most requests whenever traffic is skewed. A RAM reference takes about 100 ns, while a spinning-disk seek takes 5 to 10 ms. Memory is ~100,000x faster than disk-backed remote storage, and a round trip inside one data center is ~100x faster than one across a continent.

Most workloads are **skewed**: a small fraction of the items receives most of the traffic. Zipfian, 80/20 and other power-law distributions describe that shape. Because the popular items are few, a cache much smaller than the dataset still answers most requests.

The ladder below gives order-of-magnitude values, the "Jeff Dean numbers", refreshed for 2020s hardware. Use them to rank operations, and measure the real device and route before sizing anything.

| Operation                              | Latency        | Notes                          |
|----------------------------------------|----------------|--------------------------------|
| L1/L2 CPU cache reference              | ~1 ns          | on-core                        |
| Main memory (RAM) reference            | ~100 ns        | local process cache            |
| Read 1 MB sequentially from RAM        | ~3-10 µs       |                                |
| SSD random read                        | ~16-100 µs     | NVMe faster                    |
| Redis/Memcached GET, same DC           | ~0.2-1 ms      | dominated by network + syscall |
| Round trip within same datacenter      | ~0.5 ms        |                                |
| Disk (spinning) seek                   | ~5-10 ms       |                                |
| RDBMS indexed query (cache miss to DB) | ~1-10 ms       | more under load                |
| Round trip US East to Europe           | ~80-100 ms     | speed of light bound           |
| Round trip US to India/Australia       | ~150-250 ms    | why CDNs/edge exist            |

The table shows two different costs to remove. A CDN removes the speed-of-light cost by putting bytes physically near the user, which avoids an 80 to 250 ms round trip between continents. An in-memory cache removes disk and computation cost by skipping the 1 to 10 ms indexed query, or the render, behind a request. They solve different problems, so real systems stack them.

The fraction of reads a cache answers is its **hit ratio**, written `h`. With cache latency `L_hit` and backend latency `L_miss`, the effective latency is `L = h·L_hit + (1-h)·L_miss`. At `h=0.95`, `L_hit=1ms` and `L_miss=50ms`, the result is `L ≈ 0.95·1 + 0.05·50 = 3.45 ms`. The 5% of misses contribute 2.5 ms of those 3.45 ms, so the misses dominate. Raising the hit ratio from 95% to 99% drops effective latency from 3.45 ms to 1.49 ms, more than halving it. Each added percentage point of hit ratio removes the same 0.49 ms. At 95%, that 0.49 ms is about a seventh of the 3.45 ms total. At 99%, it is about a third of the 1.49 ms that remains. The last few points therefore produce the largest relative gain.

A request can meet a cache at several places on its way to the database, and each place behaves differently.

---

## Cache layers from client to database

*Used to place each cache on a layer by sharing scope, latency, control, and acceptable staleness.*

A request can pass six caches between the browser and the disk, and each one trades speed for control in a different proportion. Each tier has its own scope, its own TTL and its own consistency properties. A **TTL** (time to live) is the maximum age an entry may reach before the cache discards it. The closer a cache sits to the user, the faster and cheaper its hits are, and the harder it is to invalidate.

```mermaid
flowchart TD
    Browser["Browser<br/>HTTP cache, memory/disk, Service Worker, localStorage<br/>(private, per-user; TTL via Cache-Control)"]
    CDN["CDN / Edge<br/>PoPs worldwide; static assets + cacheable API responses<br/>(shared, geo-distributed; purge is eventually consistent)"]
    LB["Load Balancer / Reverse Proxy<br/>Nginx/Varnish/ATS microcache<br/>(shared, single DC; sub-second TTL &quot;microcaching&quot;)"]
    App["Application<br/>in-process (local heap: Caffeine/Guava) + distributed<br/>(Redis/Memcached cluster; shared across app fleet)"]
    DB["Database<br/>buffer pool / page cache, query cache, materialized views, replica read caches"]
    OS["OS page cache / storage<br/>files served from RAM by the kernel"]
    Browser --> CDN --> LB --> App --> DB --> OS
```

The client cache in a browser or mobile app is the fastest layer, because a hit costs no network at all. HTTP headers govern it: `Cache-Control`, `ETag` and `Expires`. Each copy is private to one user, so it suits user-specific data and static assets and does nothing for shared server-side computation. You cannot force-invalidate a copy already handed to a client. You can only **cache-bust** future fetches, which means changing the URL so clients request a new copy.

The CDN or edge cache is a geo-distributed, shared cache for static content and cacheable dynamic responses. It removes speed-of-light latency and offloads origin bandwidth.

A reverse-proxy or gateway cache, such as Nginx, Varnish or Apache Traffic Server, sits in front of the application inside one data center. It can do **microcaching**: storing responses that are the same for every user for 1 s so that a burst of identical requests reaches the origin once per second.

The application cache has two sub-layers. An in-process cache lives on the application heap, answers in nanoseconds, and exists once per instance, which makes it hard to keep coherent across the fleet. A distributed cache such as Redis or Memcached is shared by every instance and survives deploys, at the cost of a network hop. Borrowing the CPU-cache names, the in-process cache is often called the **L1** cache and the shared tier the L2 cache.

The database cache is easy to overlook, because the database already keeps hot pages in RAM. It includes the buffer pool or page cache (Postgres shared_buffers, the InnoDB buffer pool), materialized views, and read replicas.

The higher you cache, the bigger the latency and cost win, and the weaker your control over invalidation, with more stale copies in circulation. The lower you cache, the more control and consistency you keep, and the smaller the win. Real systems layer all of these and accept a different staleness bound at each layer. Treating "add a cache" as one decision, instead of a per-layer decision with per-layer TTLs, is a common design mistake.

At the application layer, code must decide how reads fill the cache and how writes keep it correct.

---

## Cache-aside (lazy loading)

*Used as the default read path when the database stays the source of truth, and as the base that write-around, CDC, and the consistency races modify.*

In **cache-aside**, the application owns the cache: it reads the cache first, fills it from the database on a miss, and deletes the entry after every write. The code below is the whole pattern.

```
read(k):                         write(k, v):
  v = cache.get(k)                 db.put(k, v)
  if v == null:                    cache.delete(k)   # invalidate, don't set
    v = db.get(k)
    cache.set(k, v, ttl)
  return v
```

Cache-aside is the default for most systems, including Facebook's memcache tier and most web apps. The cache is a look-aside buffer that the database does not know about.

Writing the fresh value into the cache on a write looks fresher than deleting, and it opens a race. Two writers, A and B, update the same key. A writes the database, B writes the database, B sets the cache, and then A sets the cache. The database now holds B's value while the cache holds A's older value, and nothing will correct it until the entry expires or a later write replaces it. A delete carries no value that can arrive out of order. A delete is also idempotent: running it twice leaves the same empty slot, and the next read refills it from the source of truth. Facebook's "Scaling Memcache" paper describes this choice: it uses `delete` plus leases, tokens that let only one reader fill a missing entry.

Cache-aside stores only data that someone requested, so memory goes to real reads. Cache and database stay decoupled, so a cache outage turns reads into slower database reads that still succeed. The pattern works with any datastore.

You pay on every miss with three trips: the cache miss, the database read, and the cache set. The first read after an eviction or a deploy is therefore slow. Every write path in the application must remember to invalidate, and a forgotten path leaves stale data behind. A **race window**, a stretch of time in which two operations can interleave badly, also exists between the database write and the cache delete. A reader that misses can fetch the old row, stall, and write that old row into the cache after the writer's delete has run. Delete-after-write ordering plus a short TTL narrows that window. Compare-and-set and leases stop a slow reader from storing an old value, and [Distributed cache consistency](#distributed-cache-consistency) traces which race each one covers.

Take cache-aside for read-heavy workloads that tolerate slight staleness, and whenever the cache should be optional and best-effort. Move off it when reads right after a write must see the new value.

Cache-aside spreads loading logic through every caller, and moving that logic into the cache layer removes it from application code.

---

## Read-through and write-through

*Used when centralized loading or read-after-write freshness is worth the product coupling and added write latency.*

Read-through and write-through move the database calls out of application code and into the cache layer, so the application talks only to the cache. AWS DAX, the DynamoDB Accelerator, does both.

In **read-through**, the application calls `cache.get(k)`. On a miss, the cache library or service loads the value from the database itself through a loader function, stores it, and returns it. The application never sees the database on reads.

In **write-through**, the application calls `cache.put(k,v)`, and the cache writes the database synchronously before it acknowledges. Cache and database update together.

```mermaid
flowchart LR
    subgraph RT["Read-through"]
        RTapp["app"] --> RTget["cache.get(k)"]
        RTget -- miss --> RTload["cache loads from db"]
        RTload --> RTapp2["app"]
    end
    subgraph WT["Write-through"]
        WTapp["app"] --> WTput["cache.put(k,v)"]
        WTput --> WTdb["cache writes db (sync)"]
        WTdb --> WTack["ack"]
    end
```

NCache, Ehcache and AWS DAX (DynamoDB Accelerator, both read- and write-through) work this way. The loader logic lives in one place in the cache layer instead of in every caller.

Read-through buys cleaner application code: the cache is the single read interface, and the loader is one place to get right. It keeps cache-aside's cold-miss penalty, so the first read is still slow. It also ties you to a cache product that supports loaders.

Write-through buys freshness. Reads right after a write see the new value, and the write path has no invalidation race. The cache goes stale mainly when a write bypasses the write-through path, such as a bug or an out-of-band script, or when a rollback fails. You pay on every write, which now waits for both the cache and the database. You also cache data that may never be read again, which wastes memory and adds write amplification, meaning cache writes that no read ever uses. Keeping rarely re-read data out of the write-through path avoids it (see Write-around below). If the database write fails after the cache write, you must roll back the cache write, so the two steps raise an atomicity problem.

Pick write-through for read-heavy data that is re-read soon after a write and needs **read-after-write consistency**, meaning a reader sees a write as soon as it is acknowledged. A user profile and a session are the usual examples. Add a TTL anyway, so a bug or a bypassing write cannot pin wrong data forever. Prefer cache-aside when most written data is never re-read, because write-through would fill memory with it.

Write-through makes every write wait for the database, and removing that wait means acknowledging a write before the database holds it.

---

## Write-back (write-behind)

*Used to absorb write spikes and coalesce loss-tolerant writes such as counters, and refused where a lost write is unacceptable, such as a ledger.*

**Write-back** acknowledges a write as soon as the cache holds it and flushes to the database later, so the cache becomes the temporary system of record. The flush runs after a delay, in batches, with repeated writes to one key merged.

```
write(k,v): cache.set(k,v); enqueue_async_flush(k)   # ack now
            ... later: batch-write dirty keys -> db
```

High-write-throughput systems use it: metrics and counters such as view counts and likes, and write-heavy buffers. Some database internals work this way, since the OS page cache and RDBMS dirty-page flushing are both write-back. Teams often pair it with a durable log such as Kafka, an append-only, replicated log service, so the delayed flush is not the only copy of an acknowledged write.

You gain the lowest write latency, because a write touches only RAM, and write-back absorbs write spikes. It also **coalesces** writes, turning many writes to one key into a single database write. For a hot counter, 10,000 increments become one `UPDATE`, which cuts that key's database write load by the same factor.

You give up durability. If the cache node dies before a flush, acknowledged writes are lost, unless the cache is persisted, replicated, or backed by a log. The database runs behind the cache, so anything that reads the database directly, such as analytics, sees lagging data. You also take on the work of tracking dirty keys, retrying flushes and preserving write order.

Pick write-back for write-heavy workloads that tolerate loss or sit behind a log: counters, telemetry and leaderboards. Refuse it for financial ledgers, or for anything where one lost write is unacceptable, unless the cache is durably replicated.

Data written far more often than it is read wastes cache memory when every write lands in the cache.

---

## Write-around

*Used to keep write-heavy, rarely reread data such as bulk imports from evicting hot keys.*

Write-around sends writes straight to the database and bypasses the cache, so the cache fills only when a read misses. A nightly job that loads rows into Postgres with `COPY`, rows that nobody reads this week, is the case it fits. It pairs with cache-aside or read-through on the read path.

Write-around suits write-once, read-rarely data: bulk imports, logging and time-series ingestion. It also helps whenever a write should not evict hotter items. Cold rows written through the cache would push hot keys out, a problem called **cache pollution**: filling the cache with entries that nobody will read. Write-around avoids it, and the database stays the source of truth.

The price is that a read immediately after a write is a guaranteed miss, so recently written data reads slowly. Pick write-around for write-heavy data with a low chance of being re-read. When a subset of that data is re-read soon after writing, put that subset on write-through.

### Pattern comparison

| Pattern        | Write latency | Read-after-write | Staleness risk        | Memory use        | Durability of cache write | Typical use                     |
|----------------|---------------|------------------|-----------------------|-------------------|---------------------------|---------------------------------|
| Cache-aside    | Low (DB only) | Miss (repopulate)| Race window (short)   | Only read data    | N/A (DB is truth)         | Default read-heavy web          |
| Read-through   | N/A (read)    | Miss             | Same as aside         | Only read data    | N/A                       | Clean read API, DAX             |
| Write-through  | High (C+DB)   | Fresh (hit)      | Very low              | Caches all writes | Safe (DB written sync)    | Profile/session, read-your-write|
| Write-back     | Lowest (cache)| Fresh (hit)      | DB lags               | Caches all writes | Risky (async, can lose)   | Counters, high write throughput |
| Write-around   | Low (DB only) | Miss             | Low                   | Only read data    | Safe                      | Write-once/read-rarely, imports |

The five patterns combine. A mature system often runs cache-aside for reads, write-around for bulk writes, and write-through for a hot subset that is re-read right after writing. Four properties of the data choose the mix: the read/write ratio, the chance of a re-read, the staleness tolerance, and the durability need.

> [!INTERVIEW]
> One system holds user profiles, a like counter and a nightly catalog import. Which write pattern does each get, and which property of the data decided it?

Every pattern above fills a cache that has a size limit, so something must choose what to throw out.

---

## Eviction policies (LRU, LFU, FIFO, TTL, and variants)

*Used to pick a victim under memory pressure, with TTL bounding staleness separately from eviction.*

A full cache must evict an entry for every new one, and each eviction policy is a bet about which entries future requests will want. Once a Redis node reaches its `maxmemory` limit, for example, each new write forces the configured policy to pick a victim. The policies differ in the evidence about past requests that each one uses to predict the next ones.

- LRU (least recently used) bets on recency. It evicts the item unused for the longest time, because a recently used item is likely to be used again. A doubly-linked list plus a hash map makes each operation O(1). Its weakness is a **scan**, a one-time bulk read by a batch job or crawler, which evicts the whole hot set. That form of cache pollution is the scan-resistance problem.
- CLOCK also bets on recency. It approximates LRU without moving list entries on every hit, and OS page caches and databases use it. CLOCK-Pro extends CLOCK with LIRS-style reuse-distance tracking, which resists scans.
- LFU (least frequently used) bets on frequency. It evicts the least-frequently-accessed item, which suits popularity that stays skewed and stable, and it resists scans. Its counts go stale, because an item popular yesterday keeps a high count and stays after it goes cold. LFU therefore needs aging or decay, and it keeps more bookkeeping than LRU.
- FIFO (first in, first out) bets on insertion order. It evicts the oldest-inserted item regardless of use, so it can evict a hot item only because it is old. FIFO is the simplest policy and rarely the best one, and it appears where simplicity matters most.
- S3-FIFO (2023) also uses insertion order, with three FIFO queues. It shows that FIFO-based designs can beat LRU on modern skewed workloads, and it scales better because a hit needs no list surgery.
- Random eviction uses no evidence and evicts a random key. Redis offers it, it is cheap, and it does well when access is uniform.
- W-TinyLFU combines both signals. Caffeine, the modern Java cache, pairs a Count-Min frequency sketch with a small LRU admission window and reaches near-optimal hit ratios with scan resistance and low memory.
- ARC (Adaptive Replacement Cache) and 2Q also combine recency and frequency. ARC rebalances the two as the workload shifts, and ZFS uses it.

A **Count-Min sketch** is a compact table of counters that estimates how often each key appeared without storing every key. Redis's `LFU` mode uses a different structure, a probabilistic counter per key with a decay time, so an old count fades.

TTL works on a different axis. An expiry time bounds an entry's age whether or not the cache is full, so TTL is the main tool for bounding staleness and does nothing about memory pressure. Set a TTL as a safety net even under LRU or LFU, so that a missed invalidation corrects itself instead of serving stale data forever.

Redis names its policies in `maxmemory-policy`. `noeviction` rejects writes once memory is full. `allkeys-lru`, `allkeys-lfu` and `allkeys-random` choose among all keys. `volatile-lru`, `volatile-lfu` and `volatile-random` choose only among keys that carry a TTL, and `volatile-ttl` evicts the soonest-to-expire key among those. When no key carries a TTL, the `volatile-*` policies behave like `noeviction` and return an error for commands that would store new data. Redis LRU and LFU are approximate. Redis samples a few keys, 5 by default, and evicts the best candidate among them, which saves the memory and CPU that exact tracking would need.

LRU adapts fast when the hot set changes and stays simple, and one scan can wreck it. LFU keeps a better steady-state hit ratio on stable skewed traffic, adapts slowly, and needs decay. Pick LRU when popularity shifts quickly, as with news and trends. Pick LFU when the popular set is stable, as with reference data. W-TinyLFU in Caffeine gets most of both and is the modern default in Java.

A short TTL keeps data fresher and lowers the hit ratio, which sends more load to the origin. A long TTL raises the hit ratio and serves staler data. Tune the TTL to how often each kind of data changes.

Expiry and eviction remove entries on the cache's schedule, and reacting to a write on the database's schedule needs invalidation.

---

## Invalidation strategies

*Used to choose how the cache learns that a source write happened, from TTL through write-time purge to CDC.*

Invalidation is how a cache learns that its copy is wrong, and every strategy trades freshness against coordination and cost. When user 42 renames their profile, each cached copy of `user:42` stays wrong until something removes or replaces it. The strategies differ in who tells the cache that the source changed.

With TTL, or passive expiry, nobody tells the cache: each entry expires on its own schedule. The strategy needs no coordination and is **eventually consistent**, meaning every copy converges to the new value once writes stop, with no promise about when. You accept staleness up to the TTL, and you cannot react to a write faster than the TTL. The TTL length trades freshness against hit ratio and origin load. TTL is a good default.

With write-time invalidation, the writer tells the cache by deleting or updating the affected keys on every write. Changes appear quickly. The write path must know every key derived from the changed data, and that is hard for aggregates, query results and fan-out. A key the write path forgets stays silently stale, and at scale that forgotten key is cache-aside's main weakness.

With write-through or read-through, the cache layer performs the write itself, so the cached path is consistent by construction, as [Read-through and write-through](#read-through-and-write-through) describes.

With pub/sub fan-out, the writer broadcasts. On each write it publishes an invalidation message, through Redis pub/sub or a Kafka topic, and every application instance consumes it and purges its own in-process cache. Publish/subscribe means one message reaches every subscriber, which a single shared-cache delete cannot do. You need it once you run per-instance L1 caches. Delivery guarantees matter: at-most-once delivery can drop a message and leave one node stale, while at-least-once delivery does not drop it but may repeat it. Bound any remaining staleness with a short local TTL.

With versioned keys, or cache-busting, the key itself changes. You embed a version or a content hash in the key or URL, such as `user:42:v7` or `app.a1b2c3.js`. A write bumps the version, so old entries are never read again and age out. No coordinated purge is needed, which suits CDNs. You must track and propagate the current version, and old entries hold memory until they are evicted.

With **change data capture (CDC)**, which streams every committed database change to other systems, the database log tells the cache. A CDC tool tails the database's write-ahead log or binlog, the ordered record of every committed change, and emits invalidation or refresh events. Debezium, DynamoDB Streams and Postgres logical replication all provide that stream, and teams now use it widely to keep caches coherent across services. Because the log sees every commit, any writer triggers invalidation, including out-of-band scripts, and the write path no longer needs to know about the cache. The price is added infrastructure (Kafka plus a connector). Replication lag of tens of ms to seconds keeps the result eventually consistent. You must also maintain a mapping from row changes to cache keys.

With a **lease**, a token that gives one client the right to fill a missing entry, the cache arbitrates. On a miss, the cache hands one client that token to recompute the value, and concurrent readers wait or receive slightly stale data. A write invalidates outstanding leases, so a slow filler holding an old value cannot store it. Facebook's leases solve stampedes (the thundering herd) and some consistency races together.

No strategy here delivers all three of always fresh, zero coordination and cheap; you pick two. TTL is cheap with zero coordination and serves stale data. Write-time purge is fresh, needs coordination, and breaks when a write path forgets a key. CDC survives forgotten write paths and decoupled writers, and adds infrastructure and lag.

> [!KEY-TAKEAWAY]
> Default to a short TTL plus explicit delete-on-write. Add CDC-based invalidation when several services or writers share the data and the staleness bound tightens.

Most invalidations create a miss, and a miss on a popular key can send thousands of requests to the database at once.

---

## Cache stampede, thundering herd, and mitigations

*Used to keep one expiry, restart, or failure from sending every concurrent miss to the database.*

When a popular key expires or a cache node restarts, thousands of concurrent requests miss at once and all query the database for the same key. Suppose the key takes 200 ms to rebuild and receives 1,000 reads per second. With no protection, about 200 requests start their own rebuild before the first one finishes. That overload is a **cache stampede**, also called the thundering herd or the dogpile effect.

A stampede can cascade. The database slows, requests time out, clients retry, load rises further, and the whole service goes down.

Each mitigation sets how many requests may rebuild a missing key, and when. Coalescing and per-key locks allow one rebuild. Jitter spreads the expiry times. Early recomputation and background refresh rebuild before expiry. Serving the old value during the rebuild hides the miss from users. Negative caching stores the absence of a value. Production designs combine several.

**Request coalescing**, also called single-flight, lets only the first requester for a missing key recompute it, while concurrent requesters for the same key wait and share that one result. Go's `singleflight` package, Caffeine's `get(key, mappingFunction)` and most modern cache libraries do this inside one process, so one process rebuilds the key once. A distributed lock extends the bound across the fleet.

With a per-key lock, the first miss acquires a short-lived distributed lock and recomputes, and the others wait and retry or serve stale data. In Redis the lock is `SET key val NX PX ttl`: `NX` sets the key only if it does not already exist, and `PX` gives it an expiry in milliseconds. Always set that TTL, so a crashed holder cannot leave a stuck lock. Size it above the recompute time, or a second node will take the expired lock and recompute too. The lock costs contention and an extra round trip.

TTL jitter spreads expirations by adding randomness to each TTL, as in `ttl = base ± rand`. Keys warmed together then expire at different moments. Jitter costs nothing and prevents a synchronized mass expiry after a bulk warm-up or a daily job, for the same reason retries use jittered backoff.

Probabilistic early recomputation, called XFetch, refreshes a key before it expires. A read refreshes early when `now - delta·beta·ln(rand) >= expiry`. `delta` is how long the recomputation takes. `beta` is a tuning constant: it defaults to 1, and larger values refresh earlier. `rand` is uniform between 0 and 1. Because `ln(rand)` is negative, each read gets a random head start. For example, with `delta` = 200 ms, `beta` = 1 and `rand` = 0.5, `ln(0.5) ≈ -0.69`, so the head start is about 200 × 0.69 ≈ 140 ms. An early refresh becomes more likely as expiry approaches. One request refreshes while the others keep serving the still-valid value. XFetch needs no lock and has no moment when every reader misses together.

**Stale-while-revalidate** (SWR) serves the stale value at once while a background task refreshes it, so no user waits on a miss. HTTP's `Cache-Control: stale-while-revalidate` directive and CDNs implement it, and application caches can too. The price is slightly stale data during the refresh, which most reads tolerate.

Background refresh keeps hot keys from expiring under load by refreshing them on a schedule. Cache warming pre-loads those keys after a deploy or a restart.

Negative caching stores a "not found" result or an error briefly, so a missing key or a failing backend is not hammered. It also blunts **cache penetration**, which is a stream of requests for keys that do not exist and therefore always miss.

A **Bloom filter** blocks the rest of that stream. The filter is a compact bit array that answers "definitely absent" or "possibly present" for a key, so known-absent keys are rejected before they reach the database.

Jitter is free and always worth adding. Single-flight and locking add a little latency and complexity and bound database load to about one recompute per key. Early recomputation avoids both the miss latency and the lock, and it needs tuning. SWR gives the best latency in exchange for bounded staleness. A design that must survive a hot key expiring uses single-flight and SWR, and adds jitter so many keys do not expire together.

> [!WARNING]
> "We put Redis in front of the database, so a traffic spike cannot reach it." The cache shields the database only while the hot keys stay cached. When one of them expires during the spike, every concurrent miss goes to the database at once. Single-flight and SWR keep the shield in place for one hot key, and jitter keeps many keys from expiring together.

Single-flight caps the rebuilds of one key, yet a key that stays cached can still overload the one node that owns it.

---

## Hot keys and sharding

*Used to detect and serve a key whose traffic exceeds one cache node's capacity, by splitting it or caching it locally.*

A single hot key sends all of its traffic to the one node that owns it, so adding nodes cannot help until you change the key or where it is cached. Take the previous topic's case: one key carries 24,000 of the timeline's 80,000 peak reads per second, and one cache node is measured at 20,000. A celebrity's profile, a viral tweet, a flash-sale product or a global config value can each become that **hot key**. A hot key is one whose request rate exceeds what one node can serve.

The node that owns it becomes a **hot shard**, saturated while the other shards idle. Redis Cluster shows why hashing cannot split the key. It hashes each key into one of 16,384 hash slots with `CRC16(key) mod 16384` and spreads the slots across nodes. One key always lands in one slot on one node, so one key's ceiling is one node's capacity. In the running case that ceiling is 20,000 reads per second, 4,000 short of the demand.

To find hot keys, track per-key request rates. Redis `--hotkeys` and `OBJECT FREQ` (both need an LFU `maxmemory-policy`), proxy metrics, and a Count-Min sketch of key frequencies all give that signal.

The fixes differ in where the extra capacity comes from.

**Key splitting** stores N copies of the hot key under `hotkey:0..N-1` and has each client read a random copy. With N = 4, each copy carries 6,000 of the 24,000 reads per second, well under the 20,000 ceiling, provided the four names hash to slots on different nodes. Writes must fan out to all N copies, which adds write amplification and a consistency window while the copies disagree. Splitting suits keys that are read-hot and write-rare.

Local caching puts the hot key in each application process, the L1 cache, so most of its reads never reach the shared cache. Each application server absorbs its own share. Suppose the timeline's 63 application servers each keep the key for 1 s and coalesce their own misses. The shared cache then sees about 63 reads per second for that key in place of 24,000. L1 caching gives the largest read offload of any fix here, and it costs per-instance staleness. Bound that staleness with a very short TTL plus pub/sub invalidation.

A dedicated tier isolates known-hot data, such as the homepage or the trending list, on its own replicated cache pool so it cannot starve everything else. That pool is a bulkhead, a partition that stops one load from sinking the rest, and it is the same isolation idea as a cell.

Where the routing lives is a separate choice: in the client, in a proxy, or in a cluster-aware client. Facebook's mcrouter and Twitter's twemproxy are proxies that pool memcached servers, and Redis Cluster clients route each request by slot.

### Where the ring stops helping: one key, one owner

Modulo hashing, `hash % N`, is the simplest placement and remaps most keys whenever `N` changes. With uniform hashes, a key stays on its old node only when `hash % N` equals `hash % (N+1)`. That condition holds for about 1 key in N+1. Growing from N to N+1 nodes therefore keeps only `1/(N+1)` of the keys in place. Growing from 10 nodes to 11 moves about `1 - 1/11 ≈ 91%` of them. The mass miss storm that follows makes modulo hashing a poor fit for elastic fleets.

Consistent hashing, from [the previous topic](/study/system-design/scalability-and-load-balancing#load-balancing-algorithms), moves only about `K/N` of `K` keys when one of `N` nodes joins or leaves. Virtual nodes even out the ring so no single physical node owns an oversized arc, and without them the load stays uneven. Consistent hashing also needs no central coordinator. It solves rebalancing. A single key still maps to a single point on the ring, so consistent hashing never splits a hot key, and it needs key splitting or L1 caching beside it.

Replicating a hot key buys read scale and costs write fan-out plus a consistency window. L1 caching buys the most read offload and costs coherence across instances. The hot key's own read/write ratio picks between them.

> [!WARNING]
> "Consistent hashing with enough virtual nodes fixes hot keys." Virtual nodes even out how many keys each node owns. They do nothing about how many requests one key receives, because that key still hashes to one point and one owner.

The node that owns a key is a Redis or Memcached process, and the two engines differ in threading, data model and durability.

---

## Redis versus Memcached

*Used to choose between Redis's richer features and Memcached's simpler multithreaded blob caching once the pattern and hot-key fix are known.*

Redis and Memcached are both in-memory key-value stores with sub-millisecond latency. Redis adds data structures, persistence and replication, and Memcached offers multithreaded simplicity.

| Dimension              | Redis                                              | Memcached                                       |
|------------------------|----------------------------------------------------|-------------------------------------------------|
| Data model             | Rich: strings, hashes, lists, sets, sorted sets, streams, bitmaps, HLL, geo, pub/sub | Strings/blobs only (opaque values)       |
| Threading              | Historically single-threaded core (6.0 added optional I/O threads; 8.0 reworked them) | Multi-threaded — scales up on many cores natively |
| Persistence            | RDB snapshots + AOF log (optional durability)      | None (pure cache; data lost on restart)         |
| Replication / HA       | Replicas + Sentinel + Redis Cluster (sharding+failover) | None built-in (client-side sharding only)  |
| Eviction               | Many policies (LRU/LFU/random/volatile/ttl)        | LRU-based (segmented LRU per slab class in 1.5+) |
| Memory efficiency      | More overhead per key; but compact for small structs | Slab allocator, very efficient for uniform small objects; less fragmentation for pure KV |
| Scaling model          | Scale out (Cluster) or up                          | Scale out via more nodes; scale up via threads  |
| Extra features         | Transactions, Lua, pub/sub, streams, TTL per key, atomic ops, modules (search, JSON, bloom) | Simple, minimal, predictable        |
| Multithreaded throughput on huge values | Can bottleneck on single thread          | Higher raw throughput for large multi-core boxes |

Pick Redis when you need data structures, such as sorted sets for leaderboards, rate limiters, queues, pub/sub or geo queries. Pick it also when you need persistence, replication with automatic failover, or atomic server-side operations. Redis is the default modern choice and covers far more use cases.

Pick Memcached when you want a simple, multithreaded, LRU-based cache for large, uniform objects and need neither persistence nor data structures. It suits large multi-core nodes where raw throughput and RAM efficiency matter most. The classic case is a large-scale cache of query results and other derived objects, which is the workload Facebook scaled on it. Fewer knobs make its behavior predictable.

Most greenfield systems reach for Redis, because its features and failover are worth their extra moving parts whenever one of the needs above applies. Memcached wins in narrow, high-scale caches of plain blobs. Netflix built EVCache on top of Memcached and added its own replication across availability zones (multi-AZ, zone-aware). Memcached's simplicity plus that replication layer suited Netflix's very large, mostly-read workload.

A Redis or Memcached cluster usually sits in one data center or region, and users on other continents need caches placed near them.

---

## CDN edge and origin, push versus pull, cache-busting

*Used to put content near users and control edge population, freshness, variants, and deployment updates without a fleet-wide purge.*

A CDN keeps copies of your content in data centers near users, so a request from Tokyo is answered in Tokyo instead of crossing to an origin in us-east. The previous topic introduced the CDN as a set of edge caches across many locations. Its edge servers are grouped into points of presence (PoPs). The **origin** is your authoritative server or storage, such as S3 or your application. A CDN aims to cut latency by serving from a nearby PoP, to offload origin bandwidth and compute, and to absorb traffic spikes and DDoS floods.

```mermaid
flowchart LR
    User["User (Tokyo)"] --> PoP["nearest PoP (Tokyo edge)"]
    PoP -- hit --> Local["served locally (~5-20 ms)"]
    PoP -- miss --> Parent["regional/parent cache"]
    Parent -- miss --> Origin["Origin (us-east)"]
```

Many CDNs use a **tiered cache**: the edge PoP, then a regional parent or shield, then the origin. An edge miss asks the nearby parent, and only a parent miss reaches the origin. The tiers raise origin offload, the share of requests the origin never sees, and they protect the origin.

A **pull CDN** (origin-pull) caches content lazily on the first request, like cache-aside for the web. You configure the origin, and the CDN fetches and caches on demand under `Cache-Control`, `Expires` and `ETag`. Nothing is uploaded ahead, only requested content is stored, and the CDN manages itself. The first request for each object at each PoP is a slow miss at a cold edge. A viral object makes many PoPs pull from the origin at once, which a tiered cache or shield absorbs, and you control less about what sits where. Pull is the default for most websites, APIs and large long-tail catalogs, because nobody can pre-push millions of images to every PoP.

A **push CDN** (origin-push) receives content that you upload ahead of demand. Pre-positioned content has no cold-miss latency and keeps origin load predictable. Push suits large files and planned launches: game and OS updates, video-on-demand releases and big software downloads. You pay by managing what is pushed and when, by storing content that may never be requested, and by serving stale copies if you forget to re-push. Choose push for a small set of large, high-value assets known in advance with predictable demand. Live video and large files often use it.

### Telling caches what to keep: HTTP headers and purges

A response sent with `Cache-Control: max-age=3600` is fresh until its age reaches 3,600 seconds, and each cache subtracts the time the copy already spent upstream (shared caches use `s-maxage` instead when it is present). The `Age` header reports that time, and a CDN's cache-status header (such as `X-Cache` or `CF-Cache-Status`) shows whether a copy was a hit, so both tell you which layer answered. The `Cache-Control` directives each settle one property of a response:

- For freshness, `max-age=N` keeps a response fresh for N seconds, and `s-maxage` overrides it for shared caches such as a CDN.
- For storage, `public` lets shared caches store a response, `private` limits it to the browser, and `no-store` forbids storing it anywhere.
- For revalidation, `no-cache` requires a check with the origin before every use, and `immutable` means never revalidate, for fingerprinted assets.
- For stale copies, `stale-while-revalidate` serves the stale copy while refreshing it, and `stale-if-error` serves it while the origin fails.

A **conditional request** is a request the origin can answer without a body, and it revalidates a stale copy cheaply. The cache sends `If-None-Match` with the stored `ETag`, or `If-Modified-Since` with the stored `Last-Modified`. When nothing changed, the origin answers `304 Not Modified` without resending the body.

The `Vary` header tells a cache to keep separate variants per request header, such as `Vary: Accept-Encoding` or `Vary: Accept-Language`. Over-varying, for example on `Cookie` or `User-Agent`, shreds the hit ratio into per-user fragments.

A purge or invalidation API evicts an object, a path or a tag on request. Purges are eventually consistent, reaching all PoPs over seconds, and providers can rate-limit them or charge for them at scale. Tag-based purge, which Fastly calls surrogate keys, removes many related objects in one call.

Versioned URLs remove the need to purge static assets. Put a content hash or a version in the filename or the query string, such as `/static/app.9f3a1c.js` or `?v=42`. A new deploy references new URLs, so clients and PoPs fetch fresh content and nobody purges anything, while old URLs age out. The HTML page that references the new URLs must itself be short-lived or revalidated (`no-cache`), or clients keep the old page and its old URLs. Pair fingerprinted assets with `Cache-Control: immutable, max-age=31536000`, which is one year. You get the maximum hit ratio plus instant "invalidation" on deploy, and that pairing is the modern best practice for JS, CSS and images.

Edge caching now extends to edge compute. Cloudflare Workers, Lambda@Edge and Fastly Compute run logic at the PoP and can cache personalized or composed responses there. **ESI** (Edge Side Includes) builds a page from cacheable fragments and dynamic fragments. Edge KV stores and durable objects hold stateful data at the edge. CDNs also cache API and GraphQL responses, and even AI inference or RAG (retrieval-augmented generation) results, near users.

A CDN buys a large latency and offload win plus DDoS absorption. It costs another layer to invalidate, with eventual consistency, plus money for egress, requests and purges, and the risk of caching something you should not. Static, immutable content is the easy case. Dynamic or personalized content needs a short TTL, `private`, edge compute, or no caching at all.

Once copies sit in many PoPs, regions and replicas, keeping them in agreement with the database becomes a distributed-systems problem.

---

## Distributed cache consistency

*Used to bound how long a replica, a writer race, a region, or a repopulation path may serve a stale copy.*

A cache shared by a fleet and replicated across zones inherits distributed-systems problems: the cache can disagree with the database, cache replicas can disagree with each other, and concurrent writers can race. The classic race takes four steps. Reader R misses on user:42 and loads V1 from the database, then stalls. Writer W updates to V2 in the database and deletes user:42 from the cache, which is already empty. R wakes up and sets V1 in the cache. The cache now pins V1 until its TTL expires or the next write deletes it.

Delete-after-write ordering does not stop this race, because the trace above already has it. A short TTL is the first backstop, and it bounds how long a stale V1 can survive. **Compare-and-set (CAS)**, such as memcached's `gets/cas`, makes a set fail when the entry changed after the reader fetched it, so a slow reader cannot overwrite fresher data. That covers the variant where the entry still exists. When the entry is empty, as here, R's miss gives it no CAS token to compare, so R falls back to a plain set and CAS cannot protect it. The empty-entry case needs one more tool. Facebook's leases cover it, because the writer's delete voids the token that R would need for its set.

### Beyond one cache: replicas, dual writes and regions

A user renames their profile, reloads, and sees the old name, because the read went to an EVCache or Redis replica that has not received the write yet. Replicated caches copy writes asynchronously. A read from a lagging replica can therefore return stale data and break **read-your-writes**, the guarantee that a user sees their own update. Monitor replication lag, route read-your-writes traffic to the primary, or keep a session on one replica.

Most caches offer eventual consistency by design. Strong consistency, where every read sees the latest write, needs coordination that adds latency and cuts throughput, which defeats the reason for having a cache. Choose the weakest consistency the product tolerates, and make the staleness bound explicit with a TTL.

Writing the database and the cache as two independent operations is a **dual write**, and the pair is not atomic, so a crash between the two leaves them inconsistent. Prefer a single source of truth. Either write the database and then invalidate, as cache-aside does, or drive cache updates from the database log with CDC, so one ordered stream carries every change.

Leases and single-flight also reduce inconsistent concurrent repopulation, because fewer readers race to fill the same entry.

Across regions, you choose between two designs. A cache per region, filled locally, accepts divergence between regions for the lowest latency. A global invalidation bus, CDC or Kafka fan-out that purges every region on each write, is more consistent and needs more infrastructure. Regional isolation, as with cells, limits the blast radius of a bad entry.

Stronger consistency, through leases, CAS, synchronous replication or primary reads, costs latency, throughput and complexity. Weaker consistency, through asynchronous replicas or TTL alone, is fast and simple and serves stale data. The design lever is the **acceptable staleness window**, the maximum age of data the product accepts. Pin it to a product requirement, such as "prices may be up to 60 s stale", and engineer to it, instead of chasing strong consistency the product does not need.

Some data fails every staleness window the product could accept, and that data should stay out of the cache.

---

## What not to cache

*Used to exclude data that fails the staleness, sharing, or reuse test before a pattern is chosen.*

Some data should never be cached, or cached only with strict controls, because a stale or misplaced copy causes a wrong outcome, a leak, or cost with no benefit. A stale account balance, or a permission served from cache after its revocation, produces a wrong business outcome. Each case below fails one of three tests: a stale copy is unacceptable, a shared copy is unsafe, or the copy is never reused.

A stale copy is unacceptable for data with strict freshness needs: account balances, inventory at zero, real-time stock and trading prices, and auth or permission decisions right after a revocation. Transaction-bound state fails the same test. This includes reads inside a transaction and the truth behind a distributed lock, because the cache cannot join the transaction. Rapidly changing data fails it too: if data changes every 2 s and needs a 1 s TTL, the cache mostly serves misses. Skip that cache, or use write-through with tight bounds. Error responses fail the test over long periods. Caching a 5xx for a long time turns a blip into an outage, so a negative cache for errors needs a very short TTL.

A shared copy is unsafe for sensitive or personalized data at a shared layer. Never cache authenticated, per-user or secret responses in a shared cache such as a CDN or proxy without `private` or `no-store`. The canonical bug is one user seeing another user's data, a leak of shared PII (personally identifiable information). Use `private` for browser-only caching, or do not cache. Legally or compliance-restricted data fails the same test whenever a stale or misplaced copy is itself a violation, as under some PII and data-residency rules.

A copy that is never reused is pure cost. Search results with huge cardinality, one-off reports and payloads unique to each request have a hit ratio near 0, so you pay memory and complexity for no benefit.

Every cache adds a consistency risk, an invalidation burden, failure modes to plan for (the cache going down, a stampede, a poisoned entry, meaning a wrong or malicious response stored under a key that other users then receive), and memory and operating cost. Cache when reuse is high, staleness is tolerable, and the source is expensive. Skip the cache when reuse is low, freshness is critical, or the data is sensitive at that layer.

> [!INTERVIEW]
> Which data in this design should we NOT cache, and which of the three tests does each item fail?

The patterns, layers and exclusions above combine into one decision per class of data.

---

## Trade-offs and when to use what

*Used to state one write pattern, one layer, one TTL, and one failure behavior per class of data.*

Choose the write pattern by the read/write profile, the layer by who shares the data, and the TTL by how much staleness the product accepts. The table maps each read/write profile to a write pattern.

| Situation                                            | Recommended pattern                         | Why                                            |
|------------------------------------------------------|---------------------------------------------|------------------------------------------------|
| Read-heavy, some staleness OK, generic KV            | Cache-aside + short TTL                     | Simple, resilient, memory-efficient default    |
| Must read your own writes immediately                | Write-through (or write DB then set on same path) | Cache stays fresh with the write         |
| Extremely write-heavy, loss-tolerant (counters)      | Write-back (behind a durable log)           | Coalesces writes, lowest write latency         |
| Written often, read rarely                           | Write-around + cache-aside reads            | Avoids polluting cache with cold write data    |
| Clean read interface, centralized loader             | Read-through                                | App code simplicity                            |

Where to cache follows from who shares the data and how far away the users are:

- Static assets, global content and latency-sensitive users worldwide go on a CDN with versioned URLs and a long immutable TTL.
- Expensive computed or database results shared across the fleet go in a distributed cache (Redis or Memcached) with cache-aside.
- Ultra-hot keys, or anything needing per-instance speed, add a local L1 cache (Caffeine) with a short TTL and pub/sub invalidation.
- Per-user data that is safe only on the client goes in the browser cache with `private`.

Four levers pull against each other:

- Consistency costs latency and money, because fresher data needs more coordination and lowers the hit ratio.
- Hit ratio costs freshness, because a longer TTL raises the hit ratio and serves older data.
- Hit ratio costs memory, because more RAM or more nodes raise it, with diminishing returns.
- Resilience costs complexity, because stampede protection, CDC and leases each add moving parts.

Before shipping a cache, check how it fails:

- Cache down: does the system degrade to slower reads, or fall over from database overload? Add stampede protection, load shedding, circuit breakers and request coalescing.
- Mass expiry or a cold start: jitter TTLs, warm the cache, and use SWR.
- Hot key: add L1 caching, key splitting and isolation.
- Poisoning, or a wrong `Vary` or `private`: a correctness and security bug at shared layers.
- Invalidation miss: a short TTL as a backstop, plus CDC.
- Replica lag: route read-your-writes traffic to the primary.

Each row above settles the opening bet, a stale read against a slow read, for one class of data. A cache design is complete when each cache states its hit ratio, its staleness bound, and what happens when it fails.

---

## Common interview follow-up questions

1. "You added a Redis cache and the DB still fell over during a spike. Why?"
   (Stampede on a hot key expiring; fix with single-flight/lock + jitter + SWR.)
2. "How do you keep the cache consistent with the DB on writes?" (Cache-aside
   delete-after-write + short TTL; escalate to CDC/leases when needed; discuss
   the race window.)
3. "A celebrity posts and one node is at 100% CPU while others idle. What's
   happening and how do you fix it?" (Hot key/hot shard; L1 cache, key splitting,
   isolation.)
4. "When would you choose Memcached over Redis?" (Pure multithreaded blob cache
   at huge scale, no persistence/structures needed.)
5. "How do you invalidate a CDN when you deploy new JS?" (Versioned/fingerprinted
   URLs + immutable long TTL, so no purge is needed; contrast with the purge API's
   eventual consistency.)
6. "Push vs pull CDN for a video launch vs a long-tail image catalog?"
   (Push for known large launch assets; pull for the long tail.)
7. "What should you NOT cache, and why?" (Sensitive per-user data at shared
   layers, strict-freshness financial data, low-reuse payloads.)
8. "LRU vs LFU for a system with periodic batch scans?" (LFU or W-TinyLFU for
   scan resistance; plain LRU gets polluted.)
9. "Estimate the cache memory and node count for 100M items × 2 KB with a target
   hit ratio." (Back-of-envelope: working set size, here 100M × 2 KB = 200 GB
   before overhead; per-node RAM, replication factor, headroom.)
10. "Your invalidation events are dropped occasionally. How do you stay
    correct?" (Short TTL backstop, idempotent/versioned keys, reconcile via CDC.)
11. "How does consistent hashing help, and what does it NOT solve?" (Minimal
    reshuffle on membership change; does not fix a single hot key.)
12. "Write-through vs write-back for a like/view counter?" (Write-back to
    coalesce, backed by a log for durability; write-through would hammer the DB.)

---

## References

- Phil Karlton, quoted: "There are only two hard things in Computer Science: cache
  invalidation and naming things."
- Alex Xu, *System Design Interview* Vol. 1 & 2, and ByteByteGo blog/newsletter
  (caching, CDN, consistent hashing chapters). https://bytebytego.com
- Martin Kleppmann, *Designing Data-Intensive Applications* (DDIA): replication,
  consistency, and derived-data/CDC concepts.
- Nishtala et al., "Scaling Memcache at Facebook", NSDI 2013 (leases, delete
  semantics, thundering herd). https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170_update.pdf
- Netflix Tech Blog: EVCache (Memcached-based, multi-AZ). https://netflixtechblog.com/announcing-evcache-distributed-in-memory-datastore-for-cloud-c26f4e11f745
- Redis docs: eviction (`maxmemory-policy`), Redis Cluster hash slots (16384),
  clustering & hash tags. https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/
  and https://redis.io/docs/latest/develop/reference/eviction/
- Redis docs: the `SET` command and its `NX` and `PX` options. https://redis.io/docs/latest/commands/set/
- Redis vs Memcached comparison. https://redis.io/docs/latest/develop/get-started/faq/
- memcached protocol (`gets`, `cas`, and `NOT_FOUND` for a missing item).
  https://github.com/memcached/memcached/blob/master/doc/protocol.txt
- Vattani, Chierichetti, Lowenstein, "Optimal Probabilistic Cache Stampede
  Prevention" (XFetch / early recomputation), VLDB 2015.
- Ben Manes, Caffeine cache & W-TinyLFU. https://github.com/ben-manes/caffeine
- Yang et al., "FIFO queues are all you need for cache eviction" (S3-FIFO),
  SOSP 2023.
- Cloudflare Learning Center: CDN, caching, cache-control, purge, tiered cache.
  https://www.cloudflare.com/learning/cdn/
- Fastly docs: surrogate keys / tag-based purge, instant purge.
- AWS docs: CloudFront (origin shield, cache behaviors), ElastiCache
  (Redis/Memcached), DAX (DynamoDB Accelerator, read/write-through).
- MDN Web Docs: HTTP caching (`Cache-Control`, `ETag`, `Vary`,
  `stale-while-revalidate`). https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching
- The system-design-primer (GitHub): caching patterns section.
  https://github.com/donnemartin/system-design-primer
- YouTube: ByteByteGo "Top caching strategies"; Gaurav Sen "Caching / Consistent
  Hashing"; Hussein Nasser "Caching pitfalls / CDN"; Jordan has no life (system
  design consistency & caching series).
