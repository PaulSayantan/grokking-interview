# Databases: SQL vs NoSQL, Indexing, Sharding and Replication

Ana wants to buy a mug for ₹30. Her wallet has ₹100. One mug remains. Our shop must take her payment, reserve that mug, and show her the order.

We will follow this shop throughout the chapter. Here are the starting records:

| Record | Starting value |
|---|---|
| User `42` | Ana, `ana@example.com` |
| Ana's account `42` | Balance: ₹100 |
| Product `MUG` | Price: ₹30; available stock: 1 |
| Order `9001` | User: `42`; total: ₹30; status: `created` |

An atomic checkout should leave the balance at ₹70, stock at 0, and order marked `paid`. If it fails, its transaction should leave none of those changes committed. Each example states its starting state. Later examples explore different ways to store and process these same records.

These decisions are related, but they solve different problems. A data model describes the shape of records. An index helps find them. Sharding divides them among machines. Replication keeps additional copies. Transactions define which changes must succeed together and what concurrent readers may observe.

We will also keep the earlier social-feed examples for large-scale arithmetic. They are separate workloads. The running timeline has 200M daily active users. It reaches about 8,000 post writes per second at peak. It stores about 440 TB per year at three copies. These are workload assumptions, not measurements of our small shop.

A planning estimate of 10,000 simple writes per second might make one primary look adequate for that write rate. The growing storage footprint still points toward partitioning. Measure actual capacity with the real schema, indexes, durability settings, and queries.

