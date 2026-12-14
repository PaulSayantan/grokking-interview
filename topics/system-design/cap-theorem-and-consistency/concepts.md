# CAP Theorem and Consistency Models

The previous topic ended on a quorum read that returned `v0` while a write of `v1` was still in flight, with `R + W > N` holding the whole time. [Quorums, N, R, W and R plus W greater than N](#quorums-n-r-w-and-r-plus-w-greater-than-n) settles whether that read breaks consistency, and what a store needs beyond counting replicas to rule it out.

On the 200M-DAU timeline, an author publishes a post, one of about 8,000 writes per second at peak, and reloads the page a moment later. The reload reaches a follower that has not applied her write yet, and her post is missing. Sending her reads to the leader would fix it, and sending all 80,000 peak reads per second there would overload the one machine the followers exist to protect. The payments ledger in the same product cannot show even one stale balance. Every guarantee in this file is bought with coordination: more round trips and more nodes that must agree buy stronger guarantees, and they cost latency and, during a partition, availability. Less coordination is fast and available and lets replicas diverge. For each kind of data, which guarantee does it need, what does that guarantee cost, and which mechanism delivers it?

> [!KEY-TAKEAWAY]
> Five claims this file establishes:
> 1. Partitions are unavoidable, so CAP's real choice is consistency or availability during a partition, and CA is not a valid pick for a multi-node store.
> 2. PACELC is the better lens: even with no partition you trade latency against consistency, which is the everyday cost, so name that too.
> 3. Consistency is a spectrum: linearizable, then sequential, then causal, then session guarantees (read-your-writes, monotonic reads), then eventual.
> 4. `R + W > N` is strong-ish and weaker than linearizable: mid-flight writes, sloppy quorums and concurrent writes still leak stale or conflicting reads.
> 5. Never label the whole system CP or AP. Decompose by data class: keep the small critical core strongly consistent, make the tolerant surface eventual with session guarantees, and merge with CRDTs where you can.

---

## CAP theorem fundamentals

*Used to state what a partition forces, which later sections refine with PACELC, quorums and per-operation choices.*

During a network partition a replicated store must either refuse some requests or risk wrong answers, and no design escapes that choice. Take a payments database with two replicas in Virginia and one in Oregon when the link between the regions fails. A client in Oregon asks for a balance. The Oregon replica cannot learn whether Virginia accepted a debit a second ago, so it can answer from what it holds or refuse. [The fundamentals topic defined CAP](/study/system-design/fundamentals-and-framework#cap-pacelc-and-consistency-trade-offs) as the statement that a partitioned system cannot guarantee both linearizable consistency and availability for every request.

The popular phrasing says a distributed data store can provide at most two of three properties at the same time. The three letters have precise meanings:

- C, consistency, means linearizability: every read sees the most recent successful write, or an error, so all nodes agree on a single, current value.
- A, availability, means every request to a non-failing node gets a non-error response, though not necessarily the latest data.
- P, partition tolerance, means the system keeps operating even when the network drops or delays messages between nodes.

The "pick 2 of 3" framing misleads, because P is not optional. Any real distributed system spanning more than one machine sees partitions: packets drop, links fail, and a long GC pause looks like a partition to the other nodes. Eric Brewer's 2012 clarification states the real theorem: when a partition occurs, you must choose between C and A, and when there is no partition you can have both.

That choice sorts stores into two behaviors. A CP system sacrifices availability during a partition: a node that cannot confirm it has the latest data refuses the request, by returning an error or blocking, rather than serve stale or inconsistent data. ZooKeeper, etcd, HBase, MongoDB with majority writes, and Google Spanner behave this way. An AP system sacrifices consistency: every node keeps answering with whatever it has, and replicas may diverge and reconcile later. Cassandra, DynamoDB in its default configuration, Riak and CouchDB behave this way.

```mermaid
flowchart TD
    Normal["Normal operation (no partition): both C and A are available"]
    Partition["PARTITION! nodes can't talk"]
    Choose{"must choose ONE"}
    CP["CP: refuse writes/reads to preserve consistency (lose Availability)"]
    AP["AP: keep serving, accept divergence (lose Consistency)"]
    Normal --> Partition
    Partition --> Choose
    Choose --> CP
    Choose --> AP
```

A leader-based SQL replica set that requires majority acknowledgment is CP: if the leader is isolated from the majority, it steps down and writes fail. A Dynamo-style ring with sloppy quorums is AP: any reachable replica accepts the write through hinted handoff, which [the anti-entropy section](#anti-entropy-read-repair-hinted-handoff-merkle-trees) explains.

Choose CP when correctness matters more than availability for that data: account balances, inventory decrements, distributed locks, and configuration or service discovery, where a stale leader election is catastrophic. You buy freedom from split-brain and lost updates. You pay with reads and writes that fail during partitions, and with coordination latency even in the happy path. Choose AP when availability matters more than freshness: shopping carts, social feeds, view counts, product catalogs and telemetry. You buy always-on writes, low latency, and survival when a datacenter is isolated. You pay with stale reads and with concurrent writes that conflict and need reconciliation. The choice flips for a data class when one wrong answer costs more than one refused request.

> [!WARNING]
> "We'll pick CA for our multi-datacenter store" assumes the network never partitions. CA is only meaningful for a single node, or for a system that assumes no partitions, and no multi-node store can make that assumption. Claiming CA for one means the design has not said what happens on the day the link fails.

CAP covers only the minutes a partition lasts, so the next section prices the trade a store makes the rest of the time.

---

## PACELC theorem

*Used to name the latency a store pays for consistency on every request, partition or not.*

A store that never sees a partition still trades latency against consistency, because any guarantee above eventual makes some request wait for other replicas. A Cassandra read at `ONE` on 3 replicas returns the first replica's answer, while a read at `QUORUM` waits for the second of 3 replies, partition or not. A Spanner write in a healthy cluster likewise waits a few ms before it is acknowledged. CAP only talks about the partition case, which is rare. PACELC (Abadi, 2012) extends it to describe behavior the other 99.9% of the time:

> If there is a Partition, choose between Availability and Consistency;
> Else (normal operation), choose between Latency and Consistency.

Even with a healthy network, strong consistency requires coordination: quorum reads and writes, consensus round trips, and waiting for replicas. That coordination costs latency. So a store makes a second choice: in normal operation, it either pays latency for consistency or answers fast and looser.

| System | Partition (P) | Else (E) | Class |
|---|---|---|---|
| DynamoDB / Cassandra (default) | choose A | choose L | PA/EL |
| MongoDB | choose C (majority) | choose C | PC/EC\* |
| Google Spanner | choose C | choose C | PC/EC |
| PostgreSQL sync replication | choose C | choose C | PC/EC |
| PNUTS (Yahoo) | choose C | choose L | PC/EL |

\* MongoDB's tunables shift it; defaults lean CP/EC.

PACELC forces you to name the everyday cost. "Spanner is CP" is incomplete. Spanner is PC/EC: it pays commit-wait latency, a few ms of TrueTime uncertainty, on every write to guarantee external consistency, so you accept higher write latency for global correctness. [The databases topic introduced TrueTime and commit-wait](/study/system-design/databases-sql-nosql-sharding-replication#newsql-and-distributed-sql-spanner-cockroachdb). The two common corners price out as follows:

- PA/EL stores, such as Cassandra and Dynamo, are the fastest and most available, and you accept staleness and conflict-resolution work. Pick them for high-scale, latency-sensitive workloads that tolerate stale data.
- PC/EC stores, such as Spanner and synchronously replicated SQL, are correct always, and you pay latency on every write. Pick them when a single wrong read is expensive.

### The precise reading: two independent branches

The formal statement quantifies over two independent events. Write it as two conditionals joined by AND: `IF partition THEN (A or C)` and `ELSE (during normal operation) (L or C)`. The two C's mean the same thing, and this file reads both as linearizability. A system's partition behavior does not dictate its normal-operation behavior, so in principle the branches are separate choices. In practice the correlated corners dominate. PA/EL stores such as Dynamo and Cassandra stay available and fast and sacrifice consistency in both branches. PC/EC stores such as Spanner and synchronous SQL stay consistent in both and pay availability and latency.

The two off-diagonal corners are rare. A PC/EL store stays consistent under partition but favors latency normally. PNUTS, also called Yahoo Sherpa, is the canonical example: its normal-case reads may return a slightly stale but consistent per-record version to save latency, yet it refuses to violate its per-record timeline during a partition. A PA/EC store would give up consistency only during partitions while paying for it in normal operation. That posture is unusual, because a store already paying for consistency normally usually wants it under partition too. Abadi's 2012 paper placed the MongoDB of that time in this corner. Today the MongoDB manual gives `w: majority` as the implicit default write concern, which is why the table lists MongoDB as PC/EC.

PACELC's C is not binary for a whole system. A system can be `EL` for some operations and `EC` for others through tunable consistency, so the classification describes a default. "Cassandra is PA/EL by default, but a `QUORUM/QUORUM` path is effectively EC for that query" is the precise statement.

Both theorems treat consistency as one letter, and the next section opens that letter into the range of guarantees a store can offer.

---

## Strong versus eventual consistency spectrum

*Used as the map every later model sits on, from linearizable down to eventual.*

Consistency runs along a spectrum, and each step toward the weak end removes coordination, cuts latency and raises availability under partition. DNS sits at the weak end. Change a record that resolvers cache under a 300 s TTL, and for up to five minutes different resolvers return different addresses for the same name. Every resolver converges once its cached copy expires. At the strong end, every read reflects all prior writes instantly and globally. Many useful stops sit in between.

```mermaid
flowchart LR
    Lin["Linearizable"] --> Seq["Sequential"] --> Cau["Causal"] --> Ses["Session guarantees: read-your-writes, monotonic reads"] --> Eve["Eventual"]
    Strong["STRONG: more coordination, higher latency, less availability under partition"] -.- Lin
    Eve -.- Weak["WEAK: less coordination, lower latency, higher availability"]
```

- Strong consistency, meaning linearizable, makes the system behave as if there is one copy of the data and all operations happen in a single real-time order.
- **Eventual consistency** means replicas may return different values temporarily, and once new writes stop they converge. Eventual consistency gives no ordering or recency guarantee in the interim.
- Intermediate and tunable models, namely causal consistency, session guarantees and quorum-tuned reads, land between the extremes.

Strong consistency needs a coordination point, such as a leader, a consensus quorum or synchronous replication, so all readers funnel through one agreed order. Eventual consistency lets any replica accept writes and propagate them asynchronously, by gossip or a replication log, so nothing blocks.

Amazon S3 offered eventual consistency for years, then moved to strong read-after-write consistency for all operations in Dec 2020. The move shows that eventual consistency is a design choice that a provider can tighten when the business needs it. Bank ledgers use strong consistency. Amazon shopping carts use eventual consistency with merge-on-read.

Strong consistency buys simple application logic, with no stale reads and no conflict code. It costs latency and availability, and the coordination point becomes a scaling bottleneck. Pick it when incorrect reads cause real harm. Eventual consistency buys low latency, high availability, and easy multi-region and horizontal scale. It costs the guarantee that a read is current, so the application must tolerate or resolve staleness and conflicts. Pick it for high-volume data that people tolerate being slightly stale. Do not apply one consistency level to the whole system, because different data classes in the same product want different points on the spectrum. A bank keeps the ledger strong and the "recent transactions" feed eventual.

The cheapest steps above eventual are guarantees scoped to one client, and the next section shows which anomalies they remove.

---

## Session and client-centric consistency guarantees

*Used to fix the anomalies one user notices on an eventually consistent store, without global coordination.*

Four guarantees defined from one client's point of view remove the anomalies users notice, at a fraction of the cost of global strong consistency. [The databases topic showed](/study/system-design/databases-sql-nosql-sharding-replication#what-a-stale-replica-shows-the-user) how a lagging replica breaks two of them. Together the four are the **session guarantees**: promises about what one client's own reads and writes observe, with nothing promised about other clients.

A user updates their profile, reloads, and sees the old value. That bug appears whenever reads go to async replicas, and read-your-writes, also called read-after-write, is the guarantee that rules it out: after you write a value, your own subsequent reads reflect it. One fix routes the user's reads to the primary, or to a replica known to have their write, for a window after the write. Another tracks the write's version or LSN in a cookie and requires replicas to be at least that up to date. An LSN (Log Sequence Number) is the monotonically increasing position of the write in the replication log.

A user refreshes and sees a comment, refreshes again and the comment is gone, and later it reappears. Successive reads hit different replicas with different lag. Monotonic reads rules that out: once you have read a value, you never later read an older one. Pin the session to one replica with a sticky session, or carry a minimum-version token.

A user sets their status to "away" and then to "back". If a replica applies those two writes in reverse order, the final status reads "away". **Monotonic writes** means writes from one client are applied in the order the client issued them. Route a session's writes through one primary, or order them by a session sequence number.

A user reads a question and posts an answer. A replica that receives the answer before the question shows an answer to nothing. **Writes-follow-reads**, which is causal ordering within a session, means that if you read a value and then write, your write is ordered after the write you read.

Session guarantees are the sweet spot for user-facing apps on eventually consistent stores. They remove the confusing anomalies, such as seeing your own edit disappear, without paying for global linearizability. Each mechanism has a price. A sticky session reduces load-balancing freedom, and when the pinned replica dies you must fail over and may briefly break the guarantee. Version tokens add metadata to every request. They can also force a read to wait for a replica to catch up, which shows up as a latency spike, or to fall back to the primary, which adds load there. Pick session guarantees when you are already AP and eventual for scale and the user experience demands that a user's own actions look consistent. Most social and product apps run this way by default.

Session guarantees order one client's own operations, and the next section orders operations across clients wherever one caused another.

---

## Causal consistency

*Used as the strongest guarantee an always-available store can keep, for comments, chat and collaboration.*

Causal consistency makes every replica show a cause before its effect, and it needs neither a leader nor a blocking quorum. In a comment thread, "Question" and then "Answer" are causally ordered, and everyone must see the question before its answer. Two unrelated questions posted concurrently can appear in either order to different viewers without harm. **Causal consistency** is that rule: if operation A happened before B, meaning B could have been influenced by A, everyone sees A before B. Operations that are concurrent, where neither influenced the other, may be seen in different orders by different replicas.

The store tracks causal dependencies with metadata attached to each write. A replica delays making a write visible until every write it depends on has been applied locally. There is no global total order and no consensus, so causal consistency requires neither a leader nor a blocking quorum.

### Which clock captures causality

Two events carry Lamport timestamps 3 and 5. The numbers alone cannot say whether the first event caused the second. A **Lamport timestamp** is a single counter value per event: each node increments its counter on every event and jumps past any larger counter it receives, so the timestamps impose a consistent total order.

The order a Lamport timestamp imposes cannot tell causally related events apart from concurrent ones. `L(a) < L(b)` does not imply `a → b`, because b might carry a larger counter while being concurrent with a. The relation `a → b` is **happens-before**: b could have seen a. Enforcing causal consistency requires detecting happens-before, which needs vector clocks or version vectors, metadata that the element-wise comparison worked under [conflict resolution](#conflict-resolution-lww-vector-clocks-crdts) can read. Lamport timestamps stay useful for tie-breaking and for choosing one total order, but on their own they cannot capture causality.

COPS and Bayou were research systems that popularized causal consistency. MongoDB's causal-consistency sessions provide read-your-writes and monotonic guarantees through cluster time. Many collaborative and messaging apps enforce causal ordering of messages.

Causal consistency is the strongest consistency a store can offer while remaining fully available under partition, so you get intuitive ordering, with no answer before its question, together with availability. Mahajan, Alvisi and Dahlin proved the bound in 2011 for a slightly stronger variant called real-time causal consistency. The COPS paper's causal+ model, causal consistency plus convergent conflict handling, is the form usually quoted as the ceiling for AP systems. The price comes in three parts. You must track and ship dependency metadata, vector clocks grow with the number of writers, and dependency checking adds overhead. Causal consistency also does not order concurrent writes, so you still need conflict resolution for those. And it does not give you linearizability, so there is no real-time recency across clients. Pick causal consistency when ordering matters for correctness or user experience but global agreement is too expensive, as in messaging, comments, collaborative editing and social graphs.

Causal consistency leaves concurrent writes unordered, and the next section adds one total order that every replica agrees on.

---

## Sequential consistency and the model hierarchy

*Used to place each single-object model on one ladder, with the property each rung adds.*

Sequential consistency puts every operation into one order that all readers agree on, and that order may disagree with the wall clock. Alice's post P1 completes at `t=1`, and Bob's post P2 starts at `t=2`. Under sequential consistency every reader may see P2 before P1, provided they all see that same order. **Sequential consistency** (Lamport, 1979) requires that all operations appear in some single total order that respects each individual process's program order, without having to respect real time across processes. Everyone agrees on one interleaving, and that interleaving may reorder operations from different clients relative to when they happened. It sits between linearizability, the strongest single-object model, and causal consistency.

The ladder below runs from strongest to weakest for single-object reads and writes:

| Model | Single global order? | Respects real-time across clients? | Respects per-client program order? | Available under partition? |
|---|---|---|---|---|
| Linearizable | yes | yes | yes | no |
| Sequential | yes | no | yes | no |
| Causal (causal+) | no (only causal order) | no | yes | yes |
| Eventual | no | no | no | yes |

Each rung adds exactly one property to the rung below it:

- Linearizable = sequential + real time. If op A finishes in wall-clock time before op B starts, linearizability forces A before B in the order, and sequential consistency does not.
- Sequential = causal + a single total order. Sequential consistency makes concurrent operations agree on one order everywhere, while causal consistency lets different replicas order concurrent, independent operations differently.
- Causal = eventual + happens-before. Causal consistency adds the guarantee that cause precedes effect everywhere, while eventual consistency guarantees only convergence.

The canonical sequential-but-not-linearizable case has two clients each posting to their own timeline while a third client reads. Under sequential consistency all readers see the same interleaving of the two posts. That interleaving can put a post that happened later in wall-clock time before one that happened earlier, as long as it stays consistent with each poster's own order. Linearizability forbids that order, and sequential consistency allows it, which is why sequential consistency feels laggy across processes. Herlihy and Wing (1990) identified a second difference: linearizability is local, so a system built from linearizable objects is linearizable, while two sequentially consistent objects combined need not be sequentially consistent.

The worked example uses concrete events and wall-clock times, with two posters, one shared feed, and two readers R1 and R2:

- At `t=1`, Alice posts P1, and the write completes, with its ack returned, at `t=1`.
- At `t=2`, Bob posts P2, strictly after P1 has completed.

Alice's program order is just `[P1]` and Bob's is just `[P2]`. Neither poster issues two posts, so there is no per-process order to violate either way. The table compares what each model permits every reader to observe:

| Reader observation | Linearizable? | Sequential? |
|---|---|---|
| R1 sees `P1, P2` and R2 sees `P1, P2` | ✓ (only allowed order) | ✓ |
| R1 sees `P2, P1` and R2 sees `P2, P1` | ✗ (P1 completed before P2 began, so real time forces P1 first) | ✓ (one agreed total order, respects each poster's own order) |
| R1 sees `P1, P2` but R2 sees `P2, P1` | ✗ | ✗ (readers disagree, so no single total order exists) |

Linearizability anchors to the wall clock. P1 finished at `t=1` before P2 started at `t=2`, so every reader must see `P1` then `P2`, and row 2 is forbidden. Sequential consistency drops the wall-clock anchor and keeps one order for everyone. Row 2, where everybody sees `P2, P1`, is legal, because the whole system agrees on that single order and neither poster's own order is broken. Even sequential consistency forbids row 3, where two readers see different orders. Row 3 means no single total order exists at all, which only causal and eventual consistency allow.

### What it costs: why stores skip the middle rung

Sequential consistency is rarely a design target, because it charges most of linearizability's price for less of its benefit. A lock service built on it would pay the same majority agreement as a linearizable one, and a client could still read a lock as held after another client's release had completed. Sequential consistency is still not available under partition: a global total order needs agreement, so it is a CP-class model. It also lacks the real-time recency that makes linearizability useful for locks and leader election. Real systems pick linearizable consistency for the critical core, or causal+ and eventual consistency for the available surface, and skip the middle. Sequential consistency shows up mainly in shared-memory and CPU cache-coherence discussions.

A model on this ladder is only useful if a recorded history can be checked against it, and the next section shows how each check works.

---

## Testing and violating consistency models

*Used to tell which model a bug breaks from the shape of the recorded history.*

Each model is checked by recording a concurrent history and searching for an ordering the model allows, and the shape of a failed search names the model that broke. Jepsen, Kyle Kingsbury's test suite, runs concurrent clients against a database while injecting network partitions. It records when each operation was invoked and when it returned, then asks whether any valid ordering explains the history under model X. The question each check answers is what a violation of that model looks like in a recorded history. The answers split by whether one bad history is enough to prove the violation.

Four of the models are safety properties. A **safety property** is one that a single finite history can violate, so a checker can produce a counterexample:

- Linearizability is checked against real time. The checker records each operation's invocation and response wall-clock times. The Wing-Gong linearizability checker, implemented in Jepsen's Knossos, searches for a single total order in which each operation takes effect at a point inside its [invoke, response] interval and each read returns the last write. The violation signature is a stale read, where a read returns a value already overwritten by a write that completed before the read began, or a lost update, where a successful write later becomes invisible. The search is NP-hard in general, so checkers bound the history length.
- Sequential consistency is checked the same way, ignoring real time. The total order the checker finds need only respect each process's program order, not the wall-clock intervals. The violation signature is that no single interleaving is consistent with every client's own operation order.
- Causal consistency is checked against the happens-before graph. The checker builds the happens-before dependency DAG from operation metadata, and a history is causal if each read observes a value whose writes include all of its causal predecessors. The violation signature is a client seeing an effect, the answer, without the cause it depended on, the question.
- Read-your-writes and monotonic reads are checked per client. Read-your-writes is violated if a client's read misses its own prior write. Monotonic reads is violated if a client reads value v and later reads a value older than v.

Eventual consistency is a **liveness property**, one that promises something good happens eventually, so no finite prefix of a history can violate it. You can only observe non-convergence after quiescence: stop writing, wait, and check whether replicas still disagree. Eventual consistency is therefore untestable in bounded time, which is why Jepsen focuses on the stronger safety models.

Linearizability and serializability failures look different. A linearizability bug is a stale or reordered read of a single object. A serializability bug is an anomaly across objects, such as write skew, a lost update or a phantom. Knowing which class of anomaly to search for tells you which guarantee the store broke.

Those two failure classes come from two different guarantees, and the next section separates them.

---
## Linearizability versus serializability

*Used to pick the guarantee a workload needs, single-object recency or multi-object isolation, and to name their combination.*

Linearizability and serializability guard against different failures, and a bank transfer needs both at once. Two doctors are on call, and the rule is that at least one must stay on call. Each doctor's request reads "two on call", and each removes only themselves. Every individual read was current, so no recency rule was broken, and yet both doctors went off call together. The two words get conflated constantly, and the doctors show they name different things.

**Linearizability** is a recency and ordering guarantee about single objects, such as one register. Every operation appears to take effect atomically at some instant between its invocation and its response, consistent with real time. If write W completes before read R begins in wall-clock time, R must see W or later. Linearizability is a concurrency property, and it is the C in CAP.

**Serializability** is an isolation guarantee about transactions, which are groups of operations over multiple objects. The result of executing concurrent transactions equals the result of some serial, one-at-a-time execution. It says nothing about real time, so that serial order need not match wall-clock order. The doctors' case breaks serializability: no one-at-a-time order of the two requests ends with both doctors off call.

**Strict serializability** = serializability + linearizability: transactions appear to execute one at a time, and that order respects real time. Spanner provides it under the name external consistency, as FaunaDB did until its service shut down. Strict serializability is the gold standard and the most expensive.

| Property | Scope | Guarantees real-time order? | Multi-object txns? |
|---|---|---|---|
| Linearizability | single object | yes | no |
| Serializability | multi-object txns | no | yes |
| Strict serializability | multi-object txns | yes | yes |

Linearizability comes from consensus or a quorum on a single register. Serializability comes from concurrency control: two-phase locking (2PL), serializable snapshot isolation (SSI, as in PostgreSQL), or deterministic ordering (Calvin, as in FaunaDB). Strict serializability layers a real-time clock or consensus order on top, as Spanner does with TrueTime.

Serializable isolation prevents all anomalies, including write skew and phantoms, and it costs throughput. 2PL causes lock contention and deadlocks, and SSI aborts and retries transactions under contention. Pick it when the correctness of multi-row invariants matters, as in "two doctors can't both go off call". **Snapshot isolation** (SI), which gives each transaction a consistent snapshot of the data as of its start, is a common weaker default. Snapshot isolation is fast and takes no read locks, and it allows write skew, the doctors' anomaly. [The databases topic showed how Postgres SSI catches it](/study/system-design/databases-sql-nosql-sharding-replication#mvcc-internals-and-serializable-snapshot-isolation).

> [!WARNING]
> "Our Postgres app is serializable, because it runs at REPEATABLE READ." Many "serializable" claims are actually snapshot isolation. Postgres REPEATABLE READ is snapshot isolation, which allows write skew, so the doctors' case can still happen at that level. MySQL (InnoDB) REPEATABLE READ is not snapshot isolation (Jepsen found lost updates and internal-consistency violations), and it does not prevent the doctors' case either.

Linearizability without serializability, as in a linearizable key-value store, gives fresh single-key reads and no cross-key transactional invariants. A linearizable key-value store is enough for a config store and insufficient for a bank transfer. As a rule of thumb, banking transfers want strict serializability, a distributed lock or leader election wants linearizability, and an analytics query wants only a consistent snapshot.

Linearizability on a single register can come from a quorum, and the next section shows exactly how much a quorum guarantees.

---

## Quorums, N, R, W and R plus W greater than N

*Used to settle what replica counting guarantees, which tunable consistency and anti-entropy build on.*

A quorum read sees every acknowledged write, and it can still return an answer that linearizability forbids, because writes reach replicas one at a time. With N = 3 replicas of a key and no leader, a read of 2 and a write of 2 must share a replica. Instead of one leader, the store replicates data to N nodes and requires a quorum, a minimum number of replicas, to agree. Reads contact R replicas, and writes must be acknowledged by W replicas. [The fundamentals topic showed](/study/system-design/fundamentals-and-framework#why-quorum-sets-overlap) that when R + W > N, the read set and the write set must overlap by at least one node, so a read reaches a replica holding the most recent acknowledged write. That arrangement is a **strict quorum**: reads and writes go only to the key's own N home replicas, so the overlap holds.

```
N = 3 replicas
W = 2 (write waits for 2 acks)
R = 2 (read queries 2, picks newest by version)
R + W = 4 > N = 3  -> overlap guaranteed -> strong-ish read
```

Each write carries a version, a timestamp or a vector clock. A read gathers R responses and returns the newest. **Read repair** is the follow-up step: the coordinator writes that newest version back to the stale replicas the read saw. Tuning the three numbers moves the store along the consistency and latency curve:

- With W=N and R=1, reads are fast, and writes are slow and fragile, because any node that is down blocks writes.
- With W=1 and R=N, writes are fast and reads are slow, and a write is durable on only one node, so it risks loss.
- With W=R=quorum (⌊N/2⌋+1), the store is balanced and tolerates minority failures.

DynamoDB, Cassandra, Riak and Voldemort expose N/R/W. Cassandra's consistency levels (ONE, QUORUM, LOCAL_QUORUM, EACH_QUORUM, ALL) are exactly quorum choices. `LOCAL_QUORUM` keeps the quorum within one datacenter to avoid cross-region latency.

### Where it breaks: a write that is still in flight

Take N=3, W=2 and R=2, with three replicas r1, r2 and r3 all holding value `v0`. The overlap argument treats a write as atomic, as if either all W replicas have the new value or the write has not happened. Real writes are applied one replica at a time, and a read can interleave mid-flight.

1. A client issues `write v1` with W=2. The coordinator sends it to all three replicas, and `v1` lands on r1 first. r2 and r3 have not applied it yet, so the write has not collected its 2 acks. The write is still in progress, unacknowledged to the writer.
2. Concurrently, a reader issues a read with R=2, and its two responses come back from r2 and r3, the two replicas that still hold `v0`.
3. `R + W = 4 > N = 3`, so the read set `{r2,r3}` and the write's intended set `{r1,r2,r3}` overlap on paper. The reader touched exactly the two replicas the write had not reached, and the read returns `v0`, even though every quorum count is satisfied.

That single read is legal under linearizability, because the write had not completed, and a read that overlaps a write may return either value. The anomaly needs a second reader. Suppose an earlier read reached r1 and r2 and returned `v1`, and this read started after that one finished. Now the system has shown `v1` and then `v0`, so the value moved backward in time, and linearizability forbids that order. Counting replicas cannot rule it out. A Dynamo-style quorum becomes linearizable for plain reads and writes only with two extra steps. Each reader finishes read repair synchronously, writing the newest value back to a quorum before it returns. Each writer first reads the latest version from a quorum. Riak historically skipped the synchronous read repair for its latency cost (DDIA, Ch. 9). Even with both steps, a compare-and-set still needs consensus.

The same setup breaks linearizability two more ways. If `write v1` fails after updating only r1, without reaching its 2nd ack, some later reads see `v1` and some see `v0`, with no defined winner. If two concurrent writes `v1` and `v2` each reach a different pair of replicas, both "succeed" by quorum, and nothing defines which is newer without extra ordering from timestamps or vector clocks. So `R+W>N` gives quorum consistency, which is strong-ish and is not a substitute for consensus. A true compare-and-set needs consensus, such as Cassandra LWT, which runs Paxos.

> [!WARNING]
> "We read and write at QUORUM, so reads are always current." A sloppy quorum breaks that, even with quorum settings. In Dynamo and Cassandra, a partition that makes a key's home nodes unreachable sends writes to the first N reachable nodes, which store hints to hand the write off later. That buys availability, and it breaks the R+W>N overlap guarantee, so a read can return stale data.

A larger W makes writes more durable and more consistent, and it raises write latency and lowers write availability, because more nodes must be up. A larger R gives fresher reads and higher read latency. You are dialing the CAP and PACELC trade per operation. Pick quorum tuning when you want per-request control: write with QUORUM and read with ONE for a low-latency, mostly consistent feed, and use QUORUM/QUORUM for the rare read that must be fresh.

A quorum read repairs only the replicas it touches, so the next section covers how a store converges the replicas no read reaches.

---

## Anti-entropy: read repair, hinted handoff, Merkle trees

*Used to explain how an eventually consistent store converges, and which divergence each repair path leaves behind.*

An eventually consistent store converges through three repair paths, and each one covers data the other two miss. A key that nobody has read for a month sits on a replica that missed one write. Quorum reads never fix it, because quorum overlap only fixes staleness on the replicas a read happens to touch. Stores in the Dynamo lineage therefore run three complementary repair paths, each firing at a different time.

### Read repair: fixing hot data as it is read

A read at R=2 gets version 7 from one replica and version 6 from another. The coordinator already knows which replica is stale, so it can fix that replica on the spot. Read repair pushes the newest version back to the stale replicas, either synchronously before replying, called blocking read repair, or asynchronously after replying. Cassandra also had probabilistic background read repair, set by `read_repair_chance` and `dclocal_read_repair_chance`, to repair replicas outside the read set. Cassandra 4.0 removed both options. Read repair's limit is in its trigger: it only repairs keys that clients read, so cold data never gets repaired this way.

### Hinted handoff: holding a write for a replica that is down

A write arrives for a key whose replica r3 is down for a reboot. Without help, r3 comes back missing that write. **Hinted handoff** stores a hint, the write plus its intended recipient, on the coordinator, which replays it when the replica recovers. Hints are what make sloppy quorums possible: the write is durable on N reachable nodes even if they are not the key's home nodes. The protection is bounded. Cassandra generates hints for a down node only for `max_hint_window_in_ms` of downtime, by default 3 h, and current Cassandra docs name the setting `max_hint_window`. A node down longer gets no new hints, so the store must rely on anti-entropy repair to converge it, or the data stays divergent. Hinted handoff also does not restore the overlap guarantee on its own, so a read during the outage can still miss the hinted write.

### Merkle-tree repair: comparing whole replicas cheaply

Two replicas each hold 100 GB for the same key range, and you need to find the handful of rows that differ. Shipping 100 GB to compare would cost more than the repair is worth. Anti-entropy repair reconciles entire datasets between two replicas in the background, and Dynamo, Cassandra and Riak do it with a **Merkle tree**, a hash tree built over each replica's key range. Leaves hash individual keys or rows, or small partitions of them, and each parent hashes its children. The comparison runs top-down in two phases.

- Compare the roots. If the two root hashes match, the ranges are identical and nothing is sent.
- Descend where hashes differ. The replicas recurse only into the subtrees whose hashes differ and transfer only the divergent leaves.

```mermaid
flowchart TD
    Root{"Compare the roots: replica A root hash == replica B root hash ?"}
    Done["equal: DONE, 0 data shipped"]
    LeftChild{"left subtree: h(L_A) == h(L_B) ?"}
    RightChild{"right subtree: h(R_A) == h(R_B) ?"}
    LeftStop["equal: skip left subtree"]
    RightStop["equal: skip right subtree"]
    LeftRecurse["differ: descend where hashes differ, ship its mismatched leaves"]
    RightRecurse["differ: descend where hashes differ, ship its mismatched leaves"]
    Root -->|equal| Done
    Root -->|differ| LeftChild
    Root -->|differ| RightChild
    LeftChild -->|equal| LeftStop
    LeftChild -->|differ| LeftRecurse
    RightChild -->|equal| RightStop
    RightChild -->|differ| RightRecurse
```

Locating differences takes O(log N) hash exchanges instead of an O(N) full-dataset transfer, and only what diverged is shipped. Cassandra's `nodetool repair` builds these trees, and Dynamo and Riak use them for replica synchronization. The trees have three costs. Building one requires reading the data, so repair is I/O heavy and runs as a scheduled, expensive operation. Tree granularity trades precision for memory: leaves that are too coarse over-transfer, and leaves that are too fine cost RAM. And a single differing key high in the range still forces the recursion through that subtree. Merkle repair is also how a store closes the gap left by dropped hints and unread cold data.

Read repair handles hot data cheaply and immediately. Hinted handoff preserves availability and durability during short outages. Merkle-tree anti-entropy is the backstop that guarantees eventual convergence for everything else. Together they are the machinery behind the word "eventual" in eventual consistency.

Repair spreads the newest version, and the next section decides which version is newest when two replicas accepted conflicting writes.

---

## Conflict resolution: LWW, vector clocks, CRDTs

*Used to choose how concurrent writes to one key are settled, and what each choice can lose.*

When several replicas accept writes, as in AP and multi-leader stores, concurrent updates to one key conflict, and the resolution rule decides whether one of them is lost. During a partition, a user adds a book to their cart on one replica and a lamp on another. Both writes succeed. When the replicas reconnect, the store holds two different carts under one key, and it must produce one.

### Last-write-wins: the newest timestamp keeps everything

The simplest rule keeps the cart with the later timestamp, and the lamp or the book disappears. **Last-write-wins** (LWW) attaches a timestamp, from the wall clock or a logical clock, to each write and on conflict keeps the highest timestamp and discards the rest. LWW is simple, adds no metadata growth, and resolves in O(1). It also silently loses data, because the discarded write vanishes, and it depends on clock synchronization, because clock skew picks the wrong winner. Cassandra uses LWW by default. LWW is fine for data where the last writer's intent should win, such as a user setting, and dangerous for additive data, such as a cart or a counter, or anywhere a lost write matters.

### Vector clocks: detecting the conflict

A single timestamp cannot say whether the lamp write saw the book write or ran without knowing about it. A **vector clock** keeps a counter per replica in each version. Comparing two vectors tells you whether one write happened before the other or whether they are concurrent. On write, a replica increments its own entry. On read, if two vectors are concurrent, the store surfaces both values as siblings, the conflicting versions it keeps side by side, to the application or a merge function to reconcile. Vector clocks detect conflicts correctly, so no write is silently lost, and they preserve causality. They do not resolve the conflict, so the work moves to the application, and the vector grows with the number of writers. Pruning and dotted version vectors mitigate the growth. Riak and Dynamo use vector clocks. Pick them when you cannot afford to lose concurrent writes and can write the merge logic.

The comparison rule: vector clock X dominates Y, written `X ≥ Y`, if and only if every entry of X is ≥ the matching entry of Y and at least one is strictly greater. Domination means Y happened before X, so X is newer. If neither vector dominates the other, the writes are concurrent, which is a real conflict, so the store surfaces siblings.

In the concurrent case, two replicas A and B start from a value with clock `[A:0, B:0]`:

- Replica A takes a write and increments its own entry, giving `[A:1, B:0]`.
- Replica B, without having seen A's write, takes a concurrent write, giving `[A:0, B:1]`.
- Compare `[A:1, B:0]` with `[A:0, B:1]`. For A's entry `1 > 0`, so the first vector is ahead. For B's entry `0 < 1`, so the second vector is ahead. Neither is ≥ the other on every entry, so the writes are concurrent, and the store keeps both as siblings for the application or a CRDT merge to reconcile. LWW here would silently drop one.

In the causal case, with no conflict, compare `[A:2, B:1]` with `[A:1, B:1]`:

- A's entry gives `2 ≥ 1` ✓, B's entry gives `1 ≥ 1` ✓, and A's entry is strictly greater.
- So `[A:2, B:1]` dominates `[A:1, B:1]`, which means the second write happened before the first. There is no conflict, and the store keeps the newer `[A:2, B:1]`. A single Lamport scalar could not have distinguished this happens-before from the concurrent case above, because both could carry `L=3`.

### CRDTs: merging without a conflict

The book-and-lamp cart has an obvious right answer, the union of both carts, and a data structure can compute it on every merge. **CRDTs** (Conflict-free Replicated Data Types) are data structures whose merge operation is commutative, associative and idempotent. Replicas therefore converge automatically regardless of delivery order or duplication, with no coordination and no central resolver.

The types cover counters (G-Counter, PN-Counter), sets (G-Set, OR-Set), registers (LWW, MV) and sequences (RGA and Logoot, for text). CRDTs give **strong eventual consistency**, meaning any two replicas that have received the same updates hold the same state. They reach it with zero coordination and no lost updates, which suits offline-first and collaborative apps. They cost metadata and tombstone overhead, they are limited to operations expressible as CRDTs, and the merged result must be semantically acceptable, because an OR-Set's add-wins bias may resurrect a deleted item. Redis (Active-Active, also called CRDB), Riak, and Automerge and Yjs for Google Docs-style collaboration use CRDTs. Figma's multiplayer server uses CRDT-inspired merging with the server as the central authority, and Amazon's internal carts historically used merge semantics.

| Strategy | Detects conflicts? | Loses data? | Metadata | App effort | Use when |
|---|---|---|---|---|---|
| LWW | no | yes (silently) | tiny (timestamp) | none | last-intent wins; clocks trusted |
| Vector clocks | yes | no | grows w/ writers | high (merge) | must not lose concurrent writes |
| CRDTs | n/a (auto-merge) | no | moderate | low (once modeled) | collaborative / offline / counters |

Each CRDT type converges by a different rule and fails in a different way, which the next section takes type by type.

---

## CRDT types in depth: counters, sets, registers

*Used to pick a CRDT per data shape, and to spot the invariants no CRDT can enforce.*

Each CRDT type converges through its own merge rule and carries its own failure mode, and no CRDT can enforce an invariant that needs every replica's view at once. Take a like counter replicated in three regions, each accepting increments while cut off from the others. The merge has to add every region's likes exactly once, whether a region's update arrives once, twice or late.

### State-based versus operation-based: what replicas ship

A replica can send its whole state or just the operation it applied, and the choice decides what the network layer must guarantee. Two families follow from it:

- A state-based CRDT, also called convergent (CvRDT), periodically ships its whole state, and merge is a join on a **semilattice**, a partial order in which any two elements have a least upper bound. The join is therefore commutative, associative and idempotent, so the result is the same in whatever sequence the states arrive. The idempotent merge tolerates duplicate, reordered and lost messages, and the full-state payload costs more bandwidth.
- An operation-based CRDT, also called commutative (CmRDT), ships operations, which must be commutative and delivered exactly once in causal order, so it needs a reliable causal-broadcast layer. Payloads are lighter, and the delivery assumptions are stronger.

Both families give strong eventual consistency, with no consensus.

### Counters: G-Counter and PN-Counter

If every region kept one shared number and merged by taking the larger value, region A's 5 likes and region B's 3 likes would merge to 5, losing B's 3. A **G-Counter**, a grow-only counter, avoids that by keeping a vector of per-replica counts. An increment bumps your own entry, merge takes the element-wise max, and the value is the sum of the vector. Element-wise max is idempotent and commutative, so the counter converges and never loses an increment. It supports increments only and cannot decrement.

An unlike has to subtract, and a G-Counter has no way to go down. A **PN-Counter**, a positive-negative counter, pairs two G-Counters, `P` for increments and `N` for decrements, and its value is sum(P) − sum(N). It supports both directions, so it is the correct structure for a distributed like or view counter that must never lose a tick and needs no coordination. Its state grows with the number of replicas, one entry each. A naive decrement below zero is also representable, so you must guard the semantics yourself. Non-negative inventory cannot be a plain PN-Counter, because concurrent decrements can drive it negative. That needs a bounded or escrow counter, or coordination.

### Sets: G-Set, 2P-Set and OR-Set

A G-Set is add-only and merges by union. Removing an item needs a record of the removal, or the next merge with a replica that still holds the item brings it back. A 2P-Set adds a tombstone set for removals, and once an element is removed it can never be re-added, because the tombstone wins forever. A permanent removal is usually the wrong semantics.

A user deletes a lamp from a shared list on one replica while, on another replica, a family member adds the lamp again. An **OR-Set** (Observed-Remove Set), the practical set CRDT, attaches a unique tag to each add, such as (element, unique-id), and a remove deletes only the tags it has observed. A concurrent add and remove of the same element therefore resolves add-wins: an add whose tag the remove never saw survives. Add-wins is why a concurrently deleted item can resurrect, the classic CRDT surprise, and the Amazon Dynamo shopping-cart merge showed the analogous "deleted item comes back" behavior. Tag and tombstone metadata accumulates and must be garbage-collected.

### Registers: LWW-Register and MV-Register

A single field, such as a document title, edited on two replicas at once needs one of two rules:

- An LWW-Register keeps the value with the highest timestamp. The LWW-Register is simple, it loses the concurrent write, and it is sensitive to clock skew, the same trade-off as LWW conflict resolution.
- An MV-Register, a multi-value register, keeps all concurrent values as siblings, like vector-clock siblings, and surfaces them for application merge. No write is silently lost, and resolution moves to the application.

### Sequences: RGA, Logoot, LSEQ and Treedoc

Two users type at the same position in a shared paragraph, and positions given as plain indexes shift under each other's inserts. Sequence or list CRDTs, namely RGA, Logoot, LSEQ and Treedoc, assign dense, totally ordered position identifiers between existing elements, so concurrent inserts interleave deterministically. Libraries such as Automerge and Yjs build on this idea (Yjs uses its own YATA algorithm), and Google Docs-style collaboration has the same shape. Google Docs itself uses operational transformation, and Figma says it does not use true CRDTs.

| CRDT | Merge rule | Guarantee | Main gotcha |
|---|---|---|---|
| G-Counter | element-wise max, value=sum | no lost increment | increment-only |
| PN-Counter | two G-Counters, P−N | no lost inc/dec | can go negative; per-replica growth |
| OR-Set | add-wins with unique tags | no lost add | deleted item can resurrect; tombstone GC |
| 2P-Set | union + tombstones | removals stick | element can never be re-added |
| LWW-Register | highest timestamp | converges | loses concurrent write; clock-sensitive |
| MV-Register | keep concurrent siblings | no lost write | app must merge siblings |
| RGA/Logoot | dense position ids | converges, ordered | id/metadata growth |

> [!KEY-TAKEAWAY]
> CRDTs give strong eventual consistency, a safety property: any two replicas that have delivered the same updates hold the same state, reached purely through algebraic merge, the semilattice join, with zero coordination. They cannot enforce a global invariant that requires seeing all replicas at once, such as "total inventory ≥ 0" or "unique username". Those still need consensus or single-writer ownership.

A global invariant needs the replicas to agree on one order, and the next section covers the protocols that reach that agreement.

---

## Consensus: Paxos and Raft intuition

*Used to build the linearizable core that locks, leader election and CP stores rest on, and to price it.*

Consensus lets a set of nodes agree on one value, or one ordered log of operations, despite crashes, and that agreement is what every CP store and leader election rests on. Three replicas of a config store must agree whether the database leader is node 1 or node 2. If two replicas answer "node 1" and one answers "node 2", two nodes act as leader at once. **Consensus** is the agreement on a single value, or an ordered log of operations, by a majority of nodes despite failures. If the nodes agree on an ordered log, you can build a linearizable database on top by applying the log deterministically on every replica. Consensus is therefore the foundation of CP systems, leader election and replicated state machines.

### Paxos and Multi-Paxos

Two clients propose different values to the same nodes at the same moment, and without a rule each node might accept whichever arrived first. **Paxos**, the original protocol, is Lamport's. A proposer runs a two-phase protocol with a majority of acceptors: prepare and promise, then accept and accepted. A value is chosen once a majority accepts it. Paxos is correct, and it is notoriously hard to understand and implement.

Running both phases for every log entry is slow, so **Multi-Paxos** elects a stable leader that runs the prepare phase once and then only the accept phase for each entry. Google Chubby and Spanner use Paxos.

### Raft: the same agreement, designed to be understood

**Raft** (Ongaro and Ousterhout, 2014) was designed for understandability, and it splits consensus into three parts, each named by what it protects:

- Leader election picks one leader per term. Nodes are followers, candidates or leaders, and a candidate with an up-to-date log wins a majority vote for a term.
- Log replication makes the leader's entries durable. The leader appends entries, replicates them to followers, and commits an entry once a majority stores it.
- The safety rule keeps committed entries. Election restrictions guarantee that a new leader holds every committed entry.

etcd, Consul, CockroachDB, TiKV, RabbitMQ quorum queues and Kafka's KRaft use Raft.

```mermaid
sequenceDiagram
    participant Client
    participant Leader
    participant Followers as 4 Followers
    Note over Client,Followers: Raft happy path (N=5, majority=3)
    Client->>Leader: write X
    Leader->>Followers: AppendEntries (leader appends to log)
    Followers-->>Leader: >=2 followers ack -> entry committed (leader + 2 = 3)
    Leader->>Leader: applies to state machine
    Leader-->>Client: reply
```

Both protocols need a **majority quorum** of ⌊N/2⌋+1 nodes, so they tolerate ⌊(N-1)/2⌋ failures: 2 of 5, or 1 of 3. They provide linearizable writes through the leader. They are not Byzantine-tolerant: they assume nodes fail by crashing, not by lying, and lying nodes need PBFT or blockchain protocols.

### What it costs: one leader and odd cluster sizes

Consensus buys correctness, one agreed order and no split-brain, and it costs latency of at least 1 round trip to a majority per commit. Write throughput is bounded by the leader, because all writes funnel through it. A cluster also needs a majority alive, so a 2-of-4 partition halts progress. That cost is why clusters use an odd size. 5 nodes tolerate 2 failures. 6 nodes also tolerate only 2 failures, because the majority is 4, and they cost more and are slower. So 3 or 5 is standard.

Raft and Multi-Paxos have comparable performance. Raft wins on understandability and operability, which is why modern systems pick it over Paxos. Use consensus for metadata and configuration (etcd, ZooKeeper), leader election, distributed locks, and the control plane of databases: small, critical state with a low write rate. Do not put the high-throughput data plane behind it, because funneling millions of ops/sec through one Raft leader is a bottleneck. Shard it into per-partition Raft groups, as CockroachDB and TiKV do, or use an AP store.

Consensus fixes one consistency level for all data, and the next section shows stores that let each request choose its own.

---
## Tunable consistency: Dynamo and Cassandra style

*Used to price per-request consistency choices, and the developer burden they move into every query.*

Tunable consistency lets each request pick its own point between freshness and latency, so one store can serve a fast feed read and a careful payment check. A single Cassandra keyspace can serve a low-latency "recent activity" read at `LOCAL_ONE` and a "did this payment already post?" check at `LOCAL_QUORUM`, from the same data, and the application decides which. **Tunable consistency** exposes consistency as a per-operation knob instead of baking one level into the store.

In Cassandra you set a **consistency level** (CL) per query: `ONE`, `TWO`, `QUORUM`, `LOCAL_QUORUM`, `EACH_QUORUM`, `ALL`, plus `LOCAL_ONE`. Combined with replication factor N, choices that satisfy `R + W > N`, such as write QUORUM plus read QUORUM, yield strong-ish reads, and `write ONE + read ONE` is the fastest and most eventual. Discord has run Cassandra and later ScyllaDB for trillions of messages with quorum reads and writes.

DynamoDB exposes a simpler switch. Eventually consistent reads are the default, cost about half as much, and have lower latency. Strongly consistent reads, requested with `ConsistentRead`, reflect all prior writes and cannot be served from all AZs. DynamoDB also offers transactions (`TransactWriteItems`) and global tables, which replicate a table across regions. In their default mode, multi-Region eventual consistency, global tables replicate asynchronously with last-writer-wins, so cross-region reads are eventual. A second mode, multi-Region strong consistency, provides strongly consistent reads across Regions and pays cross-region latency on every write. It needs three Regions, either three full replicas or two replicas plus a witness.

### What it costs: every query is a correctness choice

One storage system serves many workloads, and you pay for consistency only where you need it, request by request, which makes tunable consistency the most flexible point in the design space. The burden moves to developers. Every query is a correctness decision, and a wrong CL is a subtle bug: reading at `ONE` after writing at `ONE` can miss your own write. Reasoning about correctness becomes non-local.

Tunable consistency is still not linearizable in general, because of sloppy quorums and read-repair races. For the rare compare-and-set that needs linearizability, Cassandra added LWT (lightweight transactions), which run Paxos at much higher latency: 4 round trips in the original implementation. Cassandra 4.1's Paxos v2 cuts an uncontended LWT write to two round trips.

The three multi-datacenter levels are a classic multi-region trade-off. `LOCAL_QUORUM` keeps latency low by staying in-region, and a whole-region outage can lose recent writes. A `LOCAL_QUORUM` read in a second region touches only that region's replicas, which receive the first region's writes asynchronously, so it can miss a write acknowledged there moments earlier. `QUORUM` counts replicas across all datacenters. `EACH_QUORUM` requires a quorum in every DC, which gives strong cross-region writes at high latency and low availability.

If one store can sit at different points per request, a single CP or AP label cannot describe it, and the next section lists the other reasons the label fails.

---

## Why CP versus AP is an oversimplification

*Used to replace a store-wide CP or AP label with a statement about one operation under one failure.*

Calling a database CP or AP hides what matters, because the same database answers differently depending on configuration, operation and failure. MongoDB with `w:1` and reads from secondaries behaves AP-ish. The same MongoDB with `w:majority` and `readConcern:linearizable` behaves CP. Martin Kleppmann's post "Please stop calling databases CP or AP" makes the case, and the reasons below each answer one question: what does the label leave out?

Two reasons concern when the choice applies:

- The choice only exists during a partition. CAP says nothing about the 99.9% of the time there is no partition. A CP database refuses service only on the minority side and only while a partition is active, which is why PACELC, which describes normal operation, is the more honest framing.
- Latency is the omitted variable. In practice you rarely hit a clean partition; you hit slowness. The everyday engineering trade is consistency against latency, PACELC's else-branch. Within a timeout, a node that is merely slow is indistinguishable from a partitioned one. So a CP system under load can look unavailable, and an AP system can look consistent when replication happens to keep up.

Two reasons concern which system the label describes:

- A system is not one point. Its behavior depends on configuration and even on the operation, as the MongoDB pair shows. Cassandra is AP by default, and a `QUORUM/QUORUM` path or an LWT is CP-ish for that request. The label describes a default.
- CAP's C is only linearizability, and its A is a very strict total availability. Many real systems provide useful guarantees, such as causal, session, or serializable-but-not-linearizable, that CAP's binary vocabulary cannot name. A store can be unavailable under CAP's strict definition yet perfectly useful, or "available" yet returning data too stale to use.

One reason concerns the theorem itself. Gilbert and Lynch proved the impossibility for a narrow formal model: an asynchronous network, total availability and single-object linearizability. Real partitions are messy, being asymmetric, partial, transient or one-way. GC pauses and slow disks look like partitions and availability is a spectrum, such as 99.9 versus 99.999.

Classify the operation on a data class under a specific failure mode. "For the balance-decrement path we require linearizable writes, so under a partition that path is unavailable on the minority side; for the catalog read path we accept staleness, so it stays available." That sentence says more than any CP or AP label.

Classifying operations needs the exact guarantees of the stores that run them, which the next section gives store by store.

---

## Consistency of real systems

*Used to cite each named store's actual guarantees, defaults and conflict handling when choosing one.*

Real stores rarely match their folk labels, and the gaps sit in defaults, in which replica serves a read, and in how conflicts resolve. DynamoDB is the common example. Its name comes from the 2007 Dynamo paper, and its design does not.

The 2007 Dynamo paper and the DynamoDB service share a name and little else. The paper describes the archetypal AP store: leaderless, sloppy quorums, vector clocks, and client-side or merge-side conflict resolution. It deliberately chose availability and made the application reconcile siblings. DynamoDB the service differs and is often misdescribed. It runs a single leader per partition, replicated across 3 AZs. It offers eventually consistent reads by default and strongly consistent, read-after-write reads on request, served from the leader replica in the same region. It provides ACID transactions (`TransactWriteItems`/`TransactGetItems`) and conditional writes for compare-and-set. Global tables are multi-region active-active. In the default eventual mode they resolve conflicts with last-writer-wins and are eventually consistent across regions, and the multi-Region strong consistency mode gives strongly consistent reads across three Regions. So DynamoDB sits closer to PA/EL by default and is tunable to EC per request within a region.

Cassandra and ScyllaDB are leaderless, with a tunable per-query consistency level over replication factor N. The default posture is PA/EL. Settings with `R+W>N`, such as `QUORUM/QUORUM` or `LOCAL_QUORUM/LOCAL_QUORUM`, give strong-ish reads and still fall short of linearizability. For a linearizable compare-and-set, Cassandra offers LWT through Paxos, at ~4 round trips in the original implementation. Conflicts resolve by LWW on each cell's timestamp, so clock skew and lost concurrent writes are real risks. `LOCAL_QUORUM` stays in-region, and `EACH_QUORUM` requires a quorum in every DC.

Google Spanner shards data, and each shard is a Paxos group. It provides strict serializability globally, marketed as external consistency. The mechanism is TrueTime, a GPS- and atomic-clock-backed API that returns a bounded time interval `[earliest, latest]` with uncertainty ε of a few ms. On commit, Spanner runs commit-wait: it waits out ε so that no later transaction can be assigned an earlier timestamp. Writes therefore pay a few ms of extra latency for globally correct real-time ordering. Spanner is PC/EC, and its read-only transactions at a timestamp are lock-free.

CockroachDB is an open-source, Spanner-inspired store with a Raft group per range and serializable isolation (SSI) by default. Without atomic clocks it uses NTP plus a configured maximum clock offset. Uncertainty intervals and read restarts then preserve serializability across that offset. It does not guarantee full linearizability or strict serializability across all keys the way TrueTime does: it targets serializable isolation plus single-key linearizability. A node crashes on purpose, to preserve safety, when its clock is out of sync with at least half of the other nodes by 80% of the maximum offset. CockroachDB is PC/EC-ish.

MongoDB runs a single primary per replica set, with a tunable write concern (`w:1` up to `w:majority`) and a tunable read concern (`local`, `majority`, `linearizable`, `snapshot`). Causal-consistency sessions use cluster time to give read-your-writes and monotonic reads. With `w:majority` and `readConcern:majority` it is CP-leaning (PC/EC), and relaxed concerns move it toward availability and latency. Multi-document ACID transactions exist since 4.0.

ZooKeeper, etcd and Consul are consensus-backed, with ZAB or Raft, and their writes are linearizable. Their reads differ:

- ZooKeeper reads are not linearizable by default, because a follower can serve a slightly stale read. Issue a `sync` before the read to get a linearizable one.
- etcd reads are linearizable by default. The leader confirms it still leads through ReadIndex before answering. A serializable read is an opt-in that a follower can serve, and it may be stale.

All three hold small, critical CP control-plane state.

Riak is the closest production heir to the Dynamo paper: leaderless, N/R/W, and vector clocks that surface siblings. Plain vector clocks grow with every client that writes. **Dotted version vectors** are vector clocks that attach a per-write "dot", so causality is tracked accurately per key without the vector growing unboundedly. Riak also ships native CRDT data types (counters, sets, maps, registers, flags) for automatic convergence, and it is AP by default.

| System | Default posture | Strongest available | Conflict handling | Notable mechanism |
|---|---|---|---|---|
| DynamoDB (service) | PA/EL | EC read + ACID txn (in-region) | LWW (global tables) / conditional writes | leader-per-partition, 3-AZ |
| Cassandra/Scylla | PA/EL | LWT (Paxos, linearizable CAS) | LWW by cell timestamp | tunable CL, `R+W>N` |
| Spanner | PC/EC | strict serializability | 2PC + Paxos, single-writer | TrueTime + commit-wait |
| CockroachDB | PC/EC-ish | serializable (SSI) | Raft per range, MVCC | max-clock-offset, read restarts |
| MongoDB | tunable (PC/EC w/ majority) | linearizable read / ACID txn | single primary | write/read concerns |
| etcd/ZooKeeper | PC/EC | linearizable | consensus (no conflicts) | Raft / ZAB; ZK stale reads sans `sync` |
| Riak | PA/EL | causal (CRDTs) | vector clocks / CRDTs | dotted version vectors |

With each store's guarantees pinned down, the next section matches data classes to the guarantee each one needs.

---

## Choosing consistency: banking, feed, cache, and more

*Used to assign each data class its guarantee and mechanism, which the trade-off guide then summarizes.*

A product needs several consistency levels at once, and each data class gets the cheapest guarantee its failure cost allows. On the 200M-DAU timeline, a like count off by 3 for two seconds harms no one, while a payment debited twice is a refund, a support ticket and possibly a regulator. Decompose the system by data type and justify each choice.

### Money, inventory and coordination: the strong core

A transfer retried after a timeout must not debit the account twice. Banking, payments and ledgers need strong consistency: strict serializability, CP. Double-spending, lost debits and negative balances are unacceptable. Use consensus-backed or synchronously replicated storage, require majority writes, and prefer serializable transactions for transfers. You accept higher latency and writes that fail during partitions, because correctness dominates. A common modern pattern is an **event-sourced ledger**, which stores every change as an append-only, immutable event, plus idempotency keys that make retries safe. The money movement often sits behind a strongly consistent core such as Spanner or CockroachDB, while derived views are eventual. Stripe uses idempotency keys for safe retries.

Inventory, seat booking and limited stock need strong-ish consistency, often CP for the decrement, because overselling is a real cost. Use strong consistency, or a consensus or conditional write such as a DynamoDB conditional `UpdateItem`, on the critical decrement, and eventual consistency for the browse and catalog view. Some systems deliberately allow slight oversell and reconcile with AP plus compensation, when the business tolerates it.

Config, service discovery, leader election and locks need linearizability, CP. A stale config or two leaders is catastrophic. Use etcd, ZooKeeper or Consul, which run Raft or Paxos. The data is small, the write rate is low, and correctness outweighs everything else, which is the textbook consensus use case.

### Feeds, caches and messages: the tolerant surface

An author's new post on the 200M-DAU timeline can reach followers a few seconds late without harm. Social feeds, timelines, likes and view counts take eventual consistency, AP. Availability and latency dominate at massive scale. Use eventual replication, CRDT counters for likes and views, and read-your-writes for the author, who must see their own post immediately, through a sticky session or "write to your own cache". Fan-out and feed generation run asynchronously. Twitter and Meta timelines are eventual.

A cache is eventual by design, with a freshness policy. Caches are intentionally stale. The design question is the invalidation or expiry strategy, such as TTL, write-through, write-back or cache-aside, and how long an inconsistency window the product tolerates. For read-your-writes, invalidate or update the cache on write. Never treat a cache as a source of truth for data that needs strong consistency.

Messaging and chat need causal consistency plus per-conversation ordering. Messages within a conversation must be causally ordered, and different conversations are independent. Add read-your-writes so the sender sees their own message. Discord and WhatsApp scale this with sharded, ordered logs.

### Patterns that set a consistency boundary

Five architectural patterns each draw a line between a strong side and an eventual side, and they differ in where the line falls:

- **CQRS** (Command Query Responsibility Segregation) separates the write model, which can be strongly consistent, from the read models, which are materialized, eventually consistent projections. You accept read-side staleness for read scalability.
- Event sourcing plus CDC (Change Data Capture) makes the log of events the source of truth, and downstream stores, search indexes and caches become eventually consistent views updated through CDC, for example Debezium and Kafka. It suits audit and rebuild. Every consumer must handle lag and out-of-order, at-least-once delivery, which means idempotency.
- The outbox pattern avoids an inconsistent dual write to the database and the message bus. The service writes the event to an outbox table in the same transaction as the state change, then a relay publishes it, trading a little latency for consistency between state and events.
- Cell-based architecture partitions the whole stack into isolated cells to bound blast radius. Consistency stays strong within a cell and eventual across cells, which limits the scope that needs coordination.
- Edge, CDN and vector-DB (RAG) reads come from globally replicated read caches and embeddings, which are inherently eventual. Freshness, meaning index or embedding lag, is the trade-off you manage for low-latency global reads.

Three properties of a data class decide its guarantee:

1. The cost of a stale or lost read or write. A high cost points to strong consistency and CP. A low cost points to eventual consistency and AP.
2. The latency and availability budget. A tight or global budget pushes toward eventual consistency, session guarantees and LOCAL_QUORUM. A loose budget can afford consensus.
3. Whether conflicts can be auto-merged. Where they can, as for counts and sets, use a CRDT. Where they cannot, as for money, use serializable transactions or a single writer.

Those per-class answers compress into one decision table, which closes the file.

---

## Trade-offs and when to use what

*Used as the one-page decision guide that the earlier sections justify.*

A consolidated decision guide:

| Requirement | Pick | Why / cost |
|---|---|---|
| Never wrong balance, transfers | Strict serializability (Spanner, CockroachDB, sync SQL) | Correct; pay commit latency + partition-time write failures |
| Config, locks, leader election | Linearizable via consensus (etcd, ZooKeeper) | Small critical state; majority must be alive |
| Global low-latency writes, tolerant data | AP eventual (Cassandra, DynamoDB) | Always-on, fast; stale reads + conflict handling |
| Per-request control | Tunable CL (Cassandra, Dynamo) | Flexible; dev must choose correctly each query |
| Concurrent adds/removes must not lose | Vector clocks or CRDT | No lost writes; metadata + merge complexity |
| Counters, collaborative editing, offline | CRDT | Auto-converge; metadata overhead, must fit CRDT model |
| "See my own edit" on eventual store | Session guarantees (RYW/monotonic) | Cheap UX fix; sticky routing / version tokens |
| Ordered comments/messages, still available | Causal consistency | Best AP can do; dependency tracking, no total order |
| Read-heavy scale, tolerate lag | CQRS + eventual read models / CDC | Read scalability; staleness + idempotency work |

Five trade-off axes run under every row of that table:

- Consistency against latency, PACELC's else-branch: stronger reads and writes cost round trips.
- Consistency against availability, CAP's partition branch: during a partition you cannot have both.
- Coordination against throughput and scalability: leaders and quorums become bottlenecks, and leaderless, eventual designs scale more evenly.
- Simplicity against flexibility: one global consistency level is simple to reason about, and per-request or per-data-class levels are flexible and easy to get wrong.
- Metadata and complexity against correct merges: LWW is cheap and lossy, and vector clocks and CRDTs are correct and heavier.

The whole system is almost never CP, and almost never AP. Decompose by data class. Keep the small critical core strongly consistent with consensus. Make the large tolerant surface eventually consistent, with session guarantees for the user experience. Resolve conflicts with CRDTs where they auto-merge and with transactions where they cannot, and name the latency and availability price of each.

---

## Common interview follow-up questions

1. "You said this store is CP. What exactly happens to a client on the
   minority side of a partition?" (It gets errors/timeouts; writes are
   rejected to avoid split-brain.)
2. "Is `R + W > N` the same as linearizability? Why not?" (No. Sloppy
   quorums, concurrent writes, and read-repair races still allow anomalies.)
3. "Why is CA not a real option?" (Partitions are unavoidable; CA only holds
   for single-node or no-partition assumptions.)
4. "Difference between linearizability and serializability? Which does a bank
   transfer need?" (Single-object recency vs multi-object isolation; a
   transfer needs strict serializability.)
5. "Cassandra QUORUM read after QUORUM write: is that strong consistency?"
   (Strong-ish/quorum consistency, not full linearizability; LWT/Paxos needed
   for true CAS.)
6. "Your users report seeing their profile edit disappear on refresh. Fix?"
   (Read-your-writes: route to primary or use version tokens / sticky replica.)
7. "How do you resolve two concurrent writes to a shopping cart without losing
   items?" (Not LWW. Use a merge/CRDT set or vector-clock siblings.)
8. "How many node failures does a 5-node Raft cluster tolerate, and why odd?"
   (2 failures; even sizes don't improve fault tolerance but cost latency.)
9. "Design a globally-available like button that never loses a like." (CRDT
   PN-counter, eventual, per-region aggregation.)
10. "When would you deliberately choose eventual consistency for money-adjacent
    data?" (Derived views/reporting; keep the ledger strong, projections
    eventual with reconciliation.)
11. "What does Spanner buy with TrueTime and what does it cost?" (External /
    strict-serializable consistency globally; costs commit-wait latency.)
12. "How does the outbox pattern prevent dual-write inconsistency?" (Event and
    state written in one transaction; relay publishes asynchronously.)

## References

- Eric Brewer, "CAP Twelve Years Later: How the 'Rules' Have Changed," IEEE
  Computer, 2012.
- Seth Gilbert & Nancy Lynch, "Brewer's Conjecture and the Feasibility of
  Consistent, Available, Partition-Tolerant Web Services," 2002 (the CAP
  proof).
- Daniel Abadi, "Consistency Tradeoffs in Modern Distributed Database System
  Design" (PACELC), IEEE Computer, 2012; and his blog "Problems with CAP."
- Martin Kleppmann, *Designing Data-Intensive Applications* (DDIA), O'Reilly:
  Ch. 5 (Replication), 7 (Transactions/Isolation), 9 (Consistency &
  Consensus). Also his "Please stop calling databases CP or AP" post.
- Werner Vogels et al., "Dynamo: Amazon's Highly Available Key-value Store,"
  SOSP 2007.
- Diego Ongaro & John Ousterhout, "In Search of an Understandable Consensus
  Algorithm (Raft)," USENIX ATC 2014; raft.github.io visualization.
- Leslie Lamport, "Paxos Made Simple," 2001; "Time, Clocks, and the Ordering
  of Events" (logical clocks), 1978.
- Leslie Lamport, "How to Make a Multiprocessor Computer That Correctly
  Executes Multiprocess Programs," 1979 (sequential consistency).
- Maurice Herlihy & Jeannette Wing, "Linearizability: A Correctness Condition
  for Concurrent Objects," ACM TOPLAS, 1990 (linearizability and its locality).
- Prince Mahajan, Lorenzo Alvisi & Mike Dahlin, "Consistency, Availability, and
  Convergence," UTCS TR-11-22, 2011 (real-time causal as the ceiling for
  always-available systems); Lloyd et al., "Don't Settle for Eventual" (COPS,
  causal+), SOSP 2011.
- Corbett et al., "Spanner: Google's Globally-Distributed Database," OSDI 2012
  (TrueTime, external consistency).
- Shapiro et al., "Conflict-free Replicated Data Types (CRDTs)," 2011.
- Evan Wallace, "How Figma's multiplayer technology works," Figma blog, 2019
  (CRDT-inspired, server-authoritative merging).
- Alex Xu, *System Design Interview* Vol. 1 & 2, and ByteByteGo blog/newsletter
  (CAP, consistency, Dynamo-style stores, consensus).
- donnemartin/system-design-primer (GitHub): Consistency patterns,
  Availability patterns sections.
- AWS: "Amazon S3 now delivers strong read-after-write consistency" (Dec 2020);
  DynamoDB Developer Guide (read consistency, transactions, global tables and
  their MREC and MRSC consistency modes); "Amazon DynamoDB global tables with
  multi-Region strong consistency is now generally available" (Jun 2025);
  Amazon Builders' Library ("Challenges with distributed systems").
- Apache Cassandra docs: consistency levels, lightweight transactions, and
  hinted handoff (`max_hint_window`, the 4.1+ name of `max_hint_window_in_ms`); CEP-14 "Paxos Improvements" (Paxos v2,
  Cassandra 4.1); CASSANDRA-13910 (removal of `read_repair_chance`);
  ScyllaDB docs.
- etcd docs, "KV API guarantees" (linearizable reads by default, opt-in
  serializable reads); MongoDB manual, "Write Concern" (implicit default
  `w: majority`).
- Jepsen.io (Kyle Kingsbury): consistency-model analyses and the
  "Consistency Models" map (jepsen.io/consistency).
- YouTube: ByteByteGo "CAP Theorem" and "Data Consistency" explainers; Gaurav
  Sen "CAP Theorem"; Hussein Nasser database/consistency videos; Martin
  Kleppmann's distributed systems lecture series; "Jordan has no life" DDIA
  walkthroughs.
