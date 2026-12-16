# CAP Theorem and Consistency Models

An author publishes a post and refreshes the timeline. Her new post is missing because the refresh reached a replica that has yet to apply the write. At 200 million daily users, the timeline handles about 8,000 peak writes and 80,000 peak reads per second. Routing every read to the leader would put all that read traffic on one machine. The same product also has a payments ledger, where a stale balance can lead to a wrong authorization. What should each read or write guarantee, and what does the system pay to keep that promise?

The previous topic left one more case open. A quorum read returns `v0` while a write of `v1` is in flight, even though `R + W > N`. That read can be legal. A later read that goes backward after someone has already seen `v1` is the violation. [Quorums and in-flight writes](#where-it-breaks-a-write-that-is-still-in-flight).

> [!TIP]
> Reading map. Allow about 64 minutes for the full guide. For a first pass, read from CAP through the consistency models, then follow the quorum example. You can skip the CRDT catalog and store-by-store details until you need to choose an implementation.

---

## CAP theorem fundamentals

A payments database has two replicas in Virginia and one in Oregon. The link between the regions fails. Virginia can still accept a debit if its two replicas can form a majority. Oregon has the old balance and cannot tell whether a debit just happened. Oregon can answer from its own copy, or it can refuse the read when it cannot establish which balance is current.

The **CAP theorem** says a replicated service cannot guarantee both of the following for every request while replicas are cut off from one another.

| Letter | What it means here | What it means for Oregon |
| --- | --- | --- |
| C, consistency | Operations behave as if they used one up-to-date copy. For a register, a read that starts after an acknowledged write sees that write or a later one. This guarantee is called linearizability. | A read after the debit cannot return the earlier balance. |
| A, availability | Every request to a non-failing node eventually completes successfully under the service's interface. A timeout or refusal caused by the partition gives up availability for that request. | Oregon must answer even if it cannot contact Virginia. |
| P, partition tolerance | The service has defined behavior when messages between nodes fail to arrive. | The design must account for the broken link. |

```mermaid
flowchart TD
    Link["Virginia and Oregon lose contact"] --> Read["Client asks Oregon for the balance"]
    Read --> Choice{"What does Oregon promise?"}
    Choice -->|"Preserve linearizability"| C["Wait or reject if it cannot safely read"]
    Choice -->|"Keep the read available"| A["Return local balance, possibly stale"]
```

A long garbage collection pause or a severely delayed message can look like a broken link to another node. The phrase “pick two of three” obscures the decision. A multi-node system can supply consistency and availability while it can communicate. Its design still needs to say what happens when communication fails. “CA” can describe a single copy or a model that assumes communication never partitions.

### Choose the behavior for the affected operation

A **CP** operation preserves linearizability by refusing or delaying work it cannot perform safely. In a majority-replicated SQL system, an isolated leader may stop accepting writes or step down. The majority side can continue when it has a valid leader and enough replicas. Consensus-backed operations in systems such as etcd, ZooKeeper, HBase, MongoDB with suitable read and write settings, and Spanner use this kind of protection. Read modes vary by product.

An **AP** operation keeps serving through the partition and can return stale data or accept conflicting writes. In the original Dynamo design, reachable nodes could hold writes for unavailable home replicas. The replicas later replay the writes and reconcile conflicting versions. Riak, Cassandra, CouchDB, and the eventual paths in DynamoDB are examples of designs that favor availability for some operations. Each still has its own conditions for accepting a request. [How hinted handoff works](#hinted-handoff-holding-a-write-for-a-replica-that-is-down).

Compare the cost of refusing the operation with the cost of returning an outdated or conflicting value. A lock, inventory decrement, or balance authorization may have to wait. A catalog read, view count, telemetry update, or shopping-cart edit can often continue with a clear rule for repair. The consistency choice also affects latency while the network is healthy.

---

## PACELC theorem

A Cassandra read at `ONE` needs one replica response. With three replicas, `QUORUM` needs two. A slow second reply can delay a quorum read even when every link works. A system may pay for coordination on its normal request path as well as during a failure.

**PACELC** names the two choices separately. If there is a Partition, choose between Availability and Consistency. Else, with normal communication, weigh Latency against Consistency. The second choice covers work such as quorum round trips, consensus, and waiting for another replica to apply a write. Some session guarantees can be served locally when a replica already has the needed version.

```mermaid
flowchart TD
    Q{"Can the required replicas communicate?"}
    Q -->|"Partition"| P{"Which guarantee does the operation favor?"}
    Q -->|"Normal operation"| E{"Does the operation wait for coordination?"}
    P --> PA["PA, continue and allow divergence"]
    P --> PC["PC, preserve consistency and possibly refuse"]
    E --> EL["EL, reply sooner and allow weaker reads or writes"]
    E --> EC["EC, pay coordination or commit latency for a stronger guarantee"]
```

### The precise reading: two independent branches

A partition policy leaves the healthy policy open. A system can serve a nearby copy in normal operation and still enforce a rule about which side may accept writes during a partition. A system could also coordinate normally and switch to a weaker mode when coordination fails. For CAP's guarantee, C means linearizability. PACELC also helps compare systems that enforce a more specific ordering promise, so name the exact promise alongside the label.

| Path or historical example | Partition behavior | Normal behavior |
| --- | --- | --- |
| Original Dynamo or low-consistency Cassandra operations | Favor availability where the configured operation can proceed | Favor nearby, lower latency responses. This is the PA/EL corner. |
| Spanner or synchronous PostgreSQL with a fenced primary and appropriate read routing | Preserve the configured consistency guarantee | Pay for replication or other coordination. These paths illustrate PC/EC. |
| MongoDB configured with majority writes and linearizable primary reads | Enforce the guarantee even when a request must fail | Pay for confirmation. This path is PC/EC. |
| Yahoo PNUTS, also called Sherpa | Preserve the per-record update timeline and restrict writes that cannot reach its authority | Serve some reads from nearby, possibly older versions. Abadi uses it as a PC/EL example. |
| MongoDB as described in Abadi's 2012 classification | The historical design favored availability during failures | The historical classification put it in PA/EC. Current behavior depends on the operation and settings. |

MongoDB now uses `w: "majority"` as the implicit default write concern for most deployments. Certain arbiter configurations are an exception. Write concern alone leaves the read guarantee open. Cassandra's overlapping `QUORUM` reads and writes pay for more replicas on both paths, but that overlap alone does not provide linearizability.

Spanner combines synchronous replication with **commit-wait**. Its clock reports an interval of possible current times. Spanner waits until the chosen commit timestamp is certainly in the past before acknowledging. The wait can be on the order of a few milliseconds, depending on clock uncertainty and how much waiting overlaps other commit work. This is a normal-operation cost paid for external consistency. [TrueTime and distributed SQL](/study/system-design/databases-sql-nosql-sharding-replication#newsql-and-distributed-sql-spanner-cockroachdb).

---

## Strong versus eventual consistency spectrum

A DNS record changes from one address to another. A resolver that cached the old record just before the change can keep returning it for almost five minutes under a 300-second time to live (TTL). Another resolver may already return the new address. Once the old copies expire and resolvers fetch the unchanged new record, they agree. DNS caching illustrates temporary disagreement followed by convergence.

At the stronger end, a client reads immediately after an acknowledged write and the service returns that write or a later one. **Strong consistency** is a broad phrase. In this guide it usually means linearizability. It gives clients one order of operations that agrees with real time. A leader that can confirm its authority or a quorum protocol can provide that shared view. Synchronous replication by itself still needs rules about which replicas may answer reads.

With **eventual consistency**, replicas can answer differently while updates are propagating. If updates stop and the system eventually delivers and reconciles the changes, the copies converge. In the meantime a read may be stale or go backward across replicas. A replication log, gossip between peers, or background repair can spread changes without making the first response wait for every copy.

```mermaid
flowchart TD
    L["Linearizability respects real-time order"] --> S["Sequential consistency agrees on one order"]
    S --> C["Causal consistency orders dependent operations"]
    C -.-> G["Session ordering protects one client's view"]
    E["Eventual consistency promises convergence"] -.->|"Can also offer"| G
```

The solid arrows compare ordering guarantees. Convergence is a separate promise about how replicas end up. Session guarantees can be picked independently, and increasing quorum sizes changes which copies a request consults. Neither fits into a single mandatory ladder of database settings.

In December 2020, Amazon S3 switched from its prior mix of consistency guarantees to strong read-after-write behavior for object operations such as GET after a PUT or DELETE, and for LIST. A bank can use strong transactions for its ledger and let the recent-transactions feed catch up later. The shopping cart in the original Dynamo paper accepted temporary divergence and merged versions.

For the ledger, a stale read can produce a wrong decision. The service pays coordination latency and may refuse work during a partition. For the feed, a short delay is acceptable. Local or asynchronous reads can serve more traffic, and the application needs a way to handle stale copies. The most visible stale read is often the one that hides a user's own write.

---

## Session and client-centric consistency guarantees

You change your profile name to “Ana” and reload. The response still shows the old name. The write succeeded, but the next read went to a replica that had yet to apply it. A **session guarantee** constrains what one client's operations can observe. Other clients may still see a different version.

| What the user does | Promise | How an application can keep it |
| --- | --- | --- |
| Changes a name, then reloads | **Read-your-writes** means a later read includes the effect of the user's prior write or a version that supersedes it. | Route to the primary or a replica known to have the write. |
| Sees a comment, then refreshes again | **Monotonic reads** prevent a return to a version older than one the session already observed. | Carry a minimum-version token or stay on the same replica while its applied state can only advance. |
| Sets a status to “away,” then “back” | **Monotonic writes** preserve the order of a client's writes. | Send them through one ordering authority or enforce a session sequence number. |
| Reads a question, then posts an answer | **Writes-follow-reads** put the new write after what the client read. | Carry the question's version as a dependency of the answer. |

```mermaid
sequenceDiagram
    participant U as User
    participant P as Primary
    participant R as Read replica
    U->>P: Change name to Ana
    P-->>U: Commit at position 42
    U->>R: Read profile, minimum position 42
    Note over R: Replica has only applied through 41
    P-->>R: Apply position 42
    R-->>U: Return current profile
```

A **log sequence number (LSN)** identifies a position in a replication log. In the example, the client carries a token for position 42. A replica can wait until it applies that position, or the request can fall back to the primary. A cookie can carry such a token, which needs to identify the right log or shard. Waiting adds latency. Falling back consumes primary capacity.

Sticky routing reduces the chance of moving from a fresh replica to a lagging one. It also gives the load balancer fewer places to put the session. The pinned replica still has to be current enough to show the write. If it fails, the replacement may be behind. A service that promises read-your-writes has to wait, fall back to a sufficiently current replica, or report that it cannot serve the read. Serving the old value would break the promise. [What a stale replica shows the user](/study/system-design/databases-sql-nosql-sharding-replication#what-a-stale-replica-shows-the-user).

Session guarantees make a feed or profile feel coherent without making every client wait for one global view. A reply that depends on another user's question needs a related promise across clients.

---

## Causal consistency

Ana posts “When does the class start?” Ben sees her post and replies “At 10.” A replica can receive the reply before the original post. It should hold the reply until it can show the question. A different question posted independently can appear before or after Ana's question.

**Causal consistency** preserves the order of dependent operations. We say A **happens before** B when B could have been influenced by A. A client's own operation order, a message that another node receives, and a read that observes a write can all carry a dependency. Dependencies also pass through a chain. If A influenced B and B influenced C, C depends on A.

```mermaid
flowchart TD
    A["Ana writes the question"] --> B["Ben reads the question"]
    B --> C["Ben posts the answer"]
    C --> R{"Has this replica applied the question?"}
    R -->|"No"| H["Keep the answer pending"]
    H -->|"Question arrives"| V["Make the answer visible"]
    R -->|"Yes"| V
```

A store can attach dependency metadata to each write and delay visibility until the receiving replica has applied the dependencies. This can avoid a global leader or voting round for every write. During a partition, a replica can keep working with dependencies it already has. A client that moves to a replica missing its history may have to wait or use another replica. Availability claims depend on how the implementation handles that case.

COPS combines causal ordering with convergent conflict handling under the name **causal+**. Work by Mahajan, Alvisi, and Dahlin identifies a related ceiling for real-time causal consistency under its formal availability and convergence assumptions. The practical lesson is that coordination-free designs can keep cause before effect while letting independent operations proceed. Capturing dependencies costs metadata and processing. Concurrent updates still need a merge rule. COPS and Bayou are research examples of causally aware replication. Comments, chat, collaboration, and social graphs often benefit from the same ordering idea.

### Which clock captures causality

Two unrelated messages carry timestamps 3 and 5. A lower number alone cannot tell a receiving replica whether message 5 depends on message 3.

A **Lamport clock** is a logical counter. A node advances its counter for each event. On receipt of a message, it moves past both its own count and the received count. If A happens before B, then `L(A) < L(B)`. The inequality can also hold for concurrent events. A node ID can break timestamp ties to give one deterministic total order, which is useful for ordering versions. That order still does not reveal which events depend on each other.

A **vector clock** keeps a counter for each participant it tracks. Comparing the counters can tell whether one version includes the history of another or whether the histories diverged. Explicit dependencies and version vectors can serve the same detection purpose. A vector can grow as more writers participate, so implementations often compress this metadata or track a smaller set of writers. [Comparing two vector clocks](#vector-clocks-detecting-the-conflict).

MongoDB causal sessions use operation and cluster times to carry session progress. With the supported majority read and write concerns, they can provide the four session guarantees. Those guarantees protect causal dependencies. A consistent order for every pair of concurrent operations requires a stronger model.

---

## Sequential consistency and the model hierarchy

Alice appends post P1 to a shared feed and receives an acknowledgment at `t=1`. Bob starts appending P2 at `t=2`. Bob's request has no dependency on Alice's post. Two readers later fetch the feed and both see both posts. Could P2 appear before P1? Under **sequential consistency**, yes. Every client's observations must fit the same ordering, and that ordering must preserve each client's own program order. It can put Bob before Alice.

```mermaid
flowchart TD
    Real["Wall clock: P1 completes before P2 starts"] --> L["Linearizable log: P1 then P2"]
    Real --> S{"Sequentially consistent log, for reads that see both posts"}
    S --> A["Both readers see P1 then P2"]
    S --> B["Both readers see P2 then P1"]
```

| Order shown by two reads that contain both posts | Linearizability allows it? | Sequential consistency allows it? |
| --- | --- | --- |
| Both see `P1, P2` | Yes | Yes |
| Both see `P2, P1` | No. P1 finished before P2 began. | Yes. Both can use one order. |
| One sees `P1, P2` and the other sees `P2, P1` | No | No. The two full results cannot come from the same append-only log. |

The table compares reads that both contain the complete two-post sequence. A sequentially consistent read can also see only a prefix of that sequence. Its place in the shared order can be earlier than one or both appends, even if it starts later by the wall clock.

In the example each writer had one operation. If Alice appends P3 after P1, every sequentially consistent order must put P1 before P3. Bob's P2 can still appear before, between, or after Alice's two posts, as long as the rest of the observations fit that order.

| Model | Ordering promise | Can a design keep serving all partitioned replicas? |
| --- | --- | --- |
| Linearizable | One legal order that preserves real time and each client's program order | No in the general CAP setting |
| Sequential | One legal order that preserves each client's program order | No in general. A shared order can force some operations to wait during a partition. |
| Causal | Preserve dependencies. Concurrent operations can appear in different orders. | Possible under the model's assumptions about access to dependencies |
| Eventual | Replicas converge when updates stop and communication resumes | Possible when the application accepts temporary divergence |

Real-time order means that if A finishes before B starts, A must appear first. Sequential consistency drops that cross-client time constraint and keeps one legal interleaving. Causal consistency preserves the dependencies that explain what each client saw. Eventual consistency by itself promises convergence without specifying an interim order.

Herlihy and Wing showed that linearizability is **local**. If each independently specified object is linearizable, their combined history is linearizable. A set of individually sequentially consistent objects may fail that same composition test.

Start with `x=0` and `y=0`. Alice writes `x=1`, then reads `y=0`. Bob writes `y=1`, then reads `x=0`. Each key viewed alone can place its read before its write. Putting the keys together creates a cycle. Alice's write comes before her read of `y`, which comes before Bob's write. Bob's write comes before his read of `x`, which comes before Alice's write. No single order can satisfy the cycle.

### What it costs: why stores skip the middle rung

Imagine a lock release finishes on Alice's client. Bob then reads the lock from another client. A sequentially consistent history can place Bob's read before the release and return “held.” The service may already be paying to maintain one shared order, yet it gives up the real-time property that a lock reader needs.

Systems often choose linearizability for locks or leadership, or use causal ordering and eventual convergence when local availability matters. Sequential consistency also appears in shared-memory programming and CPU memory-model discussions, where program order is central. A recorded history lets us test which of these promises an implementation actually kept.

---

## Testing and violating consistency models

A client completes `write(x, 1)`. A second client then starts `read(x)` and gets `0`. Record the operation, its client, its start and finish times, and its result. The resulting **history** is the input to a consistency checker. If no legal order explains it, the history is evidence of a violation.

Jepsen, created by Kyle Kingsbury, runs concurrent clients and can introduce faults such as network partitions while recording results. Its Knossos checker uses a Wing–Gong-style search for linearizability. The search tries to place each operation at a point between its invocation and response. The possible histories grow quickly. In general, checking linearizability is computationally hard, so tools often check bounded histories or exploit the shape of the workload.

A **safety property** rules out a bad outcome. A finite history can disprove it. The evidence differs by guarantee.

| Guarantee | What the checker looks for | A failing observation |
| --- | --- | --- |
| Linearizability | One legal order that respects real time. A register read must return the last write in that order. | A read returns an older value after a later write is complete, with no intervening operation that could explain it. |
| Sequential consistency | One legal order that respects each client's program order. | Every candidate order contradicts at least one client's observations. |
| Causal consistency | The happens-before graph from program order, observed writes, and other tracked dependencies. | A client sees the answer without the question on which it depends. |
| Read-your-writes and monotonic reads | The versions written or seen by each client. | A read loses a completed local edit, or a later read goes backward. |
| Serializability | An execution equivalent to some one-at-a-time order of transactions. | A history exhibits write skew, a lost update, or a phantom that no serial order permits. A phantom is a row that appears or disappears between reads of the same condition. |

A test can also catch an acknowledged update that becomes invisible even though the object specification gives no legal operation that removed it. Match the checker to the operation. A register overwrite and an atomic counter increment have different legal outcomes.

Pure eventual convergence is a **liveness property**. It promises that replicas will agree eventually once writes stop and updates can propagate. A test can stop writes and measure how long they disagree, but a finite wait cannot disprove an unbounded promise. If the service promises convergence within 30 seconds, a longer lag can disprove that separate bound. Strong eventual consistency also has a safety part. Replicas with the same delivered updates should already agree.

---

## Linearizability versus serializability

Two doctors are on call. The hospital requires at least one to remain. Each doctor reads both rows, sees two doctors on duty, and turns off only their own row. Both reads can be current at the time they occur. The final state still breaks the rule because both transactions acted on the same starting state.

```mermaid
sequenceDiagram
    participant A as Doctor A transaction
    participant D as Database
    participant B as Doctor B transaction
    A->>D: Read on-call rows
    D-->>A: A and B are on call
    B->>D: Read on-call rows
    D-->>B: A and B are on call
    A->>D: Set A off call
    B->>D: Set B off call
    Note over A,B: If both commit, nobody is on call
```

**Linearizability** says an operation on an object takes effect as if it happened at one instant inside its request interval. If write W finishes before read R begins, R must see W or a later value. A single object can be a register, a queue, or a structured object with a defined interface.

**Serializability** says concurrent transactions must have the same observable effect as some one-at-a-time execution. It applies to transactions spanning several rows or keys. In any serial order of the doctors' transactions, the second doctor would see one left on call. Both doctors leaving therefore violates serializability. The anomaly is called **write skew**. Serializability by itself leaves room to order nonoverlapping transactions differently from the wall clock.

**Strict serializability** combines the transaction guarantee with real-time order. If one transaction finishes before the next starts, the first must come first in the valid serial order. Spanner calls its guarantee external consistency. The former Fauna service also provided strict serializability.

| Guarantee | What it protects | Real-time order? |
| --- | --- | --- |
| Linearizability | An object's operations | Yes |
| Serializability | A serial explanation of transactions, including multi-object transactions | No |
| Strict serializability | A serial explanation of transactions that also fits real time | Yes |

### Choose isolation for the invariant

A linearizable key-value store can answer a config read accurately and still expose no atomic way to transfer money across two balances. A transfer needs atomic changes and isolation strong enough to enforce the ledger invariant. Use strict serializability when callers also need real-time transaction order. A lock or leader-election operation usually needs linearizability on its coordination state. An analytics query may only need a consistent snapshot.

A database can enforce serializability with two-phase locking (2PL), serializable snapshot isolation (SSI), or a deterministic transaction order such as Calvin. Fauna's design drew on Calvin. 2PL can make transactions wait or deadlock. SSI detects unsafe dependency patterns and can abort a transaction, which callers must retry. Strict serializability additionally requires a real-time-safe commit and read protocol. Spanner uses TrueTime as part of that protocol.

**Snapshot isolation** can let readers use a stable version of the data without read locks blocking ordinary writes. Each doctor in the diagram can read the same snapshot and update a different row, so snapshot isolation can allow both commits. PostgreSQL's `REPEATABLE READ` gives snapshot isolation. Use `SERIALIZABLE` for its SSI checks. MySQL InnoDB also has a `REPEATABLE READ` setting, with different behavior for snapshot reads and locking operations. Isolation names alone do not guarantee the same results across engines. Jepsen found lost-update and internal-consistency anomalies in its analysis of MySQL 8.0.34 under tested conditions. [MVCC and PostgreSQL's SSI checks](/study/system-design/databases-sql-nosql-sharding-replication#mvcc-internals-and-serializable-snapshot-isolation).

For plain reads and writes on one key, an overlapping quorum can supply part of a strong protocol. The next example shows what overlap proves by itself.

---

## Quorums, N, R, W and R plus W greater than N

Replicas R1, R2, and R3 store one key. A write waits for two acknowledgments. A read collects two replies. Every pair of readers overlaps every pair of acknowledging writers because four slots cannot fit into three distinct replicas.

A **quorum** is the set of responses an operation needs to proceed. For these fixed home replicas, `N` is the replication factor, `W` is the number of write acknowledgments, and `R` is the number of read replies. A **strict quorum** draws its read and write sets from the same `N` home replicas.

```text
N = 3, W = 2, R = 2
Write acknowledgments: {R1, R2}
Read replies:          {R2, R3}
R + W = 4 > N = 3, so the sets overlap at R2.
```

If the write already succeeded, at least one read responder participated in its write quorum. With durable versions that advance monotonically, a read has a copy of that write or a version that supersedes it. The reader still needs a correct rule for choosing among versions. A timestamp may define a winner, while a vector clock may reveal concurrent siblings instead. A read coordinator can also repair the stale replicas it contacted. [Why quorum sets overlap](/study/system-design/fundamentals-and-framework#why-quorum-sets-overlap).

| Setting | What it favors | What it costs |
| --- | --- | --- |
| `W=N, R=1` | The read can reply from one home replica. | A missing replica prevents write acknowledgment. |
| `W=1, R=N` | The write can be acknowledged by one replica. | Reads wait for all replicas. Only one durable copy may exist at acknowledgment. |
| `R=W=floor(N/2)+1` | Read and write sets overlap while a majority is reachable. | Each operation needs multiple replies. |

Replica counting is common in the original Dynamo design, Riak, Voldemort, and Cassandra. Cassandra exposes consistency levels that set the required number or location of replies. DynamoDB, the managed service, exposes read consistency settings instead of raw `N/R/W`.

### Where it breaks: a write that is still in flight

Start with `v0` on all three replicas. A write of `v1` reaches R1 first. It has yet to receive a second acknowledgment. A read that reaches R2 and R3 can still return `v0`. Linearizability allows that read because it overlaps the write. The quorum intersection argument applies to a completed write's actual acknowledgment set. At this point, that set has only one member.

Now put an earlier read before that stale read. Reader X gets `v1` from R1 and `v0` from R2. It picks the newer version and returns `v1` without repairing it to a quorum. After X finishes, reader Y starts and reaches R2 and R3.

```mermaid
sequenceDiagram
    participant W as Writer
    participant A as R1
    participant B as R2
    participant C as R3
    participant X as Reader X
    participant Y as Reader Y
    W->>A: Apply v1
    Note over W,C: R2 and R3 still hold v0, so the write is pending
    X->>A: Read
    A-->>X: v1
    X->>B: Read
    B-->>X: v0
    Note over X: X returns v1
    Y->>B: Read after X completes
    B-->>Y: v0
    Y->>C: Read
    C-->>Y: v0
    Note over Y: Y returns v0
```

Once X returns `v1`, a legal order has to place the write before X. Real time places X before Y. Y therefore cannot return `v0` when no other write intervened. This is a **new-old inversion**. A write that times out after updating one replica can create the same uncertainty. A timeout alone tells the client neither that the write was applied nor that it was erased.

An atomic register protocol can close this gap. A reader first finds the highest version and writes it back to a quorum before returning. A multi-writer protocol also has writers read a quorum before choosing a version, and uses a tie-breaker to make version tags unique and ordered. Replicas keep the highest tag, so a delayed write cannot roll a replica back. Riak historically avoided waiting for synchronous read repair, which saves latency and leaves weaker guarantees. Cassandra's default blocking read repair provides monotonic reads for successive quorum reads over the same replica set. That guarantee is narrower than linearizability.

**Compare-and-set (CAS)** is an atomic check and update. Two clients can each read the same expected value and then race to update it. Plain quorum reads and writes alone cannot make that check and update one operation. Cassandra uses Paxos for conditional updates through lightweight transactions.

### When quorum sets stop overlapping

A **sloppy quorum** can count a substitute node when a home replica is unreachable. Original Dynamo used this design to keep accepting writes. If a write reaches substitute nodes and the next read reaches home replicas, the two sets can miss each other even when their sizes add up to more than the number of home replicas. Hints record where to replay a write later.

Cassandra normally counts acknowledgments from the configured home replicas for quorum levels. A hint held by another node does not count toward `QUORUM`. The write level `ANY` can acknowledge a write after storing just a hint, so an immediate read may miss it.

Larger write quorums can provide more copies at acknowledgment. Larger read quorums sample more replicas. Both can raise latency and reduce the number of failures an operation tolerates. A feed may accept a `QUORUM` write and a `ONE` read to save read latency. For a read that must observe a particular write, establish overlap or carry proof of the required version. For an atomic conditional update, use the store's stronger operation.

---

## Anti-entropy: read repair, hinted handoff, Merkle trees

A replica misses one update. A busy key may reveal the mismatch on its next read. A key nobody reads can stay stale until a background repair finds it. Dynamo-style stores use several complementary repair mechanisms because they discover or prevent missed writes at different times.

### Read repair: fixing hot data as it is read

A read gets version 7 from one replica and version 6 from another. The coordinator can push version 7 to the stale replica. This is **read repair**.

A blocking repair waits for the required repair writes before returning. An asynchronous repair returns first and sends the fix later. Cassandra 4.0 introduced the table option `read_repair`, which defaults to `'BLOCKING'`. With `read_repair = 'NONE'`, it reconciles the responses for the read without writing the fix back. Cassandra used to have `read_repair_chance` and `dclocal_read_repair_chance` options for probabilistic background repair, including replicas outside the normal read set. Cassandra 4.0 removed those options. A read-driven repair still needs a read, so cold data needs another path.

### Hinted handoff: holding a write for a replica that is down

Replica R3 is rebooting when a write arrives. The coordinator can save the mutation and the identity of R3. When R3 is reachable, the coordinator replays it. This is **hinted handoff**. Original Dynamo used hints on substitute replicas as part of its sloppy quorum design. Cassandra can keep local hints while ordinary quorum operations still count replies from home replicas.

In Cassandra, `max_hint_window` limits how long after a host goes down new hints are generated. Older docs use `max_hint_window_in_ms`. The default window is three hours. Hints are a best-effort way to catch up after a brief outage. An outage can outlast the hint window, and a failed node can lose a stored hint. A read during the outage can also miss a write held only as a hint.

### Merkle-tree repair: comparing whole replicas cheaply

Two replicas each have 100 GB for the same range of keys. Only a few rows differ. Instead of sending the entire range, each replica can build a tree of hashes. The leaves summarize keys or groups of rows. Each parent summarizes its children's hashes. This is a **Merkle tree**.

```mermaid
flowchart TD
    Q{"Are the root hashes equal?"}
    Q -->|"Yes"| Done["Skip the entire range"]
    Q -->|"No"| Left{"Are the left hashes equal?"}
    Q -->|"No"| Right{"Are the right hashes equal?"}
    Left -->|"Yes"| L["Skip the left range"]
    Left -->|"No"| A["Descend and repair differing leaves"]
    Right -->|"Yes"| R["Skip the right range"]
    Right -->|"No"| B["Descend and repair differing leaves"]
```

The replicas exchange hashes first. Matching hashes let them skip the matching data, assuming the range boundaries match and ignoring hash collisions. With one differing leaf in a balanced binary tree of `N` leaves, the descent takes `O(log N)` hash comparisons. Widespread differences can require looking at `O(N)` nodes. A coarse leaf can also make a small change trigger transfer of a larger range.

Building the tree reads the underlying data, even when the replicas already agree. Repair therefore uses I/O, network capacity, and memory. Smaller leaf ranges let you locate differences more precisely, at the cost of more tree metadata. Cassandra's `nodetool repair` uses this idea. Dynamo and Riak also used Merkle trees for replica synchronization.

Background **anti-entropy** repair compares copies even when clients never read the affected data. It can close gaps left by expired hints and cold keys. Convergence still depends on repair running, getting through, and using a rule to reconcile differences. Deletions need special care. A **tombstone** records that a value was deleted so repair can distinguish a deletion from missing data. If a store removes the tombstone before a stale replica catches up, the old value can reappear.

---

## Conflict resolution: LWW, vector clocks, CRDTs

During a partition, one replica accepts “add book” and another accepts “add lamp” for the same shopping cart. Both writes succeed. When the replicas reconnect, the store needs to distinguish a replacement that follows an earlier edit from two edits that occurred independently.

### Last-write-wins: the newest timestamp keeps everything

Suppose the book cart has timestamp 10 and the lamp cart has timestamp 11. **Last-write-wins (LWW)** keeps the entire winning value, which is the lamp version in this example. It chooses the highest timestamp or ordered version tag and uses a deterministic tie-breaker if required. The book change can disappear from the merged result.

For two versions, the comparison takes constant work and needs only a fixed amount of ordering metadata. Wall clock skew can make an earlier action look newer. Cassandra uses timestamp-based LWW for ordinary writes, with resolution at the cell level. A preference field can tolerate one winner if that is the required behavior. A cart or counter often needs to preserve the effect of both updates.

### Vector clocks: detecting the conflict

The two replicas start with `[A:0, B:0]`. A accepts “add book” and increments A. B accepts “add lamp” without seeing A's update and increments B. The versions now carry `[A:1, B:0]` and `[A:0, B:1]`.

A vector **dominates** another when every entry is at least as large and at least one is larger. A descendant version dominates the version it incorporated. In the cart example, A's version is ahead on A's entry and B's is ahead on B's entry. Neither dominates. The store can keep both versions as **siblings** so an application or merge function can reconcile them.

```mermaid
flowchart TD
    Z["Start at A:0, B:0"] --> A["A adds book with A:1, B:0"]
    Z --> B["B adds lamp with A:0, B:1"]
    A --> M["Compare both vectors"]
    B --> M
    M --> T["Each vector is ahead in one entry"]
    T --> K["Keep both concurrent versions"]
```

Now compare `[A:2, B:1]` with `[A:1, B:1]`. The first has the same B entry and a larger A entry. It dominates the second, so they are ordered. A later scalar Lamport timestamp alone could also appear on a concurrent event, which is why a scalar comparison cannot make this distinction.

Vector clocks and version vectors preserve the information needed to detect conflicts. They leave the merge to another rule. The original Dynamo design and Riak use variants of this idea. More writers can mean more metadata. Pruning controls growth but can lose ordering information. Dotted version vectors distinguish individual writes from their causal context and help stores track siblings precisely.

### CRDTs: merging without a conflict

For an add-only cart containing a book in one copy and a lamp in another, merging by set union keeps both. A **conflict-free replicated data type (CRDT)** defines how independent replicas combine updates for a particular kind of data. Replicas that have received the same updates reach equivalent states. That promise is called **strong eventual consistency** when combined with eventual delivery and termination under the model's assumptions.

For state-based CRDTs, merge is commutative, associative, and idempotent. In plain terms, merging A with B gives the same result as B with A, grouping several merges does not matter, and merging the same state twice has the same effect as merging it once. An operation-based CRDT reaches agreement by imposing delivery rules and designing concurrent operations to commute. Neither family needs a voting round for each edit.

| Approach | What happens to two concurrent cart edits? | What it costs |
| --- | --- | --- |
| LWW | One version wins. The other effect may disappear. | A small ordering tag and a rule for ties and clock skew |
| Vector clock or version vector | Keep both as siblings for resolution. | Causal metadata and application merge logic |
| CRDT | Combine edits according to the data type's rule. | A suitable data model, metadata, and sometimes a record of removals |

CRDTs suit offline edits, collaborative documents, counters, and sets when the merge rule matches what users expect. That rule can still discard information. An LWW register is a CRDT whose chosen semantics discard losing values. An add-wins set can keep an addition made concurrently with a removal. Redis Active-Active (CRDB), Riak data types, Automerge, and Yjs use CRDTs. Figma describes its multiplayer design as inspired by CRDTs and uses its server as the authority.

---

## CRDT types in depth: counters, sets, registers

Region A records five likes and region B records three. If both store one number and merge by taking the maximum, the result is five. The merge has discarded three likes. A useful merge rule has to know which parts of the two values represent distinct work.

### State-based versus operation-based: what replicas ship

A **state-based CRDT**, also called a convergent replicated data type (CvRDT), sends its state or sufficient state fragments. The receiver merges them. The state moves upward in a partial order. A **semilattice** is a partial order with a unique least upper bound for any two states. The merge uses that least upper bound, called a join.

An old or repeated state cannot reverse a successful merge. If one message is lost, later messages can repair it when they contain the missing information. The price is payload size when replicas send full state.

An **operation-based CRDT**, also called a commutative replicated data type (CmRDT), sends changes such as “increment.” The classical model assumes reliable delivery, applies each operation once, and preserves causal order where required. Concurrent operations commute. Sending changes can reduce bandwidth. The delivery layer then needs to supply the necessary ordering and duplicate protection.

### Counters: G-Counter and PN-Counter

A **grow-only counter (G-Counter)** stores one count per writer identity. Each replica increments its own entry. Merge keeps the maximum of the two counts for each writer. The value the application displays is the sum of all entries.

```mermaid
flowchart TD
    A["Region A state: A=5, B=0"] --> M["Take the maximum in each entry"]
    B["Region B state: A=0, B=3"] --> M
    M --> V["Merged A=5, B=3"]
    V --> R["Display 5 + 3 = 8"]
```

If A's `[5,0]` arrives again, the merged vector stays `[5,3]`. A G-Counter cannot subtract. A **positive-negative counter (PN-Counter)** keeps two G-Counters, one for increments and one for decrements. Subtract the sum of the negative vector from the sum of the positive vector. State grows with the number of tracked replica identities.

A PN-Counter can preserve both likes and unlikes, provided the application also defines which actions count. It allows the total to go negative. If two regions start with 10 seats and each sells 8 during a partition, merging yields `10 - 8 - 8 = -6`. For a hard inventory limit, coordinate the decrement or assign each region a bounded allocation in advance. An **escrow counter** prevents a region from spending more units than it owns. Rebalancing allocations can require communication.

### Sets: G-Set, 2P-Set and OR-Set

A **grow-only set (G-Set)** accepts additions and merges using union. If a replica simply drops a value locally, a merge with an older copy brings it back. The set needs a durable way to represent removal.

A **two-phase set (2P-Set)** keeps an add set and a remove set. It merges both by union and returns elements from the add set that do not occur in the remove set. A tombstone for an element wins permanently, so the set cannot re-add that element later.

An **observed-remove set (OR-Set)** gives each add a unique tag. A removal names the tags the replica has seen. Suppose A removes the lamp with tag `lamp-1`. While disconnected, B adds a lamp with tag `lamp-2`. A never saw the new tag, so its removal cannot erase it. The merged set contains the lamp. This is **add-wins** behavior. The original Dynamo shopping-cart merge had an analogous surprise in which a deleted item could reappear.

OR-Sets need a way to track additions and removals. Implementations can compact the metadata when it is safe. A replica that still carries old adds must be accounted for before deletion metadata can be thrown away.

### Registers: LWW-Register and MV-Register

Two replicas edit a document title. One writes “Draft.” The other writes “Outline.” A **last-write-wins register (LWW-Register)** keeps one value using a total order on versions. Wall clock skew can pick a winner the users did not expect.

A **multi-value register (MV-Register)** keeps concurrent values as siblings and removes values superseded by a later causal write. The application sees both titles and decides whether to present a choice, merge them, or choose a winner.

### Sequences: RGA, Logoot, LSEQ and Treedoc

Two people each insert a letter between A and Z. Absolute character indexes shift when an insertion arrives. Sequence CRDTs instead give each insertion a stable identity and a deterministic place relative to other insertions.

RGA uses predecessor references and orders concurrent inserts using their identities. Logoot, LSEQ, and Treedoc use forms of ordered position identifiers that allow insertions between existing positions. With the same operations, both replicas decide on the same sequence. Identifiers and deletion metadata can grow as the document changes.

Libraries such as Automerge and Yjs use sequence CRDT techniques. Yjs uses its own YATA algorithm. Google Docs-style editing is the application shape. Google Docs has used operational transformation, a different way to integrate concurrent edits, and Figma describes a server-authoritative merge.

| Data type | Rule | Limit to check |
| --- | --- | --- |
| G-Counter | Maximum per writer, then sum | Increment only |
| PN-Counter | Sum increments minus sum decrements | Can go negative |
| G-Set | Union of additions | Cannot remove |
| 2P-Set | Union of adds and removes, with removes winning | Cannot re-add a removed element |
| OR-Set | Remove the add tags already observed | Concurrent adds can survive a removal |
| LWW-Register | Keep the highest ordered version | Losing value is discarded |
| MV-Register | Keep all concurrent values | Application may need to reconcile them |
| Sequence CRDT | Order stable identities or positions deterministically | Identity and removal metadata can grow |

A merge rule keeps the copies in agreement about the result. It can still produce a state the application cannot accept. A unique username can be assigned through a single owner or an atomic conditional write. Non-negative inventory can use bounded allocations or coordinated updates. These guarantees restrict what a replica can accept before merging.

---

## Consensus: Paxos and Raft intuition

Three replicas hold the identity of a database leader. Two candidates claim the role after a failure. The replicas need to agree on one chosen value before the service can safely act on it. **Consensus** is the problem of reaching one decision despite failures. Repeating the decision for each position creates a replicated log.

A **replicated state machine** applies the same committed log, in order, to the same starting state. A replica can fall behind and catch up by applying the missing entries. To make a read linearizable, the service also needs a rule for confirming current authority and waiting for the necessary committed entries to apply.

### Paxos and Multi-Paxos

Two proposers can offer different values for one log position. **Paxos** assigns ordered ballot numbers so a new proposer can learn and preserve an earlier decision even if it missed the original messages.

1. In **prepare**, the proposer asks a majority of acceptors for a promise to reject ballots below its ballot number. Each reply includes the highest ballot and value that acceptor previously accepted, if any.
2. In **accept**, the proposer asks a majority to accept a value at the new ballot. If any promise reported an accepted value, the proposer uses the value with the highest reported ballot. Otherwise it can use its own value.

Any two majorities intersect. If a previous value could already have been chosen, the prepare rule carries the value forward. A proposer cannot switch to an unrelated value just because the network lost a response. A value is chosen when a majority accepts it.

**Multi-Paxos** repeats the protocol over log positions. A stable leader can establish its ballot and reuse it for new entries, so the normal path uses the accept phase for each entry. A leadership change needs the preparation and recovery work again. Google's Chubby lock service and Spanner are known uses of Paxos.

### Raft: the same agreement, designed to be understood

Five replicas start an election in a new **term**, Raft's numbered period of leadership. A candidate needs three votes to become leader. Each voter can vote once in the term and checks that the candidate's log is at least as up to date as its own. A term can continue under the elected leader, or it can end without a winner. Raft separates election, log replication, and the rules that preserve committed entries across leader changes.

```mermaid
sequenceDiagram
    participant C as Client
    participant L as Leader
    participant A as Follower A
    participant B as Follower B
    C->>L: Write X
    L->>L: Append X in current term
    L->>A: AppendEntries with X
    L->>B: AppendEntries with X
    A-->>L: Stored
    B-->>L: Stored
    Note over L,B: Leader plus two followers is a majority of five
    L->>L: Commit and apply X
    L-->>C: Acknowledge write
```

The diagram leaves out the two followers whose replies were unnecessary. Followers can apply an entry after learning it is committed. A Raft leader directly commits entries from its current term by counting a majority. Entries from prior terms become committed as part of the committed prefix. The election and log rules keep that prefix on later leaders. etcd, Consul, CockroachDB, TiKV, and RabbitMQ quorum queues use Raft. Kafka's KRaft uses a Raft-based quorum for metadata.

### What it costs: one leader and odd cluster sizes

A majority is `floor(N/2) + 1`. Once fewer replicas than that can communicate, new decisions cannot be made. With `N` voters, the group can lose up to `floor((N - 1) / 2)` of them and still have a majority. A four-node cluster split two and two has no majority. A five-node cluster can make progress with three nodes. A sixth node raises the required majority to four and costs another server, while the group still tolerates two failures.

| Voting replicas | Majority | Failures tolerated while making progress |
| --- | --- | --- |
| 3 | 2 | 1 |
| 4 | 3 | 1 |
| 5 | 3 | 2 |
| 6 | 4 | 2 |

The normal write path needs at least one network round trip to enough replicas, plus the work to persist and apply the entry. Raft and Multi-Paxos can have comparable steady-state paths with stable leaders. Raft separates protocol responsibilities to make implementation easier to reason about. Both protocols assume crash faults, such as servers that stop replying. Defending against replicas that lie requires a Byzantine fault-tolerant protocol, such as PBFT or a suitable blockchain consensus protocol.

One leader handles writes for its group, so that group can become a bottleneck. Consensus fits small critical state such as configuration, service discovery, distributed locks, and leader election. A client holding an expired lock can still try to act. The protected resource may need a **fencing token**, such as an increasing lease number it checks before accepting a write. High-throughput stores can divide data among many consensus groups, as CockroachDB and TiKV do. Each group orders its own part of the workload.

---

## Tunable consistency: Dynamo and Cassandra style

A Cassandra request that loads recent activity may prefer one local response. A request after a write may need replies from enough replicas to overlap that write's acknowledgment set. Putting both requests in the same table does not require choosing one acknowledgment rule for every call. **Tunable consistency** means the client can select among the guarantees a store offers for an operation.

Cassandra calls that selection the **consistency level (CL)**. Levels include `ONE`, `TWO`, `QUORUM`, `LOCAL_QUORUM`, `EACH_QUORUM`, `ALL`, and `LOCAL_ONE`. Some levels apply only to certain operations. Match the read and write levels against the replication factor and the replicas they can actually count. A write at `ONE` followed by a read at `ONE` can hit different replicas. Quorum overlap protects reads after an acknowledged write under the conditions described earlier. The overlap math alone leaves the in-flight races open. Discord's large message store used Cassandra and later ScyllaDB, with quorum settings as a way to protect its read and write paths.

DynamoDB lets a caller request a strongly consistent read with `ConsistentRead` on a table or local secondary index. An eventual read is the default and costs half as much for the same item size. It can avoid some coordination latency, and its answer may lag. A global secondary index or a DynamoDB stream always gives eventual reads. `TransactWriteItems` supports regional transactions. The service handles replica placement rather than exposing raw `N/R/W` settings.

### What it costs: every query is a correctness choice

Suppose the key has three replicas in us-east and three in eu-west. A `LOCAL_QUORUM` write in us-east can return after two acknowledgments there. A subsequent `LOCAL_QUORUM` read in eu-west can return from two completely different replicas. If replication between regions is still in flight, the read can show the old value.

```mermaid
flowchart TD
    W["Write at LOCAL_QUORUM in us-east"] --> A["Two of three replicas acknowledge in us-east"]
    A -.->|"Replication may still be in flight"| B["Replicas in eu-west"]
    R["Read at LOCAL_QUORUM in eu-west"] --> C["Two of three eu-west replicas reply"]
    B --> C
    C --> Old["Read can return an older value"]
```

| Cassandra setting | What it counts |
| --- | --- |
| `LOCAL_ONE` | One replica in the local data center |
| `LOCAL_QUORUM` | A majority of the local replicas |
| `QUORUM` | A majority across the full replica set |
| `EACH_QUORUM` | A majority in every data center for the write |
| `ALL` | All home replicas for the operation |

A local quorum avoids a cross-region wait and can acknowledge writes before a remote region has a copy. Losing the entire local region can put those recent writes at risk. A write at `EACH_QUORUM` waits across regions and can fail if any data center loses its quorum. It provides local quorum overlap in each data center. It still needs a read and write protocol appropriate for the desired consistency.

For Cassandra's atomic conditional writes, use **lightweight transactions (LWT)**. The original Paxos path took four round trips. Cassandra 4.1 introduced Paxos v2 optimizations that can cut an uncontended write to two round trips. Contention and retries can add more work.

DynamoDB global tables offer a related choice at the table level. **Multi-Region eventual consistency (MREC)**, the default mode, replicates asynchronously and resolves conflicts with last-writer-wins. A strongly consistent read in one Region can still miss a write from another Region that has yet to replicate.

**Multi-Region strong consistency (MRSC)** can return a strongly consistent value in any replica Region when the request sets `ConsistentRead=true`. Reads without the setting are still eventual. A write waits for synchronous replication to at least one other participating Region. The mode uses three participating Regions, either three replicas or two replicas and a witness. The witness stores replicated log data without hosting a readable table. MRSC does not support `TransactWriteItems` or `TransactGetItems`.

Use a stronger setting wherever correctness depends on it. A lower-latency feed query and an atomic payment check have different requirements, and a stronger read alone cannot implement an atomic check and update.

---

## Why CP versus AP is an oversimplification

A MongoDB replica set can acknowledge a write at `w:1` and serve a read from a secondary. The secondary can lag, and a write acknowledged only by the old primary can roll back after failover. The same replica set can use majority writes and linearizable reads on the primary for supported queries. That path can wait or fail when it cannot confirm authority.

A store-wide label leaves out at least three pieces of the design.

- **The operation.** A cached catalog read and an inventory decrement can use different guarantees. Cassandra's low-consistency read, overlapping quorum read, and Paxos conditional write behave differently. Majority acknowledgment in MongoDB is not a read policy.
- **The failure.** A clean split is one example. Real links can fail in one direction or become slow and intermittent. A pause or slow disk may also cause a request to exceed its deadline. An isolated leader can lose authority, and the majority side can briefly stop serving writes while it elects a replacement.
- **The guarantee.** CAP uses linearizability for C and total availability for A. A real service may promise a consistent snapshot, causal or session ordering, or a measured availability target such as 99.9% or 99.999%. Those promises answer different questions.

Gilbert and Lynch proved the impossibility for a formal asynchronous network that can lose messages. A slow node and an unreachable node can look the same within a timeout. CAP explains what a partition can force. PACELC also accounts for what a healthy request pays while replicas coordinate.

Name the data, the operation, and the failure. For example, if Virginia and Oregon lose contact, the ledger may refuse balance updates on the side without authority. A catalog read on the same side may use a local copy. The two paths can rely on the same product family and still make different promises.

---

## Consistency of real systems

“Dynamo” can mean the system in the 2007 Amazon paper or the managed DynamoDB service. The paper used a leaderless design, sloppy quorums, hints, and vector clocks. Its application or merge layer could reconcile siblings. DynamoDB uses a different architecture and exposes different guarantees. Check what the API promises before classifying a request.

### DynamoDB, Cassandra, ScyllaDB, and Riak

DynamoDB's published architecture describes a leader per partition and replication across three Availability Zones. The partition leader serves strongly consistent reads, and any replica can serve an eventual read. Check the API for the supported read modes and indexes. DynamoDB has conditional writes, such as `UpdateItem` with a condition. Modes that support transactions expose `TransactWriteItems` and `TransactGetItems` within one Region. Its global tables are active-active. MREC and MRSC differ in whether a strong read can miss a write from another Region. These are distinct from the original Dynamo paper's raw quorum and sibling mechanisms.

Cassandra and ScyllaDB use leaderless replication for ordinary operations. Read and write consistency levels determine how many replicas must respond. A higher level can overlap a completed write within the same replica set. An LWT uses Paxos for conditional operations. Ordinary conflicting values can be resolved by cell timestamps, so clock skew and overwrites matter.

Riak follows the original Dynamo design more closely. It offers `N/R/W` controls, siblings, and causal metadata. A **dotted version vector** records a write's unique dot separately from the causal history it builds on. This lets Riak distinguish concurrent writes precisely and control the metadata compared with recording every client as a writer. Riak also provides CRDTs such as counters, sets, maps, registers, and flags.

### Spanner and CockroachDB

Spanner places each shard in a Paxos group and can use two-phase commit (2PC) across groups. It publishes strict serializability under the name **external consistency**. TrueTime uses synchronized clocks, backed in the published design by GPS and atomic clocks, and reports a bounded interval `[earliest, latest]` rather than a point in time. Spanner chooses a commit timestamp and waits until TrueTime can establish that the timestamp has passed. This prevents a transaction that starts after the first finishes from being ordered before it. The uncertainty can cost a few milliseconds, varying with deployment and concurrent commit work. Read-only transactions can read at a timestamp without taking write-blocking locks. Historical reads intentionally pick an older timestamp.

CockroachDB uses Raft per range and multiversion concurrency control (MVCC). Its default isolation level is `SERIALIZABLE`. It combines hybrid logical clocks, clock synchronization such as NTP, a configured maximum offset, and retries on uncertain reads. Its documentation describes single-key linearizability between causally dependent transactions within the configured clock bounds. Use the documented transaction guarantee when the design depends on real-time order across multiple keys. A node can shut itself down when it detects clock disagreement with at least half of the other nodes at 80% of the configured offset. That is a safety guardrail around clock drift.

### MongoDB, ZooKeeper, etcd, and Consul

MongoDB has one primary per replica set. Write concern ranges from `w:1` to `w: "majority"` and can include durability requirements. Read concerns include `local`, `majority`, `linearizable`, and `snapshot`. A majority read selects majority-committed data and may still lag. Linearizable primary reads have narrower requirements and can wait for confirmation. Causal sessions protect per-client order with the appropriate concerns. MongoDB added multi-document transactions for replica sets in version 4.0.

ZooKeeper uses **ZooKeeper Atomic Broadcast (ZAB)**. Its writes are linearizable. Its reads obey session ordering, but a follower can return stale data. Apache describes the combined guarantee as ordered sequential consistency. Calling `sync` before a read helps the follower catch up in ordinary conditions. Apache's internals guide explains why `sync` alone cannot strictly guarantee the latest value. A quorum operation, such as a successful write followed by a read in the same session, is the documented way to establish the stronger ordering boundary.

etcd uses Raft. Its default KV reads are linearizable. A read path can use Raft's **ReadIndex** to obtain a safe committed index and wait until it applies before answering. A client can opt into a `serializable` read, which a member can serve locally and which can lag. Consul also uses Raft and exposes read modes with different freshness guarantees. These systems fit small coordination and control-plane records, where each read mode matters.

| System or path | Guarantee to check | Mechanism |
| --- | --- | --- |
| DynamoDB | Default eventual read, optional strong read, regional transactions, or global MREC/MRSC | Managed replication, condition checks, and mode-specific global replication |
| Cassandra or ScyllaDB | Per-operation quorum settings or Paxos LWT for a conditional update | Replica acknowledgments and timestamp-based reconciliation |
| Spanner | Strict serializability for current transactions | Paxos, 2PC where needed, and TrueTime commit-wait |
| CockroachDB | Serializable isolation by default, with documented clock and read guarantees | Raft per range, MVCC, and clock-based ordering |
| MongoDB | Guarantee varies by read concern, write concern, transaction, and routing | One primary per replica set and configurable acknowledgments |
| ZooKeeper, etcd, or Consul | Use the documented write and read modes. Default read behavior differs. | ZAB or Raft |
| Riak | Tunable replica counts, sibling handling, and CRDT choices | Dotted version vectors and type-specific merges |

---

## Choosing consistency: banking, feed, cache, and more

A timeline can show a like count that is three behind for a few seconds. A payments service that charges a card twice has a different problem. Choose the guarantee for the operation that makes the decision. A fast display can often read an older copy while a payment authorization uses the current state.

### Money, inventory and coordination: the strong core

Suppose a transfer times out after the ledger commits. The client retries. If the service treats the retry as a new request, the account can be debited twice. Use an **idempotency key** to identify repeated attempts at the same operation. Record that identity and the result durably with the money movement so a crash cannot reopen the gap. Stripe exposes idempotency keys for retryable API requests.

The transfer itself needs to debit and credit atomically and preserve the balance rules under concurrent requests. A serializable transaction can enforce those rules when the transaction checks them. Use strict serializability when other calls must also observe the transaction in real-time order. A fenced, synchronously replicated SQL primary or a database such as Spanner can provide the strongly coordinated core under the appropriate settings. Some teams use an **event-sourced ledger**. It stores immutable, append-only events as the authority and derives balance views from them. The ledger still needs correct transaction, ordering, and retry rules. A report can catch up asynchronously.

An inventory or seat-booking system can show an approximate quantity in the catalog. The reservation itself needs an authoritative check. With one seat left, an atomic conditional `UpdateItem` in DynamoDB can require that the available count be positive before decrementing it. An application that deliberately permits some overselling can accept local bookings and compensate later. A hard limit requires coordination or allocated stock.

Leader election, locks, and configuration that controls critical work often need linearizable reads or updates. Use the coordination system's stronger API mode, such as an etcd transaction, a ZooKeeper coordination recipe, or a Consul consistent read when the operation needs it. Small state and a low write rate make the coordination cost easier to bear. Leadership changes also need a way to stop a former holder from acting on old authority.

### Feeds, caches and messages: the tolerant surface

An author should see her own new post. Other users can wait for asynchronous fan-out to populate their timelines. The author can read from a sufficiently current replica or add her successful write to her own feed view until that view catches up. A primary read, a version-bearing session, or a local overlay can preserve read-your-writes. Likes and views may use CRDT counters when their counting rules fit. High-scale feeds such as those at Twitter and Meta have used asynchronous distribution.

A product cache can serve a copy of yesterday's description briefly after the catalog updates. Set an explicit freshness window, and decide how invalidation works. A time to live bounds ordinary reuse under that cache's rules. Cache-aside loads a miss from the source, write-through updates the cache on the write path, and write-back flushes cached writes to the source later. Invalidating or updating on write helps with read-your-writes when the update is visible along the user's next read path. A cache can serve authoritative data only when its own consistency and durability meet the operation's requirements. For a strict balance decision, read the ledger or an explicitly coordinated view.

A chat reply should appear after the message it answers. Track causal dependencies. If the interface needs every client to see the same order within a conversation, use an ordered log for that conversation. Independent conversations can use different shards. A sender can see a confirmed message immediately while other copies catch up. Large messaging services such as Discord and WhatsApp illustrate why message placement and conversation order have to scale separately.

### Patterns that set a consistency boundary

An order database can commit a purchase before search, analytics, and a feed know about it. The architecture needs to decide which parts may lag and how they catch up.

| Pattern | Where the boundary goes | What to handle |
| --- | --- | --- |
| **Command Query Responsibility Segregation (CQRS)** | A write model enforces rules. Separate read models materialize views such as a timeline. | An asynchronous view can lag, and can scale independently. |
| Event sourcing with **change data capture (CDC)** | The event log is authoritative, so teams can audit changes and rebuild views. CDC or log subscriptions update projections, such as a search index or cache. Tools such as Debezium and Kafka can publish changes. | Consumers need replay and idempotency. Preserve ordering where updates depend on it, since delivery can repeat and records on different streams may arrive out of order. |
| **Transactional outbox** | The state change and the message record commit in the same database transaction. A relay publishes later. | Relay delay and retries can produce duplicate messages. Consumers must make repeated delivery safe. |
| Cell-based architecture | Each isolated cell owns a part of the service, which limits the impact of a cell failure. Cross-cell views can update asynchronously. | State which invariants are local. An invariant that spans cells still needs ownership or coordination. |
| CDN, edge, and search serving | Edge responses, search indexes, or vector embeddings for retrieval-augmented generation can be derived from a changing source. | Measure cache freshness or indexing lag. The freshness depends on when the pipeline updates the derived copy. |

```mermaid
sequenceDiagram
    participant S as Order service
    participant D as Database
    participant R as Outbox relay
    participant B as Message bus
    S->>D: Save order and outbox event in one transaction
    D-->>S: Both changes commit
    R->>D: Read unpublished event
    D-->>R: OrderPlaced, outbox ID 812
    R->>B: Publish event 812
    Note over R,B: A crash before the sent marker can cause a repeat
    R->>D: Mark event as sent
```

The outbox puts the event and the state in one commit. If the transaction rolls back, neither is visible to the relay. If the relay crashes after publishing and before recording success, it can publish again on restart. Use the event identity to recognize repeated work on the consumer side.

One decision checklist works across these examples. First ask what a stale or lost result would cost. Then determine how much latency and partition-time refusal the request can accept. Finally, try to describe the merge rule in business terms. Combining independent likes is straightforward. Two withdrawals can break a shared balance limit even when their records can be merged. That difference explains which path pays for coordination.

---

## Trade-offs and when to use what

A bank transfer, a configuration read, and a like count can all live in the same product. They need different promises. Match the design to what each operation can afford to get wrong.

| Requirement | Start with | Cost or condition |
| --- | --- | --- |
| Transfer money and preserve real-time order | Strictly serializable transactions, such as Spanner's external consistency | Commit and retry work. The system may refuse requests to protect the ledger. |
| Coordinate locks, elections, or critical config | A linearizable operation on a consensus-backed store, such as etcd | A majority must be reachable. On a lease, protect the resource from an old holder. |
| Accept global writes with low local latency | An eventual path such as Cassandra at suitable levels or DynamoDB MREC | Reads can lag and simultaneous updates need a reconciliation rule. |
| Pick a different default for different requests | Cassandra consistency levels or DynamoDB read modes | Correctness depends on calls choosing the right settings. |
| Preserve concurrent cart additions | Keep siblings using version vectors, or use a suitable set CRDT | Siblings need an application merge. A CRDT needs rules for removals. |
| Combine counters or offline document edits | A counter or sequence CRDT | Track replica or operation metadata and make the data semantics explicit. |
| Show the author's own change | Read-your-writes, optionally with monotonic reads | Use suitable placement or version tokens, and plan for failed replicas. |
| Keep a reply after its parent | Causal consistency | Carry dependency metadata. Concurrent messages still have room to appear in different orders. |
| Scale read-heavy views separately | CQRS with projections updated by CDC or events | Read lag, replay, ordering, and duplicate delivery need handling. |

There are two different costs to price. CAP asks whether the request will stop during a partition. PACELC also asks what the request waits for while the system is healthy. Leader and quorum work can limit throughput. Partitioning into consensus groups can distribute it. Local operations can reduce coordination, but the application needs rules for all the different copies or outcomes it can see.

A single guarantee can be easier to reason about. Per-request guarantees buy flexibility and add failure cases to test. Timestamp-based reconciliation uses little metadata and keeps one result. Version vectors pay for conflict detection, and CRDTs pay for safe automatic merging within the semantics of the data type. Keep the authoritative operation strong where a shared invariant demands it. Let derived reads use the weakest guarantee that still meets their freshness and ordering needs.

---

## Common interview follow-up questions

1. What happens to a client on the minority side of a CP partition?

   A request that cannot safely complete can wait, time out, or return an error. The majority can continue once it can elect or confirm a leader.

2. Does `R + W > N` give linearizability?

   It gives intersection over a fixed home set for completed writes. In-flight writes can still produce a new-old inversion, and sloppy quorums can lose intersection. Use a protocol that handles both the ordering and response path.

3. When does CA describe a design?

   It can describe one node or an execution with working communication. A replicated service still needs a partition policy.

4. How do linearizability and serializability differ for a bank transfer?

   Linearizability is an object-level, real-time ordering guarantee. Serializability constrains whole transactions. A transfer that also needs real-time order uses strict serializability.

5. Can Cassandra's `QUORUM` read and write replace LWT?

   The quorum counts can overlap for an acknowledged write. A conditional change needs a protocol that makes the check and the update atomic, such as LWT.

6. Why does a profile edit disappear on refresh?

   The read reached a replica without the write. Use read-your-writes routing or a version token. When the pinned replica dies, check freshness before serving from its replacement.

7. How can a cart keep both concurrent additions?

   Keep the versions as siblings and merge them, or use a set CRDT with an explicit removal policy.

8. How many failures can five Raft voters tolerate?

   Two, because three form a majority. Six voters require four, so adding the sixth gives the same failure tolerance.

9. How can a global likes counter merge correctly?

   Keep a per-replica G-Counter for adds, or a PN-Counter when it also needs unlikes. The application still decides what counts as one like.

10. Which financial data can be eventual?

    A ledger and an authorization path need their own transaction guarantee. A derived report or recent-transactions feed can catch up later and reconcile with the ledger.

11. What does Spanner pay for external consistency?

    It replicates writes and waits for TrueTime to establish that the commit timestamp has passed. The extra wait depends on clock uncertainty and overlap with other commit work.

12. How does an outbox address a dual write?

    The state change and outbox record commit atomically. The relay can publish later and can retry, so the consumer needs idempotency.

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
- Giuseppe DeCandia et al., "Dynamo: Amazon's Highly Available Key-value Store,"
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
- Yahoo PNUTS paper on per-record timeline consistency and read modes. [PNUTS: Yahoo!'s Hosted Data Serving Platform](https://www.vldb.org/pvldb/vol1/1454167.pdf).
- The DynamoDB architecture paper and the service's public read guarantees. [Amazon DynamoDB: A Scalable, Predictably Performant, and Fully Managed NoSQL Database Service](https://www.usenix.org/system/files/atc22-elhemali.pdf), [read consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html), [global table consistency modes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html), and [MRSC read and transaction support](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/global-tables-mrsc.html).
- Apache Cassandra documentation for replica counts, repair, and Paxos improvements. [Dynamo architecture](https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html), [hinted handoff](https://cassandra.apache.org/doc/latest/cassandra/managing/operating/hints.html), [read repair](https://cassandra.apache.org/doc/latest/cassandra/managing/operating/read_repair.html), and [CEP-14](https://cwiki.apache.org/confluence/display/CASSANDRA/CEP-14%3A+Paxos+Improvements).
- Apache ZooKeeper's explanation of quorum operations, follower reads, and the scope of `sync`. [ZooKeeper Internals](https://zookeeper.apache.org/doc/r3.9.4/zookeeperInternals.html#sc_consistency).
- CockroachDB documentation for isolation and clock safeguards. [Transaction layer](https://www.cockroachlabs.com/docs/stable/architecture/transaction-layer) and [operational FAQs](https://www.cockroachlabs.com/docs/stable/operational-faqs).
- MongoDB documentation for implicit defaults and supported session guarantees. [Write concern](https://www.mongodb.com/docs/manual/reference/write-concern/) and [causal consistency and read and write concerns](https://www.mongodb.com/docs/manual/core/causal-consistency-read-write-concerns/).
- Jepsen's MySQL 8.0.34 test results and the observed `REPEATABLE READ` anomalies. [MySQL 8.0.34](https://jepsen.io/analyses/mysql-8.0.34).
- Earlier study material on CAP, read replicas, quorum overlap, and transaction isolation. [Fundamentals and framework](/study/system-design/fundamentals-and-framework#cap-pacelc-and-consistency-trade-offs) and [Databases, SQL and NoSQL, sharding and replication](/study/system-design/databases-sql-nosql-sharding-replication).
- Attiya, Bar-Noy, and Dolev's quorum protocol for emulating shared registers. [Sharing Memory Robustly in Message-Passing Systems](https://groups.csail.mit.edu/tds/papers/Attiya/PODC90.pdf).