The previous topic also left us a harder problem: one flash-sale counter receiving 24,000 increments per second. A cache can absorb repeated reads. It cannot make every database update to one row disappear. [Hot shards and hot keys](#hot-shards-and-hot-keys-detection-and-mitigation) returns to that example.

For each design, ask four questions. What query must be fast? What rule must remain true? How much data and traffic must fit? What happens when a machine or region fails? The answers should determine the store and topology.

---

## Relational databases and the relational model

Our shop stores Ana's account and her ₹30 payment separately. The payment must point to her real account. A payment pointing to account `999`, which does not exist, must fail.

A relational database represents these records in tables, also called relations. A table contains rows and named columns. Its schema defines types and constraints. You might have an `accounts` table and a `payments` table linked by an account ID.

### Put rules close to the data

A primary key identifies a row. A foreign key requires a reference to point to an allowed row in another table. A type or check constraint can reject invalid values. Transactions let several changes commit together.

For Ana's purchase, the rules become concrete:

| Rule | Example |
|---|---|
| Primary key | `order_id = 9001` identifies one order. A second order cannot reuse that key. |
| Foreign key | Payment `5001` refers to account `42`. Account `42` must exist. |
| Type | A balance column accepts money represented in the chosen numeric type, not the word `hello`. |
| Check constraint | A rule such as `balance >= 0` rejects a negative stored balance. |
| Transaction | Debit ₹30, reduce stock, and mark order `9001` paid together. |

```mermaid
flowchart LR
    Accounts["accounts: one row per account"] -->|"account ID is referenced by"| Payments["payments: one row per payment"]
    Rule["Foreign key rule"] --> Check["Reject a payment with an unknown account"]
```

These rules provide **referential integrity**: relationships cannot silently point at missing records. A rule such as "balance never negative" also needs the right transaction or conditional update. Merely choosing a relational product does not implement every business invariant automatically.

Relational databases are a common default for **OLTP**, online transaction processing. These are short operational transactions: placing orders, updating inventory, booking seats, or moving money. PostgreSQL, MySQL with InnoDB, Oracle, and SQL Server are familiar examples.

### Describe the result; let the engine choose the route

SQL is declarative. You describe the rows you want instead of prescribing every disk operation.

Ask for Ana's payments in time order:

```sql
SELECT payment_id, amount
FROM payments
WHERE account_id = 42
ORDER BY created_at;
```

The query says what Ana needs. It does not say which pages to open. An index on account and time may help. The engine decides whether to use it, scan the table, or combine intermediate results.

A **cost-based optimizer** compares possible execution plans. It uses statistics such as row counts, value frequencies, and histograms. Those estimates help it choose indexes, join order, and join algorithms: nested-loop, hash, or merge joins.

The plan is an estimate-based choice. It is not a promise that the chosen route is fastest. [Query optimization](#query-optimization-and-execution-plans) explains how to inspect it.

### Pages and logs explain the storage behavior

Databases move data in pages rather than one byte at a time. PostgreSQL commonly uses 8 KB pages. InnoDB defaults to 16 KB pages, with configurable alternatives.

B-tree-family indexes help locate data pages. InnoDB organizes table rows by its clustered primary-key index. PostgreSQL normally stores rows in a heap with separate indexes. Both are page-oriented systems, but their layouts differ.

Changing an in-memory page is not enough to survive a crash. The engine first records enough recovery information in a sequential log. PostgreSQL calls this the **write-ahead log**, or WAL. InnoDB has a redo log for the same broad recovery purpose.

```mermaid
flowchart TD
    Change["Transaction changes data in memory"] --> Log["Record recovery information in WAL or redo log"]
    Log --> Durable["Make the required log records durable"]
    Durable --> Ack["Acknowledge commit under the configured durability policy"]
    Durable --> Flush["Write changed data pages to their final locations later"]
```

After a crash, recovery uses the log to restore committed changes that the data pages had not yet received. WAL must reach durable storage before the corresponding dirty page can safely be written. The exact acknowledgement guarantee depends on configuration.

For example, Ana's new ₹70 balance is still in a RAM page. The commit record and required changes have reached durable WAL. The machine crashes before flushing the page. Recovery replays the logged change. The balance returns as ₹70 under that durability policy.

### Start here unless a requirement points elsewhere

A relational database offers joins, flexible ad-hoc queries, transactions, integrity constraints, mature tooling, and extensive operational knowledge. A well-tuned node can handle tens of thousands of simple queries per second and datasets from low hundreds of GB to a few TB in many workloads. These are planning ranges, not product limits.

One primary still bounds writes in a conventional single-primary deployment. Large schema changes need planning. Cross-shard joins and transactions are harder than local ones.

Use a relational database when relationships, constraints, and transaction scope matter. If one primary fits, it is often the least complicated starting point. Move to another model because of a specific access pattern or measured limit.

For example, suppose our measured peak is 500 writes per second. A benchmark of this exact schema sustains 2,000. One primary may have enough room. Adding shards would create routing and transaction work before relieving a measured limit.

---

## NoSQL data models: document, key-value, wide-column, graph

Our shop has several different questions. "Get Ana's cart" is a key lookup. "Load the mug's attributes" is a document read. "Which buyers share a device?" follows relationships. The query shape helps choose the model.

**NoSQL** is an umbrella term for non-relational database families. Some emphasize flexible documents. Some emphasize partition-scoped access. Others make relationship traversal the central operation. They do not all share one transaction or consistency model.

### Match the model to the question

| Family | How to picture the data | A natural query | Examples | Main limitation to examine |
|---|---|---|---|---|
| Key-value | A key identifies a value | Get the session for this session ID | Redis, Memcached, DynamoDB for key-based access | General queries require extra indexes or application work; capabilities vary. |
| Document | A record contains nested JSON/BSON-style fields | Load a product and its embedded attributes | MongoDB, Couchbase, DynamoDB for document-like items | Cross-document relationships and transactions need deliberate modeling. |
| Wide-column | Partitioned records are grouped and ordered for known access paths | Read the latest messages in a channel | Cassandra, ScyllaDB, HBase, Bigtable | Efficient queries usually need the right partition and clustering design. |
| Graph | Nodes connect through explicit edges | Find friends of friends or shared devices | Neo4j, Neptune, JanusGraph | Traversals that cross many machines are difficult to scale. |

The family labels overlap. DynamoDB supports key-value and document-style data, plus indexes and transactions. Redis offers rich data structures rather than only opaque blobs. Evaluate the product's actual features instead of treating the family name as a complete specification.

Here is how the same shop might use each family:

| Family | Concrete representation | Read |
|---|---|---|
| Key-value | `cart:42` → a serialized cart containing `MUG` | Fetch the value for `cart:42`. |
| Document | A product document with `sku: MUG`, `color: red`, and nested dimensions | Fetch the mug and its attributes together. |
| Wide-column | Events grouped by `order_id`, ordered by `event_time` | Read order `9001`'s most recent status events. |
| Graph | Ana → used device D7 ← another buyer | Follow the shared device to investigate possible fraud. |

Wide-column is also a family label. HBase and Bigtable organize sparse data into column families with flexible column qualifiers. Cassandra uses declared CQL columns plus partition and clustering keys. These are not identical layouts, and "wide-column" is not the same as an analytical columnar warehouse.

### Model a known access path directly

For the chat query, group messages by channel and order them by time:

```text
Partition key: channel_id
Sort or clustering order: message_time
Read: latest 50 messages for one channel
```

```mermaid
flowchart TD
    Query["Latest 50 messages for channel 42"] --> Route["Route by channel_id"]
    Route --> Partition["Channel 42 partition: messages ordered by time"]
    Partition --> Result["Read the relevant ordered slice"]
```

The **partition key** determines where data lives. A sort or clustering key determines order within the logical partition, where the product supports it.

This is query-first modeling. DynamoDB single-table design and Cassandra tables designed per query are examples. A relational database can also serve this query efficiently with the right composite index. The difference is how the store exposes distribution, query flexibility, and operational limits.

Our shop can use the same layout for tracking events. Replace `channel_id` with `order_id`. Replace `message_time` with `event_time`. Then `created`, `paid`, and `shipped` events for order `9001` can be read in time order. Group by the value supplied by the query.

Many scale-out NoSQL systems distribute partitions across nodes and keep N copies for resilience. They can offer high write throughput and predictable single-digit-ms operations for supported access patterns. Latency still depends on item size, consistency, geography, load, and throttling.

### Recognize the common uses

Amazon's 2007 Dynamo paper describes a highly available store used for shopping carts. DynamoDB is a later managed service with a different implementation; do not assume it has the same replication architecture.

Cassandra has served Netflix viewing-data workloads. Discord stored message history in Cassandra before moving that cluster to ScyllaDB in May 2022. MongoDB often appears in catalogs and content-management systems. Redis suits caching, rate limiting, and leaderboards using sorted sets. Neo4j and Neptune suit social and fraud relationships.

### Know what moves into the application

A model that avoids general joins may require duplicated facts, precomputed views, or extra queries. A schema-flexible store still needs application-level data contracts. Foreign-key-like rules may need application enforcement. Updating duplicated data creates fan-out and consistency work.

Suppose every order document embeds Ana's email. She changes it. Updating user `42` alone leaves the order copies unchanged. The application must update them, accept their staleness, or define them as historical snapshots. Flexible documents do not decide that business meaning for us.

Historically, many NoSQL products traded away multi-key transactions. Several now offer them. Transactions may still have limits or costs across partitions, so examine scope rather than assuming "NoSQL means no ACID."

Choose key-value for direct key access. Choose documents for self-contained aggregates. Choose wide-column for known partitioned access paths and large append-heavy workloads. Choose graph when following relationships is the query. Use the family's strengths without assuming it solves every other requirement.

---

## ACID versus BASE

Ana and Bob both try to buy the last mug. Each sees stock 1. Only one purchase may succeed. The same race appears when two customers book the last seat. A transaction mechanism helps only when we use the right isolation, constraint, or conditional update.

ACID describes transaction properties. BASE describes an approach that tolerates temporary disagreement while remaining available. They are useful vocabulary, but they are not two exclusive database product categories.

### Separate the four ACID properties

| Property | Plain meaning | Our checkout example |
|---|---|---|
| Atomicity | All changes in a transaction commit, or none do | The ₹30 debit cannot commit alone if the stock reservation fails. |
| Consistency | Correct transactions preserve the declared rules | Stock and balance remain nonnegative. The booking equivalent is one seat per successful reservation. |
| Isolation | Concurrent transactions have the visibility rules of the chosen isolation level | Ana and Bob must not both consume the same last mug. |
| Durability | A committed result survives the failures covered by the configuration | After a supported crash, Ana's confirmed payment still exists. |

ACID's consistency is about valid state and invariants. It is not the same definition as the C in CAP, which concerns linearizable observations across a distributed system.

Also, an ACID database can run at Read Committed. That level permits some concurrency anomalies. To get behavior equivalent to a serial transaction order, request Serializable or enforce the relevant invariant another way.

A conditional update can reserve stock without a separate read-then-write race:

```sql
UPDATE inventory
SET available = available - 1
WHERE sku = 'MUG' AND available > 0;
```

One affected row means the reservation succeeded. Zero means this update reserved nothing. Put this check, the debit, and the order update in one suitable transaction. Roll back if any required step fails. Atomicity handles partial completion; the conditional rule handles this stock race.

### BASE: allow temporary disagreement where it is acceptable

BASE expands to **basically available, soft state, eventually consistent**. A replicated view counter might temporarily show different totals in different places. If updates stop and the system can exchange and reconcile changes, those copies eventually converge.

"Soft state" means a copy's state can change through background propagation or expiry, even without a new client command at that copy. "Eventually" does not specify a deadline on its own.

For example, the mug's view count rises from 100 to 101. A nearby replica still shows 100. The page can remain useful. Later, propagation changes that replica to 101 without another user viewing the mug there. That illustrates soft state and eventual convergence.

This can suit view counts, likes, telemetry, presence, and some feed data. The application must accept stale values or resolve conflicts. A delayed count and a duplicated financial debit have different consequences.

### Isolation controls what concurrent work may see

One implementation approach uses locks. Conflicting operations wait. Another uses **MVCC**, multi-version concurrency control. The engine keeps several row versions so a reader can use an appropriate snapshot while writes create newer versions.

```mermaid
flowchart LR
    Old["Version V1"] --> Reader["Earlier snapshot reads V1"]
    Old --> Writer["Writer creates V2"]
    Writer --> New["Later eligible snapshot reads V2"]
```

MVCC does not mean every statement gets the same transaction-long snapshot. Read Committed often uses a new snapshot per statement. Snapshot isolation generally keeps a transaction-level snapshot. Products also combine MVCC and locking.

Suppose a report starts while Ana's balance is ₹100. The checkout then commits ₹70. A transaction-level snapshot can keep showing the report ₹100. A later eligible snapshot sees ₹70. Readers use different versions; the newer write does not need to erase the older version immediately.

| Level or model | Protection to understand first | What can remain |
|---|---|---|
| Read Committed | No reading another transaction's uncommitted changes | Repeated reads can change; business rules can race. |
| Repeatable Read | Repeated row reads are stable under the engine's rules | Phantom and write-conflict behavior varies by engine. |
| Snapshot isolation | Reads use a stable snapshot, including its set of matching rows | Write skew can still violate a multi-row invariant. |
| Serializable | Committed transactions are equivalent to some serial order | Transactions may wait or abort and require retry. |

The detailed anomaly table and engine differences appear in [MVCC internals](#mvcc-internals-and-serializable-snapshot-isolation). BASE-style replication may instead use last-write-wins, version vectors, CRDTs, and read repair. Those mechanisms appear in the replication and conflict-resolution sections.

### Choose guarantees per operation

Money movement, scarce inventory, bookings, and authorization often need strict invariants. Some counts, feeds, and telemetry tolerate delayed convergence. Even within one product, a displayed inventory estimate and the final stock reservation can have different requirements.

For our mug, the product page may display an older popularity count. Checkout must enforce the stock rule. These are different operations on the same product. Give each the guarantee it needs.

Coordination has a price: locks, durable logging, consensus, retries, or network waits. Relaxing guarantees can reduce that price, but moves correctness work to the application.

Modern DynamoDB and MongoDB offer transactions. Spanner and CockroachDB offer distributed ACID transactions. Choose the required transaction scope and visibility rules explicitly; SQL versus NoSQL alone does not decide them.

---

## Normalization versus denormalization

Ana changes her name to Anya. Our shop has her name in one user row. Updating that row is simple. If 10,000 order rows also contain her current name, each copy needs attention.

The same issue appears in a blog. An author changes her name. One author-table update is easy. Updating her name in 10,000 embedded post copies is harder.

That example captures the main difference. Normalization reduces redundant facts. Denormalization stores extra copies or precomputed results to make particular reads cheaper.

### Normalization: make one place authoritative

A normalized blog might store authors and posts separately. Each post refers to its author by ID. A query joins them when it needs the author's current name.

```mermaid
flowchart TD
    Author["authors: author_id, current_name"] --> Join["Join using author_id"]
    Posts["posts: post_id, author_id, body"] --> Join
    Join --> Page["Post with the author's current name"]
```

Normalization addresses **update anomalies**. These occur when duplicated facts can be inserted, changed, or deleted inconsistently. Related foreign-key constraints help protect the relationships.

For our shop, store the user's current name once:

```text
users
  user_id: 42, current_name: Ana

orders
  order_id: 9001, user_id: 42, total: 30
  order_id: 8999, user_id: 42, total: 20
```

Both orders point to user `42`. After the name changes, a join returns Anya for both. The name itself changed in one place.

Normal forms give more precise rules:

- **1NF** represents data using the relation's rows and attributes without repeating groups. The chosen attribute domains determine what counts as one value.
- **2NF** removes dependencies on only part of a composite candidate key for non-key attributes.
- **3NF** removes problematic indirect dependencies between non-key facts, with a formal rule based on candidate keys and functional dependencies.
- **BCNF**, Boyce–Codd normal form, requires every nontrivial determinant to be a superkey. A determinant is an attribute set that determines another attribute's value.

"The key, the whole key, and nothing but the key" is a useful memory aid. It is not a complete definition of every normal form. Many OLTP schemas aim roughly at 3NF while making deliberate exceptions.

Here are concrete problems those rules help expose:

| Form | Shop example | Change to consider |
|---|---|---|
| 1NF | An order has repeating columns `item1`, `item2`, `item3`. A fourth item needs another column. | Represent order lines as rows in `order_items`. |
| 2NF | An order line is keyed by `(order_id, sku)`. Its `product_name` depends only on `sku`. | Keep the product name in `products`. It does not describe the whole line key. |
| 3NF | An order stores `user_id` and the user's current email. The user ID determines that email. | Keep current email in `users`. Join when needed. |
| BCNF | A manager handles many product assignments but belongs to one warehouse. Thus `manager -> warehouse`, although manager does not identify an assignment. | Store the manager-to-warehouse fact separately. Check every determinant against the candidate keys. |

The BCNF example is about assignments, not whether managers have unique names. Use a manager ID. Its dependency on a warehouse is a separate fact from which products it handles.

### Denormalization: store the answer shape ahead of time

A feed may join posts, authors, and follows on every request. If that work is repeated thousands of times per second, precomputing a read model can be worthwhile.

Examples include an embedded author name, a stored counter, a materialized view, or a feed table populated by fan-out on write. Cassandra's table-per-query approach often does this explicitly.

```mermaid
flowchart TD
    Truth["Authoritative records"] --> Build["Application logic, materialized view, or CDC"]
    Build --> Feed["Precomputed feed rows"]
    Feed --> Read["Fast read with fewer joins"]
```

The gain is a simple, often shard-friendly read. The cost is storage and update fan-out. A name change must reach every copy that is supposed to show the current name. Missed updates create disagreement.

For example, the shop's order-list page always shows order ID, total, and customer name. A read model can store `(9001, 30, Ana)` together. The page skips the join. After the rename, the projection must become `(9001, 30, Anya)` if it promises the current name.

First define the intended meaning. An author's current name and the name printed on an old invoice may be different facts. Keeping a historical snapshot is not necessarily an erroneous duplicate of current state.

### Choose the cost you can afford

Normalized data reduces duplication and centralizes corrections. Reads may need joins, though good indexes and a local join can make them very efficient. A join is not inherently too slow.

Denormalized data saves repeated read work, but every source change can create extra writes. Read/write ratios of 100:1–1000:1 can make that attractive on hot paths. Measure the query cost and update fan-out as well as the ratio.

A common design keeps a normalized source of truth and derives read models from it. Application logic, materialized views, or CDC maintain the copies. This gives a clear place to repair the truth and a way to rebuild a broken view.

Suppose the page is read 1,000 times for each profile update. Updating a few derived rows may save many joins. If Ana's name changes constantly and nobody opens her orders, those copies cost work without useful reuse. Count both paths.

---

## Indexing and index data structures

Our support team searches for `ana@example.com`. The users table now has 100 million rows. Without a useful index, the engine may inspect the table. An email index can lead it to Ana's row.

An **index** is an additional structure that maps searchable values to records or row locations. It spends storage and write work to reduce read work. A full scan is O(N): its work grows with the number of rows examined.

### B+tree: keep keys in searchable order

A B+tree stores sorted keys in a balanced tree. Internal pages guide the search. Leaf pages contain entries and support ordered traversal. Linked leaves make range scans efficient.

```mermaid
flowchart TD
    Root["Root: choose a key interval"] --> Left["Lower-key branch"]
    Root --> Right["Higher-key branch"]
    Left --> L1["Leaf: sorted entries 1–100"]
    Left --> L2["Leaf: sorted entries 101–200"]
    Right --> L3["Leaf: sorted entries 201–300"]
    L1 -->|"Range scan continues"| L2
    L2 -->|"Range scan continues"| L3
```

This family supports equality lookups, ranges, and ordered iteration. Its search height is O(log N). High fan-out can keep an index only about 3–4 levels deep even with hundreds of millions of rows, depending on key and page sizes.

The root and upper levels may already be in memory. A tree level therefore does not necessarily imply a physical disk read.

For an order-ID lookup, imagine leaves holding IDs 1–100, 101–200, and 201–300. To find 150, follow the branch for 101–200. For the range 150–220, find 150 first. Then walk linked leaves until 220. The sorted order makes that continuation cheap.

### Hash index: go directly to a bucket

A hash function maps an exact key to a bucket. Expected lookup work can be O(1), subject to collisions and implementation details.

Hashing does not preserve key order. A hash index can help find one session ID but cannot naturally walk all signups between two dates. A B-tree-family index can serve both point and range queries.

For toy arithmetic, assume the hash of key `42` is 142. With eight buckets, `142 % 8 = 6`. Look in bucket 6, then check the key. This is an example hash result, not a real product's hash specification. Nearby user IDs need not occupy nearby buckets.

### Clustered, secondary, and covering indexes

In InnoDB, the primary key is clustered: table rows are stored in that index's leaf pages. A primary-key lookup reaches the row directly.

A secondary index stores another searchable key plus a row locator. In InnoDB, that locator is the primary key. Looking up an email and then fetching an unindexed address can therefore require two tree searches.

```mermaid
flowchart TD
    Email["Find email in secondary index"] --> PK["Obtain primary key"]
    PK --> Clustered["Look up row in clustered primary index"]
    Clustered --> Address["Read the required address"]
```

A **covering index** contains all columns needed by a query. It can avoid fetching missing columns from the base table. For example, an email index that also carries the requested display name may answer that query directly.

For Ana's account, compare the two paths:

```text
Secondary email index: ana@example.com -> primary key 42
Clustered primary index: 42 -> full user row, including address

Covering entry for an email/name query:
ana@example.com -> user_id 42, current_name Ana
```

The address query needs the full row. The email/name query already has its requested columns in the covering entry. PostgreSQL's visibility rule below is an additional check.

Engine details matter. PostgreSQL can perform index-only scans, but MVCC visibility checks may still require heap access when the visibility map cannot certify the relevant pages. "Covering" describes available columns, not a universal guarantee of zero base-page visits.

### Composite indexes: order the columns for the query

An index on `(a, b, c)` sorts by `a`, then by `b` within each `a`, then by `c`. Think of a directory sorted by country, city, and street.

Finding one country is easy. Finding one city within that country is also easy. Finding every occurrence of a city across all countries is less direct because the matching entries are spread among country groups.

This is the **leftmost-prefix rule**. A composite index naturally supports leading prefixes such as `a`, `a,b`, and `a,b,c`. A predicate on `b` or `c` alone usually cannot use the same efficient single contiguous lookup.

Use `(user_id, status, order_id)` for our orders. A small example is:

```text
user_id  status   order_id
42       created  9001
42       paid     8999
43       created  9002
43       paid     9003
```

All user `42` entries sit together. Within them, the paid entries sit together. A query for user `42`'s paid orders can use that leading order. A query for every paid order must look across different user groups.

Do not turn that guideline into "the index can never be used." Some engines can use a skip scan or scan the index itself. The execution plan tells you whether that is useful. The column order should follow the important filter, range, and ordering needs.

### Specialized indexes answer other shapes of question

An inverted index maps a term to matching documents. It suits full-text search. PostgreSQL offers GIN and GiST frameworks for specialized searches, depending on operator classes and extensions. GIN is common for JSONB and containment-style queries; GiST supports uses such as spatial search.

Vector indexes such as HNSW and IVF serve similarity search. LSM-based structures organize sorted data and indexes through buffered writes and merged files. Their mechanics appear in [storage engines](#storage-engines-lsm-tree-versus-b-tree).

For the shop, each specialized index answers a different question:

| Index | Example question |
|---|---|
| Inverted | Which descriptions contain `red`? An entry might map `red` to `MUG` and `PLATE`. |
| GIN on suitable JSONB operators | Which product documents contain `color: red`? |
| GiST with suitable spatial operators | Which pickup points are near Ana's location? |
| Vector | Which products resemble the meaning of "small red cup"? |

The operator and data type must match the index. The index name alone does not make every version of the question efficient.

### Index selectively

Indexes can reduce filtering work, avoid a sort, and sometimes answer from the index alone. Inserts, deletes, and relevant updates must maintain them. That is write amplification, plus extra storage and maintenance.

Look at hot `WHERE`, `JOIN`, and `ORDER BY` patterns. **Selectivity** describes how much of the table a predicate matches. A filter that returns a tiny fraction often benefits from an index. A boolean that matches half the table may not, though a partial index on a rare value or a covering plan can change that decision.

Too many indexes slow writes. Too few leave expensive scans. Add an index for a measured query and verify its effect on both sides.

An email lookup may match one user out of 100 million. That is selective. A filter `is_active = true` may match 90 million. Reading most of the table may be cheaper than following millions of row pointers. A rare `is_active = false` subset could justify a partial index instead.

---

## Query optimization and execution plans

A support query joins paid orders to their items. The optimizer expects 40 orders. It actually gets 2,000,000. It chooses a nested loop and performs millions of item lookups.

The SQL text did not change. The chosen execution plan made the difference.

### Read the plan before changing the schema

`EXPLAIN` shows the plan the engine expects to run. `EXPLAIN ANALYZE` executes the statement and reports actual behavior, including row counts and timing. Use it with care for statements that modify data, because execution can perform those modifications.

Compare estimated rows with actual rows. A large mismatch suggests the optimizer did not understand the distribution or intermediate result size. Stale statistics are one cause. Correlated columns, skew, parameters, and an inadequate statistics model are others.

`ANALYZE` refreshes statistics. Some problems also need better statistics or a query/index redesign. Refreshing statistics cannot fix every estimation error.

A useful comparison might read:

```text
Estimated outer rows:       40
Actual outer rows:   2,000,000

One indexed item lookup per outer row
Expected: 40 probes
Actual:   roughly 2,000,000 probes
```

The estimate explains the choice. The actual count explains the slowdown. Now investigate why the estimate was wrong.

### Recognize the main access and join choices

| Plan feature | When it can be appropriate | What to investigate |
|---|---|---|
| Sequential scan | Export nearly every order; reading the table directly can fit | For one email lookup on a large table, check why a useful index was not selected. |
| Nested-loop join | Ana has three orders; probe the item index for each | Millions of orders can turn those probes into expensive repeated work. |
| Hash join | Build a hash table of user IDs, then match a large order stream | If the build side does not fit memory, disk spills can add work. |
| Merge join | Orders and payments arrive sorted by order ID; walk both streams together | Sorting unsorted inputs may cost more than another join method. |

A sequential scan is not automatically bad. A nested loop is not automatically wrong for a large table. Judge the rows processed, probes performed, I/O, and total cost in the actual workload.

### Make predicates usable by the intended index

A **sargable** predicate can use an index access path effectively. For example, an ordinary index on `email` may not support `WHERE lower(email) = ?` as a direct lookup. An expression index on `lower(email)` can solve that particular problem.

Likewise, an `OR` across columns can complicate access, but some engines combine indexes using bitmap or index-merge plans. Inspect the result rather than banning `OR` universally.

Avoid unnecessary `SELECT *` when only a few columns are needed. It increases data transfer and can prevent an index-only plan. That is a projection and coverage issue, separate from whether the predicate is sargable.

For example, our support search asks for `lower(email) = 'ana@example.com'`. A PostgreSQL expression index can store that searchable form:

```sql
CREATE INDEX users_email_lower_idx ON users (lower(email));
```

Now check the plan. The expression matches the query. If support needs only name and email, fetching a large profile photograph through `SELECT *` still adds unnecessary work.

### Fix application query shape too

An application loads 100 orders with one query, then queries items once for each order. That is 101 queries.

This is the **N+1 query problem**. Batching related lookups or using an appropriate join can reduce round trips dramatically.

Suppose each sequential database round trip takes 2 ms before useful query work. The 101 calls spend about 202 ms on those round trips. One orders query plus one batched items query spends about 4 ms on that part. Returned rows, transfer size, and execution time still matter.

```mermaid
flowchart TD
    Orders["Load 100 orders"] --> Choice{"How are items fetched?"}
    Choice -->|"One call per order"| Many["100 additional queries"]
    Choice -->|"Batch or join"| Batch["Retrieve related items together"]
```

### Recheck the cost of the fix

A new index consumes memory and storage and slows relevant writes. Denormalization needs synchronization. A covering index can be wide. A query rewrite that helps one optimizer may behave differently on another engine.

Use the plan to identify the cause, change the smallest useful thing, and compare actual behavior again. Query tuning should improve the whole workload rather than merely remove one alarming plan label.

For example, an order-status index speeds up support searches. Each status change must now update that index too. Measure checkout writes as well as the support query before declaring the change successful.

---

## Storage engines: LSM-tree versus B-tree

Suppose you update one 200-byte row. A page-oriented engine may eventually rewrite the 16 KB page containing that row. An LSM engine can first append the change to a log and buffer it, then reorganize data in batches.

Both approaches do more physical work than the application sees. They distribute that work differently between foreground writes, reads, and background maintenance.

### B-tree-family engines: update pages and keep a search structure

A B-tree-family index maintains searchable pages as data changes. Updating a page can require random I/O. Growing a full page may cause a split. WAL or redo logging provides crash recovery.

InnoDB stores rows in a clustered B+tree-style structure. PostgreSQL uses heap pages plus B-tree indexes. Calling both "B-tree engines" is a convenient comparison with LSM systems, but it hides that layout difference.

A point lookup follows a tree path, then any required row lookup. The access pattern is relatively predictable. Page caching can eliminate many physical reads.

Dirty pages are buffered. Ten changes to one page do not necessarily cause ten immediate full-page disk writes. The simple page-size example describes a possible amplification cost, not a universal per-update rule.

For our checkout, the account row changes from ₹100 to ₹70. Suppose that row shares a page with other accounts. The engine marks the page dirty. Several later changes may reach that same RAM page before one flush writes it. This is why "one row update" and "one disk write" are different counts.

### LSM-tree: buffer, flush, and merge

An **LSM-tree**, or log-structured merge-tree, initially records updates in a log and an in-memory sorted buffer called a memtable. The configured WAL policy determines when an acknowledgement becomes durable.

When a memtable fills, the engine flushes sorted data into an immutable **SSTable**, a sorted string table. New updates go to newer memory structures and files. An older SSTable is not edited in place for each update.

```mermaid
flowchart TD
    Write["Incoming write"] --> WAL["WAL: recovery record"]
    Write --> Mem["Memtable: sorted data in RAM"]
    Mem -->|"Flush"| L0["New immutable SSTables in L0"]
    L0 -->|"Compaction merges and rewrites"| L1["L1 and larger levels"]
    L1 --> Older["L2 and deeper levels"]
```

A key can exist in several files with different versions. A deletion is often represented by a tombstone. That marker says the older value must no longer be treated as live.

**Compaction** merges files, reconciles versions, and eventually reclaims obsolete data. A tombstone cannot always be removed immediately: an older value or a lagging replica may still require it to prevent resurrection. Retention, snapshots, and repair rules determine when cleanup is safe.

The main benefit is batching and sequential I/O. A metrics pipeline writing a million points per second can avoid a separate random page update for each point. The deferred work still has to happen during flushing and compaction.

An order-status example makes the file behavior visible:

```text
Older SSTable: order 9001 -> created
Newer memtable: order 9001 -> paid

Flush the memtable:
  New SSTable: order 9001 -> paid

Later compaction:
  Keep the required paid version.
  Remove the older created version when retention and snapshots allow.
```

Deleting a discontinued product works differently. The new record can be a tombstone for that SKU. A reader must not return the old product just because an older file still contains it.

### Where LSM reads pay: many files per lookup

A read checks the memtable and any relevant immutable memtables, then candidate SSTables. Conceptually, it must find the newest version visible to that read. Some simple layouts search newest data first and stop when the answer is known. Real engines use levels, indexes, timestamps, and merge rules; "first file containing the key" is not a universal algorithm.

Without filtering, a missing key across 20 candidate SSTables might require 20 file searches. A per-file **Bloom filter** can reject files that definitely do not contain the key.

```mermaid
flowchart TD
    Read["Read key k"] --> Memory{"Found in memory?"}
    Memory -->|"Yes"| Return["Return the appropriate version"]
    Memory -->|"No"| File["Consider a candidate SSTable"]
    File --> Filter{"File may contain k?"}
    Filter -->|"No"| Next["Skip this file and consider the next"]
    Filter -->|"Yes"| Search["Search the file index and relevant data"]
    Search --> Resolve["Resolve visible value, tombstone, or absence"]
```

A Bloom filter stores bits selected by hash functions. A lookup checks those bits. For the set used to construct a standard filter, a negative answer is definitive. A positive answer may be a false positive because other keys can set the same bits.

A standard Bloom filter does not clear an individual deleted key's bits: those bits may also belong to other keys. An SSTable's filter stays associated with that fixed file. Compaction creates new files with new filters.

At an appropriate number of hash functions, roughly 10 bits per key gives about a 1% false-positive rate. These are approximate design numbers. An SSTable filter is built for a fixed file, so it can safely reject absent keys without changing as new files appear.

The filter does not retrieve the value. It only saves work on files that cannot contain it.

Suppose the mug is absent from one SSTable. Its Bloom filter says "no," so the reader skips that file. Another filter says "maybe." The reader checks that file's index. If the mug is absent there too, that was a false positive. It caused extra work, not an incorrect returned product.

### Compare the tendencies

| Dimension | Page/B-tree-oriented design | LSM-oriented design |
|---|---|---|
| Foreground writes | Update buffered pages and log changes | Append/log changes and update a memtable |
| Physical I/O tendency | Page reads and rewrites, potentially random | Sequential flushes plus background merge/rewrite work |
| Point reads | Tree path, plus a row lookup where needed | Memory and relevant files; filters reduce file probes |
| Write amplification | WAL, page rewrites, splits, and layout effects | WAL, flushes, and repeated compaction |
| Space amplification | Page slack, fragmentation, retained versions | Retained versions, tombstones, and compaction workspace |
| Compression | Supported, with engine-specific trade-offs | Sorted immutable files are well suited to compression |
| Latency predictability | Often attractive for OLTP; caching and checkpoints still matter | Compaction and flush pressure can cause spikes |

Cassandra, ScyllaDB, RocksDB, LevelDB, HBase, and Bigtable use LSM-family ideas. MySQL/InnoDB and PostgreSQL represent common page/B-tree-oriented systems. DynamoDB storage replicas use a B-tree and write-ahead logs in the architecture described by its [2022 USENIX ATC paper](https://www.usenix.org/system/files/atc22-elhemali.pdf). NoSQL does not imply LSM.

For latency-sensitive transactional reads, a page/B-tree design is often a good fit. For ingest-heavy metrics, logs, time-series, and feeds, LSM designs offer useful batching and compression. Neither wins every amplification measure. [The RUM section](#the-rum-conjecture-and-amplification-in-depth) explains why.

Our shop may keep checkout accounts in a page-oriented relational database. Its stream of product-view events may fit an LSM-backed store. They belong to one product, but their access patterns differ: short account transactions versus continuous event ingestion.

---

## Partitioning and sharding strategies

One machine can store only so much data and serve only so many writes. If the dataset keeps growing, split it into subsets and place those subsets on different machines.

That is horizontal partitioning. When the subsets live across database nodes, it is commonly called **sharding**. A shard holds part of the keyspace. Replication keeps copies of that part.

```mermaid
flowchart TD
    All["Example range-partitioned dataset"] --> A["Shard A: keys 0–333"]
    All --> B["Shard B: keys 334–666"]
    All --> C["Shard C: keys 667–999"]
    A --> A1["A primary and its replicas"]
    B --> B1["B primary and its replicas"]
    C --> C1["C primary and its replicas"]
```

Sharding and replication are independent choices. Sharding distributes different rows. Replication duplicates the same rows for resilience, locality, or read capacity. Adding replicas alone does not divide the write stream of one conventional primary.

Partitioning can also happen within one database server. Table partitioning may improve maintenance or pruning without providing the capacity of additional machines. Check which meaning is intended.

For example, put orders for users 0–99 on server A. Put users 100–199 on server B. Ana's user ID 42 routes to A. Adding a replica of A creates another copy of Ana's orders. It does not move half of A's users to a new write owner.

### Five ways to decide which shard owns a key

Suppose you need to locate `user:4217`. A placement strategy tells the router where to send that operation.

| Strategy | Placement rule | What it helps | What it makes harder |
|---|---|---|---|
| Range | Neighboring keys share a shard | Ordered scans and range-local queries | A popular or newest range can become hot. |
| Hash | Hash the key, often using `hash(key) % N` | Spread distinct keys without preserving order | Cross-range scans; changing N remaps many keys. |
| Consistent hashing | Place keys and owners on a ring | Limit movement when membership changes | Ownership balance and routing metadata still need care. |
| Directory-based | Look up key/range ownership in a map | Flexible relocation and explicit placement | The directory needs high availability and caching. |
| Geo or entity | Group by region, tenant, or another boundary | Locality, residency, and failure isolation | Large tenants or regions can create skew. |

Range examples include alphabetical ranges such as A–F and G–M, or successive time intervals. Hashing spreads keys but does not guarantee equal request rates. One popular key can still dominate.

Consistent hashing uses virtual nodes, multiple ring positions per physical node, to improve balance. Adding a node to N existing balanced nodes moves roughly `1/(N+1)` of keys; removing one of N moves roughly `1/N`. The usual shorthand is about `1/N` movement. Cassandra and the original Dynamo use this family of ideas. See [load-balancing algorithms](/study/system-design/scalability-and-load-balancing#load-balancing-algorithms).

A directory adds an indirection: the logical keyspace need not change when physical placement changes. Without replication or caching, the map service can become a bottleneck or single point of failure.

Watch where each strategy sends the same user. For the hash examples, reuse the toy value `hash(42) = 142`:

| Strategy | Example placement for Ana |
|---|---|
| Range | User IDs 0–99 belong to A. User `42` goes to A. |
| Hash | With three shards, `142 % 3 = 1`. User `42` goes to shard 1. |
| Consistent hashing | On a toy ring, owners sit at 64, 128, and 192. Hash 142 goes to the next owner, at 192. |
| Directory | The current map says `user:42 -> shard C`. The router follows that entry. |
| Geo/entity | Ana belongs to tenant 7 in the India cell. The tenant's placement rule selects that cell. |

Now add capacity. Modulo hashing with four shards sends 142 to shard 2 instead. On the ring, a new owner at 160 takes the interval after 128 through 160. Hash 142 moves there; unrelated intervals keep their owners. Virtual nodes give each machine several such positions.

Geo/entity partitioning follows the same isolation idea as [cell-based architecture](/study/system-design/scalability-and-load-balancing#cell-based-architecture). Keep a tenant's related work together, but plan for tenants that outgrow one unit.

### The shard key decides which queries stay on one shard

The shard key is the attribute or attribute set passed to the placement strategy. A good choice has many distinct values, a manageable distribution of traffic, and alignment with dominant queries.

For orders commonly read by customer, `user_id` may keep each customer's orders together. A query including that key can target the relevant shard.

```mermaid
flowchart TD
    Query["Find a user's recent orders"] --> Key{"Does the query supply the shard key?"}
    Key -->|"Yes"| One["Route to the relevant shard"]
    Key -->|"No"| Many["Scatter to multiple shards"]
    Many --> Gather["Gather and merge partial results"]
```

**Scatter-gather** adds network calls, aggregation, and dependence on the slowest required response. At scale, it can turn a simple-looking query into a large distributed operation.

Ana's question, "Show my orders," supplies `user_id = 42`. It can target her shard. Support's question, "Show every refunded order," does not supply a user ID. Without another lookup path, it must ask multiple shards and merge their answers.

An auto-increment order ID or `timestamp` can make the highest range receive every new write under range partitioning. Under hashed placement, monotonic input does not create that same last-range hotspot. The key and placement strategy must be evaluated together.

Low-cardinality keys can also concentrate traffic. `country` may have few values, and one country may dominate. A random or calculated high-cardinality suffix can distribute writes, but reads may then need several partitions. That technique is write sharding.

### Plan how placement will change

Data must move when nodes fill, tenants grow, or the key choice changes. Pre-splitting into many logical shards lets physical nodes own several units. Growing can then move units rather than rehashing every row. Vitess shards and MongoDB chunks are useful examples.

Consistent hashing and directory remapping are other ways to limit movement. [Online resharding](#online-resharding-and-live-data-migration) explains the copy and cutover protocol. Choosing a good key early reduces how often such a migration is needed.

Sharding can scale storage and independent writes nearly linearly under favorable conditions. It also shrinks per-shard indexes and can isolate some failures. Cross-shard joins, unique constraints, transactions, global indexes, rebalancing, and hotspots add complexity.

Before sharding, check query tuning, vertical scaling, caching, and read replicas. Add distribution when the binding limit requires it, with a plan for the queries and invariants that will cross shard boundaries.

---

## Replication: leader-follower, multi-leader, leaderless

A shard holds 2 TB of data. Its machine fails. If another machine has an eligible copy, the system may recover service without rebuilding from scratch.

Replication keeps those copies. It can also put data near users and spread read traffic. The main architectural question is: Which nodes may accept a write?

For our shop, replication might keep three copies of order `9001`. Sharding might put other users' orders on different owners. Keep that distinction in mind: copies protect the same data; shards divide the data.

### Single leader: one authority orders writes

In **leader-follower**, single-leader, or primary-replica replication, one leader accepts writes for the data it owns. Followers receive a replication stream.

```mermaid
flowchart TD
    Write["Writes"] --> Leader["Leader orders changes"]
    Leader --> A["Follower A"]
    Leader --> B["Follower B"]
    Reads["Eligible read traffic"] --> A
    Reads --> B
```

This avoids independent leaders accepting conflicting histories for the same key in normal operation. Local concurrent transactions still need isolation and conflict handling.

A read from the current leader avoids follower lag. Whether the complete system provides linearizability also depends on transaction semantics, failover, and how obsolete leaders are prevented from serving.

If the leader fails, writes pause while a new authority is established. Failover can take seconds or another deployment-specific interval. Asynchronous replication can leave the promoted follower missing recent writes.

**Split brain** occurs when two nodes both act as leader. Correct quorum-based election and fencing prevent an old authority from continuing to modify protected state. A fencing token is an increasing epoch or term that the receiver checks. Issuing a token is insufficient unless stale tokens are actually rejected.

PostgreSQL and MySQL primary/replica deployments commonly use this general model. One leader remains a write bottleneck for its shard, even with many read replicas.

Suppose leader A accepts `9001 -> paid`. Followers B and C copy that change. B cannot independently set a competing order status through the ordinary follower path. If A fails, the system must establish a new leader before accepting more authoritative writes.

For fencing, imagine A held epoch 7. B is elected with epoch 8. A later sends an old epoch-7 write. The protected receiver rejects it. If the receiver ignores epochs, the token does not protect anything.

### Multiple leaders: accept writes near several locations

A user in Sydney writing to a leader in Virginia pays a long round trip. A multi-leader design can accept writes in a closer region and replicate them between leaders.

```mermaid
flowchart LR
    UserA["User in region A"] --> A["Leader A"]
    UserB["User in region B"] --> B["Leader B"]
    A -->|"Replicate changes"| B
    B -->|"Replicate changes"| A
```

This can improve write locality and let a reachable region continue during a remote outage. It also creates conflicts. If both leaders change the same profile without seeing the other change, neither local order alone defines the combined result.

The system needs last-write-wins, an application merge, version vectors, CRDTs, or another declared policy. Calendars, offline-capable applications, and collaborative editing often face this problem. Convergence and acceptable intermediate states must be designed explicitly.

For example, Ana edits her delivery label to "Front door" in one region. A disconnected device changes it to "Reception" in another. Both local writes can succeed. Replication brings two conflicting edits together. The shop must choose a rule or ask Ana which label she intended.

### Leaderless: contact a set of replicas

In a leaderless design, a client or coordinator sends work to several replicas without a fixed write leader for the key. The original Dynamo and systems such as Riak use this approach. Cassandra also uses leaderless-style coordination for its ordinary replicated data path.

Let N be the replica count, W the acknowledgements required for a write, and R the replicas consulted by a read.

```text
N = 3 replicas
W = 2 write acknowledgements
R = 2 read responses

W + R > N
```

Any two-member read set overlaps any two-member acknowledged write set within that same fixed three-replica group. The [fundamentals topic derives this overlap](/study/system-design/fundamentals-and-framework#why-quorum-sets-overlap).

```mermaid
flowchart TD
    Write["Write V2 acknowledged by A and B"] --> A["Replica A: V2"]
    Write --> B["Replica B: V2"]
    C["Replica C: may still have V1"] --> Read["Read from B and C"]
    B --> Read
    Read --> Resolve["Overlap exposes V2, with appropriate version comparison"]
```

Overlap is useful, but it is not a complete proof of linearizability. The read must select the appropriate version. Concurrent writes, partial writes, membership changes, and conflict rules still matter. A write that has not reached W replicas is not yet acknowledged, but some readers may already observe part of it.

A **sloppy quorum** may temporarily store a write on reachable substitute nodes outside the normal replica set. Hinted handoff later returns the change to its intended owners. This improves availability but gives up the simple fixed-set overlap guarantee.

Read repair updates stale replicas found during reads. Background anti-entropy can compare Merkle trees, hierarchical hashes of data ranges, to identify and repair divergence without transferring every row each time.

Leaderless does not mean always writable. An operation can fail when its required replica count is unreachable. Consistency settings change that availability trade-off.

Apply the quorum example to order `9001`. Let V1 mean `created` and V2 mean `paid`. A and B acknowledge V2. A later read from B and C can discover V2 even if C still holds V1. A read of C alone can miss it. A sloppy write stored on substitute D may not intersect a read of B and C at all.

### Do not confuse Dynamo with DynamoDB

The 2007 Dynamo design is leaderless. DynamoDB's regional storage architecture described in its 2022 paper is leader-based per partition. Its replicas use Multi-Paxos, and the leader serves writes and strongly consistent reads. Product names with shared history do not imply identical replication protocols.

### Compare the responsibilities

| Model | Who accepts writes? | Main benefit | Main cost |
|---|---|---|---|
| Single leader | One current authority per shard | A clear write order and simpler conflict handling | Leader capacity, election, failover, and replica lag |
| Multi-leader | Several leaders | Regional write locality and continued local operation | Concurrent histories need reconciliation |
| Leaderless | A coordinator contacts replica sets | Tunable acknowledgements without a fixed-key leader failover | Quorum cost, version handling, repair, and conflict semantics |

Choose from the desired write authority and failure behavior. Then decide which copies must confirm a write before it is acknowledged.

---

## Synchronous versus asynchronous replication and replication lag

A database says a payment was recorded. It fails 50 ms later, before any replica has received the change. What can the replacement leader truthfully show?

The answer depends on what the original acknowledgement waited for.

### Async: acknowledge before replicas catch up

With **asynchronous replication**, the primary can acknowledge after satisfying its own local commit policy. Replication happens in the background.

This keeps follower delays off the usual acknowledgement path. It does not mean the primary can skip durable local logging. If the primary is lost and failover chooses a replica missing recent commits, those acknowledged writes may be absent from the surviving service.

### Sync: wait for a specified replica condition

With **synchronous replication**, acknowledgement waits for a defined condition at one or more replicas. That condition might be receipt, durable log flush, or application of the change. These are different guarantees.

```mermaid
sequenceDiagram
    participant C as Client
    participant L as Leader
    participant F as Required follower
    C->>L: Write
    Note over L: Satisfy the local commit policy
    L->>F: Replicate log records
    F-->>L: Confirm the configured replication condition
    L-->>C: Acknowledge after the required confirmations
```

Waiting for durable storage on an eligible surviving replica can protect against loss of the primary. Recovery must promote a replica that actually contains the acknowledged writes. Losing all required copies is outside that guarantee.

Waiting for every replica lets one slow or unreachable replica stall commits. Many systems instead wait for a designated subset, such as one synchronous standby or a quorum, while other followers remain asynchronous.

### Semi-sync and consensus are related choices, not synonyms

MySQL semi-synchronous replication waits for a replica acknowledgement under its configured policy. PostgreSQL offers configurable synchronous standby behavior. Raft and Paxos use majority agreement within a consensus protocol, including election and log-safety rules.

Consider order `9001` on leader A with followers B and C:

| Acknowledgement policy | What checkout waits for in this example |
|---|---|
| Async | A's local commit policy. B and C may still be behind. |
| One required synchronous copy | A plus B's configured acknowledgement condition. C may lag. |
| All required copies | A, B, and C satisfy the configured conditions. Slow C delays success. |
| Majority consensus | The protocol establishes the required majority-backed log state. It also governs leadership and recovery. |

Receipt at B, durable storage at B, and application at B are separate milestones. A guarantee that waits for one does not automatically wait for all three.

All add remote confirmation to the write path. They do not provide identical failover, durability, timeout, or read-visibility semantics. Examine exactly what is acknowledged and what happens if the required replica is unavailable. Some configurations fall back to async behavior.

### What a stale replica shows the user

**Replication lag** is the delay between a primary change and its visibility on a follower. It can be milliseconds or seconds in ordinary operation and much longer during backlogs or failure.

Three user-visible guarantees are useful:

| Guarantee | Failure example | A suitable response |
|---|---|---|
| Read-your-writes | A user changes a name, reloads, and sees the old name | Read from the primary or wait until a replica has applied the write's position. |
| Monotonic reads | A user sees V2, then a later request shows V1 | Keep routing to a non-regressing replica or carry a minimum version/position across requests. |
| Consistent prefix reads | A reader sees an answer before the question it answers | Preserve causal order, colocate related writes where sufficient, or track dependencies across partitions. |

An **LSN**, log sequence number, identifies a position in a log. After a write, the application can require a replica to have applied at least the relevant LSN before using it for a dependent read.

Here is the stale-read sequence for the checkout:

```mermaid
sequenceDiagram
    participant A as Ana
    participant P as Primary
    participant R as Async read replica
    A->>P: Complete checkout for order 9001
    P-->>A: Committed, order is paid
    A->>R: Read order 9001
    R-->>A: Created, update has not arrived
    P->>R: Replicate and apply the paid status
```

Suppose that write's log position is called P17. The replica has applied only P16. A position-aware router waits, chooses a replica at P17 or later, or reads the primary. A fixed delay merely guesses whether the replica has caught up.

The other anomalies can affect the same order:

- Ana reads `paid` on B, then `created` on C. Her reads moved backward. This breaks monotonic reads.
- One partition contains a shipment event; another contains the payment it depends on. A reader sees "shipped" before the required payment becomes visible. The visible history lacks its causal prefix.

Pinning a session to one replica can help monotonic reads if that replica advances normally. Rebuilds, failover, or rerouting can still regress visibility unless the system preserves the version requirement.

Reading from the primary for a short time after a write is a practical heuristic. A fixed window is not a strict guarantee unless it covers the actual lag and failure behavior. Position-aware routing is more explicit.

### Price the geography

Synchronous replication across regions may add tens to hundreds of milliseconds per commit. Asynchronous cross-region copies avoid that usual remote wait, at the cost of a loss or staleness window during failover.

For a ledger, specify the failure set through which an acknowledged payment must survive. For feeds or search, stale replicas may be acceptable. Choose durable acknowledgement, read visibility, and failure behavior separately rather than using "sync" as shorthand for all three.

For example, our local checkout path may need one remote datacenter's durable copy before confirming payment. A product-popularity view may use an asynchronous overseas copy. Both are replicated, but the first path pays a remote wait to satisfy a different requirement.

---

## Read replicas and read scaling

The running timeline receives about 80K reads and 8K writes per second at peak. If reads dominate primary CPU or I/O, copies that serve read queries can remove some of that work.

A **read replica** is a replicated database copy used for reads. It is often asynchronous, though replication and read policies vary by product.

```mermaid
flowchart TD
    App["Application or database-aware router"] -->|"Writes and freshness-sensitive reads"| Primary["Primary"]
    App -->|"Reads allowed to lag"| A["Read replica A"]
    App -->|"Reads allowed to lag"| B["Read replica B"]
    Primary -->|"Replicate writes"| A
    Primary -->|"Replicate writes"| B
```

### Route according to freshness

The application can choose endpoints itself. A database-aware proxy such as ProxySQL can help with read/write routing. Managed reader endpoints, such as Aurora's within RDS, provide product-specific ways to distribute read connections.

PgBouncer is primarily a PostgreSQL connection pooler. Pointing it at a host pools connections to that host. It is not, by itself, a SQL-aware read/write splitter.

Reads after a user's update may need the primary or an LSN-aware replica. Reports that tolerate older data can use a replica. Do not send all `SELECT` statements to followers indiscriminately; some participate in transactions or require fresh state.

For Ana, the confirmation page should see order `9001` as paid. Send that read to an eligible fresh source. A daily report counting yesterday's completed orders may tolerate some lag and use a reporting replica. The SQL verb is the same. The freshness need is different.

### Understand what capacity is added

Replicas add read-serving capacity and can isolate reporting or analytics from the primary's query workload. Eligible replicas may also be promotion candidates during failover.

They do not raise the one-primary write ceiling. Each replica must still receive and apply the primary's write stream. Heavy writes or expensive reports can make replicas fall behind. More copies also consume storage, network, and operating cost.

Caching can remove repeated reads before they reach any database. Consider it when reuse and staleness requirements allow. It is not mandatory before replicas; a low-reuse reporting query may need a replica or another read model instead.

Use replicas for a measured read bottleneck and an explicit freshness contract. Measure lag and replay capacity as well as query throughput.

Suppose each of two replicas can serve 2,000 of our measured read queries per second. They may add useful read capacity. If the primary can accept only 1,000 of our measured write transactions per second, adding those replicas does not turn that into 3,000 independent writes. Each replica still replays the primary's writes.

---

## Distributed transactions and two-phase commit

A checkout debits a wallet on shard A and reserves stock on shard B. If only the debit commits, the customer has paid without obtaining stock.

The operation needs a declared failure model. Must the changes be atomically committed together? Or may the workflow expose intermediate states and compensate later?

A local database already implements a protocol for atomic multi-row transactions. Once participants are separate shards or services, that coordination crosses network and failure boundaries.

### Two-phase commit: prepare, then decide

**Two-phase commit**, or 2PC, separates readiness from the final decision. A coordinator asks every participant to prepare. A participant voting yes durably records enough state to honor a later commit and retains the required resources or locks.

If all required votes are yes, the coordinator durably records commit. Otherwise it records abort. It then distributes the decision.

```mermaid
sequenceDiagram
    participant C as Coordinator
    participant A as Shard A, wallet
    participant B as Shard B, stock
    C->>A: Prepare transaction
    C->>B: Prepare transaction
    A-->>C: Yes, prepared state is durable
    B-->>C: Yes, prepared state is durable
    Note over C: Durably record the commit decision
    C->>A: Commit
    C->>B: Commit
    A-->>C: Completed
    B-->>C: Completed
```

The durable decision matters. If a commit message is lost, the coordinator or its recovery process can resend it. Participants must not invent a conflicting decision.

For Ana's purchase, wallet shard A prepares the ₹30 debit. Stock shard B prepares the last-mug reservation. Neither preparation is the final checkout success. After both vote yes, the coordinator records commit. Both participants must then complete that same decision.

### Why a prepared participant can block

Suppose a participant voted yes and then lost contact with the coordinator. It may not know whether commit was already recorded and sent elsewhere.

It cannot safely abort just because its timer expired. Another participant may already have committed. It also cannot commit without knowing the decision. This uncertain prepared state is the classic blocking problem.

For example, the coordinator records commit, tells A, and crashes before telling B. B has heard only "prepared." Guessing abort could leave Ana charged without a reservation. B's local state could also arise after a different history: the coordinator recorded abort, but never delivered it to B. Guessing commit would be wrong in that history. B needs the durable decision or a valid recovery protocol.

Even without failure, participants retain resources while the prepare and decision messages travel. Wide-area latency and slow participants extend that time. Atomicity does not automatically provide the isolation level the application requires; the transaction system must provide that too.

### Alternatives reduce different costs

**Three-phase commit**, or 3PC, adds a pre-commit stage. Under suitable bounded-delay and failure assumptions, it reduces blocking after coordinator failure. It is not a general solution for arbitrary network partitions. Its extra assumptions and messages limit its practical appeal.

Consensus-backed transaction systems replicate coordinator or transaction-status state. Another node can recover the decision if the original coordinator fails. This removes dependence on one coordinator machine, but recovery still needs reachable quorums and the system's other safety conditions. It is not guaranteed to finish after just one election under every failure.

Think of 3PC as adding a named pre-commit stage to the conversation. Its timeout reasoning relies on its timing and failure assumptions. A delayed "pre-commit" message during an arbitrary partition cannot simply be treated as proof that the sender died. Replicating the decision instead lets a replacement coordinator consult surviving agreed state, when a quorum is reachable.

### Saga: commit local steps and compensate business effects

A **saga** breaks a business operation into local transactions. If a later step fails, earlier steps have compensating actions. For example, reserve stock, attempt payment, then release the reservation if payment fails.

```mermaid
flowchart TD
    Reserve["Local transaction: reserve stock"] --> Pay{"Payment succeeds?"}
    Pay -->|"Yes"| Finish["Complete the order"]
    Pay -->|"No"| Compensate["Compensation: release stock"]
    Compensate --> Retry["Retry or reconcile compensation if needed"]
```

An orchestrator can direct the steps. Alternatively, services can react to events through choreography. Sagas avoid one long distributed lock, but they do not provide transaction isolation across the workflow. Other users may see intermediate state.

A compensation is a new business action, not a magical rollback of history. A refund can reverse a charge's business effect; it cannot make the charge never have happened. Sending an email is even less reversible. Steps and compensations need idempotency, retry rules, and reconciliation.

The shop's saga could look like this:

```text
1. Reserve the mug: available stock 1 -> 0.
2. Ask the payment service to charge ₹30.
3. If charging fails, release the reservation: 0 -> 1.
4. If releasing fails, retain work to retry and reconcile.
```

If a later step fails after a successful charge, a refund may be needed. Tie that refund to a durable operation ID, such as `refund:9001`. Enforce its uniqueness with the refund effect or use the provider's idempotency contract. Retrying it must not issue a second refund.

Sagas can improve autonomy and availability, but participants or compensations can still fail. Eventual completion requires a working recovery process.

### Choose the smallest transaction boundary that works

First try to colocate related rows so the invariant fits one shard. If cross-shard atomic transactions are required, use a database designed to provide them, such as Spanner or CockroachDB, rather than casually building 2PC between services.

For a multi-service business workflow that can tolerate intermediate states, a saga may fit better. [Coordinating writes across shards](/study/system-design/scalability-and-load-balancing#coordinating-writes-across-shards) introduces the same choices; the event-driven topic develops sagas further.

2PC buys atomic agreement at a coordination and blocking cost. Sagas buy smaller local transactions at the cost of visible intermediate states and application-managed recovery. State which behavior the product actually needs.

---

## Change Data Capture and keeping systems in sync

An application writes an order to PostgreSQL, then sends it to Elasticsearch. It crashes between the calls. The order exists, but search never sees it.

This is the **dual-write problem**. Two independent destinations do not commit atomically merely because the same function calls both.

### Follow the committed database log

**Change Data Capture**, or CDC, exposes source changes as a stream. A log-based connector reads committed changes from a database's replication or recovery machinery.

Examples include PostgreSQL WAL logical decoding, MySQL binlog processing, and MongoDB oplog/change-stream mechanisms. Debezium is a widely used open-source CDC platform.

```mermaid
flowchart TD
    App["Application commits the order once"] --> DB["Authoritative database"]
    DB --> Log["Committed change log"]
    Log --> CDC["CDC connector"]
    CDC --> Stream["Durable stream, for example Kafka"]
    Stream --> Search["Search indexer"]
    Stream --> Cache["Cache invalidation consumer"]
    Stream --> Warehouse["Warehouse or analytics consumer"]
```

The consumer derives its view from committed source changes. A replayable pipeline can recover after an indexer outage. The application no longer needs a successful database call followed by a separate, unrecoverable search call.

Kafka is a common transport, not a requirement for every CDC implementation. [Keeping derived stores in step](/study/system-design/scalability-and-load-balancing#keeping-derived-stores-in-step) introduces this architecture.

### Outbox: record business intent in the same transaction

A row change and a business event are not always equivalent. Several row updates may together mean "order placed." A downstream consumer should not have to infer that intent from arbitrary storage details.

The **transactional outbox** stores an event row in the same local transaction as the business change:

```text
Begin transaction
  Insert or update the order
  Insert an outbox event: OrderPlaced
Commit transaction

Later:
  CDC or a relay publishes the committed outbox event
```

Both rows commit or neither does. Publication can be retried after a crash. Consumers still need deduplication or idempotency because delivery may repeat.

For example, commit `order 9001 -> paid` and outbox event `e9001-1: OrderPaid` together. The process crashes before publication. The committed outbox row remains. A relay later publishes it. If it publishes twice, consumers recognize the same event ID rather than notifying or counting twice.

### Treat derived views as eventually updated

CDC supports cache invalidation, search indexing, warehouse ETL, microservice propagation, and CQRS read models. **CQRS**, command-query responsibility segregation, separates how state is changed from how it is queried. CDC can maintain the query side.

The derived store can lag. Connectors can stop. Schemas can evolve. Events may be delivered more than once. Ordering is usually scoped to a source log, key, or partition, not necessarily a single total order across all sources.

Consumers need checkpoints, version-aware updates, retries, schema handling, monitoring, and recovery procedures. Initial snapshots must also align with the change-stream position so the backfill leaves no gap.

CDC can preserve a useful change history if retention and replay are designed for it. It is not automatically event sourcing. Event sourcing makes a durable sequence of domain events the authoritative record. CDC normally observes changes to another authoritative database and may lack the original business intent.

Use CDC when several systems need derived forms of one dataset. Keep one clear source of truth, and specify how long each projection may lag and how it can be rebuilt.

For order `9001`, imagine these source versions:

```text
Version 1: created
Version 2: paid

Indexer receives version 2 -> store paid.
Indexer receives version 2 again -> no additional effect.
Indexer receives delayed version 1 -> reject the older version.
```

This example assumes an authoritative per-order version. The consumer compares it before replacing the projection. Duplicate delivery and out-of-order delivery are different problems. Idempotent version-aware handling addresses both here.

---

## Polyglot persistence and choosing the right store

Suppose orders need transactions, sessions need quick key access, and search needs text ranking. One database might handle all three well enough at first. Later, one access pattern may justify a specialist.

**Polyglot persistence** means using several storage technologies because different workloads benefit from different models.

| Responsibility | A possible store | Reason to consider it |
|---|---|---|
| Orders and account records | PostgreSQL | Transactions, relationships, and flexible SQL |
| Sessions and leaderboards | Redis | Key access, expiry, and sorted sets |
| Search | Elasticsearch | Inverted indexes and text-query features |
| Large activity feeds | Cassandra | Known partitioned queries and write-heavy storage |
| Relationship-based recommendations | Graph database | Traversals through nodes and edges |
| Semantic retrieval | Vector-capable database | Similarity indexes and filtering |
| Large binary objects | S3 | Durable object storage for blobs |

These are examples, not a requirement to operate seven systems. A graph database is useful when traversals are actually central. A feed does not automatically require Cassandra.

Trace Ana's page load. PostgreSQL holds the authoritative order and price. Redis may hold her short-lived cart. Search finds the red mug by description. S3 holds its photograph. Each store has one clear job. Search results and cached prices still need the freshness rules required by checkout.

### Count the operating cost of each additional system

Every store needs monitoring, access control, backup and restore, capacity planning, upgrades, and incident handling. More technologies also mean more failure combinations and more on-call knowledge.

Duplicated data needs a synchronization contract. CDC or an outbox can maintain derived copies. Sagas can coordinate business workflows across services when atomic cross-store transactions are not the chosen model. They solve different problems.

### Start with the incumbent's real capabilities

PostgreSQL can support relational data, JSON, full-text search, spatial queries through extensions such as PostGIS, and vectors through pgvector. Those options may be sufficient before a dedicated service is needed.

Add another store when a concrete requirement exceeds the current system's useful capabilities: query shape, latency, scale, geography, or operational isolation. Measure the benefit against synchronization and operating cost.

Fewer systems are easier to understand and recover. Specialization is worthwhile when the workload earns it.

If PostgreSQL already answers our product search within its measured latency target, keep that path. If ranking, index size, or search traffic exceeds what it serves well, evaluate a specialist. "Search exists" alone is not evidence that another cluster is necessary.

---

## Vector databases and similarity search

Ana searches for "small red cup." Our product is titled "red ceramic mug." A keyword search may miss the wording. Similarity search can connect the meanings. The same idea connects "reset my password" to a document titled "Recover access to your account."

An embedding model turns text, an image, or another input into a vector: a list of numbers. The list might contain 1,536 dimensions, although its size depends on the model. Related inputs are intended to have nearby vectors under the model's similarity measure.

A vector-capable store finds stored vectors close to a query vector. This supports semantic search, recommendations, duplicate detection, and image or audio similarity.

### Follow a retrieval request

```mermaid
flowchart TD
    Question["User question"] --> Embed["Embedding model produces a query vector"]
    Embed --> Search["Search stored document vectors"]
    Search --> Chunks["Retrieve suitable source chunks"]
    Chunks --> LLM["RAG application uses the chunks to ground an answer"]
```

**RAG**, retrieval-augmented generation, supplies retrieved material to a language model. Good retrieval does not guarantee a correct answer, but it gives the model relevant source context.

### Exact search versus approximate search

Exact nearest-neighbor search compares the query with all eligible vectors or otherwise computes an exact result. A normal B-tree ordered on a scalar key does not directly solve this high-dimensional similarity problem.

At millions of vectors, full comparison can be expensive. It can still be practical for smaller or heavily filtered sets, especially with suitable hardware. Benchmark before assuming approximate indexing is necessary.

**Approximate nearest neighbor**, or ANN, searches a promising portion of the space. It trades some certainty about finding the exact nearest results for lower latency or less work. Similarity may use cosine similarity or dot product, depending on the embedding model and index.

Recall measures how many of the exact desired neighbors the approximate search retrieves. ANN can achieve high recall, and some queries may return all exact neighbors. It does not generally guarantee 100% recall for every query.

Use two dimensions to make the arithmetic visible. A real embedding may have thousands:

```text
Query:       [1.00, 0.00]
Red mug:     [0.99, 0.01]  -> dot-product score 0.99
Red plate:   [0.80, 0.20]  -> dot-product score 0.80
Bicycle:     [0.05, 0.95]  -> dot-product score 0.05
```

These are invented vectors for illustration. Under this scoring rule, the mug ranks first. Suppose ANN returns ten results. Eight belong to the exact top ten. Recall@10 is `8 / 10 = 80%`.

### HNSW: navigate a graph of neighbors

**HNSW**, hierarchical navigable small world, connects vectors in a layered neighbor graph. A search uses upper layers to move toward a promising area, then explores nearby candidates more closely.

It often provides a useful latency/recall trade-off. The graph consumes extra memory. Build time and search effort depend on tuning, dimensionality, and dataset size.

A graph search might start near the bicycle, move to a plate, then reach the mug. Each hop follows promising neighbor links. It avoids comparing the query with every product. More exploration can find better neighbors at additional cost.

### IVF and PQ: narrow the region and compress vectors

**IVF**, inverted file indexing, groups vectors into clusters. A query searches selected nearby clusters rather than every vector. Searching more clusters usually improves recall at higher cost.

**PQ**, product quantization, compresses vectors into shorter codes. IVF-PQ combines cluster selection with compression to reduce memory and search cost, at an additional accuracy trade-off.

pgvector offers HNSW and IVFFlat. IVFFlat uses clustering without PQ compression. Milvus offers IVF-PQ among its options. Do not assume every vector product exposes the same index families or tuning parameters.

Imagine one cluster mostly contains kitchenware and another mostly contains vehicles. IVF searches the promising kitchenware cluster first. Searching more clusters reduces the risk of missing a useful nearby product. PQ stores short codebook references for vector parts. Reconstructing them might approximate `[0.99, 0.01]` as `[0.98, 0.02]`. That saves representation space but can change close rankings.

### Choose the store and filtering model together

Common choices include Pinecone, Weaviate, Milvus, Qdrant, PostgreSQL with pgvector, OpenSearch/Elasticsearch kNN, and Redis vector search.

A dedicated service may support very large collections, potentially billions of vectors with suitable architecture. That scale requires memory, index-build capacity, sharding, and operating cost. "Vector database" does not imply a fixed capacity or latency guarantee.

Keep an authoritative source for documents and their versions. Decide where metadata lives and how filtering works. A vector store can hold and filter metadata itself, while another database may remain authoritative. Permissions must constrain retrieval before private chunks reach the user.

For modest scale, pgvector in an existing PostgreSQL deployment may be enough. Choose a specialist when measured scale, filtering, index behavior, or operating needs justify another system.

The shop may also have private wholesale catalogs. Ana belongs to tenant 7. Her retrieval must select only documents she may access before they enter an answer's context. A high similarity score is not an access rule.

---

## NewSQL and distributed SQL: Spanner, CockroachDB

A SaaS platform needs SQL transactions, but its data or write traffic no longer fits one primary. It could shard a conventional database itself. Or it could use a database that manages distributed transactions and replication as part of its design.

**NewSQL**, commonly called distributed SQL, combines a relational interface and ACID transactions with horizontal distribution. Spanner and CockroachDB are well-known examples. TiDB and YugabyteDB are others.

The benefit is not coordination-free scale. It is a system that implements the coordination for you.

### Replicate each range through consensus

Data is partitioned into units such as ranges. A range commonly has around 3–5 replicas, depending on policy and failure goals. A consensus protocol orders its changes through an appropriate quorum.

```mermaid
flowchart TD
    Write["Write to one range"] --> Leader["Current range leader"]
    Leader --> A["Replica A"]
    Leader --> B["Replica B"]
    A --> Commit["Required majority accepts the log entry"]
    B --> Commit
    Commit --> Done["Commit can proceed under the transaction protocol"]
```

CockroachDB, TiDB, and YugabyteDB use Raft-based replication. Spanner uses Paxos. Their complete transaction protocols differ; a shared consensus family does not make the products interchangeable.

A majority-replicated commit can survive the supported minority failures. A full zone or region outage is survivable only if replica placement and quorum rules still leave a functioning majority. Three copies in one region do not protect against losing that region.

### Coordinate transactions that cross ranges

A transaction changing two ranges needs a common commit decision as well as durable replication within each range. Distributed SQL systems use transaction protocols related to 2PC, with implementation-specific optimizations.

Coordinator or transaction-status state is replicated so one machine's failure does not erase the decision. This improves recovery over an unreplicated coordinator. A partition or loss of required quorums can still block progress.

Keeping a transaction within one range often avoids part of this cross-range cost. The database may expose one SQL interface, but physical locality still affects latency.

Suppose range A holds Ana's account and order. Range B holds the mug's stock. The checkout changes both ranges. Each range must replicate its own changes. The transaction protocol must also agree whether the complete checkout commits. Replication within A does not by itself decide B's outcome.

### TrueTime: reason about clock uncertainty

Two machine clocks can differ by 5 ms. Assigning timestamps from raw local clocks alone does not prove that transactions respect real-time order.

Spanner's **TrueTime** returns a time interval with bounded uncertainty, often written using ε. Its infrastructure uses GPS and atomic clocks to help maintain those bounds.

Spanner combines timestamp selection, replication, concurrency control, and commit-wait to provide **external consistency**: if one transaction completes before another begins, their serialization order respects that real-time order. This is the transaction-level analogue of linearizability.

```mermaid
flowchart TD
    Timestamp["Choose a commit timestamp"] --> Replicate["Satisfy replication and transaction requirements"]
    Replicate --> Wait["Ensure the timestamp is definitely in the past"]
    Wait --> Ack["Acknowledge the commit"]
```

The logical wait may overlap other work. Its size depends on uncertainty and execution timing; a few milliseconds is an illustrative case, not a fixed charge on every operation. Read-only operations can use different paths.

Use an invented clock interval to see the rule. A reading says true time lies between 100 and 110 ms. For illustration, use 110 ms as the candidate commit timestamp. Real transaction constraints can require a later one. Before acknowledging, true time must be definitely beyond the chosen timestamp. The actual protocol also needs replication and concurrency control to enforce real-time transaction order.

CockroachDB uses hybrid-logical clocks, which combine physical time with a logical counter, alongside MVCC, transaction coordination, and retries. Hybrid-logical clocks help order timestamps. They are not sufficient by themselves to provide serializable transactions.

For example, two local events occur while the physical clock still reads 100 ms. Their logical parts can distinguish `(100, 0)` from `(100, 1)`. The clock supplies ordered timestamp information. The transaction protocol still decides whether conflicting checkouts may commit.

### Decide whether the guarantee earns its cost

Distributed SQL can offer relational queries, transactions across shards, elastic capacity, and failure recovery. The costs include replicated writes, distributed coordination, contention retries, network latency, and operating complexity.

Cross-region writes may take tens or hundreds of milliseconds depending on placement. Some SQL features and compatibility details differ from mature PostgreSQL or Oracle. Pure eventually consistent key-value operations may achieve lower cost or higher throughput under a different contract.

Use distributed SQL when transaction scope, scale, geography, or failure requirements justify it. A single PostgreSQL primary with replicas may remain simpler when it fits. The later [decision section](#when-newsql-is-the-right-call-and-when-it-is-not) explains how to judge that boundary.

---

## CAP, PACELC and the consistency-availability-latency tension

Two regions lose the network link between them. Each can still receive requests. They cannot reliably exchange new writes.

Should both continue answering independently? Or should one side stop accepting operations that could contradict the other? CAP names a limit on the guarantees available during that partition.

### CAP applies when communication is broken

In CAP, consistency means linearizability: operations behave as though there were one real-time-respecting copy. Availability means that requests to non-failing nodes eventually receive the required response. The formal meaning is stronger than a service's usual uptime percentage.

During a partition, a replicated system cannot guarantee both properties for all relevant operations.

Return to the last mug. Region A and region B each last saw stock 1. They now cannot communicate. If both independently sell that unit, the shop oversells. A coordinated reservation must restrict the side that lacks authority. A mergeable cart can behave differently: Ana can add the mug locally and reconcile the cart later. Adding to a cart does not promise a stock reservation.

```mermaid
flowchart TD
    Partition["Regions cannot communicate"] --> Choice{"What does this operation require?"}
    Choice -->|"Preserve one authoritative order"| CP["Reject or wait where authority cannot be established"]
    Choice -->|"Accept independent local updates"| AP["Serve locally and reconcile possible disagreement later"]
```

A CP-style choice preserves the relevant strong consistency property by refusing some work. An AP-style choice continues under a contract that permits disagreement. A stale answer is not necessarily meaningless or corrupt; it is weaker than a linearizable answer.

### Product labels need an operation and configuration

Spanner and consensus-backed writes typically require a quorum. HBase and a properly fenced single-primary system also restrict operations when the required authority cannot be reached. MongoDB majority-based guarantees depend on read concern, write concern, and topology.

Cassandra and Riak can favor local availability with suitable settings. A Cassandra quorum operation can still fail when too few replicas are reachable. Calling the whole product "always AP" hides that choice.

For DynamoDB's regional architecture in the 2022 paper, writes and strongly consistent reads depend on the partition leader. Eventually consistent reads have different replica-serving behavior. Do not infer its write availability from the original leaderless Dynamo paper, or apply one label to every deployment and operation.

### PACELC asks about ordinary operation too

PACELC reads as: if there is a Partition, choose between Availability and Consistency; Else, consider the trade-off between Latency and Consistency.

Even with a healthy network, waiting for remote agreement costs time. Avoiding that wait often requires a weaker read or write contract.

For the shop, a nearby replica may answer "How many views has the mug received?" quickly. Reserving its last unit may require a remote quorum. The network is healthy in both cases. The second operation waits longer because it needs a different guarantee.

Dynamo-style systems and common Cassandra configurations are often summarized as `PA/EL`: favor availability during partitions and low latency otherwise. Spanner is often summarized as `PC/EC`: preserve consistency, including when it adds normal-operation latency. These are useful design summaries, not exhaustive product specifications.

### Tie the choice to the consequence

Final payment, reservation, or inventory decisions may need one coordinated answer. A feed, telemetry view, shopping-cart merge, or presence indicator may tolerate delayed reconciliation. Some operations in the same application can choose differently.

The [fundamentals discussion](/study/system-design/fundamentals-and-framework#deep-cap-pacelc-quorum-and-spanner-details) and the cap-theorem topic go deeper. For a design review, state the partition behavior and ordinary latency cost of each important operation rather than assigning the database one unexplained label.

---

## Trade-offs and when to use what

Start with the simplest database that can satisfy the important queries and invariants. For many applications, that is one relational primary. Add another mechanism when a measured constraint explains why it is needed.

### Choose the data model first

| Requirement | Reasonable starting point | What to verify |
|---|---|---|
| Relationships, transactions, and flexible queries | PostgreSQL or another relational database | Real query cost, index maintenance, and single-primary capacity |
| Huge partitioned write volume with known queries | Wide-column or another suitable scale-out store | Partition design, skew, consistency, and repair cost |
| Self-contained nested aggregates | Document model | Cross-document queries, transaction scope, and schema evolution |
| Direct key access at high throughput | Key-value model | Item size, hot keys, durability, and consistency |
| Relationship traversal is central | Graph database | Traversal depth, cross-partition work, and graph size |
| SQL transactions must span a larger distributed dataset | Distributed SQL | Coordination latency, contention, geography, and feature compatibility |

PostgreSQL can go a long way with indexes, replicas, partitioning, caching, JSON, and pgvector. NoSQL is useful when its model or distribution fits a specific need. NewSQL is useful when relational semantics and distributed scale must coexist.

### Match the scaling move to the bottleneck

For repeated reads, caching may remove most requests. Read replicas add capacity for queries allowed to lag. Denormalized read models can eliminate repeated joins or aggregations. CQRS separates the write model from these purpose-built query models.

For writes, first reduce unnecessary work and consider a larger primary. Sharding distributes independent writes and storage. Distributed SQL can manage that distribution while retaining cross-shard transactions, at a coordination cost.

```mermaid
flowchart TD
    Limit["A measured limit appears"] --> Type{"Which resource or guarantee is binding?"}
    Type -->|"Read work"| Reads["Tune queries, cache, add replicas, or build a read model"]
    Type -->|"Independent write or storage capacity"| Shard["Scale up or partition data and traffic"]
    Type -->|"Transactions across distributed data"| Tx["Choose a suitable distributed transaction system"]
```

Replication provides resilience and potentially read scaling. It does not create independent write ownership for one conventional primary. Sharding provides independent ownership, but not unlimited capacity for one hot key.

### Choose consistency from the cost of a wrong answer

Money, stock reservation, booking, and authorization often need strict invariants. A feed, approximate count, telemetry view, search index, or cache may tolerate delayed updates.

"ACID" and "strong consistency" are different dimensions. Specify the transaction isolation and invariant enforcement as well as the freshness of replicated reads. Tunable quorum systems can choose different acknowledgement requirements per operation.

For the storage engine, B-tree/page-oriented designs often suit latency-sensitive OLTP reads. LSM designs often suit write-heavy or ingest-heavy work. The actual amplification, compression, and tail latency need measurement.

### Use the scaling ladder as a set of justified steps

A common order of increasingly involved changes is:

1. Add useful indexes and tune queries.
2. Add caching, such as Redis or a CDN, where safe reuse exists.
3. Add read replicas and route queries according to freshness.
4. Build denormalized, materialized-view, or CQRS read models; maintain them with CDC where appropriate.
5. Vertically scale the primary.
6. Functionally partition by service or domain when ownership boundaries justify it.
7. Horizontally shard, choosing a key that fits traffic and query locality.
8. Consider distributed SQL if the required transactions must operate at that distributed scale.

This is a decision aid, not a mandatory sequence. A larger primary can be simpler than adding caches and several read models. A storage limit may force partitioning before a read bottleneck appears. Explain which limit the next step removes.

Apply the ladder to one shop query at a time. If Ana's order list scans every order, try its index first. If many users repeatedly load the same public product, evaluate caching. If independent order writes exceed the measured primary capacity, evaluate sharding. Buying more read replicas does not directly fix that last problem.

### A worked estimate: 100 M users posting twice a day

This example is separate from the 200M-DAU timeline. Here, assume 100 M users, two posts per user per day, and 100 reads per write. The running timeline uses a different 10:1 read/write assumption.

```text
Writes per day = 100 M users × 2 posts = 200 M posts
Average writes/s = 200 M / 86,400 ≈ 2,300
Assumed peak writes/s ≈ 10,000

Average reads/s = 2,300 × 100 ≈ 230,000

Raw annual post data = 200 M × 1 KB × 365 ≈ 73 TB
```

The peak is an additional workload assumption, roughly four times the rounded average. The annual storage estimate uses decimal units and excludes indexes, metadata, replication, and retained versions.

Suppose a benchmark suggests one primary can handle around 10k simple writes per second. The rate alone is near that estimate, leaving little margin. It does not prove the real schema fits. The 73 TB annual payload already exceeds the comfortable few-TB-per-node planning range, so retention, archival, or sharding needs attention regardless.

Route repeatable reads through a cache where safe. Use replicas for suitable database queries. A denormalized feed table can avoid repeated feed assembly. An LSM store such as Cassandra is one possible home for a write-heavy, query-shaped feed model.

Sharding by user ID may keep one user's records local, but follower-feed reads and celebrity fan-out need separate analysis. Model fan-out writes and extra read models in capacity estimates; 200 M source posts is not necessarily the total number of stored rows or writes.

The reasoning is estimate, identify the binding limit, then choose the store and topology. Naming a product before doing that work leaves the main design question unanswered.

---

## The RUM conjecture and amplification in depth

A Cassandra team changes from size-tiered to leveled compaction. Reads search fewer files, but compaction writes more bytes. The hardware did not become slower. The engine moved work from one part of the system to another.

The **RUM conjecture**, associated with Athanassoulis et al. in 2016, describes a design tension among Read overhead, Update overhead, and Memory or storage overhead. Access methods trade among those costs rather than minimizing all three independently.

Treat this as a design lens. It does not mean a poorly tuned baseline cannot improve on every metric. Workload, hardware, compression, and implementation matter.

### Define the ratios before comparing engines

| Amplification | Calculation | Why it occurs |
|---|---|---|
| Read | Bytes actually read from storage / bytes logically needed | Extra pages, files, and versions are consulted. |
| Write | Bytes written to storage / bytes logically changed | Logging, page writes, compaction, and index maintenance add work. |
| Space | Bytes retained on disk / live logical data bytes | Extra versions, indexes, free space, and maintenance workspace occupy storage. |

State the measurement boundary. Including replicas, indexes, or WAL in one estimate but excluding them in another produces a misleading comparison.

Here are independent toy measurements for the shop:

| Measure | Useful work | Actual work | Amplification |
|---|---|---|---|
| Read | A query needs 2 KB of order data | Storage supplies 20 KB of pages | `20 / 2 = 10×` |
| Write | The application changes 200 bytes | Logging and rewrites total 4,000 bytes | `4,000 / 200 = 20×` |
| Space | Live records occupy 10 GB | The measured files occupy 15 GB | `15 / 10 = 1.5×` |

These are illustrations, not engine benchmark results. A high write-amplification number says how many bytes moved. It does not say whether those writes were random or sequential.

For LSM reads, Bloom filters reduce unnecessary file probes. For B-tree reads, cached internal pages can reduce physical I/O. Logical search steps and measured storage bytes are related but different metrics.

LSM files retain superseded versions and tombstones until safe compaction. Page-oriented engines retain versions and have free space or fragmentation. A rough steady-state B-tree occupancy estimate sometimes leaves about one third of page capacity unused. That is slack within pages, not a rule that one third of pages are entirely empty. Fill factor, insertion order, and splits change the result.

### Compaction strategy is a RUM dial

Compaction determines which files merge, how often data is rewritten, and how much extra space is temporarily required.

**Size-tiered compaction**, STCS, merges similarly sized SSTables. It generally reduces repeated rewriting compared with aggressive leveling. More overlapping files can remain, increasing read work and retained space.

**Leveled compaction**, LCS, arranges levels so files in L1 and deeper do not overlap in key range within a level. A point lookup therefore has at most one candidate SSTable per such level. L0 can still have overlapping files. Levels are often configured around a 10× size ratio, but that ratio is a tuning choice.

**Time-window compaction**, TWCS, groups files by time windows. For appropriately time-organized, expiring data, a whole fully expired SSTable can be removed rather than repeatedly rewriting its individual records. Out-of-order data and mixed lifetimes can complicate that benefit.

Use the shop's product-view events to compare them. STCS merges similarly sized event files and may leave more files to inspect. LCS spends more merge work to reduce overlap. TWCS can group Monday's events. When an entire file has expired and safety conditions allow, the engine can drop that file together. The policy changes where the work lands.

```mermaid
flowchart TD
    LSM["Same LSM engine, different compaction policy"] --> STCS["STCS: fewer rewrites, more overlapping files"]
    LSM --> LCS["LCS: more rewriting, fewer candidates per level"]
    LSM --> TWCS["TWCS: exploit time windows and whole-file expiry"]
```

| Strategy | Typical write tendency | Typical read tendency | Space considerations | Suitable workload |
|---|---|---|---|---|
| Leveled, LCS | More rewriting; illustrative estimates can be 10–30× | Fewer candidates per level after L0 | Often lower retained overhead; roughly 10% extra, or 1.1× space, is an illustrative target rather than a universal bound | Read-heavy or space-sensitive |
| Size-tiered, STCS | Fewer merges for some ingest patterns | More overlapping files | A major compaction may need around 2× the affected data's space while old and new files coexist; actual requirements vary | Write-heavy ingest |
| Time-window, TWCS | Efficient when timestamps and TTLs align | Useful for time-oriented access | Expired windows can be reclaimed efficiently | Time-series data with TTL |

### Work through the page-size estimate carefully

For an isolated update that causes a whole page write:

```text
Approximate page-write amplification = page_size / changed_row_size

16 KB page / 200-byte change ≈ 80×
16 KB page / 4 KB change = 4×
```

These rough figures exclude WAL, page splits, indexes, compression, and batching. They show why a small logical update can cause much larger physical work. They do not mean every 200-byte update independently writes a full page immediately.

If several updates share a dirty page before it is flushed, the cost is amortized. Conversely, full-page logging or extra indexes can add work. A leveled LSM estimate of 10–30× is not directly comparable until both estimates use the same workload and accounting boundary.

An LSM often helps write-heavy workloads because it batches work and favors sequential I/O, not because it must always write fewer total bytes. Sorted immutable files also compress well, and compaction policy gives more tuning choices.

> [!WARNING]
> "LSM always has lower write amplification" confuses random-write cost with total bytes written. Measure both. Leveled compaction can write more total data than a page-oriented engine on some workloads.

---

## MVCC internals and serializable snapshot isolation

A report runs for 10 minutes while other users update the same tables. The report needs a coherent view, but blocking every writer for 10 minutes would be expensive.

MVCC retains older versions so readers can see the versions allowed by their snapshot. Writers can create newer versions at the same time. The engine must later reclaim versions that no active reader can still need.

### Where the old versions live

PostgreSQL keeps row versions in its heap. A version's `xmin` identifies its creating transaction. Its `xmax` participates in tracking deletion or replacement, and can also hold locking-related information. Visibility checks use transaction status and snapshot rules as well as these identifiers.

```mermaid
flowchart TD
    V1["Older row version V1"] --> Old["Earlier snapshot may still need V1"]
    V1 --> V2["Update creates a newer row version V2"]
    V2 --> New["Later eligible snapshot sees V2"]
    Old --> Cleanup["Reclaim V1 only after no relevant snapshot needs it"]
```

`VACUUM` reclaims or makes reusable space from dead versions when it is safe. Autovacuum automates this work. Old snapshots can delay cleanup, contributing to table and index bloat. Tuning cleanup and controlling long transactions are important operational tasks.

InnoDB keeps prior versions through undo records in rollback segments and reconstructs versions using a read view. Long-running read transactions can hold back purge and increase undo history. `History list length` is a useful signal of accumulated history to investigate.

MVCC does not make history free. Retained versions cost storage, cache capacity, and cleanup work.

For Ana's rename, the stored history might look conceptually like this:

| Version | Name | Created by | Replaced by |
|---|---|---|---|
| V1 | Ana | Transaction 100 | Transaction 110 |
| V2 | Anya | Transaction 110 | Nobody yet |

Assume transaction 100 committed before a report began. Transaction 110 commits later. The report's old snapshot can still need V1. A newer snapshot can see V2. Cleanup must not remove V1 while the old report may read it. PostgreSQL keeps that history in heap versions; InnoDB reconstructs it through undo records.

### The anomaly ladder: what each level prevents

First name the anomalies:

- A dirty read sees an uncommitted change that might later roll back.
- A non-repeatable read sees the same row change between reads.
- A phantom appears when repeating a predicate query returns a changed matching set.
- A lost update occurs when a read-modify-write sequence overwrites another change. For example, two clients read 100, calculate 110 and 120, and blindly store them. The intended total 130 is lost.
- Write skew occurs when transactions update different rows but jointly violate a rule over the rows they read.

| Level or implementation | Dirty read | Non-repeatable read | Phantom in repeated snapshot reads | Lost update | Write skew |
|---|---|---|---|---|---|
| Read Uncommitted, where truly implemented | Allowed | Allowed | Allowed | Possible | Possible |
| Read Committed | Prevented | Allowed | Allowed | Possible with unsafe read-modify-write | Possible |
| SQL Repeatable Read in general | Prevented | Prevented | Engine-dependent; the standard permits phantoms | Engine/operation-dependent | May remain |
| Snapshot isolation, including PostgreSQL Repeatable Read | Prevented | Prevented | Prevented within the transaction's snapshot | Conflicting updates to the same row are rejected under the engine's snapshot-conflict rules | Possible |
| Serializable | Prevented | Prevented | Prevented as a serialization anomaly | Prevented for correctly scoped transactions | Prevented |

PostgreSQL treats Read Uncommitted as Read Committed. Names alone therefore do not determine behavior. Atomic SQL updates and explicit locks can also protect specific operations at weaker levels; not every `UPDATE` at Read Committed loses changes.

Map the anomalies to shop operations:

| Anomaly | Concrete sequence |
|---|---|
| Dirty read | T1 temporarily writes balance ₹70. T2 reads it. T1 rolls back to ₹100. T2 observed a value that never committed. |
| Non-repeatable read | A report reads ₹100. Checkout commits ₹70. The report's next statement reads ₹70. |
| Phantom | A report counts five paid orders. Another transaction adds a matching paid order. The repeated query counts six. |
| Lost update | Two refund transactions read ₹100. They calculate ₹110 and ₹120. Blindly storing both leaves ₹120 rather than ₹130. |
| Write skew | Two approvers each see the other online. Each turns itself offline. A rule requiring one available approver is broken. |

Each sequence is a separate scenario. Its result depends on isolation and the exact statements used. An atomic `balance = balance + amount` is different from storing a value calculated from an earlier read.

Snapshot isolation's same-row conflict rule is often called first-committer-wins. PostgreSQL rejects an update when the targeted row has been changed by another committed transaction since the updater's snapshot. This protects that case, but does not catch two transactions updating different rows.

### Trace write skew with two doctors

The rule is "at least one doctor must remain on call." Alice and Bob are both on call. Each transaction checks that someone else is available before taking its own doctor off call.

This is the same pattern as the shop's approver rule. The classic doctors example makes the two different rows easy to see. Both transactions read both people. Each changes only its own person.

```mermaid
sequenceDiagram
    participant A as Alice's transaction
    participant D as Database snapshots
    participant B as Bob's transaction
    A->>D: Read Alice on call and Bob on call
    B->>D: Read Alice on call and Bob on call
    A->>D: Set Alice off call
    B->>D: Set Bob off call
    Note over A,B: Different rows were written
    Note over D: Both commits would leave nobody on call
```

Snapshot isolation can allow both transactions to commit. They did not write the same row, so a same-row write-conflict check does not detect the broken rule.

A serial execution could not produce this result from the same checks: the second transaction would see the first doctor already off call and refuse. That is why a stable snapshot is weaker than serializable execution.

### SSI: detect dangerous dependency patterns

PostgreSQL has implemented `SERIALIZABLE` using **Serializable Snapshot Isolation**, SSI, since 9.1, based on work including Cahill's research.

SSI lets transactions run using snapshots while tracking read/write dependencies. An **rw-antidependency** occurs when transaction A reads a version or absence that a concurrent transaction B changes. A must precede B in a serial explanation of that observation.

In the doctors example, Alice's transaction reads Bob's row before Bob changes it. Bob's transaction reads Alice's row before Alice changes it. Those dependencies form a cycle: each would need to precede the other.

```mermaid
flowchart LR
    A["Alice transaction"] -->|"Read Bob before Bob changed it"| B["Bob transaction"]
    B -->|"Read Alice before Alice changed it"| A
```

SSI watches for dangerous structures involving consecutive rw-antidependencies, including a middle transaction called a pivot. Overlap and commit-order conditions also matter. It can conservatively abort a transaction before allowing a nonserializable outcome.

PostgreSQL uses nonblocking predicate-read tracking, exposed as `SIReadLock`, rather than making every read block writers. "Nonblocking" does not mean no locks or bookkeeping exist. Ordinary writes still use their normal locking mechanisms.

Serialization failures use SQLSTATE `40001`. The application must retry the entire transaction with a new snapshot, including the decision-making reads. Retrying only its final write may repeat the wrong decision.

On retry, Alice's transaction may now see Bob already off call. It must make the decision again and stay on call. Reusing the old answer, "Bob is available," would defeat the retry. The new snapshot is part of the fix.

The detection is conservative, so contention can cause aborts even where a particular execution might have been safe. Retries are part of the transaction contract.

### Contrast SSI with lock-based serializability

Two-phase locking, 2PL, acquires locks before releasing them according to its protocol. Strict or rigorous variants retain the relevant write locks, or both read and write locks, until completion. Range or predicate protection is needed where matching rows could be inserted.

This can prevent anomalies by blocking conflicting work. SSI instead permits more overlap and aborts selected transactions. The trade-off is waiting and deadlocks versus dependency tracking and retryable aborts, with engine-specific details.

A gap-lock example uses orders with IDs 9001 and 9010. A suitable locking range query protects the interval between them. An insert of 9005 may have to wait. A snapshot-only read can keep seeing its original result without blocking that insert. Stable observations and blocked inserts are different mechanisms.

> [!WARNING]
> PostgreSQL and MySQL/InnoDB do not give `REPEATABLE READ` identical semantics. PostgreSQL uses snapshot isolation and can abort a conflicting same-row updater. InnoDB combines consistent nonlocking reads with locking reads and updates that have different visibility rules. Range-locking operations can use gap locks and next-key locks; ordinary snapshot reads do not acquire those blocking range locks. InnoDB may wait or deadlock on conflicts rather than enforce PostgreSQL's snapshot-update rule. Name the engine and operation.

A gap lock protects an index interval between records. A next-key lock combines a record lock with protection of the preceding gap. These mechanisms can prevent inserts into a locked range and thereby block relevant phantoms. They are not a substitute for understanding the entire transaction's invariant.

---

## Online resharding and live data migration

Your data is sharded by `user_id`. A new workload needs placement by `org_id`. The service must keep accepting requests while rows move.

**Online resharding** changes placement on a live dataset. Moving the old rows is only part of the job. New writes must reach the destination, verification must compare compatible states, and ownership must change without losing an in-flight operation.

### Follow copy, verify, read movement, and write movement

```mermaid
flowchart TD
    Copy["Copy: snapshot and stream ongoing changes"] --> Verify["Verify: compare equivalent source and target states"]
    Verify --> Reads["Move reads: canary eligible traffic"]
    Reads --> Writes["Move writes: fence old ownership and complete catch-up"]
    Writes --> Retire["Retire the old layout after validation and the rollback window"]
```

During **copy**, establish a snapshot/change-stream boundary, then backfill history and apply ongoing changes. A CDC stream can provide replay after failure. Dual writing is another approach, but it recreates the partial-failure problem unless failed writes are durably retried or reconciled.

Backfill and live updates must not overwrite each other out of order. An older copied row must not replace a newer streamed version. Version checks or a correctly designed snapshot-and-log protocol prevent that race.

For example, move tenant 7's orders from the user-based layout to the tenant-based layout:

```text
Backfill reads order 9001 at version 1: created.
Live traffic changes it to version 2: paid.
CDC delivers version 2 to the new layout.
The slow backfill then delivers version 1.
```

The destination must keep version 2. "The copy arrived last" does not mean "the copy is newest."

During **verify**, compare counts, checksums, and shadow or dark reads. Shadow reads run against the new layout without making its result authoritative to the user. Compare a common checkpoint or account for expected lag; two live counts taken at different times need not match.

A shadow read might ask both layouts for Ana's order `9001`. Both should return the same state at the checkpoint being compared. A matching total row count alone is insufficient: the new layout could have one missing order and one duplicate.

During **move reads**, canary a fraction of traffic behind a flag. Reads from the new layout are safe only under the promised freshness and consistency rules while writes still enter the old layout.

During **move writes**, transfer authority. Drain or redirect old in-flight writes, establish the final log position, apply it at the destination, and ensure old owners cannot keep acknowledging independent changes.

This is a conceptual sequence. Some migrations move writes before general reads or use a different staging order. The invariants at each step matter more than one universal list of phases.

### Three ways to make the move cheaper

**Logical shards** separate routing units from physical machines. Create many logical units, such as 1024, and assign several to each node. Growth moves selected units rather than changing every key's modulo divisor.

Vitess with VReplication, MongoDB chunks, and Citus shard rebalancing provide relevant mechanisms. Kafka also assigns logical partitions to brokers. Reassigning an existing Kafka partition is analogous to moving a unit; increasing the partition count can change producer key routing and does not automatically repartition old records.

**Consistent hashing** limits the fraction of ownership that changes, roughly `1/N` or `K/N` of K keys for an N-node planning approximation. Exact fractions depend on adding versus removing a node and placement balance. Replication adds placement and transfer details rather than removing the cost of moving data.

**Directory remapping** changes an ownership map after copying a range or logical unit. The router must see an ownership epoch or another rule that prevents stale routing from reviving the old owner.

### Where it breaks: the write cutover

Suppose CDC lag reaches zero. Immediately afterward, a writer sends another update to the old shard. If you flip the router and discard the old stream, that write can disappear.

"Lag is zero" is an observation, not an ownership-transfer protocol.

```mermaid
sequenceDiagram
    participant R as Router or migration controller
    participant O as Old owner
    participant N as New owner
    R->>O: Fence new writes for the affected range
    O-->>R: Drain accepted writes and report final position P
    R->>N: Apply all changes through P
    N-->>R: Caught up and verified
    R->>N: Activate the new ownership epoch
    Note over O: Reject or forward requests using the old epoch
```

A brief write freeze can close this window for the affected range. More elaborate protocols use forwarding, fencing, log barriers, or transactionally coordinated ownership. CDC still performs catch-up, but needs one of these mechanisms to make the boundary safe.

Use idempotent writes and monotonic versions so retries cannot double-apply effects or overwrite newer state with an older update. An increment is not inherently idempotent; it may need an operation ID or deduplication record.

For the ownership handoff, imagine the old owner uses epoch 7. It fences new writes and drains accepted work through checkpoint 540. The new owner applies through 540, then activates epoch 8. A late epoch-7 request must be rejected or forwarded under the handoff protocol. Otherwise that request can create a new untracked write behind the migration.

Keep a rollback plan while verifying the new owner. Once only the new layout receives writes, reverting to an old layout requires reverse synchronization or another safe handoff. These details explain why a scalable initial shard key is valuable: changing it is an operating project, not just a configuration edit.

---

## Hot shards and hot keys: detection and mitigation

One flash-sale counter receives 24,000 increments per second. The table has millions of distinct keys, but all those increments target one value.

Hashing can distribute different values. It does not divide this one logical row. Its owner can be overloaded while the rest of the cluster is mostly idle.

A **hot shard** receives disproportionate work. A hot key can cause it, but so can a bad range boundary or many busy keys placed together. Determine which case you have before choosing the fix.

### Finding the key before fixing it

Look at throughput, latency, queues, and throttling per partition or node. Cluster aggregates can hide skew. A global p99 can miss a badly affected population representing less than 1% of requests; percentiles are not averages of the partition percentiles.

In DynamoDB, throttling such as `ProvisionedThroughputExceeded` or related exceptions needs correlation with key and capacity information. CloudWatch Contributor Insights can identify heavily accessed or throttled keys.

Counting every key exactly costs one counter per distinct key. **Heavy-hitter sampling** uses compact summaries, such as a count-min sketch or a top-K streaming algorithm, to find frequent keys.

A count-min sketch updates counters using several hash functions. With the normal nonnegative-count construction, collisions can overestimate a key's count; they do not underestimate it. A top-K algorithm retains a bounded summary of the most frequent candidates rather than exact counts for every key.

For example, `MUG` receives 950 requests while `BOOK` receives 50. A sketch might estimate 960 for `MUG` because counters collide. That is enough to investigate the hot product. A top-K summary can retain `MUG` without maintaining exact counters for every catalog item.

DynamoDB can redistribute capacity and split partitions for heat. Its 2022 paper describes splitting for consumption. These mechanisms help only within the product's physical and logical limits.

### Spreading the writes of one row

DynamoDB documents a partition maximum of 3,000 read units and 1,000 write units per second. These are capacity units, not unconditional operation counts. A write of an item up to 1 KB normally consumes one write unit; larger items and transactional operations change the accounting.

For an item up to 4 KB, one read unit per second covers one strongly consistent read per second or two eventually consistent reads per second. Transactional reads have different accounting. State the item size and operation type before converting units into requests per second.

For this estimate, assume each counter increment is a nontransactional update consuming one write unit. At 24,000 increments per second, you need at least 24 partitions' worth of that maximum write capacity. This lower bound provides no headroom.

Adaptive capacity can isolate a hot item, but the documentation still gives the single-partition ceiling. One item does not become 24 independently writable items just because the table has more partitions.

**Write sharding** creates several physical counters for one logical total. The notation `key#0..key#N` means suffixes from zero through N, inclusive. For 32 counters, use distinct partition-key suffixes such as `sale#0` through `sale#31`:

```mermaid
flowchart TD
    Updates["24,000 increments/s"] --> Route["Choose one of 32 counter keys"]
    Route --> A["sale#0: about 750 increments/s"]
    Route --> B["sale#1: about 750 increments/s"]
    Route --> Rest["Other suffixes: similar expected load"]
    A --> Sum["Read all 32 partial counters and sum"]
    B --> Sum
    Rest --> Sum
```

`24,000 / 32 = 750` increments per second per suffix is below the assumed 1,000-unit limit. The keys must actually distribute across enough physical capacity. Different suffix names can initially share a physical partition, and random assignment has variance. Monitor the real placement behavior and throttling rather than treating 32 names as proof of 32 independent partitions.

A random suffix spreads increments. A calculated suffix, perhaps derived from an order ID, can let the application route a known item to its bucket directly. Reading the entire logical set still needs all relevant buckets.

The price is read fan-out and a more complicated snapshot of the total. A sharded approximate counter is not automatically a safe way to enforce "sell no more than this exact remaining stock." That invariant needs a suitable reservation, quota, or transaction design.

Use the split counter for something like mug-view totals when its contract permits it. Do not silently replace the last-mug stock reservation with that total. Summing 32 changing values is not automatically one atomic inventory decision.

### Isolation and aggregation solve different problems

Moving hot data to a dedicated partition or node protects its neighbors. It does not increase that owner's individual ceiling.

If only the accumulated count matters, applications can aggregate increments before sending them downstream. With 63 servers flushing one accumulated delta per second, the database sees about 63 updates per second instead of 24,000.

```mermaid
flowchart TD
    Events["Many increments"] --> Buffers["63 application servers accumulate deltas"]
    Buffers --> Flush["About 63 delta updates/s at one flush per server per second"]
    Flush --> Counter["Stored counter"]
```

An in-memory delta disappears if its server fails before flushing. A retried delta can also be applied twice. A durable log and deduplicated operations can address those requirements, at added cost. This is the same durability issue as write-back caching.

### Serving the reads of one key

A read-hot key has different options. A cache can reuse the answer without changing the database. The previous chapter's [L1-cache estimate](/study/system-design/caching-and-cdn#hot-keys-and-sharding) reduced 24,000 shared-cache reads per second to about 63 with one local refresh per application server per second.

Use [single-flight and TTL jitter](/study/system-design/caching-and-cdn#cache-stampede-thundering-herd-and-mitigations) for their respective scopes: single-flight controls duplicate refills for one key, while jitter spreads expiry across keys or independent copies. SWR can serve an allowed old value during refresh. Read replicas can add capacity when their lag is acceptable.

A cache's read copies do not remove every write to an authoritative counter. Always distinguish read-hot from write-hot.

### The celebrity problem in feeds

Fan-out-on-write copies a post into followers' feed entries. With 100 M followers, one celebrity post can create 100 M feed writes. This is a fan-out problem even if each individual feed key is well distributed.

**Hybrid fan-out** uses push for ordinary accounts and pull for celebrity accounts. Normal posts are pre-inserted into follower feeds. Celebrity posts are stored separately and merged during feed reads.

```mermaid
flowchart TD
    Post["New post"] --> Popular{"Extreme follower fan-out?"}
    Popular -->|"No"| Push["Push entries into follower feeds"]
    Popular -->|"Yes"| Store["Store once for read-time retrieval"]
    Push --> Read["Feed read merges the relevant sources"]
    Store --> Read
```

The system trades some read-time assembly for a much smaller celebrity write burst. The threshold depends on measured fan-out cost and reader behavior.

---

## Replication log formats: statement, row, and WAL shipping

A primary executes `UPDATE accounts SET touched = SYSDATE()`. If a replica simply reruns that SQL later, a time-sensitive expression can produce a different result.

Replication formats differ in what they send: the instruction, the resulting row change, or storage-level recovery information.

### Compare the four formats

| Format | What travels | Useful property | Main issue to understand |
|---|---|---|---|
| Statement-based, SBR | SQL text and supporting execution context | A broad update can be compact in the log | Replay must reproduce the original effects, including nondeterminism and ordering. |
| Row-based, RBR | Relevant before/after row images or row-change information | Replica applies actual row changes rather than reevaluating expressions | A statement affecting millions of rows can generate millions of row events. |
| Logical decoding | Logical changes decoded from the source log | Selective integration, CDC, and cross-version replication where supported | Schema, DDL, identity, and large-object handling need attention. |
| Physical replication / WAL shipping | Recovery records describing physical storage changes, sometimes including page images | Efficient replication of a compatible physical database layout | Tight version/layout coupling and no ordinary per-table filtering |

```mermaid
flowchart TD
    Change["One database change"] --> Statement["Statement: replay the instruction"]
    Change --> Row["Row or logical: apply the resulting record changes"]
    Change --> Physical["Physical: replay storage recovery records"]
```

### Nondeterminism is a context problem

`SYSDATE()`, `RAND()`, `UUID()`, triggers, nondeterministic user-defined functions, and `AUTO_INCREMENT` interactions can require special treatment under statement replication. The safe behavior depends on the statement and what execution context the engine logs. Not every use of a function automatically corrupts a replica.

MySQL logs the statement timestamp so `NOW()` can reproduce the primary's statement time. `SYSDATE()` normally has different semantics, with configuration options that can alter them. Evaluate the documented replication behavior rather than assuming all clock functions are interchangeable.

MySQL 8.0 defaults `binlog_format` to `ROW`. `MIXED` uses statements where the engine considers them safe and switches to row format for unsafe cases, such as relevant `UUID()` usage. Row logging avoids reevaluating the source expression but still requires correct schema and replication configuration.

### PostgreSQL: physical HA versus logical integration

Physical streaming replication reconstructs the database using WAL and a compatible physical layout. It normally requires the same PostgreSQL major version and compatible deployment details. It reproduces the database's physical state, not a chosen application subset. "Physical copy" does not mean every filesystem byte must be identical at every moment.

Logical replication and decoding expose row-level changes. They can select tables and support cross-version migration subject to compatibility rules. PostgreSQL logical decoding requires `wal_level` to be `logical`. DDL and large objects have limitations or require separate handling.

To feed Elasticsearch from PostgreSQL, use logical decoding or another suitable logical change interface. A physical standby is a recoverable database copy, not an application event feed.

Choose the format according to the goal: tightly coupled high availability, flexible integration, migration, or auditing. The most compact stream is not useful if its replay semantics are wrong.

For Ana's rename, compare what the receiver learns:

| Format | Conceptual contents for this change |
|---|---|
| Statement | Run `UPDATE users SET current_name = 'Anya' WHERE user_id = 42`. |
| Row | User `42` changed from Ana to Anya, with row images according to the logging policy. |
| Logical decoding | A decoded update identifies the user and changed fields for a subscriber. |
| Physical | Apply recovery records for the affected physical data and index pages. |

These are explanations of contents, not literal wire formats. A search indexer can consume the user-level change. It cannot treat physical recovery records as a ready-made `UserRenamed` business event.

---

## Multi-leader and leaderless conflict resolution in depth

Region A changes a user's name to Ana. Region B, unable to see that change, sets the same name to Anya. When communication returns, there are two valid local histories.

The [earlier partition example](/study/system-design/scalability-and-load-balancing#repairing-concurrent-writes-after-a-partition) introduced this situation. The database needs a declared rule for detecting, choosing, or merging the versions.

No universal ordering of conflict strategies runs from "weakest" to "strongest." One strategy may converge automatically while still discarding information. Another may retain every version but require human resolution.

### Four ways to settle a conflict

**Last-write-wins**, LWW, chooses the value with the greatest timestamp under its ordering rule. Cassandra uses timestamp-based reconciliation for ordinary values. This makes a winner easy to compute, but concurrent updates can disappear.

Clock skew matters. A machine with a clock ahead of the others can make its write appear newer even when it was not the last real-world edit. Tie-breaking and timestamp source also matter. Use LWW only where discarding such an update is acceptable.

For example, the Ana edit receives timestamp 12:05. A later real-world Anya edit receives 12:02 from a lagging clock. LWW keeps Ana. Both replicas may converge perfectly on a value the user did not intend to keep.

**Version vectors**, related to vector clocks, attach counters that represent causal progress across participants. They help distinguish "B was based on A" from "A and B happened independently."

```text
Version from A: [A:1, B:0]
Version from B: [A:0, B:1]

Neither vector includes the other's progress.
These versions are concurrent.
```

When one vector includes all another's progress and adds more, it can represent a causal successor. Concurrent versions may be retained as siblings for an application or user to merge, as in Dynamo and Riak designs. Detection preserves information; it does not decide what Ana plus Anya should mean.

**CRDTs**, conflict-free replicated data types, define state or operations whose merge behavior supports convergence despite concurrent updates. They work when the intended data semantics fit the chosen type.

For a state-based grow-only counter, each replica increments its own component. Merge takes the maximum observed value for each component. The displayed total is the sum:

```mermaid
flowchart TD
    A["A increments locally: A=1, B=0"] --> Merge["Merge each component using maximum"]
    B["B increments locally: A=0, B=1"] --> Merge
    Merge --> State["Merged state: A=1, B=1"]
    State --> Total["Displayed total is 2"]
```

The state merge is commutative, associative, and idempotent. Order does not matter, grouping does not matter, and merging the same state twice does not double-count it.

Notice what is idempotent: merging the state. Running "increment by one" twice is still two increments. Operation-based CRDTs have their own delivery requirements, such as ordering or deduplication. Do not assume every duplicated update is harmless just because the data type is called a CRDT.

Common examples include G-Counter for growth-only counts, PN-Counter for positive and negative changes, OR-Set for sets with tracked additions/removals, and LWW-Register for choosing a single value. A LWW-Register converges but still has the information-loss policy of last-write-wins. Sequence CRDTs such as RGA and Logoot support collaborative text.

Automerge, Yjs, and Redis CRDT/Active-Active systems use CRDT ideas. Their protocols and supported data types differ. **Strong eventual consistency** means replicas that have received the same relevant updates converge under the type's rules; it is not linearizability or a guarantee of immediate agreement during a partition.

The data type chooses the meaning of a merge:

| Type | Shop example |
|---|---|
| G-Counter | Two regions each add one mug view. Merging their component maxima preserves a total of two. |
| PN-Counter | An adjustment count records +5 and -2 through positive and negative components. Its result is +3. It does not automatically enforce a stock limit. |
| OR-Set | One device removes the mug addition it has seen. Another adds a new uniquely tagged mug entry concurrently. The unseen new addition can survive the merge. |
| LWW-Register | Competing delivery labels choose one timestamp-ordered value. Convergence does not preserve both intentions. |
| Sequence CRDT | One edit adds `red ` before `mug`; another adds `!` after it. A suitable sequence merge preserves `red mug!`. |

Choose the semantics first. A counter cannot decide which delivery label Ana intended. A last-write-wins value cannot preserve two independent increments by itself.

**Application or user merge** retains alternatives and asks domain logic or a person to resolve them. Two edits to a contract clause may require this approach. A git-style conflict display can show both, while a timestamp alone cannot decide the intended wording.

### Avoiding the conflict entirely

Assign each record a home leader or home region and route its writes there. Several regions can still lead different records. This is multi-leader at the system level while keeping one normal write authority per record.

```mermaid
flowchart LR
    A["Writes from region A"] --> Home["Record's current home leader"]
    B["Writes from region B"] --> Home
    Home --> Copies["Replicate the ordered result"]
```

Sticky routing helps only while authority is enforced. A failover needs fencing or another ownership protocol so the old and new home cannot independently accept conflicting writes. A partitioned former leader must not remain authoritative merely because some clients still route to it.

Prefer one authority when the product does not need concurrent edits to the same object. Use version-aware merging, CRDTs, or user resolution where offline and concurrent editing are inherent. Convergence is useful only when the merged result matches the business meaning.

---

## Secondary indexes on partitioned data: local versus global

Orders are sharded by `user_id`. Support staff ask for all refunded orders, regardless of user. No one base-table shard necessarily contains the answer.

A secondary index can be placed with each shard's own records or distributed independently by the indexed term. This changes where read fan-out and write coordination happen.

### Local: update beside the base record

A **local secondary index**, also called document-partitioned in this comparison, indexes only the base records owned by its shard. Updating a row and its index entry can be a local transaction.

```mermaid
flowchart TD
    Query["Find refunded orders without user_id"] --> A["Shard A and local status index"]
    Query --> B["Shard B and local status index"]
    Query --> C["Shard C and local status index"]
    A --> Merge["Merge matching orders"]
    B --> Merge
    C --> Merge
```

If the query already knows `user_id`, routing can target the right shard before using its local index. Without that information, the system may need scatter-gather or a separate lookup mechanism.

Cassandra secondary-index designs and Elasticsearch's per-shard inverted indexes illustrate local indexing. Elasticsearch often uses a query-then-fetch flow across shards. Exact behavior depends on index type, routing, and version.

DynamoDB LSIs retain the base table's partition key and provide an alternate sort key. Querying an LSI still requires a partition-key value. It is not an automatic global query for refunded orders across every user. Application fan-out or another design would be needed for that use.

Suppose order `9001` for Ana and order `9002` for Bob are now refunded. Their users live on different shards. A local `status` index on Ana's shard finds `9001`. Bob's shard finds `9002`. Support must combine both results for the all-users question. A user-scoped question can stay local.

### Global: route by the indexed value

A **global secondary index**, also called term-partitioned here, has its own placement based on indexed attributes. A lookup on `status` can go to the relevant index keyspace rather than probing every base shard.

```mermaid
flowchart TD
    Order["Order on a user-owned base shard"] --> Index["Global index entry keyed by status"]
    Search["Query status = refunded"] --> Index
    Index --> Results["Matching references or projected fields"]
    Results --> Base["Fetch base rows if the projection is insufficient"]
```

The write may now cross partitions. Changing an order's status can remove an old index entry and add a new one elsewhere. An asynchronous pipeline leaves a window where the base table and index disagree.

DynamoDB GSIs are eventually consistent. Other systems, including some distributed SQL databases, can maintain globally distributed indexes transactionally. That provides stronger guarantees at a coordination cost. "Global" describes placement; it does not inherently require eventual consistency.

A global lookup need not mean one physical machine or one page of results. A popular term, such as a common status, can span pages or physical units and create its own hotspot. Index-key cardinality and traffic distribution still matter.

A global index could map `refunded` to references for both `9001` and `9002`. After `9001` changes status, an asynchronous index may briefly omit it. Support's list can lag. A money-changing action must use the authoritative state required by that action rather than assuming the list proves current status.

### Choose where to spend the work

| Property | Local index | Global index |
|---|---|---|
| Placement | With each subset of base records | Independently by the indexed key |
| Write work | Often local to the base shard | May cross partitions or require asynchronous propagation |
| Query with base shard key | Target one shard, then use its index | Can work, but may add an unnecessary indirection |
| Query without base shard key | Often scatter-gather or application fan-out | Route to the relevant index keyspace |
| Consistency | Can be atomic with the local row | Eventual or transactional, depending on the product |
| Examples | Cassandra 2i, DynamoDB LSI, per-shard search indexes | DynamoDB GSI and distributed global indexes |

Use local indexes when important queries already identify the base partition. Use a global index or CDC-fed lookup table when independent attributes must support scalable lookup. Global uniqueness also needs an enforcement protocol; a lagging derived index cannot alone guarantee it.

---

## When NewSQL is the right call, and when it is not

A single-region workload fits one PostgreSQL primary. Moving it to a three-region distributed SQL cluster may add coordination latency without removing a current limit.

Another application needs transactions over data that exceeds one machine and must remain available after a region fails. For that application, managed distributed coordination may be worth the cost.

The [earlier NewSQL section](#newsql-and-distributed-sql-spanner-cockroachdb) explained the mechanics. Here, choose from the transaction scope, geography, and measured bottleneck.

### First locate the quorum

Raft or Paxos replication generally requires enough communication to durably establish a majority-backed log order. A cross-range transaction adds transaction coordination. Implementations can batch or overlap work, so "one round trip per write" is a planning intuition rather than a complete latency formula.

If the required majority spans US and Europe, a commit may pay a round trip on the order of 80–150 ms across those locations, plus other work. If a local majority is sufficient, every commit does not need that same remote wait. Replica placement and failure policy determine the path.

### Three ways to improve locality

- Geo-partitioning or table-locality rules place data and replicas near the users that normally access them. A local quorum can reduce write latency.
- Follower or bounded-staleness reads can use a nearby eligible snapshot without fetching the newest value across regions.
- Single-range transactions can avoid part of the cross-range commit protocol.

These choices have consequences. A local majority may not survive loss of its home region while preserving the desired write availability. A follower read may be too old for a decision. Colocating data helps only if transactions actually follow that locality.

Compare two illustrative three-replica placements for the shop:

| Placement | Normal write path | Loss of India region |
|---|---|---|
| Two replicas in India, one in Europe | A majority can be local to India | Only one copy remains. It cannot form a majority. |
| One in India, one in Europe, one in the US | A majority requires inter-region communication | Two copies remain and can form a majority if they can communicate and complete the protocol. |

The second arrangement pays more network distance to support a different failure goal. The first can be a valid choice when its actual recovery contract fits. Replica count alone does not explain that contract.

```mermaid
flowchart TD
    Need["Need SQL and transactions"] --> Fits{"One primary deployment still fits?"}
    Fits -->|"Yes"| Simple["Keep the simpler deployment unless another requirement justifies change"]
    Fits -->|"No"| Distributed["Evaluate distributed SQL"]
    Distributed --> Measure["Benchmark transaction scope, hot rows, quorum geography, and failures"]
```

### Workloads that can justify the cost

Multi-region financial, inventory, or SaaS systems may need relational semantics, transactions across a large dataset, and failure recovery beyond one primary. Distributed SQL can make those guarantees part of the storage system rather than application-built coordination.

Specify zone or region survival through actual replica placement. "Replicated" is not enough. Also benchmark cross-shard joins and transactions, since distribution does not make network transfer free.

### Workloads that may need something else

If one PostgreSQL primary plus replicas and caching meets the requirements, another distributed system may add avoidable latency and operating cost.

For high-throughput key-value access without cross-key transactions, Cassandra or DynamoDB may be a better fit. They are not universally cheaper or faster; compare the same consistency, durability, and workload.

For OLAP, online analytical processing, large scans and aggregations usually suit columnar engines such as Snowflake, BigQuery, or ClickHouse. Distributed OLTP SQL is optimized for a different pattern. TiDB's TiFlash columnar replica is an example of HTAP, hybrid transactional-analytical processing, designed to combine aspects of both.

> [!WARNING]
> PostgreSQL compatibility does not imply identical behavior or performance. Check supported SQL features, foreign keys, serial/sequence semantics, driver behavior, and transaction retries. A heavily contended single row can be slower in a distributed system because replication and coordination still apply. Benchmark that contended path.

---

## Common interview follow-up questions

Practice explaining why each mechanism helps. A strong answer identifies the current limit, follows the data path, and states the new cost or failure mode introduced by the fix.

### 1. You chose PostgreSQL. How do you scale it to 10× the writes?

First measure where time goes. Remove unnecessary indexes or expensive work only if the workload permits it, tune transactions, and consider vertical scaling. Caches and read replicas can free resources consumed by reads, but do not directly divide the primary's write stream.

If independent writes exceed one primary, shard by a key such as tenant or user ID. Consider PostgreSQL-oriented distribution such as Citus, a MySQL sharding system such as Vitess if that is the chosen engine, or distributed SQL such as CockroachDB. Explain cross-shard queries and transactions. Defer sharding until it removes a measured limit because it adds placement and migration work.

### 2. How do you pick a shard key?

Look for many distinct values, balanced traffic across those values, and alignment with the dominant queries. A query that supplies the key can route directly. Related transactional data should stay together where possible.

Evaluate key and placement together. A timestamp creates a newest-range hotspot with range partitioning, but hashing changes that behavior. A high-cardinality key can still contain one celebrity value. Plan logical shards, directory remapping, or consistent hashing for growth, and explain any read fan-out introduced by write sharding.

### 3. A user updates a profile and then sees old data. Why?

Trace the entire read path. It may hit a lagging read replica, stale cache, old L1 copy, or another region. The correct fix depends on which copy answered.

For replica lag, use the primary or require a replica to have applied the write's LSN/version. For a cache, maintain or invalidate the relevant entry and handle stale refills. Write-through helps only when its complete implementation and subsequent read path enforce the needed visibility. It does not make every database replica immediately current.

### 4. Why might an LSM engine fit metrics or time-series data?

It buffers writes, creates sorted immutable files, and batches physical work into flushes and compaction. That can support high ingest throughput and useful compression. Bloom filters reduce unnecessary file searches.

The cost is deferred work, possible compaction stalls, read amplification, and extra retained space. TWCS can exploit time windows and TTL where the data fits. Avoid claiming LSM always writes fewer total bytes than a B-tree engine; compare the actual amplification and I/O pattern.

### 5. When would you avoid 2PC?

Avoid unnecessary cross-service or cross-region atomic transactions when prepared-state blocking, latency, and operational coupling are a poor fit. First ask whether related data can be colocated in one transaction boundary.

Use sagas when business steps can commit locally and be compensated, accepting intermediate visibility. If true cross-shard atomicity is required, consider a consensus-backed transactional store. Replicating the coordinator improves recovery, but quorums and network availability still determine progress.

### 6. How do you keep a search index in sync with the database?

Use a recoverable change pipeline, such as Debezium to Kafka to an indexer. For business events, write an outbox row in the same transaction as the business change and publish it afterward.

Explain consumer lag, ordering, duplicate delivery, checkpoints, schema changes, and rebuilding the index. A database call followed by an ordinary search call leaves a crash gap. CDC addresses that gap without making the index immediately consistent or turning database changes automatically into a complete domain-event history.

### 7. How do you provide strong consistency at global scale?

Choose a system whose replication and transaction protocols enforce the required guarantee. Spanner combines Paxos, transaction coordination, and TrueTime-based ordering with commit-wait. CockroachDB combines Raft, MVCC, clock handling, and its transaction protocol.

Then show the quorum geography. A majority across distant regions introduces network delay. Local placement and stale follower reads can improve some paths but change failure tolerance or freshness. State what happens during a partition; strong consistency does not imply all regions remain independently writable.

### 8. How does DynamoDB handle hot partitions, and what must you do?

Adaptive capacity and splitting for heat can help redistribute load. They do not give one item unlimited capacity. Use high-cardinality keys and inspect Contributor Insights and throttling metrics.

For a write-hot logical counter, use random or calculated suffixes if the resulting read fan-out and semantics are acceptable. Include item-size and transaction costs in write-unit arithmetic. For a read-hot item, caching and local copies may be more effective. Hashing many keys well does not split one hot item.

### 9. Normalize or denormalize a feed?

Keep authoritative facts in a model that is easy to update correctly. Build a denormalized feed read model when repeated assembly is the measured bottleneck and reads greatly outnumber writes.

Maintain it through application logic, materialized views, or CDC, with an explicit lag and rebuild policy. Count fan-out writes and storage. For celebrity accounts, hybrid push/pull fan-out avoids writing one entry for every follower at post time. Denormalization saves read work by creating maintenance work elsewhere.

---

## References

Use the general sources to build the model. Use product documentation for exact behavior, defaults, and failure semantics. Capacity estimates in this chapter remain workload assumptions unless explicitly tied to a documented limit.

### General design and storage background

- Martin Kleppmann, *Designing Data-Intensive Applications* (DDIA): Chapter 3 for storage engines and indexes; Chapters 5–6 for replication and partitioning; Chapter 7 for transactions/isolation; Chapter 9 for consistency, consensus, and distributed commit.
- Alex Xu, *System Design Interview*, Vol. 1 and 2, and ByteByteGo: data-layer choices, unique IDs, sharding, key-value design, and consistent hashing.
- [The System Design Primer](https://github.com/donnemartin/system-design-primer), donnemartin: SQL versus NoSQL, replication, federation, sharding, denormalization, and query tuning.
- Athanassoulis et al., RUM conjecture, 2016: trade-offs among read, update, and storage overhead.
- Cahill and collaborators' work on Serializable Snapshot Isolation: read/write dependencies, dangerous structures, and optimistic serializability.

### Replication and distributed transactions

- Google Research, "Spanner: Google's Globally-Distributed Database": Paxos replication, distributed transactions, TrueTime, and external consistency.
- CockroachDB documentation and engineering articles: Raft, distributed transactions, hybrid-logical clocks, localities, and NewSQL trade-offs.
- DeCandia et al., ["Dynamo: Amazon's Highly Available Key-value Store," SOSP 2007](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf): shopping carts, leaderless replication, quorums, consistent hashing, and version reconciliation.
- Elhemali et al., ["Amazon DynamoDB: A Scalable, Predictably Performant, and Fully Managed NoSQL Database Service," USENIX ATC 2022](https://www.usenix.org/system/files/atc22-elhemali.pdf): Multi-Paxos leaders per partition, B-tree plus WAL on storage replicas, and splitting for consumption. This is a different architecture from the original Dynamo paper.

### DynamoDB capacity and partitioning

- [Partition-key design](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html): the documented 3,000-read-unit and 1,000-write-unit per-second partition maxima, with item-size and consistency accounting.
- [Adaptive capacity](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/burst-adaptive-capacity.html): redistribution and the limits of an isolated hot item.
- [Write sharding](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html): random and calculated suffixes, with the corresponding read fan-out.
- [CloudWatch Contributor Insights](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/contributorinsights_HowItWorks.html): identifying heavily accessed and throttled keys.

### Engine-specific behavior

- MySQL 8.0 [binary logging options](https://dev.mysql.com/doc/refman/8.0/en/replication-options-binary-log.html): `binlog_format`, its `ROW` default, and `MIXED` behavior.
- MySQL 8.0 [replication of functions](https://dev.mysql.com/doc/refman/8.0/en/replication-features-functions.html): `NOW()`, `SYSDATE()`, `RAND()`, and `UUID()` under replication.
- MySQL 8.0 [InnoDB parameters](https://dev.mysql.com/doc/refman/8.0/en/innodb-parameters.html): `innodb_page_size`, whose default is 16 KB.
- PostgreSQL [page layout](https://www.postgresql.org/docs/current/storage-page-layout.html): the usual 8 kB page size and row/page organization.
- PostgreSQL [transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html): engine-specific isolation behavior, SSI, and retrying SQLSTATE `40001`.
- PostgreSQL [WAL configuration](https://www.postgresql.org/docs/current/runtime-config-wal.html): `wal_level = logical` and logical-decoding requirements.
- PostgreSQL [multicolumn indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html): leading-column access and skip-scan behavior where supported.
- Apache Cassandra [compaction overview](https://cassandra.apache.org/doc/latest/cassandra/managing/operating/compaction/overview.html): leveled, size-tiered, and time-window strategies and their trade-offs.
- [PgBouncer features](https://www.pgbouncer.org/features.html): connection-pooling modes and their scope.

### Derived stores and specialized data models

- Debezium documentation: CDC connectors, snapshots, delivery semantics, and the transactional outbox pattern.
- Discord Engineering, ["How Discord Stores Trillions of Messages"](https://discord.com/blog/how-discord-stores-trillions-of-messages): the Cassandra-to-ScyllaDB migration, completed in May 2022 for the discussed cluster.
- Pinecone and Weaviate documentation: vector retrieval, filtering, and approximate-search trade-offs.
- [pgvector](https://github.com/pgvector/pgvector) and Milvus documentation: HNSW, IVFFlat, and IVF-PQ availability and tuning. Check the product rather than assuming each supports every index type.

### Video explanations for another pass

- ByteByteGo: SQL versus NoSQL, sharding, replication, and LSM versus B-tree.
- Hussein Nasser: database engineering, index internals, and partitioning.
- Gaurav Sen: sharding and CAP.
- Jordan has no life: DDIA deep dives.
