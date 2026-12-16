# Caching and CDN

Imagine that 1,000 people ask for the same user profile. You could query the database 1,000 times. Or you could query it once, keep the answer somewhere faster, and reuse that answer.

That reusable copy is a **cache**. The authoritative database remains the source of truth. A content delivery network, or CDN, applies the same idea to content served from locations near users.

Caching solves two common problems. It reduces the time a user waits. It also reduces work for the system that produces the answer. But a copy can fall behind the source. Every cache design must therefore answer three questions: Who fills the copy? Who updates or removes it? What happens when it is missing or wrong?

We will use the timeline from the previous topic as a running example. It serves 200M daily active users and reaches 80,000 reads per second at peak. A 95% cache hit ratio leaves 4,000 reads per second for the database. One hot key receives 24,000 reads per second, although its cache node can serve only 20,000. [Hot keys and sharding](#hot-keys-and-sharding) explains how to close that gap.

A cache can cut database load by 90% or more. On a suitable workload, it can turn a 200 ms p99 into 2 ms and let a small fleet serve millions of queries per second. Those are possible outcomes, not guarantees. They depend on which requests hit, how misses behave, and where the time was spent.

Every cache is a second, derived copy of data. Keeping derived copies is often described as denormalization. It introduces consistency problems, invalidation work, and failures such as stampedes, hot keys, split brain, and cache poisoning. The useful design question is: How much staleness can this particular piece of data tolerate in exchange for faster, cheaper reads?

---

## Latency numbers and why we cache

Suppose a product page needs a database query that takes 50 ms. A cached answer takes 1 ms. If many people request the same product, reusing that answer saves nearly all the query time on those requests.

There are two main sources of that saving:

- The cache avoids work. It can skip a database query, a disk read, an expensive calculation, or page rendering.
- The cache avoids distance. A nearby CDN can answer without sending the request across an ocean.

### Why a small cache can help a large dataset

Most systems do not receive equal traffic for every item. A few products, profiles, or posts receive a large share of reads. This uneven distribution is called **skew**.

You may hear Zipfian distribution, the 80/20 rule, or power-law distribution used to describe this shape. They are related ways to discuss popularity concentration. They do not mean that every workload follows exactly the same formula or exactly an 80/20 split.

The practical result is simple. If a small set receives most reads, keeping that set in memory can answer most requests. The cache does not need to hold the entire database. It needs to hold the useful **working set**: the items being reused during the period that matters.

### Put the latency numbers in order

These are rough planning values, often called the "Jeff Dean numbers," updated for 2020s hardware. Use them to compare orders of magnitude. Measure your hardware, queries, network path, and load before sizing a system.

| Operation | Approximate latency | What it tells you |
|---|---|---|
| L1/L2 CPU cache reference | ~1 ns | On-core access is extremely fast; actual L1 and L2 costs differ. |
| Main memory (RAM) reference | ~100 ns | A local memory access avoids storage and network trips. |
| Read 1 MB sequentially from RAM | ~3–10 µs | Sequential memory access is fast. |
| SSD random read | ~16–100 µs | NVMe devices can be faster; storage still has a cost. |
| Redis/Memcached GET, same DC | ~0.2–1 ms | Network and system-call overhead often dominate. |
| Round trip within one datacenter | ~0.5 ms | Even a nearby remote cache has network latency. |
| Spinning-disk seek | ~5–10 ms | Random mechanical movement is expensive. |
| RDBMS indexed query | ~1–10 ms | Query cost varies widely and rises under load. |
| Round trip from US East to Europe | ~80–100 ms | Geographic distance creates a large latency floor. |
| Round trip from the US to India/Australia | ~150–250 ms | This is a major reason to use a CDN or edge service. |

A 100 ns memory reference is about 100,000 times faster than a 10 ms disk seek. A 0.5 ms datacenter round trip is about 200 times faster than a 100 ms intercontinental round trip. These ratios compare the named operations. They do not imply that an entire cached API request becomes that many times faster.

```mermaid
flowchart TD
    Request["Request arrives"] --> Near{"Can a nearby copy answer?"}
    Near -->|Yes| Edge["CDN hit: avoid the distant origin"]
    Near -->|No| App["Request reaches the application"]
    App --> Cached{"Is the result in memory?"}
    Cached -->|Yes| Memory["Memory hit: avoid query or computation"]
    Cached -->|No| Backend["Read or compute at the backend"]
```

A CDN and an application cache therefore solve different parts of the same request. One saves distance. The other saves backend work. A system may need both.

### Calculate what the hit ratio buys

The **hit ratio**, `h`, is the fraction of lookups answered by the cache. A 95% hit ratio means that 95 out of 100 lookups find a usable copy. The remaining five are misses.

For a simple average-latency model:

```text
Average latency = h × L_hit + (1 - h) × L_miss

h      = hit ratio
L_hit  = total latency of a request that hits
L_miss = total latency of a request that misses
```

Here, `L_miss` must include the cache lookup and the backend work on the miss path. If you have measured only the backend query time, add the other work before using it in the formula.

With `h = 0.95`, `L_hit = 1 ms`, and `L_miss = 50 ms`:

```text
0.95 × 1 + 0.05 × 50 = 3.45 ms
```

The 5% of requests that miss contribute 2.5 ms of that 3.45 ms. A small fraction of slow requests can dominate the average.

Raise the hit ratio to 99%, keeping the same path latencies:

```text
0.99 × 1 + 0.01 × 50 = 1.49 ms
```

Each added percentage point saves 0.49 ms in this model. The absolute saving is constant. The relative improvement gets larger as the remaining average gets smaller. Saving 0.49 ms is about one seventh of 3.45 ms, but about one third of 1.49 ms.

This formula describes the mean. It does not calculate p99. If enough requests still take the slow path, tail latency can remain high even when the average looks excellent. Measure hit ratio, miss latency, and tail latency separately.

---

## Cache layers from client to database

Open a website twice. The second visit may reuse a browser copy without contacting a server. If the browser needs the file, a nearby CDN may have it. If the request reaches the application, Redis may still save a database query.

These are separate caches. Each has a different owner, sharing scope, and freshness policy.

A **TTL**, or time to live, specifies how long a cached entry may remain usable under its expiry policy. After expiry, the cache must reload, revalidate, or apply an explicit stale-serving rule. A TTL is usually measured from insertion or refresh. It is not automatically the age of the underlying database value.

```mermaid
flowchart TD
    Browser["1. Browser or mobile client"] --> CDN["2. CDN edge"]
    CDN --> Proxy["3. Reverse proxy or gateway"]
    Proxy --> Local["4a. Application L1: local process memory"]
    Local --> Shared["4b. Application L2: Redis or Memcached"]
    Shared --> DB["5. Database buffer pool or derived read data"]
    DB --> OS["6. OS page cache"]
    OS --> Disk["Persistent storage"]
```

This diagram is a map of possible layers. A real request does not always traverse every box. Some layers sit on different machines, and a hit can end the search early.

### Client cache: save the entire network trip

Browsers and mobile apps can store copies in memory or on disk. HTTP caching uses headers such as `Cache-Control`, `ETag`, and `Expires`. Service Workers can implement their own caching rules. `localStorage` can also hold application data, but it does not automatically obey HTTP cache headers or expire entries.

A browser hit costs no network request. This makes it useful for static assets and user-specific data that is safe to store on that device. The copy is usually private to the user's browser profile. It does not reduce shared computation for other users unless they also cache their own copies.

The difficult part is control. A server cannot reliably reach every browser and force-delete a copy that it already handed out. For future loads, it can change the resource URL. This is **cache-busting**. An application or Service Worker may manage its own storage, but offline clients still cannot receive an immediate instruction.

### CDN: save geographic distance

A CDN stores content in many locations around the world. These locations are called **points of presence**, or PoPs.

The CDN can serve static assets and suitably cacheable API responses near users. This reduces cross-region latency and origin bandwidth. Because the cache is shared, its key and headers must keep private responses from being reused for another user. Purging all PoPs takes time.

### Reverse proxy: absorb bursts before the application

Nginx, Varnish, and Apache Traffic Server can cache responses in front of an application. A reverse proxy usually serves one datacenter or region.

It can use **microcaching**: a very short TTL, such as 1 s. Suppose many users ask for the same public homepage. Reusing it for one second can collapse a burst of requests into roughly one origin fetch per key per proxy cache, when requests are coalesced. This works only if those users may safely receive the same response.

### Application cache: choose local speed or fleet sharing

An in-process cache lives in the application's own heap. Java examples include Caffeine and Guava. There is no network hop. Access can be extremely fast, though a complete lookup costs more than a single RAM reference.

Each application instance has its own copy. With 63 instances, there may be 63 different copies of `user:42`. Updating one does not update the others.

A distributed cache, such as Redis or Memcached, is shared across the application fleet. It adds a network hop, but all instances can reuse the same entries. It also normally survives an application deployment, because it runs separately. That does not mean it survives its own restart without replication or persistence.

Borrowing CPU-cache terminology, teams often call the local tier L1 and the shared tier L2.

### Database and OS caches: remember what already exists

The database already caches hot data pages. Examples are PostgreSQL `shared_buffers` and the InnoDB buffer pool. A database query may therefore read RAM rather than disk.

Some engines also have query-result caches. Materialized views store precomputed results. Read replicas hold additional database copies that can serve reads. Views and replicas are related ways to speed reads, but their refresh and consistency rules differ from a simple key-value cache.

The operating system also keeps recently accessed file pages in its page cache. This lets file and storage reads avoid physical I/O. It is the sixth layer in the diagram.

### Choose freshness separately at each layer

A copy near the user can save more of the request path. It is also often harder to invalidate across all users and locations. A server-side copy gives you more central control, but the request has already paid some network cost to reach it.

Do not assign one TTL to the entire system by habit. A browser asset may be immutable for a year. A CDN API response may live for seconds. An application's local profile copy may live for one second. Each value should come from the data's reuse and staleness requirements.

Also check how those TTLs interact. If one cache reloads an old value from another and gives it a fresh TTL, the upper layer can extend staleness. HTTP age accounting and application version checks help avoid this problem.

---

## Cache-aside (lazy loading)

Suppose your application needs `user:42`. It checks Redis first. If Redis has no entry, the application reads the database and puts a copy in Redis for the next request.

This is **cache-aside**, also called lazy loading. The application owns the loading logic. The database does not need to know that the cache exists.

### Follow one read and one write

```text
read(k):
  entry = cache.get(k)
  if entry is missing:
    value = db.get(k)
    cache.set(k, value, ttl)
    return value
  return entry.value

write(k, value):
  db.put(k, value)       # commit the source first
  cache.delete(k)       # invalidate the old copy
```

Use an explicit missing marker if `null` is a valid cached result. Otherwise a cached "not found" value may be mistaken for a miss.

```mermaid
sequenceDiagram
    participant A as Application
    participant C as Cache
    participant D as Database
    A->>C: GET user:42
    alt Entry exists and is usable
        C-->>A: Cached profile
    else Entry is missing
        C-->>A: Miss
        A->>D: Read user:42
        D-->>A: Profile
        A->>C: SET profile with TTL
    end
```

Only requested data enters the cache. This makes cache-aside memory-efficient for a large dataset with a smaller working set. It is a common default for web applications, and Facebook's memcache design uses this general approach.

### Why delete after a write instead of setting the new value?

Setting the new value sounds helpful. The problem is that database writes and cache writes can complete in different orders.

Suppose writer A stores name V1 and writer B stores the newer name V2:

```mermaid
sequenceDiagram
    participant A as Writer A
    participant B as Writer B
    participant D as Database
    participant C as Cache
    A->>D: Store V1
    B->>D: Store V2
    B->>C: SET V2
    Note over A,C: A was delayed after its database write
    A->>C: SET V1
    Note over D,C: Database has V2, but cache now has V1
```

The older writer arrived at the cache last. A plain `SET` does not know that its value is old.

A `delete` carries no old value that can overwrite a newer one. It is also **idempotent**: deleting the same key twice still leaves it absent. A later read can reload the source of truth. Facebook's "Scaling Memcache" paper combines delete-based invalidation with leases, which control who may refill a missing entry.

### What cache-aside costs

A miss performs a cache lookup, a database read, and a cache fill. That is up to three remote operations when the application waits for the fill. The first request after eviction is therefore slower. An application deployment also makes local caches cold; a separately running shared cache may stay warm.

Every write path must invalidate the right keys. An administrative script, another service, or a bulk job can forget. Derived keys make the problem harder: changing one profile may affect both `user:42` and a cached team list.

Delete-after-write also leaves a reader race. A reader can load V1 before a write, pause, and fill the cache with V1 after the writer has committed V2 and deleted the key. A short TTL limits how long that newly inserted copy is retained. It does not prevent the race. [Distributed cache consistency](#distributed-cache-consistency) traces it and explains CAS and leases.

The database and cache delete are separate operations too. If the process crashes between them, invalidation may never happen. Retrying invalidation, using CDC, and retaining a TTL reduce that risk.

### When to use it

Choose cache-aside for read-heavy data that tolerates some staleness. It works with almost any datastore and keeps the cache optional.

If the cache fails, the application can fall back to the database. That is safe only if the database can handle the extra load or the application limits it. A cache that normally absorbs 95% of traffic can expose the database to 20 times its usual read load when it disappears.

If the product requires every read after an acknowledged write to see that write, basic cache-aside is insufficient. You need stronger coordination or a read path that bypasses stale copies.

---

## Read-through and write-through

With cache-aside, each caller handles a miss. With **read-through**, a cache library or service handles it. With write-through, that layer also sends writes to the database before acknowledging them.

These describe two different choices. Read-through answers, "Who loads a missing value?" Write-through answers, "When does a write reach the database?" They can be used together.

### Read-through: put loading in one place

The application calls `cache.get(k)`. On a hit, the cache returns the value. On a miss, its loader reads the database, stores the result, and returns it.

```mermaid
sequenceDiagram
    participant A as Application
    participant C as Cache layer and loader
    participant D as Database
    A->>C: GET user:42
    C->>D: Load profile on miss
    D-->>C: Profile
    Note over C: Store the result with its TTL
    C-->>A: Profile
```

The application sees one read interface. Loading logic lives in one place. NCache, Ehcache, and AWS DAX, the DynamoDB Accelerator, provide forms of this behavior.

A cold miss is still slow. Moving the loader does not remove the database read. It also couples the application to a library or service that understands how to load its data. Redis and Memcached do not automatically become read-through caches merely because an application uses them; a wrapper or service must supply that behavior.

### Write-through: wait for the database before success

The application calls `cache.put(k,v)`. The cache layer writes the database synchronously and updates its copy. It reports success only after the required work succeeds.

```mermaid
sequenceDiagram
    participant A as Application
    participant C as Write-through layer
    participant D as Database
    A->>C: PUT user:42 = V2
    C->>D: Write V2 synchronously
    D-->>C: Commit succeeded
    Note over C: Update or reconcile the cached item
    C-->>A: Acknowledge success
```

This sequence shows database-first ordering. Implementations differ. Some coordinate the cache write differently. The defining property is that a successful acknowledgement does not precede the database write.

Write-through can make a freshly written item available to subsequent reads on the same coordinated path. That is useful for user profiles and sessions that are read again immediately.

But it is not automatically a transaction across two systems. If the database commits and the cache update fails, the layer must invalidate, repair, or prevent a stale read. If it writes the cache first and the database fails, it must roll back or remove that copy. Concurrent writers also need ordering or version checks.

So **read-after-write consistency** is a property of the complete implementation and read route. It is not guaranteed by the pattern's name. A lagging replica, an old L1 copy, or a bypassing script can still return stale data.

AWS DAX illustrates this distinction. Its item cache supports read-through and write-through, but cached query results have separate expiry behavior. Updating an item does not make every cached query result immediately fresh.

### Decide whether the extra work is useful

Every write now pays for the database path and cache maintenance. Writes are slower than a cache-only acknowledgement. They can also fill memory with items that nobody reads.

That unnecessary cache work is a form of **write amplification**: one logical write causes additional writes. Write-through is attractive when the value is likely to be read soon. For bulk imports and rarely read data, write-around avoids much of that cost.

Keep a TTL as a recovery mechanism even with write-through. It helps clear mistakes caused by bugs, failed repairs, or writes that bypass the coordinated path.

---

## Write-back (write-behind)

Imagine a view counter receiving 10,000 increments. Writing the database 10,000 times may be wasteful if users only need an approximate, slightly delayed count.

**Write-back**, also called write-behind, accepts writes into the cache and updates the database later. The application receives an acknowledgement before the database has the new value. During that interval, the cache or its durable backing log holds the newest state.

```mermaid
sequenceDiagram
    participant A as Application
    participant C as Write-back cache
    participant F as Background flusher
    participant D as Database
    A->>C: Update counter
    C-->>A: Acknowledge now
    Note over C: Track the key as dirty
    F->>C: Collect pending changes
    C-->>F: Latest values or accumulated deltas
    F->>D: Flush a batch later
```

A **dirty** key has a change that has not yet reached the database.

### Why batching helps

The flusher can combine repeated changes to one key. This is called **coalescing**.

For one counter, 10,000 increments might become one SQL `UPDATE` that adds 10,000. For a value repeatedly replaced, only the latest replacement may need flushing. These operations have different semantics. The flusher must preserve the final result and avoid applying the same increment twice after a retry.

Write-back therefore gives low write latency, absorbs short write spikes, and reduces database work. Metrics, view counts, likes, telemetry, leaderboards, and other write-heavy buffers are common candidates when their loss and delay requirements allow it.

### Follow the failure window

Suppose the cache acknowledges a write and then crashes before flushing. If that was the only copy, the acknowledged write is gone.

Persistence, replication, or a durable log can reduce this risk. Kafka is an example of an append-only replicated log used behind a buffering layer. For an acknowledged write to be durable through that log, the required log acknowledgement must happen before the client receives success. Adding a log only after the acknowledgement leaves a loss window.

The same distinction appears inside databases. They often acknowledge a transaction after its write-ahead log is durable, even though dirty data pages reach their final locations later. The OS page cache and RDBMS dirty-page flushing both use write-back ideas. Their durability depends on the surrounding protocol, not on RAM alone.

### What the design must handle

The database lags behind the cache. Analytics or services reading it directly will see older data. The flusher also needs retry logic, write ordering, dirty-key tracking, and a way to recover pending work after failure. Otherwise a failed batch or out-of-order flush can silently lose changes.

Use write-back when low latency and write coalescing matter more than immediate database visibility. For a financial ledger, a bare volatile cache is not sufficient. If no acknowledged write may be lost, the acknowledgement path needs the required durable storage or replication guarantees.

---

## Write-around

Suppose a nightly job imports millions of catalog rows with PostgreSQL `COPY`. Most of those rows will not be read this week. Putting them all in Redis would evict items that users actually need.

**Write-around** sends writes directly to the database. It does not populate the cache just because a write occurred. The read path can still use cache-aside or read-through.

```mermaid
flowchart LR
    Import["Bulk import or write"] --> DB["Database"]
    Reader["Later read"] --> Cache{"Cached?"}
    Cache -->|Hit| Return["Return cached value"]
    Cache -->|Miss| DB
    DB --> Fill["Fill cache only when read"]
```

This avoids **cache pollution**: spending memory on cold entries and pushing out hot ones. It suits write-once, read-rarely data, logging, bulk imports, and time-series ingestion.

Bypassing population does not mean bypassing correctness. If an update changes an item that is already cached, invalidate or refresh that old copy. Otherwise write-around leaves a stale hit. For a new or invalidated item, the first later read misses and pays the database cost.

If a subset of imported data will be read immediately, treat it separately. That subset may justify warming or write-through while the rest stays on write-around.

### Pattern comparison

Read-through and cache-aside describe loading. Write-through, write-back, and write-around mainly describe writing. They are not five mutually exclusive choices.

| Pattern | Write latency | Read after a write | Staleness risk | Memory use | Durability of the acknowledged write | Typical use |
|---|---|---|---|---|---|---|
| Cache-aside | Database write plus invalidation | Usually a miss after deletion; races remain | Refill races and failed invalidation | Only requested data | Database is the source of truth | Default read-heavy web workload |
| Read-through | Determined by its paired write pattern | Determined by the write and invalidation path | Same loading races as cache-aside unless coordinated | Only requested data | Determined by the write path | Central loader, DAX-style read interface |
| Write-through | Waits for database and cache maintenance | Fresh hit when the implementation and read route enforce it | Low with coordination; bypasses and partial failures remain | May cache every write | Database is written before success | Frequently reread profiles and sessions |
| Write-back | Low for a cache-only path; durable logging adds cost | Fresh at the updated cache; database lags | Lag, out-of-order flushes, or loss | Holds pending writes | Risky without durable acknowledgement | Counters and high write throughput |
| Write-around | Database write plus any required invalidation | Miss for a new or invalidated item | Old copies remain unless invalidated | Only requested data | Database is written synchronously | Imports and rarely reread data |

A mature system can use cache-aside reads, write-around for imports, and write-through for a small, frequently reread subset. Choose per class of data. Look at its read/write ratio, chance of reuse, staleness tolerance, and durability requirement.

> [!INTERVIEW]
> A system stores user profiles, a like counter, and a nightly catalog import. Profiles may suit coordinated write-through. The counter may suit logged write-back. The import may suit write-around. Explain which freshness, reuse, or durability requirement drives each choice.

---

## Eviction policies (LRU, LFU, FIFO, TTL, and variants)

Suppose your cache has room for three entries: A, B, and C. A request brings in D. Which existing entry should leave?

An **eviction policy** answers that question. It chooses a victim when memory is scarce. The goal is to remove something that future requests are unlikely to need.

**Expiry** answers a different question: Is this copy still allowed to be used? An expired item may need refreshing even when memory is plentiful. A useful item may be evicted even when its TTL has not expired.

```mermaid
flowchart TD
    Entry["Cached entry"] --> Age{"Has its TTL expired?"}
    Age -->|Yes| Expire["Expiry: reload or revalidate"]
    Age -->|No| Full{"Is there memory pressure?"}
    Full -->|No| Keep["Keep the entry"]
    Full -->|Yes| Policy["Eviction policy chooses a victim"]
```

### Start with recency, frequency, and insertion order

| Policy | Evidence it uses | Victim | Example weakness |
|---|---|---|---|
| LRU: least recently used | Time of the last access | Entry untouched for the longest time | A one-time scan can evict the hot set. |
| LFU: least frequently used | Access frequency | Least frequently accessed entry | Yesterday's popular item can keep an inflated count. |
| FIFO: first in, first out | Insertion order | Oldest inserted entry | A frequently used item still leaves when its turn arrives. |
| Random | No access history | Randomly chosen entry | It can discard a valuable hot item by chance. |

For the three-entry cache, suppose A was inserted first but used just now. B was last used an hour ago. C has been requested only once. FIFO would choose A. LRU would choose B. LFU would choose C, assuming its count is the lowest.

LRU is often implemented with a hash map and a doubly linked list. The map finds an entry, and the list tracks recency. Reads and updates can each be O(1). The cost is that hits also update ordering information.

A batch job or crawler can read thousands of entries once. LRU treats those recent reads as valuable and may evict the truly popular items. This is **scan pollution**. A policy that avoids it has good scan resistance.

LFU is useful when popularity is stable and skewed. A one-time scan gives each cold item only a small count. But frequency must age. Otherwise an item popular yesterday can remain after demand disappears. **Decay** gradually reduces old counts so new popularity can win.

Plain FIFO is simple and cheap. It ignores reuse, so it can make poor choices. Random eviction is also cheap and can work reasonably well when requests are nearly uniform and history gives little predictive value.

### Why more advanced policies exist

The advanced policies try to get better hit ratios without expensive work on every hit:

- **CLOCK** approximates LRU. Entries have reference bits. A rotating pointer gives recently used entries another chance, rather than moving them on a linked list for every access. Databases and operating systems use this family of techniques.
- **CLOCK-Pro** adds LIRS-style history about reuse distance. Reuse distance describes how much other data is accessed between repeated uses of an item. This helps distinguish reusable data from a scan.
- **S3-FIFO**, introduced in 2023, uses three FIFO queues: a small queue for new objects, a main queue for reusable objects, and a ghost queue that remembers identifiers of recently evicted objects. It uses limited access information while avoiding LRU-style list movement on each hit. FIFO-based designs can therefore outperform plain LRU on many modern workloads. That is a measured workload result, not a promise for every workload.
- **W-TinyLFU** combines a small LRU admission window with a frequency-based admission decision. The window gives new entries a chance. The frequency estimate helps decide whether a new entry deserves to replace an established one. Caffeine uses this family of policies for high hit ratios and scan resistance with low overhead.
- **ARC**, the Adaptive Replacement Cache, adjusts its balance between recent and frequent entries as traffic changes. ZFS uses ARC. **2Q** also separates entries seen once from entries that demonstrate reuse.

**Admission** is the decision to let an item into the useful cache space. Eviction is the decision about what leaves. Improving admission can stop a scan from polluting the cache in the first place.

A **Count-Min sketch** is a compact table of counters that estimates key frequencies without retaining a full exact counter map. It is a useful way to understand approximate frequency tracking. TinyLFU implementations use compact frequency sketches; their exact layout is implementation-specific.

Redis LFU uses a different mechanism: a probabilistic counter stored per key, with time-based decay. Do not assume Redis maintains Caffeine's admission window or a Count-Min sketch.

### TTL is still needed

LRU and LFU answer memory questions. They do not know that a user's profile changed in the database. A frequently accessed stale profile might remain indefinitely without invalidation or expiry.

Set a TTL as a backstop. A missed invalidation then has a chance to recover. Expiry can also free memory, but TTL alone does not choose the best victim when many unexpired entries fill the cache.

A short TTL tends to improve freshness and increase misses. A long TTL tends to improve reuse and allow older copies. Choose it per kind of data. To claim a strict staleness bound, also account for source lag, delayed fills, layered caches, and any stale-serving grace period.

### Read Redis policy names correctly

Redis configures eviction using `maxmemory-policy`. When memory reaches `maxmemory`, that policy governs how the server handles pressure.

| Redis policy | Eligible entries | Behavior |
|---|---|---|
| `noeviction` | None | Rejects commands that need additional memory rather than evicting entries. |
| `allkeys-lru` | All keys | Evicts by approximate recency. |
| `allkeys-lfu` | All keys | Evicts by approximate frequency with decay. |
| `allkeys-random` | All keys | Evicts randomly. |
| `volatile-lru` | Only keys with a TTL | Uses approximate recency among those keys. |
| `volatile-lfu` | Only keys with a TTL | Uses approximate frequency among those keys. |
| `volatile-random` | Only keys with a TTL | Chooses randomly among those keys. |
| `volatile-ttl` | Only keys with a TTL | Prefers the key closest to expiry. |

If there are no eligible TTL-bearing keys, `volatile-*` policies cannot find a victim. Commands that require more memory can fail, as with `noeviction`.

Redis uses approximation rather than maintaining an exact global ranking. Its LRU sampling setting defaults to 5 samples. Sampling saves CPU and bookkeeping; increasing it can improve the approximation at additional cost. LFU also uses sampling and approximate counters.

For quickly changing news or trends, recency is a useful signal. For stable reference data, frequency is often more useful. In Java applications, Caffeine's W-TinyLFU is a strong starting point. Confirm the choice with the actual request distribution.

---

## Invalidation strategies

User 42 changes their name from Ana to Anya. The database now contains Anya. Some cache still contains Ana. How does that cache learn that its copy is old?

That is the **invalidation** problem. Invalidation removes a copy or marks it unusable. Refreshing replaces it with a newer copy. Both try to keep reads close enough to the source of truth.

### TTL: let the copy expire

With passive expiry, nobody sends a change notification. The copy simply reaches its TTL and becomes ineligible for normal use. The next read reloads or revalidates it.

This needs little coordination. It is usually **eventually consistent**: after updates stop, successful refreshes eventually bring copies into agreement. Eventual consistency by itself does not specify a deadline.

A TTL gives a useful residence-time limit for a copy, but the precise product staleness bound needs more care. A delayed reader might insert an old value with a new TTL. A lagging database replica may supply old data again. SWR may explicitly allow stale use beyond normal expiry. State those assumptions before saying "stale for at most 60 s."

TTL is a good default backstop. On its own, it cannot react immediately to a source write.

### Write-time invalidation: have the writer delete affected keys

After committing the name change, the writer deletes `user:42`. The next reader fetches Anya.

This can make changes visible quickly. The hard part is knowing every affected key. The profile may appear in a team list, a search result, and a cached aggregate. Missing one derived key leaves a stale result behind.

Updating the cache instead of deleting is another option, but it needs ordering or version checks to avoid older writes arriving last. Basic write-through centralizes write maintenance. Read-through centralizes loading only; it does not, by itself, keep writes consistent.

### Pub/sub: notify every local cache

Deleting the shared Redis entry does not delete copies held in 63 application heaps. Each instance must learn about the change.

**Publish/subscribe**, or pub/sub, sends an event to subscribers. Redis pub/sub or a Kafka-based fan-out can carry an invalidation event. Each application instance removes its local entry.

```mermaid
flowchart TD
    Writer["Writer commits user:42"] --> Bus["Publish invalidation event"]
    Bus --> A["Instance A deletes L1 copy"]
    Bus --> B["Instance B deletes L1 copy"]
    Bus --> C["Instance C deletes L1 copy"]
```

Delivery matters. At-most-once delivery can drop an event. At-least-once delivery retries and may send duplicates, so deletes should be idempotent. It still needs durable delivery, enough retention, and recovery from consumer failures.

Kafka requires the right consumer topology. A single consumer group distributes messages among its members; it does not automatically deliver every invalidation to every instance. Use a fan-out design appropriate to the L1 copies you maintain. Keep a short local TTL for missed events or disconnected instances.

### Versioned keys: stop asking for the old name

Instead of changing the value under one key, change the key itself. Examples are `user:42:v7` and `app.a1b2c3.js`.

New readers use the new version. Old entries can remain until eviction or expiry because current readers no longer request them. This avoids a coordinated purge and works especially well for static CDN assets.

The remaining task is distributing the current version. A browser with old HTML still requests the old JavaScript URL. A service with a stale version pointer still asks for the old profile key. Versioning moves the freshness problem to that pointer; it does not eliminate it.

### CDC: let the committed database log drive changes

**Change data capture**, or CDC, streams committed database changes to other systems. A connector reads the database's write-ahead log or binlog and emits change events.

```mermaid
flowchart TD
    Services["Services, jobs, and scripts"] --> DB["Database commits"]
    DB --> Log["Committed change log"]
    Log --> CDC["CDC connector or stream"]
    CDC --> Consumer["Map changed rows to cache keys"]
    Consumer --> Cache["Delete or refresh affected entries"]
```

Debezium, DynamoDB Streams, and PostgreSQL logical replication provide forms of this stream. A Kafka connector pipeline is one common deployment, but not every CDC system requires Kafka.

CDC sees committed changes from out-of-band scripts as well as application services. That removes the need for every writer to call the cache correctly.

You still need infrastructure, monitoring, replay, and a row-to-key mapping. A changed product row might invalidate a product item and several query results. The stream also has lag, often tens of milliseconds to seconds in a healthy pipeline, and potentially longer during failures. CDC is asynchronous unless the write path explicitly waits for it.

Ordering must also be understood. Logs and partitions provide ordering within their defined scope, not necessarily one total order across all shards and regions.

### Leases: control who may refill a missing entry

A **lease** gives one reader a token that permits it to fill a missing key. Other readers wait or use an allowed stale copy.

If a source write occurs, invalidation also revokes the outstanding token. A slow reader holding an old value can no longer publish that value. Facebook's lease design addresses both concurrent refill storms and stale-refill races.

A lease is more than a lock that prevents duplicate work. For consistency, the cache must validate the token when accepting the fill, and writes must revoke the relevant token.

### Choose a combination

TTL is simple but allows old data until refresh. Write-time purge reacts quickly but depends on complete write-path coverage. Pub/sub reaches many L1 copies but needs delivery and recovery. CDC covers multiple writers but adds lag and infrastructure. Versioned keys simplify immutable content but require a fresh version pointer. Leases coordinate refills.

> [!KEY-TAKEAWAY]
> Start with TTL plus delete-on-write when some staleness is acceptable. Add CDC when several writers share the data. Add leases or version checks when stale refills matter. Each mechanism addresses a different failure path.

---

## Cache stampede, thundering herd, and mitigations

Suppose a popular key receives 1,000 reads per second. Rebuilding it from the database takes 200 ms. The key expires.

Before the first rebuild finishes, about `1,000 × 0.2 = 200` requests arrive. Without coordination, all 200 can start the same expensive work.

This is a **cache stampede**. It is also called a thundering herd or dogpile effect. It can happen after expiry, eviction, a cache restart, or a cache failure.

```mermaid
flowchart TD
    Expire["Popular key expires"] --> Miss["Many requests miss together"]
    Miss --> Work["Each starts the same database query"]
    Work --> Slow["Database slows down"]
    Slow --> Retry["Timeouts cause retries"]
    Retry --> Miss
```

The loop matters. Slower recomputation means more requests arrive before it completes. Retries then add still more load. A cache failure can become a database failure and then a service outage.

The mitigations answer different questions: Who may rebuild? When should rebuilding start? What should other readers receive while it happens?

### Single-flight: share one rebuild result

**Request coalescing**, or single-flight, lets the first request perform the load. Concurrent requests for the same key wait and share its result.

```mermaid
sequenceDiagram
    participant R1 as First reader
    participant R2 as Other readers
    participant L as Loader
    participant D as Database
    R1->>L: Request missing key
    L->>D: Start one load
    R2->>L: Request the same key
    Note over R2,L: Join the in-flight load
    D-->>L: Result
    L-->>R1: Return result
    L-->>R2: Share the same result
```

Go's `singleflight` and Caffeine's `get(key, mappingFunction)` provide local versions of this behavior. One process performs one load for a key. With 63 independent processes, there can still be roughly 63 loads. Fleet-wide coordination requires a shared mechanism.

Waiters also need timeouts and a failure policy. Otherwise one stalled loader can tie up many requests.

### Per-key lock: coordinate across the fleet

The first miss acquires a short-lived distributed lock. Only the holder loads the value. Others wait, retry with backoff, or serve a permitted stale copy.

A Redis lock can begin with:

```text
SET lock:user:42 unique_owner_token NX PX ttl

NX = create only if the lock does not exist
PX = expire the lock after ttl milliseconds
```

The TTL prevents a crashed holder from leaving a permanent lock. Set it with enough room for the expected recomputation time, including a reasonable margin. If the work outlives the lease, another loader can enter. Recheck the cache after acquiring the lock because another request may already have filled it.

Release the lock only if its owner token still matches. An old holder must not delete a lock now owned by someone else. For cache loading, occasional duplicate work may be tolerable. Do not assume this simple lock is sufficient for a financial transaction or another operation that requires strict exclusion.

The cost is an extra network operation, contention, and failure handling.

### TTL jitter: avoid making many keys expire together

Suppose a warm-up job inserts a million entries at the same time with the same TTL. They can all expire together later.

Give each one a slightly different TTL:

```text
ttl = base ± rand

Example: choose a TTL near the base, within an allowed random range.
```

This spreads refresh load over time. It follows the same reasoning as jittered retry backoff.

Jitter has little implementation cost, but it is not permission to violate a freshness limit. If 60 s is the maximum allowed TTL, choose a random value at or below 60 s. Also remember its scope: jitter spreads different keys. It does not stop all readers of one expired key from missing together.

### Early recomputation: refresh before the miss

**Probabilistic early recomputation**, often called XFetch, makes some reads refresh a still-valid entry as expiry approaches.

The decision can be written as:

```text
Refresh early when:
now - delta × beta × ln(rand) >= expiry

delta  = measured recomputation duration
beta   = tuning parameter, commonly 1
rand   = random number strictly between 0 and 1
expiry = scheduled expiry time
```

Because `ln(rand)` is negative, subtracting it gives the request a positive head start. With `delta = 200 ms`, `beta = 1`, and `rand = 0.5`, the head start is about `200 × 0.69 ≈ 140 ms`.

If the entry expires within that head start, this read refreshes it. Larger `beta` values tend to refresh earlier. Near expiry, refresh attempts become more likely. Other readers can keep using the still-valid copy.

XFetch reduces the chance of a synchronized miss without requiring a lock. It does not prove that exactly one reader will refresh, or guarantee that a refresh will finish before expiry. Combine it with coalescing if duplicate recomputation would be expensive.

### Stale-while-revalidate: return the old value while refreshing

**Stale-while-revalidate**, or SWR, allows an expired copy to be served during a defined grace period. A background task refreshes it. Users usually get a fast answer instead of waiting for the load.

```mermaid
flowchart TD
    Fresh["Fresh: serve cached value"] --> Expired["Normal TTL expires"]
    Expired --> Grace["SWR grace: serve stale and refresh"]
    Grace -->|Refresh succeeds| New["New fresh value"]
    Grace -->|Grace ends without success| Policy["Wait, fail, or apply another explicit policy"]
```

HTTP supports `Cache-Control: stale-while-revalidate`. CDNs and application caches can implement the same idea. Coalesce the background refresh too, or every stale hit may start another task.

SWR intentionally spends freshness to save latency and backend load. Use it only where the product allows the extra stale interval. It does not help when there is no old copy, such as a completely cold cache.

### Background refresh and warming

Background refresh updates known-hot keys on a schedule. Cache warming loads them before demand arrives, such as after a restart or ahead of a launch.

Both reduce cold misses. Rate-limit warming and stagger refreshes so the preparation job does not become its own database spike. Warm the useful working set rather than blindly loading every row.

### Negative caching and Bloom filters

**Negative caching** stores an explicit "not found" result for a short time. Repeated requests for a nonexistent profile can then avoid the database. A missing-entry marker must differ from a cache miss.

This helps with **cache penetration**: a stream of requests for keys that do not exist. Briefly caching selected failures can also protect an unhealthy backend, but a long-lived cached 5xx can prolong an outage. Do not treat every backend error as proof that the item is absent.

A **Bloom filter** is a compact bit-array structure for membership checks. It answers either "definitely absent" or "possibly present."

For a correctly populated filter, false positives are possible: an absent key may pass and still reach the database. False negatives are not part of the standard filter's behavior. But if newly created keys have not yet reached the filter, rejecting them would be an application-level correctness bug. Maintain the filter and its update path accordingly.

### Combine protections by failure type

| Failure | Useful protection |
|---|---|
| Many requests miss on one key | Single-flight or a per-key lease/lock |
| Many keys expire together | TTL jitter |
| A popular key approaches expiry | Early recomputation or background refresh |
| Users can tolerate a briefly old answer | SWR with a defined grace period |
| The cache is cold after a restart | Controlled warming |
| Nonexistent keys repeatedly reach the backend | Negative caching and a maintained Bloom filter |

> [!WARNING]
> Redis protects the database only while useful entries are available. A hot-key expiry can remove that protection at the busiest moment. Plan the miss path as carefully as the hit path.

---

## Hot keys and sharding

Return to the timeline example. The system receives 80,000 peak reads per second. One popular key receives 24,000 of them. Its cache node has a measured capacity of 20,000 reads per second.

The cache may have a perfect hit ratio for that key and still fail. The problem is now the number of cache hits that one owner must serve.

A **hot key** receives unusually high traffic and can exceed one owner's capacity. A celebrity profile, viral tweet, flash-sale product, or global configuration value can become hot. The overloaded node is a hot shard. Other nodes may sit mostly idle.

### Why sharding does not split one key

Sharding distributes keys among owners. It does not normally divide requests for one key among multiple owners.

Redis Cluster computes `CRC16(key) mod 16384` and assigns the key to one of 16,384 hash slots. Slots are distributed among primary nodes. One key belongs to one slot, which has one primary owner in the normal stable state.

```mermaid
flowchart LR
    Hot["One key: 24,000 reads/s"] --> Slot["One hash slot"]
    Slot --> A["Node A: capacity 20,000 reads/s"]
    Other["Other keys"] --> B["Node B"]
    Other --> C["Node C"]
```

Adding Node D does not help this key unless routing or replication changes. Its existing owner is still 4,000 reads per second short.

### Measure the skew

Track request rates per key or use approximate frequency measurements. Redis `--hotkeys` and `OBJECT FREQ` require an LFU `maxmemory-policy`. Proxy metrics and a Count-Min sketch can also reveal concentrated demand.

Look at the key's read/write ratio as well as its rate. A value read constantly but changed rarely is much easier to replicate than one updated on every request.

### Key splitting: create several read copies

Store the same logical value under several physical keys, such as `hotkey:0..N-1`. Readers choose a copy at random.

With four well-distributed copies, the 24,000 reads become roughly 6,000 reads per second per copy:

```mermaid
flowchart LR
    Readers["24,000 reads/s; random choice"] --> A["hotkey:0 on Node A: about 6,000/s"]
    Readers --> B["hotkey:1 on Node B: about 6,000/s"]
    Readers --> C["hotkey:2 on Node C: about 6,000/s"]
    Readers --> D["hotkey:3 on Node D: about 6,000/s"]
```

Check actual placement. Different names can still land on the same node. Redis hash tags can intentionally force related keys into the same slot, which would defeat this particular distribution goal.

Writes must update or invalidate every copy. That adds write amplification. During fan-out, some readers may see the old value and others the new value. This works best for read-hot, write-rare data.

### L1 caching: absorb reads inside each application

Instead of sending every read to the shared cache, keep the hot value in each application's local memory.

Suppose the timeline has 63 application servers. Each keeps the key for 1 s and coalesces its own misses. With continuous demand and no intervening invalidations, the shared cache receives roughly one fetch per server per second: about 63 rather than 24,000.

```mermaid
flowchart TD
    Traffic["24,000 reads/s spread across the app fleet"] --> A["App A: local L1 copy"]
    Traffic --> B["App B: local L1 copy"]
    Traffic --> Rest["Other apps: local L1 copies"]
    A -->|Refresh about once per second| Shared["Shared cache: about 63 reads/s total"]
    B -->|Refresh about once per second| Shared
    Rest -->|Same policy| Shared
```

L1 caching can remove far more shared-cache traffic than adding a few remote copies. The price is coherence: every process has its own potentially old copy. Use a short TTL and pub/sub invalidation where appropriate. Jitter local refreshes to avoid synchronized bursts.

### Isolation: keep hot traffic from starving everything else

Known-hot data can have a dedicated replicated cache pool. A trending list or homepage then cannot consume all capacity needed by ordinary profiles.

This is a **bulkhead**: an isolated resource pool that limits how far overload spreads. Cells use the same idea to contain failures. Isolation alone does not increase one key's throughput; pair it with a read-distribution mechanism and enough capacity.

### Where the ring stops helping: one key, one owner

Hashing also solves a separate problem: where keys go when the node count changes.

With modulo hashing, placement is `hash % N`. Changing `N` changes the divisor for every key. Under uniform hashing, growing from N to N+1 nodes leaves only about `1/(N+1)` of keys on their old numbered node.

For 10 nodes growing to 11:

```text
Fraction moved ≈ 1 - 1/11 ≈ 91%
```

That large remapping can create a mass miss storm.

[Consistent hashing from the previous topic](/study/system-design/scalability-and-load-balancing#load-balancing-algorithms) places keys and owners on a ring. With balanced placement, adding a node to N existing nodes moves about `K/(N+1)` of K keys. Removing one of N nodes moves about `K/N`. This is often summarized as moving on the order of `K/N`, rather than most keys.

**Virtual nodes** give each physical node several ring positions. They improve balance so one node is less likely to own an oversized arc. A ring can be computed from shared membership information without a central per-request coordinator, although membership changes still need to be distributed.

Consistent hashing solves rebalancing. It does not split the traffic for one key. That key still lands at one point with one owner.

Routing can live in the application client, a proxy, or a cluster-aware client. Facebook's mcrouter routes Memcached traffic. Twitter's twemproxy supports proxy-based pooling for Memcached and Redis. Redis Cluster clients route using slots rather than a consistent-hash ring.

Replicated reads are another option where the cache product and consistency requirements permit them. As with split keys, asynchronous replicas can lag. Choose based on the hot key's write rate and the freshness that readers need.

> [!WARNING]
> Virtual nodes balance ownership of many keys. They do not balance requests for one extremely popular key. Use L1 caching, multiple read copies, or another explicit read-distribution mechanism for that problem.

---

## Redis versus Memcached

Suppose you need to cache a serialized product object. Both Redis and Memcached can do that. Now suppose you also need an atomic counter, a sorted leaderboard, replication, and optional persistence. Those additional needs change the choice.

Both systems keep data in memory and can provide sub-millisecond access in a suitable deployment. Redis offers a richer data model and more built-in coordination features. Memcached focuses on simple key-value caching with multithreaded operation.

### Compare the capabilities

| Dimension | Redis | Memcached |
|---|---|---|
| Data model | Strings, hashes, lists, sets, sorted sets, streams, bitmaps, HyperLogLog (HLL), and geo operations | Keys with opaque strings or blobs; the server does not interpret their structure |
| Threading | Historically a single main command-execution thread; Redis 6.0 added optional I/O threads, and 8.0 reworked I/O threading | Multithreaded processing that can use multiple cores in one process |
| Persistence | Optional RDB snapshots and AOF append-only logging | No durable persistence in the normal pure-cache model; plan for cache loss |
| Replication and high availability | Replicas, Sentinel for monitoring/failover, and Redis Cluster for sharding and failover | No built-in replication or automatic failover; clients, proxies, or an external layer supply them |
| Eviction | LRU, LFU, random, TTL-based eligibility, and other `maxmemory-policy` choices | LRU-based; segmented LRU within slab classes in 1.5+ |
| Memory layout | Per-key overhead, with compact encodings for some small structures | Slab allocator; efficient for suitable object-size distributions, with possible unused space inside classes |
| Scaling | Scale out through Cluster or scale up within the limits of the workload and version | Add nodes through client/proxy sharding, or use threads on a larger node |
| Extra operations | Atomic operations, transactions, Lua, pub/sub, TTL per key, streams, and modules/capabilities for search, JSON, and Bloom filters | Small command set; includes operations such as atomic increments and CAS, but no comparable rich structures |
| Large values and multi-core throughput | Command execution, serialization, network bandwidth, or one busy thread may bottleneck | Can benefit from multithreading on large multi-core machines; benchmark the actual workload |

A **HyperLogLog** estimates the number of distinct values using little memory.

A **slab allocator** groups memory into object-size classes. These examples show the difference in emphasis: Redis supplies more server-side data operations; Memcached keeps the stored value mostly opaque. Both systems support per-item expiry.

### Choose Redis when its extra operations are useful

Sorted sets suit leaderboards. Atomic operations and scripts help implement rate limiters. Lists and streams can support queue-like workloads. Pub/sub supports notifications. Geo operations support location-based lookup.

Replication and automatic failover can also make Redis attractive. RDB snapshots capture periodic state; AOF records writes. The chosen persistence and replication settings determine how much data can be lost. Enabling a feature does not automatically make every acknowledgement durable.

For many new systems, Redis is a practical starting point because these features are useful. It still requires operating and tuning the features that the application depends on.

### Choose Memcached when the job is mainly blob caching

If every value is an already computed query result or serialized object, rich server-side structures may add little. Memcached's smaller feature set and multithreaded design can be a good fit for large fleets and large multi-core nodes.

Uniform object sizes can make slab allocation efficient. Highly varied sizes can waste space, so do not assume either engine always uses less memory. Measure with the real keys, values, expiry patterns, and item sizes.

Facebook scaled large derived-data caches on Memcached. Netflix built EVCache on top of Memcached and added zone-aware replication across availability zones. EVCache is a useful reminder: Memcached itself has no built-in replication, but a surrounding system can provide it.

Choose by required behavior and measured cost. Redis is often the broader choice. Memcached remains useful for a focused, high-throughput cache of plain objects.

---

## CDN edge and origin, push versus pull, cache-busting

A user in Tokyo requests an image. Your authoritative copy lives in US East. Without a nearby copy, that request must cross a long network path. With a CDN, a Tokyo edge server may return the image locally.

The **origin** is the authoritative server or storage behind the CDN. It might be S3, a media store, or your application.

An **edge** is a server near the user. A PoP, or point of presence, is a location containing edge infrastructure.

A CDN reduces distance, offloads origin bandwidth and computation, and helps absorb traffic spikes and DDoS floods. Its protection depends on configuration, capacity, and the kinds of requests reaching the origin.

### Follow an edge hit and an edge miss

```mermaid
flowchart TD
    User["User in Tokyo"] --> Edge{"Usable edge copy?"}
    Edge -->|Yes| Hit["Return locally; illustrative latency 5–20 ms"]
    Edge -->|No| Parent{"Usable parent copy?"}
    Parent -->|Yes| Fill["Fill the edge and return the response"]
    Parent -->|No| Origin["Fetch from origin in US East"]
    Origin --> Fill
```

The local 5–20 ms figure is an example, not a global promise. The user's network still matters.

Many CDNs have **tiered caching**. Edge PoPs fetch from a regional parent or origin shield, and that shield fetches from the origin. This lets many edges reuse one parent copy.

Suppose a new image goes viral worldwide. Without a shared parent, many cold PoPs may request it from the origin at once. A shield can reuse or coalesce those requests. **Origin offload** measures the requests or bytes that never need to reach the origin. Request offload and byte offload can differ, so label the metric.

### Pull CDN: fetch when someone asks

In an **origin-pull** CDN, you configure the origin and cache rules. The first request for an uncached object causes a fetch. Later requests reuse the stored response while the policy permits it.

This is lazy loading for web content. `Cache-Control`, `Expires`, and validators such as `ETag` help govern storage, freshness, and revalidation.

You do not need to upload every object to every location ahead of time. Only requested objects consume cache space. That makes pull a common default for websites, cacheable APIs, and long-tail catalogs containing millions of images.

The price is a cold miss. The first request at a cold PoP may wait for the origin or parent. You also have less direct control over which objects remain at each edge. A viral object can cause simultaneous cold demand, so tiered caches and request coalescing matter.

### Push CDN: prepare known content before demand

In an **origin-push** model, you upload or publish content to the CDN's storage or distribution system ahead of user requests. This suits a known collection of large, high-value files: game updates, OS releases, video-on-demand launches, and big software downloads.

There is an important distinction. Uploading to CDN-managed storage does not necessarily mean that every edge already has the file. To remove edge cold misses, the service must actually pre-position or warm the relevant locations. Check what the provider means by "push."

Where content is pre-positioned, launches can have more predictable origin load and avoid cold-fetch latency. The cost is scheduling distribution, storing content that might not be requested, and publishing new versions correctly. Forgetting to replace mutable pushed content leaves stale copies.

Live video also uses push or ingest workflows. Many services still let edge caches pull individual segments on demand. Content ingestion and edge population are related but separate choices.

| Choice | Good fit | Main benefit | Main cost |
|---|---|---|---|
| Pull | Websites, APIs, large long-tail image catalogs | Populate on demand | Cold misses and less placement control |
| Push with appropriate pre-positioning | Planned releases of known large assets | Prepare capacity and copies before launch | Distribution work and storage for unused content |

### Telling caches what to keep: HTTP headers and purges

HTTP caching has three separate decisions. May the response be stored? How long is it fresh? When must the cache check whether it changed?

The protocol calls a particular form of a resource a representation. For example, an English page and a Hindi page can be two representations of the same resource. Freshness and validation apply to the stored representation.

#### Freshness: `max-age`, `s-maxage`, and `Age`

`Cache-Control: max-age=3600` gives the response a freshness lifetime of 3,600 seconds. In general, `max-age=N` specifies that lifetime in seconds. A shared cache uses `s-maxage` instead when that directive is present. A browser uses `max-age`.

For example:

```http
Cache-Control: public, max-age=60, s-maxage=300
```

This allows a shared cache to use a 300-second freshness lifetime while the browser uses 60 seconds. Each cache must account for the response's existing age; the browser does not automatically receive a fresh 60 seconds simply because it just downloaded an old CDN copy.

The `Age` header reports an estimate of the response's age through the cache chain. `Date` and timing information also participate in HTTP age calculation. If the incoming response is already older than the applicable freshness lifetime, the receiving cache cannot treat it as newly fresh.

Provider-specific headers such as `X-Cache` and `CF-Cache-Status` help show whether a layer hit, missed, or revalidated. Read them together with `Age` when debugging which copy was served.

#### Storage and revalidation directives

| Directive | Meaning | Typical use |
|---|---|---|
| `public` | Allows shared caches to store a response, subject to the other applicable rules | Public images or public API data |
| `private` | Shared caches must not store it; a private browser cache may | User-specific content safe to retain on that device |
| `no-store` | Caches must not store the response | Content whose storage is inappropriate |
| `no-cache` | Storage is allowed, but reuse requires successful validation | HTML that must be checked before reuse |
| `immutable` | While fresh, the representation is not expected to change; avoid unnecessary revalidation | Fingerprinted static assets |
| `stale-while-revalidate=N` | Allows stale serving for a defined interval while revalidating | Content that tolerates brief staleness |
| `stale-if-error=N` | Allows stale serving for a defined interval when the upstream fails under supported conditions | Resilience during origin errors |

`no-cache` and `no-store` are easy to confuse. The former means "check before reuse." The latter means "do not keep a copy."

`immutable` does not mean "fresh forever." It applies during the freshness lifetime. Once that lifetime ends, normal expiry behavior applies. A year-long immutable policy only works safely if the bytes at that URL really do stay the same.

#### Conditional requests: ask whether the copy changed

An **ETag** is a validator identifying a representation version. A cache can send its saved ETag in `If-None-Match`. Alternatively, it can use the saved `Last-Modified` time in `If-Modified-Since`.

```mermaid
sequenceDiagram
    participant C as Cache
    participant O as Origin or validating upstream
    Note over C: Stored response is stale, ETag is v7
    C->>O: GET with If-None-Match: v7
    alt Representation is unchanged
        O-->>C: 304 Not Modified with no response body
        Note over C: Update metadata and reuse stored body
    else Representation has changed
        O-->>C: 200 OK with new body and ETag
        Note over C: Replace the stored representation
    end
```

A `304 Not Modified` saves retransmitting the body. It still costs a validation request and may require work upstream. Validation can sometimes be answered by another cache rather than the origin itself.

#### `Vary`: keep different representations separate

Suppose one URL returns English or Hindi depending on `Accept-Language`. A shared cache must not answer both with whichever language arrived first.

`Vary: Accept-Language` tells the cache that this request header affects representation selection. `Vary: Accept-Encoding` similarly separates suitable encodings.

Too many variants reduce reuse. Varying on a high-cardinality `Cookie` or `User-Agent` value can fragment one popular URL into many rarely reused entries. Choose the cache key deliberately. Make sure every input that changes the response is either represented safely in that key or kept out of shared caching.

#### Purges: actively remove distributed copies

A purge API removes an object, path, or group of tagged objects. Tag-based purge lets one operation invalidate related content. Fastly calls these tags **surrogate keys**.

Purging is a distributed operation. Propagation time and guarantees depend on the provider; some advertise near-instant purges, while others can take seconds. Do not assume every PoP switches at one atomic instant. APIs can also have rate limits or costs.

Purging a CDN copy does not erase a browser copy that is already fresh on a user's device.

#### Versioned URLs: deploy new bytes under a new name

For static files, use a content hash or version in the URL:

```text
Old page references: /static/app.9f3a1c.js
New page references: /static/app.a1b2c3.js

An alternative is a query version, such as ?v=42,
if the CDN includes that parameter in its cache key.
```

```mermaid
flowchart TD
    Deploy["Deploy new HTML"] --> HTML["HTML references a new content hash"]
    HTML --> URL["Browser requests the new JavaScript URL"]
    URL --> Miss["New URL is fetched and cached"]
    Old["Old URL remains unchanged"] --> Age["Old copies expire or are evicted later"]
```

Use a long freshness lifetime for the immutable asset:

```http
Cache-Control: public, max-age=31536000, immutable
```

`31536000` seconds is one year. The HTML that points to the assets needs a short lifetime or revalidation, often `no-cache`. Otherwise the browser may keep the old HTML and continue requesting old asset URLs.

The deploy does not delete old bytes. It changes which URL new page loads request. This avoids a fleet-wide purge for JS, CSS, and suitably versioned images. Keep old assets available long enough for existing pages and deployments that still reference them.

### Edge compute and partial-page caching

Cloudflare Workers, Lambda@Edge, and Fastly Compute run code near users. They can select variants, combine responses, and enforce application-specific caching rules.

**ESI**, or Edge Side Includes, assembles a page from fragments. A public article can have a shared cached body while a user-specific fragment is handled separately. Edge KV stores and durable objects provide forms of state at the edge, with their own consistency and location rules.

CDNs can also cache suitable API responses, GraphQL results, and AI inference or RAG results. **RAG**, retrieval-augmented generation, combines retrieved information with model generation. These results need keys that account for the relevant input, model/data version, user or tenant scope, and permission context.

Running code at the edge does not automatically make personalized data safe to share. A short TTL also does not fix a key that mixes users.

### What the CDN buys and costs

A CDN can give a large latency reduction, origin offload, and useful DDoS absorption. It also adds distributed invalidation, request and egress charges, possible purge costs, and another place to cache the wrong response.

Static immutable content is the easiest case. Public dynamic content may use a short TTL or SWR. Personalized content needs private caching, correct partitioning with explicit controls, safe fragment composition, or no caching. Make that choice before optimizing the hit ratio.

---

## Distributed cache consistency

Suppose the database has profile V2, but a cache serves V1. This disagreement can come from a stale refill, a failed invalidation, a lagging replica, or another region. Each cause needs a different response.

**Consistency** describes what readers are allowed to observe as writes occur. Start with the product requirement. Does a user need to see their own update immediately? Can everyone else see a version that is up to 60 s old? Those are different guarantees.

### Trace the stale-refill race

Delete-after-write avoids setting an older writer's value over a newer one. It does not stop a slow reader from refilling an empty key with old data.

```mermaid
sequenceDiagram
    participant R as Reader
    participant W as Writer
    participant C as Cache
    participant D as Database
    R->>C: GET user:42
    C-->>R: Miss
    R->>D: Read profile
    D-->>R: V1
    Note over R: Reader pauses before filling the cache
    W->>D: Commit V2
    W->>C: DELETE user:42
    Note over C: Key is already absent
    R->>C: SET V1 with a new TTL
    Note over C,D: Cache has V1, database has V2
```

The write happened before the delete, exactly as recommended. The race still occurred. A short TTL helps the cache recover later, but it does not prevent this stale insertion.

### CAS protects an existing version; a lease protects the right to fill

**Compare-and-set**, or CAS, accepts an update only if the stored version still matches what the caller previously observed.

Memcached's `gets/cas` provides this style of token. If another operation updates or deletes the entry, an old token cannot successfully replace the current item. CAS is useful when the reader started from an existing entry.

In the trace above, the initial lookup missed. There was no existing entry and no CAS token. A later plain `SET` therefore has nothing to compare. `add` can avoid overwriting an existing value, but it can still insert old V1 into the empty slot.

A lease covers this gap. The cache issues a refill token on the miss. The writer's invalidation revokes it. When the delayed reader submits V1 with the old token, the cache rejects the fill.

```mermaid
sequenceDiagram
    participant R as Reader
    participant C as Lease-aware cache
    participant W as Writer
    C-->>R: Miss with refill token T1
    Note over R: Load V1, then pause
    W->>C: Invalidate key and revoke T1 after committing V2
    R->>C: Fill V1 using T1
    C-->>R: Reject revoked token
```

Versioned values, tombstones, and conditional population can solve related problems when implemented with the right atomic checks. The important question is what state survives invalidation to distinguish an authorized fresh fill from an obsolete one.

Single-flight reduces the number of readers racing to refill. It does not, by itself, order a refill against a concurrent database write. A consistency-aware lease adds that relationship.

### Beyond one cache: replicas, dual writes and regions

A user changes their name, reloads, and sees the old name. Even if the primary cache has V2, a replica may still have V1.

Redis and systems such as EVCache commonly copy changes asynchronously. A replica can lag. Reading it can break **read-your-writes**, the guarantee that a user sees their own acknowledged update.

Monitor replication lag. Route freshness-sensitive reads to an authoritative path, often the primary cache after its update is confirmed, or directly to the database primary. Sticky routing can reduce switching between versions, but staying on one asynchronously updated replica does not by itself guarantee that it has received the write. A version check or replication barrier may be needed.

**Strong consistency** usually means a read behaves as though it sees the latest completed write in a single ordered history. It needs appropriate coordination. That can add latency and reduce availability or throughput during failures. It is possible to build strongly consistent caching behavior, but an asynchronous cache beside a database does not provide it automatically.

### Dual writes leave a crash gap

Writing the database and then the cache is a **dual write**. The two independent operations are not atomic.

```mermaid
flowchart LR
    Commit["Database commit succeeds"] --> Gap["Process may crash here"]
    Gap --> Delete["Cache invalidation is attempted"]
    Commit --> Log["Committed log records the change"]
    Log --> CDC["CDC consumer can retry invalidation"]
```

Database-first invalidation keeps one clear source of truth, but a crash can still skip the delete. A durable change stream makes the invalidation recoverable. Consumers need retries, idempotency, ordering within the relevant scope, and monitoring of lag.

CDC reduces forgotten-write and crash-gap problems. It does not automatically eliminate stale refills, replica lag, or stale L1 copies. Design those paths too.

### Regions and split brain

A cache per region gives local latency and limits cross-region dependencies. The copies can diverge. During a network partition, regions may also act independently on conflicting or old state. This is part of the **split-brain** problem: participants no longer share one agreed view.

A global invalidation bus can fan out database changes to every region, using CDC or Kafka-based streams. This improves convergence and costs more infrastructure, cross-region traffic, and recovery work. A partition still delays delivery.

Regional or cell isolation limits the blast radius of a bad entry or failed pipeline. Global sharing may improve reuse, but it can also spread a mistake farther.

### Turn the requirement into a measurable bound

"Prices may be up to 60 s stale" is more useful than "the cache is eventually consistent." To meet it, account for source-replica lag, invalidation delay, delayed refills, local cache TTLs, and stale-serving windows. Use source versions or timestamps if the bound depends on the age of the underlying data.

CAS, leases, primary reads, and synchronous coordination add cost for stronger guarantees. Asynchronous replicas and TTL-only designs usually make reads cheaper but permit more staleness. Choose the weakest guarantee that still meets the product requirement, and test the failure cases behind that guarantee.

---

## What not to cache

A cache is useful only when reusing the answer is both safe and worthwhile. Before choosing Redis or a CDN, ask three questions:

1. Can an older answer cause an unacceptable outcome?
2. Can this copy be safely stored and shared at this layer?
3. Is anyone likely to reuse it?

```mermaid
flowchart TD
    Data["Candidate data"] --> Fresh{"Staleness allowed?"}
    Fresh -->|No| Truth["Use an authoritative path"]
    Fresh -->|Yes| Safe{"Safe at this layer?"}
    Safe -->|No| Scope["Use a safer layer or skip caching"]
    Safe -->|Yes| Reuse{"Enough reuse?"}
    Reuse -->|No| Skip["Skip the cache"]
    Reuse -->|Yes| Design["Define the cache policy"]
```

### When an old answer can make the business decision wrong

An old balance must not authorize a withdrawal. An old inventory count must not promise the last item twice. A revoked permission must not continue authorizing access. Trading or stock-price decisions may also require tighter freshness than a normal cache can provide.

Distinguish display from authority. A dashboard may show a slightly old balance with an appropriate product contract. The transaction that moves money must check authoritative state and enforce its invariants.

Reads inside a transaction need the transaction's isolation guarantees. An external cache usually does not participate in that transaction. Similarly, the truth behind a distributed lock cannot live in an ordinary best-effort cached copy. A coordination system may use memory internally, but its protocol must provide the required guarantees.

Rapidly changing data can also make caching unhelpful. If it changes every 2 s and the acceptable TTL is 1 s, reuse may be low. But update rate alone is insufficient: thousands of reads per second can still yield many hits within one second. Estimate reads per freshness interval. Skip the cache when safe reuse is low, or use a coordinated update path such as write-through where it fits.

Error responses need special care. Brief negative caching can protect the backend. Caching a 5xx for a long time can turn a short blip into a long outage. Use short, deliberate error TTLs and distinguish a genuine "not found" from a temporary failure.

### When a shared copy can leak data

Suppose `/account` returns the signed-in user's details. If a CDN keys only by URL, it might store Alice's response and send it to Bob.

That is a sharing bug. A shorter TTL merely shortens the leak; it does not make the cache safe.

Authenticated, secret, or per-user responses need explicit controls. `private` forbids storage by shared HTTP caches while allowing private browser caching. `no-store` forbids storing the response. If an application deliberately caches personalized results at a shared service, its keying, authorization, tenant isolation, and data-handling rules must prevent cross-user reuse.

**PII**, personally identifiable information, may also have retention, deletion, or data-residency requirements. A cache is still a stored copy. Serving it from the wrong region or retaining it after deletion can violate those requirements even when the main database is correct.

### When the answer is rarely reused

A one-off report, a unique per-request payload, or a search query with enormous cardinality may have a hit ratio near zero. **Cardinality** is the number of distinct values or keys. More distinct keys can mean less reuse per entry.

You then pay for memory, cache writes, invalidation, and operations without avoiding much backend work. Some search queries are popular enough to cache; the point is to measure the distribution rather than reject all search caching.

### Remember the full cost

Every cache adds failure modes. It can go down. An expiry can stampede the database. Replicas can disagree. A wrong response can be stored under a shared key.

**Cache poisoning** means a wrong or maliciously influenced response enters the cache and is reused by other requests. A common cause is a response-changing input missing from the cache key. Shared caches amplify the impact because one bad fill can affect many readers.

Cache data when safe reuse is high and producing the answer is expensive. For strict decisions, sensitive sharing, or low reuse, first choose an authoritative path, a safer layer, or no cache.

> [!INTERVIEW]
> Name one item in the design that fails each test: stale data is unsafe, shared storage is unsafe, or reuse is too low. Explain the business consequence, not just the cache setting.

---

## Trade-offs and when to use what

Suppose your product has public images, user profiles, view counters, and a nightly import. Giving them all the same cache policy would ignore why they differ.

Choose a policy per class of data. Write down its reuse, sharing scope, freshness requirement, durability requirement, and behavior during failure.

### Choose how reads and writes work

| Situation | Starting choice | Why it fits | What still needs attention |
|---|---|---|---|
| Read-heavy generic key-value data; some staleness allowed | Cache-aside plus TTL and delete-on-write | Simple loading; only requested data occupies memory | Stale refills, failed invalidation, and cache-outage load |
| A user must immediately see their own write | Coordinated write-through or an authoritative read path | The acknowledgement and subsequent read route enforce visibility | Replica lag, stale L1 copies, concurrent writers, and partial failure |
| Very write-heavy counters; delayed database state allowed | Write-back with a durable log if loss is unacceptable | Coalesces many changes into fewer database writes | Durable acknowledgement, retry deduplication, and ordered flushes |
| Written often, read rarely | Write-around plus cache-aside or read-through reads | Avoids populating memory with cold write data | Invalidate any existing cached copy |
| Many callers need one loading implementation | Read-through | Centralizes the miss loader | Cold-miss cost and product/library coupling |

Writing the database and then setting the cache on the same application path is one possible implementation. It still needs version checks or coordination if writers can finish out of order. A sequence of two successful calls does not alone prove read-after-write consistency for every reader.

### Choose where the reusable copy belongs

| Data and audience | Useful layer | Example policy |
|---|---|---|
| Public static assets for users worldwide | CDN and browser | Versioned URL; long immutable freshness lifetime |
| Expensive results reused across application instances | Distributed Redis or Memcached cache | Cache-aside; TTL based on the source and freshness need |
| Extremely hot values read repeatedly within every instance | Local L1, often Caffeine | Short TTL, local single-flight, and optional pub/sub invalidation |
| User-specific data that is safe to retain on the device | Private browser cache | `private` with an appropriate lifetime |

These choices can stack. A public page may use a CDN for its HTML and images, Redis for its computed public data, and an L1 copy for global configuration. Each layer needs its own key and freshness rule.

### Understand the four main trade-offs

**Freshness versus coordination cost.** Faster invalidation and stronger ordering require more messages or synchronous work. Primary reads, leases, and replication barriers can add latency and reduce throughput.

**Freshness versus reuse.** A shorter TTL limits how long a copy remains eligible, but often causes more misses. A longer TTL improves the opportunity for reuse but can serve older data. SWR makes this trade explicit by allowing an additional stale interval.

**Memory versus hit ratio.** More RAM or more nodes can hold a larger working set. The improvement usually has diminishing returns once the valuable hot set already fits. Extra memory does not automatically fix a single overloaded owner.

**Resilience versus operating complexity.** Single-flight, CDC, leases, warming, and invalidation buses address real failure paths. Each adds code, state, or infrastructure that must itself be monitored and recovered.

### Specify what happens when the cache fails

| Failure | Question to resolve | Typical responses |
|---|---|---|
| Cache unavailable | Can the database absorb the misses? | Concurrency limits, request coalescing, load shedding, circuit breakers, or an allowed stale fallback |
| Mass expiry or cold start | Can the backend survive rebuilding the working set? | Jitter, controlled warming, staggered refresh, and SWR when an old copy exists |
| Hot key | Can one owner serve its request rate? | L1 caching, split read copies, replicas where safe, and isolation |
| Poisoned entry or wrong `Vary`/privacy settings | Can one response reach the wrong readers? | Correct cache keys, authorization boundaries, and appropriate `private` or `no-store` rules |
| Missed invalidation | How will the entry recover? | TTL, retryable events, CDC, version checks, and reconciliation |
| Replica lag | Which readers require the latest version? | Route them to an authoritative path or enforce a version barrier |

A **circuit breaker** stops repeatedly calling a dependency that is failing, according to a defined recovery policy.

**Load shedding** rejects or degrades some work to protect the rest. Neither creates extra database capacity. The fallback path still needs a load budget.

### Size the cache and state the assumption

In the timeline, 80,000 reads per second and a 95% hit ratio imply `80,000 × 0.05 = 4,000` database reads per second. At a lower hit ratio, backend demand rises. If the cache disappears entirely, the upper-bound read demand becomes 80,000 before any protection or shedding.

For memory, start with the working set rather than total database size. Then include keys, value encoding, per-entry overhead, fragmentation, replicas, and spare capacity. For throughput, measure the actual command mix and value sizes. Check skew per node; an average utilization figure can hide a hot shard.

An explicit cache contract might look like this:

```text
Data: public profile summaries
Source: database primary
Read path: cache-aside, with per-key single-flight
Write path: commit database, then invalidate; retry failures
Freshness: define the allowed source age and cover delayed refills
Capacity: target hit ratio, measured working set, and peak key rates
Failure: bound database fallback concurrency and define overload behavior
Recovery: TTL backstop plus monitored, replayable invalidation
```

Replace the descriptive fields with measured targets for the actual design. The result should say what a hit saves, how old an answer may be, and what a user receives when the cache cannot help.

---

## Common interview follow-up questions

Use these questions to practice explaining cause and effect. A useful answer names the failure mechanism, traces the relevant requests, and then chooses a mitigation.

### 1. You added Redis, but the database still fell over during a spike. Why?

A high hit ratio before the spike does not guarantee a safe miss path. A hot entry may have expired, the cache may have restarted, or many keys may have become cold together. Concurrent misses then hit the database directly.

Estimate how many requests arrive during one rebuild. Use single-flight or a per-key lease to reduce duplicate work. Add SWR where old data is acceptable and available. Add jitter for mass expiry. Limit database fallback concurrency so a cache outage cannot create unbounded load.

### 2. How do you keep the cache consistent with the database on writes?

For a basic cache-aside design, commit the database, then delete the cache entry. Keep a TTL for recovery. Explain that these steps are not atomic and do not prevent a stale reader from filling the key after deletion.

Use retries or CDC for missed invalidations. Use leases or appropriate version checks for refill races. If reads must immediately reflect a write, specify the coordinated write and read paths that enforce that guarantee.

### 3. A celebrity posts. One cache node reaches 100% CPU while others are idle. What happened?

One popular key, or a small set of keys, overloaded its owner. More nodes do not automatically split traffic for that key.

Measure per-key demand. Add an L1 copy for read-hot data, split the value into independently placed read copies, or use safe replicated reads. Isolate known-hot data so it cannot starve unrelated keys. Discuss write fan-out and staleness when adding copies.

### 4. When would you choose Memcached over Redis?

Choose it when the task is mainly caching opaque objects and its simple multithreaded model fits measured throughput and memory needs. Large derived query-result caches are a common example.

If the application needs sorted sets, streams, persistence, or built-in replication and failover, Redis may remove work you would otherwise build around Memcached. Memcached-based systems such as EVCache show that external replication is possible, but it belongs to the surrounding system.

### 5. How do you invalidate a CDN when deploying new JavaScript?

Publish the new file under a fingerprinted URL and update the HTML to reference it. Use a long `immutable` policy for the fingerprinted file. Keep HTML short-lived or revalidated so clients discover the new URL.

Old asset copies can remain safely because their URLs still identify old bytes. A purge is useful for mutable content or urgent removal, but propagation and browser caching have separate limits.

### 6. Push or pull CDN for a video launch and a long-tail image catalog?

Known launch assets may justify push distribution and explicit pre-positioning. Check whether uploading to the provider actually warms the relevant edges. Pull fits a huge long-tail catalog because only requested images need populating.

For live video, distinguish ingesting the stream from caching segments at the edge. A provider can use push ingest and pull-based edge delivery in the same system.

### 7. What should you avoid caching, and why?

Name examples from all three tests. An old permission may authorize a revoked user. A shared per-user response may leak private data. A one-off report may never be reused.

Also distinguish an informational display from an authoritative decision. A cached inventory display can be acceptable while final checkout still verifies stock transactionally.

### 8. LRU or LFU for a workload with periodic batch scans?

A one-time scan can push useful entries out of plain LRU. LFU with decay can resist that scan when the normal popularity distribution is stable. W-TinyLFU adds admission decisions that help reject low-value scan entries.

If the hot set changes rapidly, frequency history can itself become stale. Benchmark a representative trace rather than assuming one policy wins everywhere. CLOCK-Pro, ARC, 2Q, and S3-FIFO offer other ways to handle reuse and overhead.

### 9. Estimate memory and node count for 100M items of 2 KB each.

Using decimal units, the raw values occupy `100M × 2 KB = 200 GB`. That is only the payload. Add key sizes, metadata, allocator overhead, fragmentation, replication, and headroom.

Then ask whether all 100M items must be cached. A target hit ratio depends on the request distribution and cache policy, not just item count. For a chosen working set, divide the full estimated footprint by usable memory per node and account for replicas. Also verify throughput and per-shard skew; memory capacity alone may understate the node count.

### 10. Some invalidation events are dropped. How do you stay correct?

First state the required guarantee. A TTL can eventually remove the old copy, but it may not meet an immediate freshness requirement. Use durable delivery and retries, version-aware/idempotent consumers, and CDC replay or reconciliation where appropriate.

Versioned keys prevent old and new versions from overwriting each other, but readers still need a fresh version pointer. Monitor consumer lag and missed-event recovery. Stronger guarantees need stronger enforcement than a TTL alone.

### 11. What does consistent hashing solve, and what does it not solve?

It reduces key movement when nodes join or leave. Virtual nodes improve ownership balance across physical machines. This avoids the large remapping caused by `hash % N`.

It does not divide one key's request rate. A key still has one ring position and owner. Use local caching or multiple read copies for that separate problem.

### 12. Write-through or write-back for a like/view counter?

Write-back can combine many increments into fewer database updates. That reduces write load and acknowledgement latency. Readers of the database see delayed counts.

If every acknowledged increment must survive, durably record it before acknowledging. Make retries safe so a repeated flush does not double-count. If the counter must be transactionally correct and immediately visible, the design may need synchronous authoritative updates instead. The word "counter" alone does not determine the durability requirement.

---

## References

Use the pattern explanations to build a model first. Then use these sources for the exact protocol, product behavior, and research behind each mechanism.

### General caching and distributed-systems background

- Phil Karlton's often-quoted observation: "There are only two hard things in Computer Science: cache invalidation and naming things." It captures the maintenance problem introduced by extra copies.
- Alex Xu, *System Design Interview*, Vol. 1 and 2, plus the [ByteByteGo blog/newsletter](https://bytebytego.com): caching, CDN, and consistent hashing explanations.
- Martin Kleppmann, *Designing Data-Intensive Applications* (DDIA): replication, consistency, and derived-data/CDC concepts.
- [The system-design-primer](https://github.com/donnemartin/system-design-primer): caching pattern comparisons and broader system-design context.

### Distributed cache implementations and coordination

- Nishtala et al., ["Scaling Memcache at Facebook," NSDI 2013](https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170_update.pdf): delete semantics, leases, stale fills, and the thundering herd.
- Netflix Tech Blog, ["Announcing EVCache"](https://netflixtechblog.com/announcing-evcache-distributed-in-memory-datastore-for-cloud-c26f4e11f745): a Memcached-based, multi-AZ design.
- Redis [Cluster specification](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/): 16,384 hash slots, cluster routing, and hash tags.
- Redis [eviction documentation](https://redis.io/docs/latest/develop/reference/eviction/): `maxmemory-policy`, sampling, and LRU/LFU choices.
- Redis [`SET` command](https://redis.io/docs/latest/commands/set/): `NX`, `PX`, and related options.
- Redis [FAQ](https://redis.io/docs/latest/develop/get-started/faq/): Redis versus Memcached and related implementation questions.
- [Memcached protocol](https://github.com/memcached/memcached/blob/master/doc/protocol.txt): `gets`, `cas`, `NOT_FOUND`, and conditional update behavior.
- AWS documentation for [ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html), [DAX concepts](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.concepts.html), and [DAX consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.consistency.html): managed caching, read/write-through behavior, and item/query cache consistency.

### Eviction and stampede research

- Vattani, Chierichetti, and Lowenstein, "Optimal Probabilistic Cache Stampede Prevention," VLDB 2015: XFetch and early recomputation.
- Ben Manes, [Caffeine](https://github.com/ben-manes/caffeine): W-TinyLFU, admission, and local cache loading.
- Yang et al., "FIFO queues are all you need for cache eviction," SOSP 2023: S3-FIFO and the cost of cache-policy bookkeeping.

### CDN and HTTP behavior

- [Cloudflare Learning Center](https://www.cloudflare.com/learning/cdn/): CDN architecture, caching, cache-control, purging, and tiered caches.
- Fastly documentation: surrogate keys, tag-based purge, and instant purge behavior.
- AWS [CloudFront documentation](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Introduction.html): origin shield, cache behaviors, and cache policies.
- MDN, [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching): `Cache-Control`, `ETag`, `Vary`, and `stale-while-revalidate`.
- [RFC 9111: HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111): authoritative HTTP storage, freshness, age, and validation rules.
- [RFC 8246: HTTP Immutable Responses](https://www.rfc-editor.org/rfc/rfc8246): the scope of `immutable` during a response's freshness lifetime.

### Video explanations for another pass

- ByteByteGo, "Top caching strategies."
- Gaurav Sen, caching and consistent hashing videos.
- Hussein Nasser, caching pitfalls and CDN discussions.
- Jordan has no life, system-design consistency and caching series.
