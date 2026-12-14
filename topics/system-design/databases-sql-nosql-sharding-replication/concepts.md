# Databases: SQL vs NoSQL, Indexing, Sharding and Replication

The previous topic ended on a hot row: a flash-sale counter taking 24,000 increments per second, where a cache can absorb the reads but every write still lands on one database partition. [Hot shards and hot keys](#hot-shards-and-hot-keys-detection-and-mitigation) settles that row, once partitioning and replication are in place.

The 200M-DAU timeline writes about 8,000 posts per second at peak and stores about 440 TB a year at three copies. A single primary can absorb roughly 10,000 simple writes per second and holds a few TB comfortably, so the write rate fits one machine and the storage does not. That gap forces four choices: the shard key that splits rows across machines, the replication scheme that copies them, and the data model and indexes that decide which queries stay cheap once rows are split. Each choice sets a consistency guarantee, a latency floor, a failure blast radius and a cost curve, and no database wins on all four. For a given access pattern, which store, index, shard key and replication scheme fit, and what does each one cost?

---

## Relational databases and the relational model

*Used to justify one relational primary as the default, and as the base for ACID, indexing, query planning and WAL replication, until a named constraint breaks it.*

A relational database lets you say which rows you want and leaves the engine to work out how to fetch them, and that split keeps it the default for data with invariants. Take a Postgres ledger with an `accounts` and a `payments` table, where a balance must never go negative and every payment must point at an existing account. The database stores each kind of record as a table, also called a relation, of rows and columns with a fixed schema and enforced types. A foreign key turns the payment-to-account link into a rule the database checks on every write. You write the query in SQL as a description of the result, and the engine picks the access path, such as which index to scan and in which order to join the tables.

On disk, rows live in fixed-size pages, typically 8 KB in Postgres and 16 KB in InnoDB, and B+tree indexes point into those pages. The planner compares candidate plans by estimated cost, using table statistics such as row counts and value histograms. That planner is a **cost-based optimizer**: it scores each plan from those statistics and runs the cheapest one. It chooses the join algorithm (nested loop, hash join or merge join) and decides which indexes to use.

A crash between changing a page in memory and writing it to disk would lose the change or leave a half-written page. The engine therefore appends every change to a sequential log first. That log is the **write-ahead log** (WAL), called the redo log in InnoDB, and it makes changes durable and crash-recoverable before the changed pages are flushed. After a crash, the engine replays the log to rebuild the changes the pages had not yet received.

Postgres, MySQL/InnoDB, Oracle and SQL Server all work this way. They are the default for OLTP (online transaction processing) systems: financial ledgers, orders, inventory, user accounts, and anything with an invariant such as "balance never negative" or "one seat per booking". A single well-tuned Postgres node on modern hardware handles tens of thousands of simple QPS and low-hundreds-of-GB to a few TB comfortably before you must scale horizontally.

You get strong consistency, ACID transactions, flexible ad-hoc queries, joins, referential integrity, mature tooling and decades of operational knowledge. You pay with write scaling. A single primary bounds write throughput, schema changes on huge tables can be painful, and joins across a sharded relational database are expensive. Pick relational when the data is relational, you need transactional integrity or rich queries, and your write volume fits one primary or shards cleanly onto a bounded set of primaries. Treat it as the correct default, and reach for NoSQL only when a specific constraint forces it.

When the queries are known in advance and one primary cannot hold the write rate, non-relational models give up joins to scale out.

---

## NoSQL data models: document, key-value, wide-column, graph

*Used to match a known access pattern to the store family that serves it, accepting that family's query limits and scaling profile.*

Each NoSQL family drops joins, a fixed schema, or both, so that one access pattern can spread across many machines. Take a chat app whose every read asks for the latest 50 messages in one channel. A normalized relational design stores messages in one table and filters and sorts them at read time, which is wasted work when the query never changes shape. A store that keeps each channel's messages together, already sorted by time, answers that read with one sequential scan on one machine.

**NoSQL** is the umbrella name for non-relational stores that relax the schema, joins, or both, in exchange for horizontal scaling, flexible modeling, or a data model that fits one access pattern. Four families dominate, and each answers the question "what shape does a read take?" differently:

| Family | Model | Best for | Examples | Weakness |
|---|---|---|---|---|
| Key-value | opaque value by key | caches, sessions, feature flags | Redis, DynamoDB, Memcached | no queries beyond the key |
| Document | JSON/BSON docs, nested | content, catalogs, user profiles | MongoDB, Couchbase, DynamoDB | joins/transactions across docs weaker |
| Wide-column | rows with dynamic column families, sorted | time-series, feeds, huge write volume | Cassandra, ScyllaDB, HBase, Bigtable | must design table per query; no ad-hoc joins |
| Graph | nodes + edges | social graph, fraud, recommendations | Neo4j, Neptune, JanusGraph | hard to shard; scaling traversals is costly |

Most scale-out NoSQL stores split data across nodes by a **partition key**, the attribute whose hash or range decides which node stores a row, and they keep N copies of each partition. They expose only key-based or partition-scoped queries. You therefore model tables around the queries you will run, which DynamoDB calls query-first or single-table design, rather than normalizing and joining at read time. In the chat example, the channel ID is the partition key and the message time is the sort order inside the partition.

Amazon's internal Dynamo store, described in the 2007 Dynamo paper, backed the shopping cart, and DynamoDB, the managed service that followed it, backs many AWS services. Cassandra stores Netflix viewing data, and it held Discord's message history until Discord moved that cluster to ScyllaDB in May 2022. MongoDB is common for content and CMS workloads, Redis for caching, rate limiting and leaderboards (through sorted sets), and Neo4j or Neptune for social and fraud graphs.

These stores give you horizontal scale on commodity nodes, a flexible schema that can evolve, predictable single-digit-ms latency at scale, and high write throughput. They take away ad-hoc queries, joins, referential integrity and, historically, multi-key transactions. That complexity moves into application code, and denormalization means duplicated data and update fan-out. Pick key-value when access is purely by primary key and you need extreme throughput or low latency. Pick document when entities are self-contained aggregates read and written as a unit. Pick wide-column for massive append-heavy write volume with known query patterns, such as time-series and feeds. Pick graph when the relationships and traversals are the query, such as friends-of-friends or "who shares a device".

Dropping joins is one relaxation, and the other is how strictly the store keeps concurrent writes and copies in agreement.

---

## ACID versus BASE

*Used to decide whether a workload must stall for correctness or repair later, and to ground MVCC, isolation anomalies and transaction costs.*

ACID and BASE answer one question in opposite ways: when transactions or copies could disagree, does the store stall to stay correct, or keep serving and repair later? Two customers try to buy the last seat on a flight at the same moment. A store that lets both succeed has sold one seat twice. **ACID** (atomicity, consistency, isolation, durability) is the guarantee that rules this out: a transaction applies all of its changes or none, leaves the data valid, behaves as if it ran alone, and survives a crash once committed.

A video's view counter that runs a few seconds behind harms nobody, and stalling a page view to keep it exact would cost more than the error. **BASE** (basically available, soft state, eventually consistent) describes stores that keep answering while copies disagree and let the copies converge once writes stop. It accepts temporary inconsistency in exchange for staying up and scaling out.

ACID isolation is enforced in one of two ways. Locking makes a transaction wait for any row another transaction is using. Locking alone would make a long report block every writer it reads past. **MVCC** (multi-version concurrency control) removes that conflict: each write creates a new version of the row, and each reader sees the snapshot of versions that existed when it started.

The isolation levels trade correctness for concurrency, and each level adds protection against one more anomaly.

| Level | Anomaly it adds protection against | What the anomaly looks like |
|---|---|---|
| Read Committed | dirty read | reading another transaction's uncommitted change |
| Repeatable Read | non-repeatable read | reading one row twice and getting two values |
| Snapshot | phantom read | rerunning a query and finding new matching rows |
| Serializable | write skew | two transactions each change a different row and together break a rule |

[MVCC internals and serializable snapshot isolation](#mvcc-internals-and-serializable-snapshot-isolation) shows where each level stops, which differs by engine. BASE systems instead let replicas diverge and reconcile later. [Multi-leader and leaderless conflict resolution](#multi-leader-and-leaderless-conflict-resolution-in-depth) covers last-write-wins (keep the newest timestamp), vector clocks (version counters that expose concurrent writes) and CRDTs (data types that merge without coordination). Read repair, which fixes a stale replica when a read finds it, is covered under [leaderless replication](#replication-leader-follower-multi-leader-leaderless).

ACID buys correct invariants and simpler application reasoning. It costs coordination, locks or consensus, which limits throughput and adds latency, especially across nodes and regions. BASE buys high availability, low latency and horizontal scale, and the application must tolerate or handle stale reads and conflicts. Money, inventory and bookings need ACID. Likes, view counts, feeds, telemetry and presence are fine under BASE, which is far cheaper to scale. The line is blurrier than the classic dichotomy: modern DynamoDB and MongoDB now offer transactions, and Spanner and CockroachDB give ACID at scale.

A consistency choice sets how copies may disagree, and the schema decides how many copies of one fact exist in the first place.

---

## Normalization versus denormalization

*Used to decide when a read path should copy facts instead of joining them, which later justifies read models, CDC sync and a single source of truth.*

Normalization stores each fact once and joins at read time, denormalization copies facts so reads skip the join, and the read/write ratio picks between them. A blog that stores the author's name inside each of her 10,000 posts must rewrite 10,000 rows when she changes it, and any row it misses shows the old name. **Normalization** prevents that by splitting data into related tables so each fact lives in exactly one place. Normal forms (1NF→3NF/BCNF) make every non-key column depend on "the key, the whole key, and nothing but the key".

The opposite pressure comes from reads. A home feed that joins posts, authors and follows on every load repeats the same join thousands of times per second. **Denormalization** materializes the shape a query needs ahead of time: embedding an author's name in each post, maintaining a precomputed feed, or storing a counter column.

OLTP relational schemas are typically kept at about 3NF. NoSQL stores and read-heavy paths denormalize aggressively, for example with a Cassandra design of one table per query, or with a fan-out-on-write feed table.

A normalized schema gives you no update anomalies, because you change a fact in one place, plus less storage and integrity through foreign keys. Its reads need joins, which get slower and more complex at scale. A denormalized schema gives fast, join-free, shard-friendly reads. It costs update fan-out (change the author name in N posts), storage bloat, and the risk that copies disagree. Reads can outnumber writes 100:1–1000:1, so denormalize on hot read paths. Keep a normalized source of truth and derive the denormalized copies from it (through application logic, materialized views or CDC), so data has one authoritative place to fix.

Whether data is normalized or not, a query still has to find its rows without reading the whole table.

---

## Indexing and index data structures

*Used to turn a full-table scan into a lookup the planner can choose, and to explain local, global, covering and vector indexes.*

An index spends extra storage and write work so that a lookup touches a few pages instead of the whole table. Finding one user by email in a 100-million-row table with no index means reading every row, an O(N) scan. An index is an auxiliary structure, sorted or hashed by the indexed column, that turns that scan into an O(log N) or O(1) lookup. Every write must then update every relevant index as well as the row.

A query that asks for one email and another that asks for every signup between two dates need different things: one needs an exact match, the other needs keys in order. The **B+tree**, the default index in relational databases, serves both: it keeps keys sorted in a balanced tree, and its leaves link to each other so a range scan walks along them. It supports point lookups, range scans and ordered iteration, and it is typically 3–4 levels deep for hundreds of millions of rows. A hash index maps each key to a bucket through a hash function, which gives O(1) equality lookups but no range or ordering support, so it suits lookups like a session ID and nothing that sorts.

A range scan over an index whose entries point at rows scattered across the table can read one page per matching row. A **clustered index** avoids that by storing the table rows themselves in index order, as InnoDB does with the primary key.

A secondary index stores the indexed key plus a pointer to the row. In InnoDB that pointer is the primary key, so fetching other columns means a second lookup into the clustered index. A **covering index** removes that second lookup by including every column the query needs, so the query never touches the base table.

An index on several columns, `(a, b, c)`, sorts entries by `a` first, then by `b` within each `a`, then by `c`. Rows with a given `b` value are therefore scattered across every `a` value, and the index cannot jump to them. This is the **leftmost-prefix rule**: a composite index on `(a, b, c)` serves filters on `a`, `a,b` and `a,b,c`, and not `b` or `c` alone.

Some predicates do not fit a sorted key at all, so specialized indexes exist, each for one shape of question. An inverted index maps each word to the documents containing it, for full-text search. GiST and GIN, Postgres index types, serve JSON and geographic data. Vector indexes (HNSW and IVF, covered in [vector databases](#vector-databases-and-similarity-search)) find the stored embeddings nearest to a query. LSM-based indexes use the append-only engine described in [storage engines](#storage-engines-lsm-tree-versus-b-tree).

Indexes make reads on indexed predicates much faster, and they can let a query skip a sort or answer from the index alone. They cost write amplification, because each insert or update touches every index, plus storage, and the optimizer can still pick a bad plan. Too many indexes slow writes and waste space; too few cause full scans. Index the columns used in WHERE, JOIN and ORDER BY that have high selectivity, meaning each value matches a small fraction of rows. Avoid indexing low-cardinality columns such as a boolean, where a scan is often cheaper than following the index to half the table. Use composite and covering indexes to serve a specific hot query end to end.

An index helps only if the planner chooses it, and the planner chooses from estimates that can be wrong.

---

## Query optimization and execution plans

*Used to read an execution plan and tell a wrong row estimate from a missing index before fixing indexes, statistics, batching or query shape.*

The same SQL can run in milliseconds or minutes, because the planner picks a plan from row estimates and a wrong estimate picks a wrong plan. `EXPLAIN` shows the plan the optimizer chose, and `EXPLAIN ANALYZE` runs it and shows estimated rows next to actual rows. Suppose a join input is estimated at 40 rows and actually returns 2,000,000. A nested-loop join, which probes the inner table once per outer row, is the cheapest choice when the outer input is small, so the planner picked it for 40 rows and now runs two million probes.

Three signs in a plan point to trouble. A sequential scan on a large table where an index should apply means the index is missing or unusable. A nested-loop join over millions of rows should usually be a hash or merge join. A large gap between estimated and actual rows means the statistics are stale, and running `ANALYZE` refreshes them.

A function applied to an indexed column hides the column's sorted values from the index: `WHERE lower(email) = ?` cannot use an index on `email`. A predicate the index can serve directly is called **sargable**. Avoiding `SELECT *`, `OR` across different columns, and functions on indexed columns keeps predicates sargable. The other fixes are to add or adjust an index, update statistics with `ANALYZE`, denormalize, or add a covering index.

An application loop that fetches 100 orders with one query and then their items with one query per order sends 101 queries where one would do. That pattern is the **N+1 query problem**, a classic app-level anti-pattern, and the fix is to batch the lookups or join instead.

Fixing a plan has a price. Adding an index to fix one query slows writes and may not help other queries, and rewriting a query for one engine's optimizer may not port to another.

Plans and indexes sit on top of a storage engine, and the engine's write strategy sets what every read and write costs.

---

## Storage engines: LSM-tree versus B-tree

*Used to choose in-place B-tree or append-only LSM writes, before the RUM section quantifies amplification and compaction.*

A storage engine either updates data in place or only appends, and that one decision sets its read, write and space amplification. Change one 200-byte row in a B-tree engine and the engine rewrites the whole 16 KB page that holds it. B-trees update data in place: reads are one tree traversal, a WAL provides durability, and writes cause random I/O and page splits. The rewriting of whole pages plus the WAL is the B-tree's **write amplification**, the bytes the engine writes for each byte the application changed.

A metrics pipeline writing a million points per second to scattered keys would turn every point into a random page write under a B-tree. An LSM-tree (log-structured merge-tree) only appends instead. Each write goes to an in-memory sorted buffer, the **memtable**, and to the WAL.

When the memtable fills, the engine writes it to disk in one sequential pass as an immutable sorted file, an SSTable (sorted string table). Flushes pile up SSTables, and the same key can sit in several of them with different values, or with a tombstone that marks it deleted. **Compaction** is the background merge that combines SSTables, moving data from L0 (fresh flushes) into larger levels L1, L2 and beyond, and discards overwritten and deleted keys, so the number of files a read must check stays bounded.

```mermaid
flowchart LR
  subgraph write["Write path"]
    W["write"] --> M["memtable (RAM) + WAL"]
    M -->|"flush when full"| L0["SSTable L0"]
    L0 -->|"compaction (merge)"| L1["SSTable L1"]
    L1 --> L2["SSTable L2 ..."]
  end
  subgraph read["Read path: get(k)"]
    R1["check memtable"] --> R2["each SSTable newest to oldest"]
    R2 --> R3{"bloom filter says maybe?"}
    R3 -->|"no: skip file"| R2
    R3 -->|"yes"| R4["binary-search the SSTable index"]
    R4 --> R5["return first hit"]
  end
```

### Where LSM reads pay: many files per lookup

A read checks the memtable, then the SSTables from newest to oldest, and stops at the first file that holds the key. A lookup for a key that does not exist, across 20 SSTables, would search all 20 files. A **bloom filter** is a small bit array per SSTable that answers "might this file hold key k?": inserting a key sets a few bits chosen by hash functions, and a lookup checks those bits. Bits are never cleared, so a present key always finds its bits set and the filter has no false negatives. Other keys can set the same bits, which produces false positives at a tunable rate, about 1% at ~10 bits/key. A "no" lets the read skip the file without disk I/O, which makes LSM reads on missing keys fast.

LSM engines include Cassandra, ScyllaDB, RocksDB, LevelDB, HBase and Bigtable. B-tree engines include InnoDB/MySQL, Postgres and most relational engines. DynamoDB's storage replicas also keep a B-tree plus write-ahead logs, according to its [2022 USENIX ATC paper](https://www.usenix.org/system/files/atc22-elhemali.pdf).

| | B-tree | LSM-tree |
|---|---|---|
| Write throughput | Lower (random, in-place) | Higher (sequential appends) |
| Read latency | Predictable, single lookup | Variable (multiple SSTables; bloom filters help) |
| Write amplification | Moderate (WAL + page rewrites) | High from compaction, but sequential |
| Space amplification | Lower | Higher (old versions until compaction) |
| Space savings | — | Better compression (sorted immutable files) |
| Predictable latency | Better | Compaction can cause latency spikes |

Pick a B-tree for read-heavy, latency-predictable OLTP and transactional workloads. Pick an LSM-tree for write-heavy and ingest-heavy workloads such as time-series, logs, feeds and metrics, where you accept read-side effort and background compaction in exchange for high write throughput and compression.

An engine stores what one node holds, and once the data outgrows one node, the rows must be split across several.

---
## Partitioning and sharding strategies

*Used to choose the shard key that later sections migrate, index and protect from hotspots, bounding scatter-gather and resharding costs.*

Sharding splits the rows themselves across machines, so it is the move that scales writes and storage past one node; replication copies those rows and scales reads and availability. The timeline's 440 TB a year at three copies cannot sit on one machine however large it is. Splitting the dataset horizontally gives each node a subset of the keyspace, and each subset is a **shard**, also called a partition. Sharding and replication are orthogonal and usually combined: each shard has one primary plus N replicas.

```mermaid
flowchart LR
  subgraph writes["WRITES (scale via sharding)"]
    A["Shard A<br/>keys 0-333"]
    B["Shard B<br/>keys 334-666"]
    C["Shard C<br/>keys 667-999"]
  end
  subgraph reads["READS (scale via replication)"]
    N["each shard = 1 primary + N replicas"]
  end
```

### Five ways to decide which shard owns a key

Every strategy answers the same question, which shard owns key `user:4217`, and they differ in what they keep together and what they spread apart.

- Range partitioning splits by key ranges (A–F, G–M…, or time ranges). It keeps neighboring keys together, so range scans are cheap. It is prone to **hotspots**, a shard that receives far more load than the rest, because the newest time range or an alphabetical skew takes all the traffic.
- Hash partitioning places each key with `hash(key) % N`. It spreads keys evenly, destroys range-scan locality, and remaps nearly every key when N changes.
- Consistent hashing, from [load balancing algorithms](/study/system-design/scalability-and-load-balancing#load-balancing-algorithms), puts keys and nodes on a ring, and virtual nodes (many ring positions per node) smooth out imbalance. It moves only about 1/N of keys when a node joins or leaves. Cassandra and Dynamo use it.
- Directory-based (lookup) sharding keeps a service that maps each key to its shard. Rebalancing means editing the map, which gives the most flexibility, but the directory adds a lookup hop and is a potential single point of failure or bottleneck.
- Geo or entity partitioning splits by region or tenant, the same cell idea as [cell-based architecture](/study/system-design/scalability-and-load-balancing#cell-based-architecture), to keep data near users and bound the blast radius.

### The shard key decides which queries stay on one shard

An orders table sharded by an auto-increment order ID sends every new order to the shard that owns the highest IDs, so one shard takes 100% of the writes while the others idle. The **shard key** is the attribute the strategy above is applied to, and it is the most important sharding decision. A good shard key has high cardinality (many distinct values), even access across those values, and alignment with the dominant query, so most queries hit a single shard.

Bad keys fail in two ways. A key with few values or monotonic values creates hotspots: sharding by `country` lets one country dominate, and a monotonically increasing `timestamp` or auto-increment ID sends all writes to the last shard. The fix is to hash the key or prefix it with a random or high-cardinality value, which is write sharding, the technique DynamoDB's documentation recommends for a hot partition key. A key that does not match the query causes **scatter-gather**: a query that omits the shard key must fan out to every shard and merge, so it is slow and as slow as the slowest shard.

Splitting or rebalancing shards as you grow is operationally hard: data must move live, traffic must keep flowing, and no write may be lost. Three techniques reduce the pain: pre-split into many logical shards up front and pack several onto each node (Vitess, MongoDB chunks), use consistent hashing to minimize movement, or remap through a directory. [Online resharding](#online-resharding-and-live-data-migration) walks through the migration itself, and its cost is why choosing a scalable shard key early matters.

Sharding buys near-linear scaling of writes and storage, smaller per-shard indexes, and fault isolation, since one shard down does not take all shards down. It costs hard or expensive cross-shard joins and transactions, operational complexity, rebalancing risk, hotspots when the key is wrong, and complicated global secondary indexes and unique constraints. Shard only when vertical scaling, a single primary with read replicas, and caching cannot cope; sharding prematurely adds that complexity before anything needs it.

Each shard is now one node's worth of data, and that node can still crash, so every shard needs copies.

---

## Replication: leader-follower, multi-leader, leaderless

*Used to decide which copies may accept a write, which sets failover behavior, quorum guarantees and conflict handling.*

Replication keeps copies on several nodes for availability, read scaling and locality, and the schemes differ in who may accept a write. Lose the one machine holding a 2 TB shard and its rows are unreadable until a copy takes over. A copy also lets a reader in Europe read from a European node and lets reads spread over several machines. The design question for each scheme is which copies accept writes and how they settle disagreement.

**Leader-follower replication**, also called single-leader or primary-replica, sends every write to one node, the leader, which streams a replication log to read-only followers. It is simple, has no write conflicts, gives strong consistency for reads from the leader, and is easy to reason about. The leader is a write bottleneck and a single point of failure for writes. Failover needs leader election and risks lost writes or split-brain, the state where two nodes both act as leader; a fencing token, a number that rises with each election, lets the storage layer reject writes from the old leader, and a quorum-based election stops two nodes winning at once. It is the default, as in a Postgres or MySQL primary with replicas.

A user in Sydney writing to a leader in Virginia pays a cross-Pacific round trip on every write, and a Virginia outage stops all writes. Multi-leader replication removes both problems by letting several leaders accept writes, often one per region, and replicate to each other. It buys write locality and tolerates a leader or data-center outage for writes. The same row edited in two regions at once produces a **write conflict** that must be reconciled by last-write-wins, an application merge or CRDTs, and convergence is eventual. Use it for multi-region write locality, offline-capable apps such as calendars and collaborative editing, and CRDT-backed systems.

A single-leader store blocks writes for the seconds a failover takes. **Leaderless replication**, the Dynamo style, has no leader at all: a client or coordinator writes to several replicas and reads from several. With N replicas, a write waits for W acknowledgements and a read asks R replicas. When W + R > N, every read set overlaps every acknowledged write set, as [the fundamentals topic derived](/study/system-design/fundamentals-and-framework#why-quorum-sets-overlap). With N = 3, W = 2 and R = 2, any two replicas a read contacts share at least one with the two that acknowledged the write. Under a strict quorum, a read after an acknowledged write therefore reaches at least one replica that holds it. Two limits remain. A write that has reached fewer than W replicas is not yet acknowledged, so a concurrent read can still return the old value. A sloppy quorum, defined below, gives up the overlap. Read repair and Merkle-tree sync heal replicas that drift.

Leaderless stores buy high availability, no failover step, and consistency tunable per request. They cost application-level conflict and version handling plus extra latency for quorum reads. A **sloppy quorum**, which accepts writes on any reachable nodes during a partition and hands them back later, trades the overlap guarantee for availability. Cassandra and Riak are leaderless, always-writable stores. DynamoDB's own replication is leader-based per partition. According to its 2022 USENIX ATC paper, each partition's replicas elect a leader with Multi-Paxos, a consensus protocol for agreeing on one value, and only the leader serves writes and strongly consistent reads.

| | Single-leader | Multi-leader | Leaderless |
|---|---|---|---|
| Write conflicts | None | Yes (must resolve) | Yes (must resolve) |
| Availability for writes | Lost during failover | High | High |
| Consistency | Strong (from leader) | Eventual | Tunable (quorum) |
| Complexity | Low | High | High |
| Typical use | OLTP default | Multi-region writes | AP, always-on KV |

Whichever node takes the write, it must decide whether to wait for its copies before telling the client "done".

---

## Synchronous versus asynchronous replication and replication lag

*Used to trade write latency against lost writes and stale replica reads, including across regions.*

The leader can acknowledge a write before or after its replicas have it, and that choice trades write latency against the writes a crash can lose. A leader that acknowledges a payment and crashes 50 ms later, before any replica received it, has told the customer "paid" about a payment that no surviving node holds. Synchronous replication prevents that by waiting for replicas to confirm before acknowledging. It loses no data on leader failure, and it adds write latency, plus an availability risk when a replica is slow or down. Asynchronous replication acknowledges immediately and replicates in the background, which is fast, and a leader crash can lose the last unreplicated writes.

Waiting for every replica lets one slow replica stall all writes. **Semi-synchronous replication**, or quorum commit, waits for at least one replica, or a majority, and keeps the rest async. Postgres synchronous replication, MySQL semi-sync and Raft/Paxos majority commit all live here. They bound data loss while limiting latency to the fastest majority.

### What a stale replica shows the user

**Replication lag** is the delay before a write appears on a follower, from milliseconds to seconds, and it grows under write bursts or on slow replicas. Reading from a lagging replica causes three anomalies, each with its own fix:

- Read-your-writes fails when a user updates a profile and then reads a stale replica that still holds the old version. Read from the leader for a window after the write, or record the write's log position (LSN) and route the read to a replica that has applied it.
- Monotonic reads fail when successive reads hit replicas with different lag, so data appears to move backward in time. Pin each user to one replica.
- Consistent prefix reads fail when causally related writes are seen out of order, such as an answer before its question. This happens when the two writes land on different partitions that replicate at different speeds; route related writes to the same partition or track their causal order.

Synchronous replication buys durability with no lost writes and costs latency, and a slow or failed replica can stall writes. Asynchronous replication buys low latency and keeps replica problems off the write path, and it costs a window of potential data loss plus stale reads. Money and ledgers need sync or quorum commit. Read-scaling replicas for feeds or search can be async. Cross-region replication is usually async, because sync across regions adds tens-to-hundreds of ms per commit.

Async replicas are still the cheapest way to add read capacity, provided the reads routed to them can tolerate that lag.

---

## Read replicas and read scaling

*Used to add read capacity without raising the single-primary write ceiling, with explicit freshness and primary-routing rules.*

Read replicas add read capacity by sending queries to followers, and every replica added keeps the same single-primary write ceiling. The timeline serves about 80K reads per second at peak and only 8K writes. Most of that read load can leave the primary if reads go to followers while the primary keeps the writes. A **read replica** is an async follower that serves read-only queries. A cache in front cuts read load further.

The application sends writes to the primary and reads to replicas. Routing happens in the application or through a database-aware proxy such as ProxySQL or an RDS reader endpoint, while PgBouncer pools connections in front of whichever host it is pointed at. Replicas are typically async, so they lag.

Read replicas give cheap horizontal read scaling, isolation for analytics and reporting, and high availability, because a replica can be promoted. They cost stale reads from replication lag and give no write scaling, since writes stay bound by one primary. Each replica also replays the primary's full write stream, so under heavy write load the replicas themselves fall behind. Use them for read-heavy workloads that tolerate slight staleness. Route reads that need read-your-writes to the primary, or use LSN-based routing. Put a read-through cache in front before adding many replicas.

Replicas spread reads, and the next problem is a write that must change rows on two different shards at once.

---

## Distributed transactions and two-phase commit

*Used to choose a single-shard design, 2PC, a saga or a consensus-backed transaction for a cross-shard write.*

A single database makes a multi-row update atomic for free, and once the rows sit on different shards or services, atomicity needs a protocol or a redesign. A checkout debits a wallet on shard A and decrements stock on shard B. If A commits and B fails, the customer has paid for an item that was never reserved. A distributed transaction is one logical operation that must update data on several shards or services atomically. The classic protocol is two-phase commit, and modern systems often avoid it with sagas or single-shard designs.

Two-phase commit (2PC) runs a coordinator through two named phases. In the prepare phase, the coordinator asks every participant to vote, and each yes-voter holds its locks and promises it can commit. In the decide phase, the coordinator tells all participants to commit if every vote was yes, and to abort otherwise.

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant A as Shard A (wallet)
  participant B as Shard B (stock)
  C->>A: prepare
  C->>B: prepare
  A-->>C: vote yes (locks held)
  B-->>C: vote yes (locks held)
  Note over C: decide: all yes, so commit
  C->>A: commit
  C->>B: commit
```

The blocking problem sits between the two phases. Suppose the coordinator crashes after prepare. A participant that voted yes cannot commit or abort on its own, so it keeps its locks until it learns the decision. If the coordinator stays down, that wait can be indefinite. Even without a crash, 2PC holds locks across two round trips, so it scales poorly and hurts availability. The coordinator is also a single point of failure. Three-phase commit (3PC) adds a pre-commit step so participants can finish without the coordinator, assuming no network partition. Consensus-backed commit replicates the coordinator's decision so another node can finish it. Both reduce the risk at the cost of more complexity.

A saga avoids distributed locks by breaking the operation into local transactions, each paired with a **compensating action** that undoes its business effect if a later step fails. The steps are coordinated by events (choreography) or by a central orchestrator. A saga stays available, and it gives only eventual consistency with no isolation: other users can see the intermediate state, so compensations must be designed for that and must be idempotent. [Coordinating writes across shards](/study/system-design/scalability-and-load-balancing#coordinating-writes-across-shards) introduced both, and the event-driven topic covers sagas in depth.

2PC buys strong atomicity and costs blocking, latency and availability, so avoid it across services or regions where you can. A saga buys availability and scale and costs eventual consistency plus application-managed compensation and idempotency. First, design so a transaction touches one shard by choosing a shard key that colocates related data. When the transaction is cross-partition and must be correct at scale, use a consensus-based transactional store (Spanner/CockroachDB) rather than hand-rolled 2PC, and use sagas for cross-service business workflows.

Transactions keep one database correct, and most systems also copy that data into search indexes, caches and warehouses.

---

## Change Data Capture and keeping systems in sync

*Used to keep search, cache, warehouse and service copies aligned without an unsafe dual write.*

CDC copies every committed change out of the database's own log, so derived stores follow the source without the application writing twice. An application that writes the order to Postgres and then sends it to Elasticsearch crashes between the two calls. The order exists and search never hears of it. Writing to the database and to Kafka or Elasticsearch from application code is a dual write, and it is not atomic, so a crash between the writes leaves the stores inconsistent.

Change Data Capture (CDC), introduced in [keeping derived stores in step](/study/system-design/scalability-and-load-balancing#keeping-derived-stores-in-step), streams every committed change out of the database's log, so downstream systems stay in sync in near-real time without dual writes. A connector tails the replication log (Postgres WAL logical decoding, MySQL binlog, Mongo oplog) and publishes row-level change events to a log or stream such as Kafka. Consumers project those events into Elasticsearch, Redis, a warehouse or another service. Debezium is the de facto open-source CDC tool.

Some events are not row changes, such as "order placed" with a business payload. The **transactional outbox** writes that event to an outbox table inside the same database transaction as the business change, and CDC or a relay publishes it afterward. Both rows commit together or neither does. CDC and the outbox make the database the single source of truth and derive everything else from it.

CDC buys decoupled, reliable, near-real-time sync. It enables read models for CQRS (command-query responsibility segregation), cache invalidation, search indexing and analytics without dual writes, and it captures full history as an event log. It costs eventual consistency, because derived stores lag the source, plus operational pieces such as connectors and Kafka, schema-evolution handling, and downstream ordering and idempotency concerns. Use it any time several systems must reflect one dataset: search indexing, cache invalidation, warehouse ETL, microservice data propagation, and event sourcing/CQRS.

CDC makes several stores cheap to keep in step, which raises the question of when a second store is worth running.

---

## Polyglot persistence and choosing the right store

*Used to refuse a second database until a measured access pattern beats the incumbent store.*

Running several databases, each matched to one access pattern, is worth it only when a concrete pattern beats the incumbent store. A typical mature system keeps orders in Postgres, sessions and leaderboards in Redis, search in Elasticsearch, the activity feed in Cassandra, recommendations in a graph database, semantic search in a vector database, and blobs in S3. **Polyglot persistence** is that practice: using several stores because no single database is best at everything.

Each workload gets its ideal latency, scale and model, so no single store is forced to do everything poorly. The price is operational: more systems to run, monitor, back up and secure, more failure modes, and more on-call load. Data duplicated across stores must be kept in sync through CDC or sagas. Justify each additional store by a concrete access pattern the incumbent cannot serve well. Start with one general-purpose database, usually Postgres, which now handles JSON, full-text, geo and even vectors through pgvector, and add specialized stores only when a measured bottleneck demands it. Boring technology and fewer moving parts win until scale forces specialization.

One store that now often joins that list exists for a query no B-tree or hash index can answer.

---

## Vector databases and similarity search

A vector database finds the stored vectors closest to a query vector, among millions of vectors of, say, 1,536 numbers each, which no key lookup or B-tree range can do. A retrieval-augmented generation (RAG) app turns the question "how do I reset my password?" into a list of numbers, an **embedding**, and needs the document chunks whose embeddings point in nearly the same direction.

Exact search compares the query with every stored vector, which is too slow at millions of vectors. **Approximate nearest neighbor** (ANN) search gives up a little recall for a large speed-up by searching only the part of the data likely to hold the closest vectors, measured by cosine or dot-product distance.

Two index families make that trade. HNSW (hierarchical navigable small world) builds layered graphs of neighboring vectors and walks them greedily toward the query; it gives strong recall and latency and uses more memory. IVF-PQ (inverted file plus product quantization) clusters vectors, searches only a few clusters, and compresses each vector to save memory. Pinecone, Weaviate, Milvus, Qdrant, pgvector (a Postgres extension), OpenSearch/Elasticsearch kNN and Redis vector search are common choices. HNSW is the most widely offered index, and IVF variants are narrower: pgvector has IVFFlat (clusters without compression) and Milvus has IVF-PQ.

Uses include RAG, where retrieved chunks ground an LLM's answer, plus semantic search, recommendations, dedup, and image or audio similarity. Vector databases give fast similarity retrieval over billions of vectors. They are approximate (recall below 100%), memory-hungry in HNSW's case, and costly to build indexes for, and they are a retrieval store, so you still need a system of record for the source data and for metadata filtering. Use one when semantic similarity is the query. At smaller scale, or to avoid running a new system, pgvector inside your existing Postgres is often enough; reach for a dedicated vector database at very large scale or for specialized filtering and scaling.

Vector stores specialize one query, and NewSQL takes the opposite route: it keeps general SQL and makes it scale out.

---
## NewSQL and distributed SQL: Spanner, CockroachDB

*Used to price consensus and commit-wait for relational transactions that must survive shard or region failure, before the later section says when to pay it.*

NewSQL keeps SQL and ACID transactions while scaling out horizontally, and it pays for that with a consensus round on every write and, in Spanner, a clock wait before each commit. A SaaS platform has outgrown one Postgres primary and cannot give up cross-row transactions, while plain NoSQL would make it give them up. **NewSQL**, also called distributed SQL, aims to give the SQL interface and ACID transactions of relational databases together with the horizontal scale and fault tolerance of NoSQL. It resolves the old "scale or consistency" dilemma with consensus and carefully managed clocks.

Data is range-partitioned into shards, called ranges in CockroachDB. A shard whose only copy dies loses its committed writes, so each range is replicated ~3–5 ways. A **consensus protocol** makes those copies agree: a write commits only when a majority of replicas accept it, so a node or data-center loss loses no committed write. CockroachDB, TiDB and YugabyteDB use Raft; Spanner uses Paxos.

A transaction that touches two ranges needs both to commit or neither. These systems run 2PC over the consensus groups. Classic 2PC blocks when its coordinator dies, and here the coordinator's state is itself replicated by consensus, so the coordinator is not a single point of failure and blocking lasts only as long as a leader election.

Two transactions on machines with clocks 5 ms apart can be stamped in the wrong order. Spanner's **TrueTime** prevents that by using GPS and atomic clocks to give each clock reading a bounded uncertainty ε. Spanner assigns globally ordered commit timestamps and provides external consistency (linearizability for transactions). It does so by waiting out the uncertainty window before acknowledging a commit, a delay called commit-wait that lasts a few ms. CockroachDB reaches serializable isolation without special hardware, using hybrid-logical clocks, which pair a physical clock reading with a counter so timestamps stay ordered despite small clock differences, plus retries of transactions whose timestamps conflict.

You get ACID, SQL and joins that scale horizontally and survive zone or region failure, elastically, with strong consistency across shards. You pay higher write latency than a single-node database, because consensus and commit-wait cost round trips and cross-region commits take tens of ms. You also pay operational and cost overhead, some SQL and feature gaps compared with mature Postgres or Oracle, and lower pure key-value throughput than an eventually consistent NoSQL store. Pick NewSQL when you need relational semantics together with global scale and high availability, as in multi-region financial, inventory or SaaS platforms that outgrow a single primary and cannot give up transactions. If a single Postgres plus replicas suffices, NewSQL is over-engineering; if you do not need transactions, plain NoSQL is cheaper and faster.

Consensus makes the trade between consistency, availability and latency explicit, and CAP and PACELC name that trade.

---

## CAP, PACELC and the consistency-availability-latency tension

*Used to state, per store and operation, what a partition costs in availability or consistency and what normal operation costs in latency.*

During a network partition a replicated store must choose between correct answers and available answers, and the rest of the time it still trades latency against consistency. [The fundamentals topic defined both theorems](/study/system-design/fundamentals-and-framework#deep-cap-pacelc-quorum-and-spanner-details). Under CAP, a partitioned system cannot guarantee both linearizable consistency and availability for every request. PACELC adds that, else (with no partition), the system trades latency against consistency, because waiting for replicas costs time (see [synchronous versus asynchronous replication](#synchronous-versus-asynchronous-replication-and-replication-lag)). The cap-theorem topic goes deeper. Here the question is where common databases sit.

A cross-region link fails, and a payments database has replicas on both sides. A CP store refuses or stalls writes on the minority side to stay correct. Single-leader relational databases, Spanner, HBase and MongoDB (in its default configuration) behave this way. An AP store keeps both sides writable and reconciles later. Cassandra and Riak behave this way. DynamoDB is only partly AP: its writes go through a partition leader, and only its eventually consistent reads can be served by any replica.

Without a partition, the PACELC labels describe defaults. Dynamo-style stores and Cassandra are PA/EL: they favor availability and low latency. Spanner is PC/EC: it favors consistency even at a latency cost.

Choose CP when correctness must never bend, as for payments and inventory. Choose AP when availability and latency matter more than perfect freshness, as for feeds, carts, telemetry and presence. Most real systems tune this per operation rather than globally, for example by choosing a quorum level per query in Cassandra.

Knowing where each database sits on CAP still leaves the choice of which one to run, and the next section matches each constraint to the store or topology it forces.

---

## Trade-offs and when to use what

*Used as the decision order that every earlier mechanism feeds: store, scaling move, consistency level and storage engine.*

The default is one relational primary, and every later move is justified by the specific constraint it relieves. The guide below matches each constraint to the store or topology it forces.

Between SQL and NoSQL, the relational default holds until a named constraint breaks it:
- Default to relational (Postgres): relational data, transactions, ad-hoc queries, moderate scale. It scales further than people think (replicas, partitioning, caching, pgvector).
- Choose NoSQL when a specific constraint forces it: extreme write throughput or data volume (wide-column), a flexible document access pattern, pure key-value low latency at scale, or graph traversals.
- Choose NewSQL when you need SQL + ACID *and* horizontal or global scale.

Reads and writes scale through different moves, because sharding scales writes and replication scales reads:
- Reads: cache → read replicas → denormalized read models (CQRS).
- Writes: vertical scale → shard (partition writes) → consensus-replicated distributed SQL. Sharding scales writes; replication scales reads and high availability.

Consistency follows the cost of a wrong answer:
- Strong/ACID for money, inventory, bookings, auth.
- Eventual/BASE for feeds, counts, likes, telemetry, search indexes, caches.
- Tunable (quorum) when different operations have different needs.

The storage engine follows the read/write mix:
- B-tree for read-heavy, latency-sensitive OLTP.
- LSM-tree for write/ingest-heavy workloads (time-series, logs, feeds).

The order of scaling moves answers "what is the cheapest next step when the current design runs out?", and it runs from least to most operational cost:

1. Add indexes and tune queries.
2. Add caching (Redis/CDN).
3. Add read replicas; route reads off the primary.
4. Denormalize / materialized views / CQRS read models (sync via CDC).
5. Vertically scale the primary.
6. Functional partitioning (split by service/domain).
7. Horizontal sharding (only when forced) — pick a good shard key.
8. Distributed SQL (NewSQL) if you need transactions at that scale.

### A worked estimate: 100 M users posting twice a day

This social app is a separate example from the 200M-DAU timeline. It assumes a 100:1 read ratio, where the timeline has 10:1. 100 M users each posting 2×/day give ~200 M writes/day ≈ 2,300 writes/s average and ~10k/s peak. Reads at 100:1 give ~230k reads/s average. A single primary can absorb ~10k writes/s, so the writes fit one primary tier sharded by user ID. The 230k reads/s go to a cache, read replicas, and a denormalized feed table (fan-out on write, in an LSM store like Cassandra). Storage is 200 M posts/day × 1 KB × 365 ≈ 73 TB/yr, far past the few TB one node holds comfortably, so the data must be sharded. The chain of reasoning runs estimate → identify the binding constraint → pick the store and topology.

The storage-engine line in that guide hides a three-way tension that the comparison table only hinted at.

---

## The RUM conjecture and amplification in depth

*Used to show that storage-engine tuning moves cost among reads, writes and space, correcting the claim that an LSM always writes less than a B-tree.*

The RUM conjecture says no access method can minimize read cost, update cost and space cost at once, so every storage engine picks which of the three to pay. A Cassandra team switches from size-tiered to leveled compaction to cut the SSTables each read probes, and watches disk writes climb; switching back cuts writes and slows reads. The **RUM conjecture** (Athanassoulis et al., 2016) states that you cannot simultaneously minimize all three of Read overhead, Update overhead and Memory (space) overhead: optimize two and the third gets worse. It sits underneath the LSM-versus-B-tree table above and explains why no storage engine is best for every workload.

Each overhead has a precise ratio, measured as an amplification:

- Read amplification = bytes actually read from storage ÷ bytes the query logically needs. An LSM read may probe the memtable plus several SSTables, which bloom filters reduce; a B-tree read follows one root-to-leaf path.
- Write amplification = bytes written to storage ÷ bytes the application logically wrote. In a B-tree, rewriting a whole 8–16 KB page for a small row change adds the WAL and page splits on top. In an LSM-tree, compaction rewrites the same data across levels.
- **Space amplification** = bytes on disk ÷ live logical bytes. An LSM-tree holds superseded versions and tombstones until compaction reclaims them. A B-tree leaves page fragmentation and ~⅓ empty pages after splits, controlled by the fill factor.

### Compaction strategy is a RUM dial

The same LSM engine can sit at different RUM points depending on how it merges files. Size-tiered compaction (STCS) merges SSTables of similar size, so data is rewritten few times but many overlapping files pile up. Leveled compaction (LCS) keeps each level from L1 up free of overlapping SSTables, so a key lives in at most one SSTable per level, and each level is about 10 times the size of the one before. Time-window compaction (TWCS) groups SSTables by time window and drops whole SSTables once their data expires.

| Strategy | Write amp | Read amp | Space amp | Fits |
|---|---|---|---|---|
| Leveled (LCS) | High (rewrite across levels, often 10–30×) | Low (≤1 SSTable per level) | Low (~10%) | Read-heavy, space-constrained |
| Size-tiered (STCS) | Low | High (many overlapping SSTables) | High (up to ~2× during major compaction) | Write-heavy ingest |
| Time-window (TWCS) | Low | Low for time-range | Low | Time-series with TTL |

For scattered small-row updates, B-tree write amplification is roughly `page_size / row_size`. A 200-byte update rewrites a 16 KB page, about ~80× the payload, before the WAL adds more. A 4 KB row on the same page gives about 4×. That is below leveled compaction's 10–30×, so with larger rows the B-tree writes less than the LSM tree. Write-heavy workloads still gravitate to LSM trees, even though compaction also amplifies, because an LSM tree turns writes into sequential I/O and lets you choose the amplification profile through the compaction strategy.

> [!WARNING]
> "LSM has lower write amplification" is a common oversimplification. LSM has lower random-write cost and turns writes sequential, but leveled LSM can have higher total write amplification than a B-tree. The real win is sequential I/O, compression on immutable sorted files, and tunability.

The storage engine decides how versions sit on disk, and the isolation level decides which of those versions each transaction may see.

---

## MVCC internals and serializable snapshot isolation

*Used to show which anomalies snapshot isolation still allows, why REPEATABLE READ differs by engine, and why SSI aborts need retries.*

Snapshot isolation and REPEATABLE READ both stop short of serializable, and the anomaly they let through needs a different mechanism to stop. A 10-minute report reads a Postgres table while writers keep updating it, and with locks alone the report would block every writer or see half-applied changes. MVCC, introduced in [ACID versus BASE](#acid-versus-base), keeps old row versions so the report reads a fixed snapshot while writers proceed. The engines differ in where they keep those versions.

Postgres tags each row version with `xmin` (the creating transaction) and `xmax` (the deleting or superseding transaction). A snapshot is the set of transaction IDs visible at statement or transaction start. Old versions stay in the heap until **VACUUM** reclaims them, which is the source of table and index bloat and of the autovacuum tuning that dominates Postgres operations. A long-running transaction holds that cleanup back, because a version it might still see cannot be removed. InnoDB instead keeps prior versions in the undo log (rollback segments) and builds a read view from them. Long-running read transactions bloat the undo log, which shows up as a growing `History list length`.

### The anomaly ladder: what each level prevents

A level's name does not tell you which anomalies it stops, so the table states it per anomaly. A lost update is two transactions reading the same value and both writing back a change, so one change disappears.

| Level | Dirty read | Non-repeatable read | Phantom | Lost update | Write skew |
|---|---|---|---|---|---|
| Read Uncommitted | allowed | allowed | allowed | allowed | allowed |
| Read Committed | prevented | allowed | allowed | allowed | allowed |
| Snapshot / RR | prevented | prevented | prevented* | prevented† | allowed |
| Serializable | prevented | prevented | prevented | prevented | prevented |

\* Snapshot isolation prevents phantoms *for the reader's snapshot* but the write
still races. † SI prevents lost updates via first-committer-wins (Postgres aborts
the second writer of the same row).

Two on-call doctors each run a transaction that checks "at least one other doctor is on call". Both see the other on call, and both go off call, which leaves zero coverage. Neither wrote the same row, so first-committer-wins never fires. That anomaly is **write skew**: two transactions read an overlapping set, each then updates a different row, and together they break an invariant neither could see. Only serializable isolation prevents it.

Locking every row a transaction reads would stop write skew, and it would also make every reader block writers. **Serializable Snapshot Isolation** (SSI) avoids that by running optimistically at snapshot isolation and watching for one dangerous pattern instead. Postgres has used it for `SERIALIZABLE` since 9.1, based on Cahill's work. SSI records each read/write anti-dependency (rw-antidependency): transaction A read a row that a concurrent transaction B then overwrote. In the doctors case, each transaction read the row the other then changed, so each has one incoming and one outgoing rw-antidependency. A transaction with both is called a pivot, and the pattern around it is the "dangerous structure". When SSI detects one, it aborts one transaction and forces a retry.

The pessimistic alternative is two-phase locking (2PL), which takes read and write locks and holds them to commit. SSI has higher concurrency and no read locks, but it produces false-positive aborts under contention, because its dangerous-structure test is conservative and aborts on a pattern that can lead to an anomaly even when none occurred, so the application must implement retry loops. Postgres reports those aborts as serialization failures with SQLSTATE `40001`.

> [!WARNING]
> "REPEATABLE READ means the same thing in every engine." MySQL/InnoDB's default `REPEATABLE READ` uses a consistent snapshot plus gap/next-key locks to block many phantoms (a gap lock covers the empty range between index entries so a concurrent insert there waits, and a next-key lock adds the record before the gap), and it does not abort on a write-write conflict (the last writer under a lock wins). Postgres `REPEATABLE READ` is snapshot isolation and aborts the losing writer with a serialization failure. The SQL keyword is the same and the behavior differs, so name the engine.

Isolation keeps one shard's transactions correct, and changing how rows map to shards means moving those rows while the transactions keep running.

---

## Online resharding and live data migration

*Used to change shard ownership on a live dataset without downtime, lost writes or duplicate effects, and to show why a bad shard key is expensive.*

Changing a shard key on a live dataset is an online copy, verify and cutover, and the write cutover is where writes get lost. A system sharded by `user_id` now needs to shard by `org_id`, and it serves writes the whole time. Moving every row to its new shard without downtime and without losing a write is **online resharding**, and it runs in four phases named by purpose:

```mermaid
flowchart LR
  copy["Copy"] --> verify["Verify"]
  verify --> reads["Move reads"]
  reads --> writes["Move writes"]
```

In the Copy phase, the system starts writing to both the old and the new topology, or starts a CDC stream from old to new, and then backfills historical data into the new layout in the background. In the Verify phase, continuous consistency checks compare the two layouts with row counts, checksums and shadow (dark) reads until divergence is ~zero. In the Move reads phase, reads flip to the new topology behind a flag, canaried by percentage. In the Move writes phase, the system stops dual-writing and retires the old layout.

### Three ways to make the move cheaper

Each technique shrinks how much data must move when the topology changes.

Rehashing with `hash % N` after adding one node moves nearly every key. Logical shards avoid that by creating many shards up front, such as 1024, and packing several onto each physical node. Growing then means reassigning whole logical shards to new nodes: no rehash, and no key movement beyond the moved shards. Vitess (VReplication), MongoDB chunks, Citus shard rebalancing and Kafka's partition model all work this way. This pre-splitting is the same move [partitioning](#partitioning-and-sharding-strategies) recommended at design time.

Consistent hashing moves only ~1/N of keys when a node is added or removed (or K/N keys, K being the total key count, with replication) instead of nearly all keys under `hash % N`. With lookup-based sharding, a directory remap migrates a range by copying it and then editing the map.

### Where it breaks: the write cutover

At the instant of cutover, a write may still be in flight to the old layout, so it can be lost or applied twice. Two options close that window. A brief write freeze on the affected key range covers the final catch-up. Alternatively, CDC-based catch-up tails the change log until lag → 0, then flips. Idempotent writes and monotonic versioning make a double-apply safe, because a write that lands twice has no extra effect and an older version never overwrites a newer one. That operational risk is why "pick a scalable shard key early" is repeated so often.

Resharding fixes a key that spreads load badly across shards, and it does nothing for one key value that is hot by itself.

---

## Hot shards and hot keys: detection and mitigation

*Used to detect skew and split, cache, isolate or aggregate one hot key after partitioning has spread the keyspace.*

One key value taking 24,000 writes per second still sits on one partition, no matter how many partitions exist, and the fix for a write-hot row is to split the row itself. A shard key with millions of distinct values can still concentrate load when one value takes disproportionate traffic: a celebrity user, a viral event key, a Black-Friday SKU. The partition holding it becomes a hot shard: overall p99 looks fine while one partition is on fire. The previous topic split a read-hot key across cache copies, and its [L1-cache arithmetic](/study/system-design/caching-and-cdn#hot-keys-and-sharding) took a 24,000-read key down to about 63 reads per second at the shared cache.

The flash-sale counter is harder, because it is write-hot. Every one of its 24,000 increments per second changes the stored value, and the row lives on one partition. DynamoDB states the ceiling outright: each partition delivers "a maximum capacity of 3,000 read units per second and 1,000 write units per second" (<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html>). At 1,000 writes per second per partition, 24,000 increments per second need at least 24 partitions' worth of write capacity for one logical row. Adaptive capacity can move that item onto a partition of its own, and it still delivers no more than the 3,000-read and 1,000-write partition maximum to a single item (<https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html>).

### Finding the key before fixing it

A cluster-wide p99 averages the hot partition in with the idle ones, so detection looks per partition and per key. Per-partition or per-node throughput and latency metrics show one partition pegged while the others idle. Throttling errors such as `ProvisionedThroughputExceeded` concentrated on one partition give the same signal. In DynamoDB, CloudWatch Contributor Insights lists the most accessed and most throttled keys, and DynamoDB automatically splits a partition whose consumed throughput crosses a threshold ("split for heat", which its 2022 paper calls splitting for consumption, <https://www.usenix.org/system/files/atc22-elhemali.pdf>).

Counting every key exactly needs one counter per distinct key, which is millions of counters on a busy key stream. **Heavy-hitter sampling** finds the offending keys cheaply with a fixed-size structure such as a count-min sketch or a top-K streaming algorithm (one that tracks only the K most frequent keys). A count-min sketch is a small table of counters updated through several hash functions, and its estimates can only overcount.

### Spreading the writes of one row

**Write sharding** appends a bounded suffix (`key#0..key#N`) to spread a hot key across partitions. For the flash-sale counter, 32 suffixes `sale#0` to `sale#31` split the load as 24,000 / 32 = 750 increments per second each, under the 1,000 writes per second one partition accepts. Each increment goes to a randomly chosen suffix. The price lands on reads: the total is now the sum of 32 rows, so every reader gathers all suffixes and merges them. That trades a write hotspot for read fan-out. DynamoDB's guidance offers a variant, a suffix calculated from an attribute such as the order ID, which lets a reader fetch one item directly and still forces a whole-set read to gather all suffixes ([DynamoDB write sharding](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html)).

A hot key can also crowd every other key off its partition. Isolating the hot key onto a dedicated partition or node protects its neighbors, and it does not raise the key's own ceiling.

Many increments to one counter carry no individual meaning; only the total matters. Buffering and aggregating upstream exploits that: each application server pre-aggregates its counter increments and flushes the sum periodically, so 63 app servers flushing once a second send about 63 writes per second. Increments buffered in memory are lost if the server crashes before the flush, the same durability price as write-back caching.

### Serving the reads of one key

A key taking 24,000 reads per second gets the read-side fixes. Cache the hot key in front of the store, with [single-flight and jittered TTLs](/study/system-design/caching-and-cdn#cache-stampede-thundering-herd-and-mitigations) so that its expiry does not become a thundering herd: one request refills the cache and the others wait. Read replicas dedicated to the hot key add read capacity behind the cache.

### The celebrity problem in feeds

Fan-out-on-write copies each post into every follower's feed at write time. It breaks when a user has 100 M followers, because one post becomes 100 M feed writes. **Hybrid fan-out** is the standard fix: push (fan-out-on-write) for normal users, and pull (fan-out-on-read, merging at read time) for celebrity accounts, so a celebrity post does not stampede the write path.

Every partition's replicas receive changes through a replication log, and the log's format shapes what can go wrong.

---

## Replication log formats: statement, row, and WAL shipping

*Used to pick a log format that keeps replicas correct without nondeterministic replay and can feed CDC.*

What flows over the replication stream decides whether replicas stay correct, how much data moves, and whether CDC can be built on top. A primary runs `UPDATE accounts SET touched = SYSDATE()`, and a replica that re-runs the SQL text stamps a later time than the primary did. The four formats differ in what they ship:

| Format | What ships | Pros | Cons / gotchas |
|---|---|---|---|
| Statement-based (SBR) | The SQL text | Compact, log-readable | Non-deterministic statements replicate wrong: `SYSDATE()`, `RAND()`, `UUID()`, triggers, `AUTO_INCREMENT` races, non-deterministic user-defined functions. MySQL logs the timestamp for `NOW()`, so `NOW()` replicates correctly |
| Row-based (RBR) | Before/after row images | Deterministic, safe | Larger volume; a single `UPDATE ... WHERE` touching millions of rows ships millions of row events |
| Logical decoding | Decoded row changes from WAL | Cross-version, selective tables, feeds CDC/Debezium | Slightly more overhead than physical; some DDL/large-object caveats |
| Physical / WAL shipping | Byte-level WAL blocks | Exact replica, low overhead, cheap | Same major version only, all-or-nothing (can't filter tables), replica is block-identical |

Shipping SQL text is compact and silently corrupts a replica whenever a statement is non-deterministic. MySQL therefore defaults to `ROW`. Its `MIXED` option uses statement format where safe and falls back to row format, for example for `UUID()`. Postgres offers physical streaming replication, fast and exact, for high-availability replicas on the same version. It also offers logical replication, which is row-level, filterable, cross-version and upgrade-friendly, and is the substrate for CDC; it needs `wal_level` set to `logical`.

Physical replication is the tightly coupled high-availability path, and logical or row replication is the flexible integration and CDC path. To feed a search index from Postgres, the correct substrate is logical decoding, because physical WAL shipping produces only a block-identical copy of the whole database.

The log moves changes from a leader to its followers, and with more than one writer, two changes to one key can collide.

---

## Multi-leader and leaderless conflict resolution in depth

*Used to avoid or settle two concurrent writes to one key with conflict avoidance, LWW, version vectors, CRDTs or human merge.*

Once two nodes can accept a write to the same key, concurrent writes conflict, and the choice runs from avoiding conflicts to detecting and merging them. The [scalability topic's partition case](/study/system-design/scalability-and-load-balancing#repairing-concurrent-writes-after-a-partition) had region A accept the profile name "Ana" while region B accepted "Anya" for the same user. When the link returns, both versions exist, and a declared rule must settle them. The strategies below run from the weakest guarantee to the strongest.

### Four ways to settle a conflict

Picking the newer write is the simplest rule. **Last-write-wins** (LWW) keeps the write with the highest timestamp and discards the rest. Cassandra uses it. It silently loses data, and it is at the mercy of clock skew, the difference between two nodes' clocks: a lagging clock can make a newer write lose. LWW is acceptable only when losing a concurrent update is tolerable.

A single timestamp cannot say whether write B saw write A or ran without knowing about it. **Version vectors**, or vector clocks, tag each version with a per-replica counter, so the system can tell causally ordered writes from concurrent ones that never saw each other. Concurrent writes surface as siblings for the application or user to merge, as in Dynamo and Riak. This is correct, and it pushes merge logic into the application.

During a partition, two replicas each add 1 to the same like counter. LWW keeps only one resulting value, so one like disappears. **CRDTs** (conflict-free replicated data types) prevent that loss with merges that are commutative (update order does not matter), associative (grouping does not matter) and idempotent (applying the same update twice changes nothing). For the like counter, each replica keeps its own count and the counter's value is the sum of those counts, so both likes survive. Replicas therefore always converge without coordination, a property called strong eventual consistency. G-Counter and PN-Counter handle counters, OR-Set handles sets, LWW-Register handles single values, and sequence CRDTs such as RGA and Logoot handle collaborative text. CRDTs underlie Automerge, Yjs and Redis CRDT (Active-Active).

Some conflicts have no safe automatic rule, such as two edits to the same contract clause. Application or user merge presents both versions, git-style, and lets business logic or the user decide.

### Avoiding the conflict entirely

Settling the Ana/Anya conflict is harder than never creating it. The cleanest multi-leader designs route all writes for a given record to the same leader, a home region chosen by sticky routing on the key, so conflicts never arise. The system falls back to merging only when a region fails over. Prefer avoidance, and use CRDTs or version vectors where concurrent multi-region writes to the same object are inherent, as in collaborative editing and offline-first apps.

Conflicts are one cost of spreading writes, and a secondary index spread across shards is another.

---

## Secondary indexes on partitioned data: local versus global

*Used to place an index a query can read without the shard key, trading read fan-out against write consistency.*

A secondary index on a sharded table either lives with each shard's rows or is sharded by the indexed value, and the two placements have opposite read and write costs. An orders table is sharded by `user_id`, and support staff need "all orders with status = refunded". No single shard holds them all, so the index on `status` has to live somewhere.

A **local secondary index**, also called document-partitioned, makes each shard index only its own rows. A write updates one index on its own shard, which is cheap, single-partition and transactional. A query on the indexed attribute that does not include the shard key must scatter-gather every shard and merge, so its read cost scales with the shard count. Cassandra secondary indexes, DynamoDB LSIs (which share the partition key) and Elasticsearch (a per-shard inverted index, queried with query-then-fetch across shards) all work this way.

The refunded-orders query would rather hit one place. A **global secondary index**, also called term-partitioned, partitions the index itself by the indexed term, spread across shards independently of the base table. A read by that term hits one index partition, which is fast. A single base-table write may then need to update an index partition on a different node, so writes become cross-partition. They are typically applied asynchronously, which is why DynamoDB GSIs are eventually consistent.

| | Local (document-partitioned) | Global (term-partitioned) |
|---|---|---|
| Write cost | Cheap, single partition | Cross-partition, often async |
| Read by indexed term | Scatter-gather all shards | Hits one index partition |
| Consistency | Can be strongly consistent | Often eventually consistent |
| Examples | Cassandra 2i, DynamoDB LSI | DynamoDB GSI |

If the indexed query usually includes the shard key, a local index is fine and cheap. If you must query at scale by an attribute independent of the shard key, use a global index and accept async, eventually consistent index writes, or maintain a separate CDC-fed lookup table.

Global indexes and cross-shard transactions are exactly what distributed SQL promises to make transparent, at a latency price.

---

## When NewSQL is the right call, and when it is not

*Used to accept or refuse distributed SQL from transaction scope, geography and latency, refusing it when one primary plus replicas still fits.*

Distributed SQL charges a consensus round trip on every write, so it pays off only when a workload needs transactions and joins beyond one primary. A team moves a moderately loaded single-region workload that fits one Postgres onto a three-region distributed SQL cluster, and every commit now waits on a cross-region round trip of ~80–150 ms. "SQL that scales" is an attractive promise, and choosing it without need buys a latency tax rooted in physics. The [NewSQL section above](#newsql-and-distributed-sql-spanner-cockroachdb) covered the mechanics, and the decision follows here.

Every write waits for a consensus round trip: Raft or Paxos needs one RTT to reach a majority of replicas. A transaction spanning several ranges also runs 2PC on top of those separate consensus groups. Across regions, the speed of light sets the floor: a US↔EU round trip is ~80–150 ms. A strongly consistent commit whose majority spans those regions pays that cost on every commit.

These systems build in three mitigations. **Geo-partitioning**, or table localities, pins a row's replicas to the region that reads and writes it, so its majority sits nearby. Follower reads, or bounded-staleness reads, serve slightly stale data from a local replica to dodge the consensus round trip. Keeping transactions single-range avoids the 2PC layer.

Distributed SQL is the right call when you need relational semantics, ACID transactions and joins together with horizontal scale beyond one primary and survival of a full region or zone. Multi-region financial, inventory or multi-tenant SaaS workloads that have outgrown a single Postgres primary and cannot give up transactions fit that description.

It is the wrong call, and over-engineering, in three cases:

- A single Postgres plus read replicas plus caching still fits, so NewSQL adds cost and latency for no benefit.
- The workload is pure high-throughput key-value with no cross-key transactions, where Cassandra or DynamoDB is cheaper and faster.
- The workload is analytical (OLAP), which belongs in a columnar warehouse such as Snowflake, BigQuery or ClickHouse; distributed OLTP SQL is the wrong engine, although TiDB adds hybrid transactional-analytical processing (HTAP) through its TiFlash columnar replica.

> [!WARNING]
> "It's just Postgres-compatible." That undersells the differences: some SQL features, foreign-key and serial semantics, and single-node transaction latencies differ. A hot single-row contended workload can be slower than one Postgres node, because every commit is a quorum. Benchmark the contended path, not the happy path.

---

## Common interview follow-up questions

- "You chose Postgres; how do you scale it to 10× writes?" — Cache, read
  replicas for reads; for writes: vertical scale, then partition/shard by a good
  key (e.g., tenant/user id), then consider Citus/Vitess or CockroachDB. Explain
  why you defer sharding.
- "How do you pick a shard key?" — High cardinality, even access, aligns with
  the dominant query so most reads hit one shard; avoid monotonic keys and
  low-cardinality keys (hotspots); plan resharding (pre-split / consistent
  hashing).
- "A user updates their profile then sees old data — why and how to fix?" —
  Replication lag on an async read replica; fix with read-your-writes (route to
  primary briefly, or version/LSN-aware routing) or a cache write-through.
- "Why is LSM better for a metrics/time-series workload?" — Sequential append
  writes, high write throughput, good compression; reads use bloom filters; you
  accept compaction and multi-file reads.
- "When would you avoid 2PC?" — Across services/regions where blocking and
  coordinator failure hurt availability; prefer sagas or single-shard design, or a
  consensus-backed transactional store.
- "How do you keep a search index in sync with the DB?" — CDC (Debezium →
  Kafka → indexer) or the transactional outbox pattern; avoid dual-writes.
- "Strong consistency at global scale — how?" — Consensus-replicated
  distributed SQL (Spanner/TrueTime, CockroachDB/Raft); explain the latency cost.
- "How does DynamoDB avoid hot partitions?" — Adaptive capacity + write
  sharding (add a suffix to spread a hot key); choose a high-cardinality partition
  key.
- "Normalize or denormalize your feed?" — Denormalize the read path (precomputed
  feed) because reads ≫ writes, keep a normalized source of truth, sync via CDC.

## References

*Not used later; provenance for the numbers and papers cited above.*

- Martin Kleppmann, *Designing Data-Intensive Applications* (DDIA) — Ch. 3
  (storage engines, LSM vs B-tree, indexing), Ch. 5 (replication), Ch. 6
  (partitioning), Ch. 7 (transactions/isolation), Ch. 9 (consistency, 2PC).
- Alex Xu, *System Design Interview* Vol. 1 & 2 (ByteByteGo) — data layer, unique
  ID/sharding, key-value store design, consistent hashing.
- The System Design Primer (GitHub, donnemartin) — SQL vs NoSQL, replication,
  federation, sharding, denormalization, SQL tuning.
- Google Research, "Spanner: Google's Globally-Distributed Database" (TrueTime).
- CockroachDB docs & blog — Raft replication, distributed transactions, "What is
  NewSQL?".
- Amazon Dynamo paper (2007) — leaderless replication, quorums, consistent
  hashing; DynamoDB developer docs (partition keys, adaptive capacity, write
  sharding).
- DeCandia et al., "Dynamo: Amazon's Highly Available Key-value Store", SOSP 2007
  — the shopping cart service: https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf
- Elhemali et al., "Amazon DynamoDB: A Scalable, Predictably Performant, and Fully
  Managed NoSQL Database Service", USENIX ATC 2022 — Multi-Paxos leader per
  partition, B-tree plus write-ahead logs on storage replicas, splitting for
  consumption: https://www.usenix.org/system/files/atc22-elhemali.pdf
- DynamoDB developer guide — partition maximum of 3,000 read units and 1,000 write
  units per second (https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html),
  adaptive capacity (https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html),
  write sharding with random and calculated suffixes
  (https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html),
  CloudWatch Contributor Insights (https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/contributorinsights_HowItWorks.html).
- MySQL 8.0 reference manual — `binlog_format` default `ROW` and `MIXED`
  behavior (https://dev.mysql.com/doc/refman/8.0/en/replication-options-binary-log.html);
  replication of `NOW()`, `SYSDATE()`, `RAND()` and `UUID()`
  (https://dev.mysql.com/doc/refman/8.0/en/replication-features-functions.html);
  `innodb_page_size` default 16 KB (https://dev.mysql.com/doc/refman/8.0/en/innodb-parameters.html).
- PostgreSQL documentation — 8 kB page size (https://www.postgresql.org/docs/current/storage-page-layout.html),
  `SERIALIZABLE` as Serializable Snapshot Isolation and retry on SQLSTATE `40001`
  (https://www.postgresql.org/docs/current/transaction-iso.html), `wal_level = logical`
  for logical decoding (https://www.postgresql.org/docs/current/runtime-config-wal.html).
- Apache Cassandra documentation — leveled, size-tiered and time-window compaction
  (https://cassandra.apache.org/doc/latest/cassandra/managing/operating/compaction/overview.html).
- PgBouncer features — connection pooling modes (https://www.pgbouncer.org/features.html).
- Debezium documentation — Change Data Capture and the outbox pattern.
- Discord Engineering, "How Discord Stores Trillions of Messages" (Cassandra →
  ScyllaDB, switched in May 2022): https://discord.com/blog/how-discord-stores-trillions-of-messages
- Pinecone / Weaviate docs and pgvector — vector indexing (HNSW, IVF-PQ).
- YouTube: ByteByteGo (SQL vs NoSQL, sharding, replication, LSM vs B-tree),
  Hussein Nasser (database engineering, indexing internals, partitioning),
  Gaurav Sen (sharding, CAP), "Jordan has no life" (DDIA deep-dives).
