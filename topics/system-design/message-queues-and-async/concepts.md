# Message Queues, Streaming and Asynchronous Processing

The previous topic ended on an outbox relay that published `OrderPlaced{id=812}`, crashed before it marked the row sent, and published the row again on restart. [How exactly-once is really achieved](#how-exactly-once-is-really-achieved) settles what makes the second copy harmless, and which dedup record the consumer must commit, and when, so that a consumer crash cannot reopen the gap.

On the 200M-DAU timeline, every new post, about 8,000 per second at peak, must reach the search index, the notification service and analytics. If the post service calls all three synchronously, the author waits for the slowest one, and a redeploy of the notification service fails the post. A message broker removes that coupling in three ways. It decouples them in time, because a consumer can be down while the producer keeps writing. It decouples them in space, since the producer never learns who consumes. It also decouples them in load, because a queue absorbs a burst of posts that consumers drain later at their own steady rate. The price is a set of problems a function call never had: duplicate delivery, reordering, lag, poison messages and eventually consistent reads. For each piece of asynchronous work, which delivery model, broker and guarantee does it need, and what does each one cost?

---

## Why asynchronous messaging, and when it hurts

*Used to decide when the caller must wait, and whether buffering and decoupling justify added latency, weaker feedback and broker operations.*

A synchronous call ties the caller's latency and availability to the callee's, and a message broker cuts that tie at the price of a result the caller no longer gets back. A checkout service that calls the email service over HTTP RPC blocks or fails while the email service is slow or down. A broker inserts a durable buffer between them. The producer writes a message and moves on, and the consumer processes it when it can.

The buffer buys four things. Producers and consumers scale and deploy independently, so the checkout service keeps accepting orders while the email service is redeploying. A consumer crash loses no work, because the message stays in the broker until the consumer acknowledges it. One event can feed many independent consumers, such as the search index, cache invalidation and analytics, without the producer knowing about any of them.

The fourth gain matters most often. When traffic bursts to 10x for 30 seconds, the queue depth grows and consumers drain it at their sustainable rate instead of falling over. A queue that absorbs a spike this way is doing **load leveling**: it turns a short burst into a longer, flatter stream of work. Load leveling is the single most common reason to introduce a queue.

The same buffer charges four costs. You add a network hop plus polling overhead, so end-to-end latency rises. For a user staring at a spinner while waiting for a result, async is worse, because you now need a callback, a WebSocket or a polling mechanism to return the result. You also inherit eventual consistency, out-of-order delivery, duplicates and "where is my message?" debugging, and distributed tracing becomes mandatory.

The third cost is the loss of natural [backpressure](/study/system-design/scalability-and-load-balancing#backpressure-and-load-shedding) toward the user. A synchronous 503 tells a client to slow down. A queue silently grows instead, so you can accept far more than you can process and discover it only through lag alarms. The fourth cost is operational: a broker is a stateful, highly available, disk-backed system that you must run, patch and capacity-plan.

The choice between the two turns on whether the caller needs the result before it can continue.

| Situation | Prefer |
|---|---|
| User needs the result *now* to proceed (read a price, validate login) | Synchronous RPC |
| Work can happen later (send email, resize image, update analytics) | Async queue |
| Read-after-write that the user observes immediately | Synchronous (or sync write + async propagation) |
| Spiky/bursty ingestion, slow downstream | Async (load leveling) |
| Simple request/response, low latency budget, small scale | Synchronous — don't add a broker prematurely |

One misuse runs in the other direction. A producer that publishes a request and then waits on a reply queue has rebuilt a synchronous call with more latency and more moving parts, and gRPC does that job better. Use a reply queue only when the work is genuinely long-running.

Once a queue is justified, the next choice is which of three delivery models carries the message.

---

## Queue vs pub-sub vs log-based streaming

*Used to choose work-once distribution, broadcast delivery or replayable history before any broker is named.*

Three delivery models answer three different needs: work done once, an event broadcast to everyone, and a history that consumers can replay. An image service with 1,000 resize jobs and four workers needs each job to run exactly once, on whichever worker is free. A **point-to-point queue**, also called a work queue, delivers each message to exactly one of many competing consumers and destroys the message when that consumer acknowledges it. RabbitMQ classic queues, SQS, the Celery and Sidekiq backends and ActiveMQ all work this way.

```mermaid
flowchart LR
    producer --> queue["queue [ m1 m2 m3 m4 ]"]
    queue --> workerA["worker A (gets m1, m3)"]
    queue --> workerB["worker B (gets m2, m4)"]
    %% each message consumed by ONE worker; deleted after ack
```

Now the order service publishes `OrderPlaced`, and search, email and analytics each need their own copy. A work queue would hand the event to only one of them. **Publish-subscribe** delivers every message to every subscriber, and each subscriber gets its own copy, which suits broadcast, notification and fan-out. In classic pub/sub such as SNS or a RabbitMQ fanout exchange, messages are typically transient: a subscriber that is offline misses them unless a durable per-subscriber queue is attached.

```mermaid
flowchart LR
    publisher --> topic
    topic --> subscriberA["subscriber A"]
    topic --> subscriberB["subscriber B"]
    topic --> subscriberC["subscriber C"]
    %% every subscriber gets EVERY message
```

Next month the fraud team adds a consumer that must train on the last 30 days of order events. A queue deleted each event on acknowledgment, and pub/sub delivered each one and forgot it. A **log-based stream** appends messages to an ordered, immutable, replayable log and retains them by time or size even after they are consumed. Kafka, AWS Kinesis, Apache Pulsar, Redpanda and Google Pub/Sub all offer this model.

One log on one broker would cap the stream at that broker's disk and throughput. The log is therefore split into **partitions**, independent ordered logs spread across brokers, and a topic's records are divided among them.

Each consumer group, a set of consumers that share the work of reading one stream, tracks its own position in each partition. That position is an **offset**, a cursor naming the next record to read, and a consumer can rewind it to replay old records. Multiple independent consumer groups each read the whole log at their own pace. The log therefore unifies the other two models: within one consumer group it acts as a queue, because each partition goes to one consumer, and across groups it acts as pub/sub.

```mermaid
flowchart LR
    subgraph P0["partition 0, append only, retained 7 days"]
        o0["o0"] --> o1["o1"] --> o2["o2"] --> o3["o3"] --> o4["o4"] --> o5["o5"]
    end
    GA["group A, offset=2"] -.->|reads next| o2
    GB["group B, offset=5"] -.->|reads next| o5
```

In the figure, partition 0 keeps its records for 7 days. Group A's cursor sits at offset=2 and group B's at offset=5, and reading advances a cursor without deleting any data.

### What each model costs: history, ordering and operations

The image service's queue from the start of this section deleted job 412 the moment worker B acknowledged it, so no later consumer can ever read job 412 again. The table compares the three models on what happens after a consumer reads a message.

| Property | Queue | Pub/Sub | Log stream |
|---|---|---|---|
| Consumption | one consumer, then deleted | all subscribers | cursor per group, retained |
| Replay history | no | usually no | yes (rewind offset) |
| Ordering | best-effort/none | none | strict per partition |
| Add new consumer later, get old data | no | no | yes (from earliest) |
| Throughput ceiling | high | high | very high (sequential disk) |
| Natural fit | task distribution | notifications | event sourcing, analytics, CDC |

A queue buys the simplest mental model, per-message acknowledgment and redelivery, and easy dead-lettering of a message that keeps failing. You pay with no history, weak ordering, and a duplicated queue for every additional independent consumer. Pub/sub buys broadcast, and you pay with fire-and-forget delivery unless you attach durable subscriptions; a slow subscriber can also force the broker to buffer messages for it.

A log buys replay, per-partition ordering, many consumers and very high throughput. You pay with operational complexity, ordering only within a partition, and offsets and retention that you manage yourself. For a simple "send this email" job, a log is overkill. The rule of thumb follows from those prices. A task done once goes on a queue, and a broadcast event goes on pub/sub. Event history, replay, high-throughput analytics or [change data capture](/study/system-design/databases-sql-nosql-sharding-replication#change-data-capture-and-keeping-systems-in-sync) (CDC) go on a log.

The three models describe behavior, and the next section maps them onto the four brokers teams choose among.

---

## Kafka vs RabbitMQ vs SQS-SNS vs Pulsar

*Used to match replay, routing, operational burden and scale requirements to one of the four brokers.*

Each of the four brokers fits a different set of requirements, so replay, routing, operations and scale needs pick the broker. A payments backbone that must replay months of events at high throughput lands on Kafka. A task system that needs per-message priority and per-message TTL at modest volume lands on RabbitMQ.

Apache Kafka is a distributed, partitioned, replicated commit log. Consumers pull records and track their own offsets, so retention is independent of consumption. Kafka handles millions of messages per second and scales horizontally by adding partitions. It also offers replay, strong per-partition ordering, an ecosystem of Connect, Streams and ksqlDB, and exactly-once processing within Kafka through transactions.

Kafka's costs come from the same design. Ordering holds only within a partition. A classic consumer group tracks one offset per partition, so it has no per-message acknowledgment or redelivery and no arbitrary per-message TTL. Kafka has no native priority queues, it suffers rebalancing storms, which are repeated pauses while partitions move between consumers, and self-managing it is heavy work, which managed services such as MSK and Confluent Cloud reduce.

RabbitMQ is a traditional AMQP smart broker. Its exchanges route messages to queues by one of four exchange types: direct, topic, fanout and headers. It supports per-message acknowledgment, redelivery, TTL, priority queues and complex routing. Quorum queues, which replicate with Raft, give high availability, and RabbitMQ 3.9+ added Streams, a Kafka-like append log.

RabbitMQ buys flexible routing, low latency at modest scale, per-message control, priorities, delayed messages and maturity, which makes it a good fit for RPC and complex task routing. You pay with a throughput ceiling far below Kafka, tens to low hundreds of thousands of messages per second per queue. Deep queues also degrade performance, a limit summed up as "a queue is meant to be empty". There is no built-in long-term replay until Streams, and mirroring or quorum replication adds overhead.

AWS operates SQS and SNS as fully managed services. SQS is a queue in two flavors. SQS Standard provides at-least-once delivery, best-effort ordering and nearly unlimited throughput.

SQS FIFO keeps strict order within a message group. Without batching it handles 300 operations per second, and batching raises that to 3,000. High-throughput mode in some Regions allows up to 70,000 per second per API action. Its exactly-once processing is deduplication by content hash or `MessageDeduplicationId` within a 5-minute window, so it does not by itself make an end-to-end effect exactly-once.

SNS provides pub/sub delivery to SQS, Lambda, HTTP and email. A common durable fan-out pattern connects one SNS topic to several SQS queues.

SQS and SNS buy zero operations, autoscaling, pay-per-use pricing, deep AWS integration and built-in dead-letter queues, which makes them the fastest path to production. You pay with no replay, because a message is deleted after consumption, and a maximum retention of 14 days. The message size limit was 256 KiB until August 2025, when AWS raised it to 1 MiB for standard and FIFO queues, per the AWS announcement at <https://aws.amazon.com/about-aws/whats-new/2025/08/amazon-sqs-max-payload-size-1mib/>. FIFO throughput is capped, per-request cost adds up at very high volume, you are locked in to one vendor, and there are no consumer-group offset semantics.

Apache Pulsar is a log and queue hybrid that separates compute from storage: its brokers are stateless, and the data lives in Apache BookKeeper, so you scale serving and storage independently. It offers native multi-tenancy, geo-replication, tiered storage and four subscription modes: exclusive, failover, shared (queue-like) and key_shared. Pulsar Functions run lightweight stream processing.

Pulsar buys the queue model through shared subscriptions and the streaming model through replay, better multi-tenancy and geo-replication than Kafka, independent scaling of compute and storage, and per-message acknowledgment in shared mode. You pay with more moving parts, namely brokers, BookKeeper and a metadata store, a smaller ecosystem and community than Kafka, and a steeper learning curve.

| Dimension | Kafka | RabbitMQ | SQS/SNS | Pulsar |
|---|---|---|---|---|
| Model | log stream | queue + routing | queue + pub/sub | log + queue |
| Peak throughput | very high (M/s) | moderate | high (Std) | very high |
| Ordering | per partition | per queue | FIFO queue only | per partition/key |
| Replay | yes | no (Streams: yes) | no | yes |
| Per-message ack | no (offset) | yes | yes | yes (shared) |
| Priority queues | no | yes | no | no |
| Ops burden | high (self) / low (MSK) | medium | none | high |
| Exactly-once | within Kafka (txn) | no (idempotency yourself) | FIFO dedup | via txn |
| Best for | event streaming, CDC, analytics | complex routing, RPC, tasks | AWS-native async, glue | multi-tenant unified platform |

The constraints map onto the brokers as follows:

- Replay, high throughput, event sourcing or stream processing points to Kafka.
- Complex routing, priorities, per-message TTL, low-to-mid volume tasks or RPC points to RabbitMQ.
- An AWS deployment that wants zero operations and simple fan-out at moderate scale points to SQS/SNS.
- A unified queue and stream with strong multi-tenancy, geo-replication and independent storage scaling points to Pulsar.
- On AWS with only a durable task buffer to build, SQS beats standing up a Kafka cluster, so do not over-engineer.

### The version-specific truth: KRaft and tiered storage

Older Kafka clusters needed a separate ZooKeeper ensemble to hold cluster metadata, which meant running a second distributed system beside the brokers. KRaft mode replaces ZooKeeper with an internal Raft quorum that stores the metadata. KRaft was early access in Kafka 2.8 and a preview in 3.0, Kafka 3.3 declared it production-ready for new clusters (KIP-833), and Kafka 4.0 removed ZooKeeper mode entirely.

Keeping months of data on broker disks is expensive. Tiered storage (KIP-405) offloads old log segments to object storage such as S3, so a cluster can keep months of data cheaply, and Kafka 3.9 declared it production-ready.

Choosing a broker also chooses a delivery guarantee, and the next section defines the three guarantees precisely.

---

## Delivery semantics: at-most-once, at-least-once, exactly-once

*Used to tie acknowledgment order to what a crash may lose or duplicate, and to limit exactly-once claims.*

The moment a consumer acknowledges a message decides what a crash costs: acknowledge before processing and a crash loses the message, acknowledge after and a crash duplicates it. Suppose a consumer acknowledges a message, starts processing it and crashes halfway. The broker considers the message done, so it is gone. Acknowledging first gives **at-most-once** delivery: each message arrives zero or one times and is never redelivered.

At-most-once comes from acknowledging before processing, or from fire-and-forget sending in the style of UDP. It produces no duplicates, and messages can be lost on a crash. It suits high-volume, low-value telemetry such as metrics samples, where a lost data point does not matter and you would rather not pay for retries. In Kafka, a producer gets it with `acks=0`, and a consumer gets it by committing its offset before processing.

Reverse the order and the crash produces a different result. The consumer processes the message and crashes before it acknowledges, or the acknowledgment is lost on the network, so the broker redelivers the message and it is processed twice. Acknowledging last gives **at-least-once** delivery: each message arrives one or more times and is never lost. At-least-once is the default and most common real-world choice. Duplicates are possible, so consumers must be idempotent, meaning a second processing of the same message has no further effect.

SQS shows the duplicate path directly. A received message stays hidden from other consumers for the visibility timeout, 30 seconds by default and at most 12 hours, per <https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html>. If the consumer has not deleted the message when the timeout expires, it becomes visible again and another consumer processes it at the same time. Set the timeout above the p99 processing time, or extend it while working with `ChangeMessageVisibility`.

A payment consumer on at-least-once delivery that charges a card twice has charged the customer twice, so what you want is an effect that happens exactly once. **Exactly-once** means each message affects the system's state once and only once. Everyone wants that guarantee, and the term is mostly marketing-adjacent. No system can guarantee it end to end across arbitrary external systems, because of the two generals problem: if the network drops the acknowledgment, the producer cannot know whether the message was processed.

Two weaker results get delivered under the exactly-once name. Exactly-once processing holds within a closed system, such as a Kafka-to-Kafka pipeline, through transactions plus the idempotent producer. **Effectively-once** is at-least-once delivery plus an idempotent consumer plus deduplication, and it is what practitioners mean 99% of the time.

> [!WARNING]
> "Kafka has exactly-once semantics, so our pipeline from Kafka into Postgres is exactly-once." Kafka's guarantee holds only for Kafka-to-Kafka pipelines. No end-to-end exactly-once exists across heterogeneous systems; you get the effect in practice by combining at-least-once delivery with idempotent operations and deduplication.

| Semantic | Duplicates | Loss | Cost/latency | Use when |
|---|---|---|---|---|
| At-most-once | no | possible | cheapest | lossy telemetry, best-effort |
| At-least-once | yes | no | moderate (retries) | default; almost everything |
| Exactly-once (txn) | no | no | highest (coordination) | financial/stateful streaming in-cluster |

Transactions are not free, which is why exactly-once is not the default. A transaction coordinator on the broker side adds coordination overhead, transactional writes cost latency and throughput, and the guarantee works only inside the transactional boundary, which means within Kafka. For most systems, at-least-once plus idempotency is cheaper and equally correct. The decision flips for in-cluster stateful stream processing where duplicates are unacceptable and the throughput cost is affordable.

The next section opens both routes to an effect that happens once: Kafka's transactions, and the consumer-side deduplication you build yourself.

---

## How exactly-once is really achieved

*Used to build effectively-once effects with Kafka transactions or the atomic dedup transaction that payments, the inbox and retries rely on.*

A duplicate becomes harmless when the consumer records the message's ID in the same database transaction that applies the message's effect. Take the relay from the outbox that published `OrderPlaced{id=812}` twice. The payment consumer receives both copies, and each says to charge the card $40. Exactly-once can be built inside Kafka, or across any systems with a dedup record you keep yourself, and both routes start from that duplicate.

### Kafka's route: the idempotent producer, transactions and read_committed

Kafka's exactly-once semantics, or EOS, rests on two mechanisms, and each one closes a different duplicate. The first duplicate comes from the producer itself. A producer sends a batch, the broker writes it, and the acknowledgment is lost on the network, so the producer retries and the broker writes the batch a second time.

The **idempotent producer** closes that gap. Setting `enable.idempotence=true`, the default in modern Kafka, turns it on, and it requires `acks=all`. Each producer gets a Producer ID (PID) and a monotonic sequence number per partition. When a retried send arrives after a lost acknowledgment, the broker sees a sequence number it has already written and drops the duplicate. The idempotent producer removes duplicates caused by producer retries, on a single partition and within one producer session.

The second duplicate comes from a consume-process-produce loop. A Kafka Streams job reads an order from one topic, writes an invoice to another topic, and then commits its input offset. If the job crashes after writing the invoice and before committing the offset, it rereads the order on restart and writes the invoice again.

**Transactions** close that gap. A producer that sets `transactional.id` calls `initTransactions`, then `beginTransaction` and `commitTransaction`, and every write between those two calls commits atomically across partitions. The loop works because `sendOffsetsToTransaction` places the consumer's offset commit inside the same transaction as the produced output. Either both commit, or neither does.

A transaction still has one hole. A producer instance hangs in a long GC pause, and its replacement starts and takes over the work. Then the old instance wakes up and commits the invoices it was holding, so they appear twice. The `transactional.id` fences off that "zombie" instance. Registering the ID bumps an epoch stored for it, and the broker rejects writes from any producer that carries the same ID with an older epoch.

A transaction can still abort, and by default a consumer would read the aborted records anyway. Downstream consumers therefore set `isolation.level=read_committed`, which makes them skip records from aborted transactions and wait at any transaction that is still open.

Together these mechanisms give exactly-once within Kafka, for example in Kafka Streams with `processing.guarantee=exactly_once_v2`. The guarantee does not extend to an external database sink unless that sink joins the transaction through two-phase commit (2PC), [which blocks when its coordinator fails](/study/system-design/databases-sql-nosql-sharding-replication#distributed-transactions-and-two-phase-commit), or is made idempotent.

### Your own route: commit the effect and the dedup marker together

The payment consumer writes to Postgres, outside Kafka's boundary, so it builds the effect itself. Effectively-once comes from four phases, and the last two must happen in a fixed order:

- Stamp a stable key. The producer includes a stable **idempotency key** in each message: a business ID such as `order_id`, or a UUID generated at the source. Here the key is `812`, and the relay's second publish carries the same key as the first.
- Deliver at least once. The consumer runs on at-least-once delivery, so it must expect both copies.
- Check the dedup store. Before applying an effect, the consumer checks a **dedup store** keyed by the idempotency key. The store can be a Redis set with a TTL, or a unique constraint in the database.
- Commit the effect with its marker. The state change and the dedup-marker write happen in the same DB transaction, so a crash after applying the charge and before recording the key cannot cause a double-apply on redelivery.

```mermaid
sequenceDiagram
    participant Relay as relay
    participant Bus as broker
    participant Cons as payment consumer
    participant DB as database
    Note over Relay: stamp a stable key (id=812)
    Relay->>Bus: OrderPlaced{id=812}
    Relay->>Bus: OrderPlaced{id=812} again, after a crash
    Note over Bus,Cons: deliver at least once
    Bus->>Cons: copy 1
    Note over Cons,DB: check the dedup store, then commit the effect with its marker
    Cons->>DB: BEGIN, INSERT processed(812), charge $40, COMMIT
    Cons->>Bus: ack copy 1
    Bus->>Cons: copy 2
    Cons->>DB: INSERT processed(812) fails on the unique key, ROLLBACK
    Cons->>Bus: ack copy 2, no second charge
```

```
message{id=abc, op=charge $10}
  BEGIN TXN
    INSERT INTO processed(id='abc')   -- unique key; throws if seen
    UPDATE balance ...                 -- the actual effect
  COMMIT                               -- atomic: effect + dedup marker together
  then ack the message
```

The order inside the transaction does the work. The marker insert runs first and throws on a key it has already seen, so the second copy of 812 rolls back before it reaches the charge. A crash after `COMMIT` and before the acknowledgment makes the broker redeliver the message, the unique constraint rejects the replay, and the consumer acknowledges it without charging again. Putting the marker in Redis and the charge in Postgres would reopen the gap, because a crash between the two writes leaves one without the other.

### Where it breaks: the Kafka boundary and the dedup store's price

Kafka EOS buys a strong guarantee and charges for it in throughput, latency and scope. The throughput cost depends on how many records each transaction carries. Confluent measured a 3% throughput drop for 1 KB records committed every 100 ms. Smaller records or shorter commit intervals cost more, and no published source gives a figure for those heavier cases. Use roughly 10-20% only as a planning placeholder, then measure your own record size and commit interval.

EOS also adds latency and coordination. A `read_committed` consumer waits for each transaction to commit, and the system needs a transaction coordinator. A long open transaction holds back every `read_committed` consumer at that point, and rebalances can also cause trouble. The guarantee's scope stops at Kafka.

The dedup route buys a guarantee that works across any systems. You pay with a dedup store, which is extra infrastructure and cost, a way to generate stable keys, and an extra read per message for the dedup check. You also pay with TTL tuning. A TTL that is too short lets a late duplicate through, and a TTL that is too long grows storage without bound. Choose EOS for a pipeline that stays inside Kafka, and the dedup route as soon as one sink sits outside it.

The dedup route depends on making each effect safe to repeat, and the next section covers the techniques for doing that.

---

## Idempotency and deduplication

*Used to make a repeated message safe under at-least-once delivery, including a charge sent to an outside API.*

An idempotent consumer makes duplicate delivery harmless, so any pipeline whose consumers are idempotent can use cheap at-least-once delivery everywhere. `SET status = 'shipped'` applied twice leaves the order shipped. `balance = balance + 10` applied twice adds $20. **Idempotency** means applying an operation N times yields the same result as applying it once, and it is the load-bearing wall of at-least-once systems.

Some operations are idempotent as written. An absolute set such as `SET status = 'shipped'`, a `PUT` with the full resource, and "delete key X" all are. An increment such as `balance = balance + 10`, "append to list" and "send email", which is an external side effect, are not.

Five techniques turn a non-idempotent operation into a safe one:

- With an idempotency key and a dedup table, the client supplies a unique key, and the server records it and returns the prior result on replay. Stripe's API works this way with its `Idempotency-Key` header, and Stripe may remove a key once it is at least 24 hours old.
- With natural or business key uniqueness, a database unique constraint on `(order_id)` makes the second insert fail harmlessly.
- With a conditional write, compare-and-set on a version number rejects a replayed message that carries a stale version, which also fixes out-of-order delivery. This form of **optimistic concurrency** assumes conflicts are rare and checks for one at write time.
- With an upsert of absolute state, you store the desired end state, never a delta.
- With a dedup window, SQS FIFO deduplicates by a content hash or a `MessageDeduplicationId` within a 5-minute window, and Kafka's idempotent producer deduplicates per producer session.

The dedup state must live somewhere, and the three stores trade cost against how many duplicates slip through. Redis `SETNX` with a TTL is fast and cheap, and the TTL means an older duplicate slips through; Redis is also a separate failure domain from the database the effect lands in. A database unique constraint is the strongest choice, because it is transactional with the effect, and it adds write load and table growth.

A **Bloom filter**, a bit array that answers "possibly seen" or "definitely not seen", is space-efficient for huge key spaces. Its false positives can drop a legitimate message, so use one only when a rare skip is tolerable.

Idempotency has a price. Stored keys grow with throughput times the window, every message pays a lookup in latency, and the window size trades correctness against cost. That price is still far cheaper and simpler than distributed transactions. For a side effect with no natural key, such as an email, you usually accept a rare duplicate, or you add a dedup table keyed by `(user, template, day)`.

An effect in another company's system cannot join your database transaction. When the consumer charges a card through a payment API that supports idempotency keys, it sends a stable key derived from the message's business ID, so the provider's own dedup absorbs a retried call. The consumer then records the charge result and its dedup marker in one local transaction. A crash after the API call succeeds and before that local commit makes the broker redeliver the message, and the consumer calls the API again. Only the stable key stops that second call from charging twice.

A dedup key makes a repeated message safe, and the next problem is two different messages for the same entity arriving in the wrong order.

---

## Ordering and partitioning

*Used to keep per-key order while sizing partitions, which cap how many consumers can run in parallel.*

Ordering within one key is cheap and is almost always what a design needs, while global total ordering across a distributed queue is expensive and rarely needed. All events for user 42, such as a profile edit followed by an account deletion, must apply in order. An event for user 42 and an event for user 99 can interleave freely.

Log systems get per-key order from partitions, the independent ordered logs a topic is split into. Ordering is guaranteed only within a partition. The producer picks a partition with `hash(key) % numPartitions`. All messages with the same key land in the same partition and stay ordered relative to each other, while different keys interleave across partitions without harm.

```mermaid
flowchart LR
    user42["key=user42"] -->|hash| p1["partition 1: [e1 e2 e3] (ordered for user42)"]
    user99["key=user99"] -->|hash| p3["partition 3: [f1 f2] (ordered for user99)"]
    %% NO ordering guarantee BETWEEN partition 1 and partition 3
```

Partitioning sets a ceiling on parallelism. In a consumer group at most one consumer reads a partition, so the maximum parallelism equals the partition count. Pick the partition count for peak parallelism up front.

> [!WARNING]
> "We'll start with 8 partitions and double them when we need more consumers." Raising the count from 8 to 16 changes `hash(key) % numPartitions`, so existing keys rehash to new partitions and per-key ordering breaks for the transition.

One very hot key, such as a celebrity user, turns its partition into a bottleneck while the others idle. The mitigations are composite keys, salting the key with a suffix, or a separate stream for the heaviest users. Each one spreads a key over several partitions and so gives up the per-key order this section defends, which is acceptable only for keys whose order does not matter. Salting is [write sharding](/study/system-design/databases-sql-nosql-sharding-replication#hot-shards-and-hot-keys-detection-and-mitigation) applied to a topic. Partition count also trades ordering against throughput. More partitions give more parallelism, a narrower ordering scope and more overhead, while one partition gives perfect order and no parallelism.

Retries can break order on their own. Message A fails and is retried while message B, with the same key, proceeds, so B lands before A. The fix on the producer is `max.in.flight.requests.per.connection=1`. With the idempotent producer enabled, Kafka allows up to 5 in-flight requests and still preserves order, because per-partition sequence numbers make the broker reject an out-of-order batch. On the consumer, route failures to a per-key holding area.

SQS follows the same shape. SQS Standard gives best-effort ordering with no guarantee. SQS FIFO gives strict order within a message group ID, which plays the role of a partition key and is also the unit of parallelism.

Choose the coarsest key that still gives correct ordering. Ordering by `user_id` spreads millions of keys across partitions and parallelizes well, and ordering by a single global stream serializes everything. If you need global order, you accept a single-partition bottleneck, which is usually a design smell. Prefer per-entity ordering plus a version number for conflict detection.

Partitions set the ceiling on parallelism, and consumer groups are how a fleet of consumers reaches it.

---

## Consumer groups, offsets, backpressure and consumer lag

*Used to scale consumers, place offset commits safely, read lag as the overload signal, and see why a slow batch triggers a rebalance.*

A consumer group spreads a topic's partitions across its members, and the committed offset of each partition decides what a crash loses or repeats. A topic with 12 partitions and a group of 4 consumers gives each consumer 3 partitions. A **consumer group** is a set of consumers that jointly consume a topic, with each partition assigned to exactly one consumer in the group. Adding consumers scales the group out, up to the partition count. Multiple groups each receive the full stream independently, which is pub/sub across groups.

When a fifth consumer joins those four, the 12 partitions must be redistributed so it gets some. The group **rebalances**, meaning it reassigns partitions among the current members whenever one joins or leaves.

Each consumer's position in a partition is its offset. Committed offsets are stored durably, in Kafka in the `__consumer_offsets` topic, and on restart or rebalance a consumer resumes from the last committed offset. The commit point sets the delivery semantic:

- Committing after processing gives at-least-once: a crash before the commit reprocesses the records.
- Committing before processing gives at-most-once: a crash skips the records.
- Auto-commit, `enable.auto.commit`, every 5 s by default, is convenient and can commit records the consumer has not finished processing, which loses them silently. For correctness, commit manually after processing.

**Consumer lag** is the latest produced offset minus the last committed consumer offset: how far behind the consumer is. Lag is the single most important health metric for a streaming consumer. Growing lag means consumers cannot keep up, and steady lag is fine. Lag approaching the retention limit means unprocessed data is about to be deleted.

A log broker does not push records, so a slow consumer falls behind and lag grows, and nothing crashes; the log is the buffer. Downstream of the consumer you still need backpressure. A consumer that writes to a slow database must slow its own consumption, by pulling fewer records or pausing partitions, instead of buffering without bound in memory until it runs out (OOM). RabbitMQ pushes messages, so it bounds in-flight work with prefetch limits (`basic.qos`) and consumer acknowledgments, which is the classic backpressure knob for a push broker.

There are two ways to cut lag. Scale out consumers up to the partition count, and add partitions beyond that. Or raise per-consumer throughput with batching, async I/O, or a bigger `max.poll.records`. Bigger batches carry a trap: if one takes longer to process than `max.poll.interval.ms`, the broker decides the consumer is dead and triggers a rebalance. The result is a livelock, where slow processing causes constant rebalancing and little gets consumed, and the [rebalance section](#rebalance-protocols-storms-and-mitigation) traces it in full.

Pull and push price flow control differently. Pull, Kafka's model, gives consumer-paced flow control and batching, and costs some latency and polling. Push, RabbitMQ's model, gives lower latency and needs explicit prefetch or credit limits to avoid overwhelming consumers. Big batches raise throughput, raise latency and risk poll-timeout rebalances. More consumers cut lag only up to the partition count, and beyond it they sit idle and add rebalance churn.

Lag measures a consumer that is slow; the next section handles a message that can never succeed.

---

## Dead-letter queues, retries and poison messages

*Used to park a message that can never succeed so healthy traffic keeps moving and nothing retries forever.*

A message that can never succeed must leave the main flow, or it blocks every message behind it. An order event references a customer that was deleted yesterday, so the consumer throws on every attempt. That event is a **poison message**: one that repeatedly fails processing, because of a malformed payload, deleted data or a bug. Unhandled, it blocks the queue, which is called head-of-line blocking, or it loops forever and wastes resources without the consumer ever advancing.

The retry policy decides how long a failing message keeps trying, and there are three levels:

- Immediate retry is fine for a transient blip such as a flaky network call. On a persistent failure, a tight retry loop hammers the downstream and spins the CPU.
- Exponential backoff with jitter waits 1 s, 2 s, 4 s and so on, with randomization so retrying clients do not synchronize into a thundering herd. Backoff with jitter is the standard for transient failures.
- A retry limit stops after N attempts and moves the message to a **dead-letter queue (DLQ)**, which prevents infinite loops.

A dead-letter queue is a separate queue for messages that keep failing. A message lands there after it exhausts its retries, fails validation, exceeds its TTL or exceeds a maximum receive count. The DLQ moves the poison message out of the main flow so healthy traffic proceeds, and it preserves the message for inspection, alerting and later reprocessing, which is called redrive.

The brokers implement it differently. SQS sets `maxReceiveCount` on a redrive policy, and after that many receives it moves the message to the DLQ. AWS added a redrive API to replay messages from the DLQ. RabbitMQ uses a dead-letter exchange (DLX), set with `x-dead-letter-exchange`. A reject, a nack, TTL expiry or a length limit triggers it. Kafka has no native DLQ, so you publish failed records to a `*.DLT` topic yourself, as Spring Kafka and Kafka Connect error handling do.

A failing record on a Kafka partition blocks every record behind it while it retries. The retry topic pattern gives Kafka non-blocking retries through tiered topics: `main → retry-5s → retry-1m → retry-10m → DLT`. A failed record moves to a delayed-retry topic, so the main topic keeps flowing, and Uber described the non-blocking retry-topic and DLQ version of it.

Four failures recur around retries and DLQs:

- Head-of-line blocking: one stuck message, especially in an ordered partition, blocks everything behind it, and a DLQ or retry topic breaks the block.
- A DLQ that fills silently. Always alarm on DLQ depth > 0, because a DLQ nobody watches is a data-loss bug in disguise.
- Retrying non-idempotent work: retries multiply side effects unless the consumer is idempotent.
- A poison message in an ordered stream: you cannot skip it without breaking order, so you often must park the whole key.

Blocking and non-blocking retries trade order against throughput. A blocking retry preserves ordering and stalls the partition. A non-blocking retry through a retry topic or DLQ keeps throughput. It also reorders the failed message relative to its siblings, which is acceptable only when retried messages do not need strict per-key order. Aggressive retries raise the success rate for transient errors. They also amplify load during outages into retry storms, so cap attempts and add circuit breakers, which stop calling a downstream that keeps failing.

Retries send one message to the same consumer again; fan-out sends one event to many consumers.

---

## Fan-out patterns

*Used to choose durable broker copying or application copying for one-to-many delivery, including feed push versus pull.*

Fan-out delivers one event to many consumers, and the design choice is where the copying happens and whether each copy is durable. A new `OrderPlaced` event must reach search, email and analytics, each draining at its own pace.

In broker-side fan-out the broker makes the copies. An SNS topic feeding several SQS queues is the AWS-canonical durable fan-out: each queue is durable and drained independently, and SNS filter policies let each queue receive only the messages relevant to it. In Kafka every consumer group reads the whole topic, so fan-out is free and durable through retention, and you only add groups. In RabbitMQ a fanout exchange copies to every bound queue.

In application-side fan-out one consumer reads the event and writes to N places. You gain control, such as a different transformation per target, and you own the retry and partial-failure logic.

Feed systems face the same question at a larger scale. When a user posts, fan-out on write pushes the post into every follower's inbox, which makes reads fast. A celebrity with 100M followers then turns one post into a write storm of 100M inbox writes, a thundering herd of writes. Fan-out on read computes the timeline at read time by querying the accounts a user follows, which makes writes cheap and reads expensive.

Twitter and Instagram run a hybrid: push for normal users, pull for celebrities, and merge at read time. A feed design should state this trade-off and the follower count where it flips.

Broker fan-out through SNS and SQS or Kafka groups is durable and decoupled, and adding a consumer is easy. You pay storage or per-message fees times the number of consumers, and each consumer handles its own failures. Application fan-out is flexible per target, and its partial failures, such as 2 of 5 targets succeeding, create consistency puzzles. Prefer publishing one event and letting each consumer own its outcome over one consumer writing to 5 systems.

Fan-out decides how many consumers see an event; the next section decides how soon each consumer must act on it.

---

## Batch vs stream processing

*Used to choose scheduled replay or always-on processing from how fast a result loses value.*

Batch processing buys throughput and simplicity with latency, and stream processing buys latency with harder state, windowing and late-data handling. A nightly revenue report can wait until 2 a.m. A fraud check on a card swipe cannot.

**Batch** processing works on a bounded, large dataset on a schedule, such as hourly or daily. It has high throughput and high latency, minutes to hours. Spark, Hadoop and MapReduce, data warehouse jobs and nightly ETL are batch tools.

**Stream** processing works on unbounded data continuously, record by record or in tiny micro-batches, with low latency, milliseconds to seconds. Kafka Streams, Flink, Spark Structured Streaming and Amazon Managed Service for Apache Flink (formerly Kinesis Data Analytics) are stream tools.

| Dimension | Batch | Stream |
|---|---|---|
| Latency | high (min–hours) | low (ms–s) |
| Throughput/efficiency | very high (amortized) | good, more overhead per record |
| Complexity | simpler (bounded, reprocessable) | harder (windowing, late data, state) |
| Correctness on reprocess | easy (rerun job) | needs care (idempotent sinks) |
| Cost | cheaper per record | higher (always-on) |
| Use when | reports, training, reconciliation | fraud detection, alerts, live dashboards |

Streaming has three hard parts that batch avoids, because a bounded dataset already knows where it ends:

- Windowing decides when a computation is done, with tumbling (fixed, non-overlapping), sliding (overlapping) or session (closed by a gap in activity) windows.
- Late events need a waiting rule. Events arrive late and out of order, so event time and processing time differ. **Watermarks** decide how long to wait for stragglers, which trades latency against completeness: waiting longer gives a more complete answer, later.
- Running totals must survive a crash, so streaming aggregations need fault-tolerant state, through checkpoints or changelogs.

Two architectures combine the models. The Lambda architecture runs a batch layer, accurate and slow, and a speed layer, fast and approximate, then merges them; it serves both needs, and you maintain two codebases. The Kappa architecture uses a single streaming layer and replays the log to reprocess. Kappa is simpler, and it is the usual modern default, because log retention and tiered storage are cheap.

Batch is cheaper, simpler and easy to reprocess, so do not stream if hourly is good enough. Stream when the business value decays in seconds, as in fraud, alerting and personalization. Micro-batching, as in Spark, sits in the middle, with near-streaming latency and batch-like simplicity.

Every pattern so far assumed the producer publishes reliably; the next section covers a producer that must also update its own database.

---

## The outbox pattern and change data capture

*Used to commit a database row and its event together, with no lost or phantom events and no distributed transaction.*

Writing the event into the database in the same transaction as the business row lets a commit and a publish agree without a distributed transaction. A service saves an order and emits `OrderPlaced` to Kafka as two separate steps. A crash between them leaves the system inconsistent in one of two ways. Either the database is updated and no event is sent, a lost event, or the event is published and the database rolls back, a phantom event. The **dual-write problem** is this gap, and you cannot make a database commit and a Kafka publish atomic without distributed transactions, which are slow and fragile.

The **transactional outbox** writes the event into an `outbox` table in the same local database transaction as the business data. One database and one transaction make the commit atomic. A separate relay, also called the publisher, reads the outbox table, publishes each event to the broker and marks the row sent. [The fundamentals topic introduced the outbox](/study/system-design/fundamentals-and-framework#how-an-outbox-closes-the-dual-write-gap), and this section runs it end to end.

```
BEGIN TXN
  INSERT INTO orders(...)            -- business state
  INSERT INTO outbox(event, payload) -- event, same transaction
COMMIT                               -- atomic; both or neither
```

The relay then moves each row in three phases:

```mermaid
sequenceDiagram
    participant Relay as relay
    participant DB as database
    participant Bus as Kafka
    Note over Relay,DB: read phase
    Relay->>DB: read unpublished outbox rows
    Note over Relay,Bus: publish phase
    Relay->>Bus: publish the event
    Note over Relay,DB: mark phase
    Relay->>DB: mark or delete the row
```

A crash between the publish phase and the mark phase makes the relay publish the same row again on restart. Delivery is therefore at-least-once, and consumers dedupe by event ID.

The relay can run two ways:

- A polling publisher periodically runs `SELECT ... WHERE published=false`. It is simple, and it adds database load and polling latency.
- A CDC relay tails the database transaction log, the MySQL binlog or the Postgres WAL, with **Debezium** and streams row changes to Kafka. There is no polling, latency is low and no application code is needed. You often capture the outbox table, or even the business tables directly, and this is the modern standard.

CDC is broader than the outbox. It turns a database into a stream of change events that feeds cache invalidation, search index sync, replicas and data lake ingestion, as well as the outbox relay. Debezium on Kafka Connect is the dominant stack.

A distributed transaction looks like the direct fix, and it costs more than the outbox. XA and [2PC](/study/system-design/databases-sql-nosql-sharding-replication#distributed-transactions-and-two-phase-commit) across a database and a broker are slow. They block when the coordinator crashes, which leaves resources locked, and many brokers, Kafka among them, do not support them well. The outbox gives up exactly-once delivery in exchange for at-least-once delivery with local atomicity, which is far easier to operate.

The outbox guarantees no lost or phantom events using only local transactions. You pay with an extra table, a relay process and at-least-once delivery downstream, so consumers must deduplicate. Ordering across aggregates needs care, because events for different aggregates can interleave. Choose a polling relay when simplicity matters more than latency and database load. Choose a CDC relay when low latency and no application change justify running Debezium and Connect, which also couples you to the database's log format and permissions.

The consumer side has a mirror image. The **inbox pattern** records processed message IDs so the consumer can deduplicate redeliveries, which is the dedup marker from [How exactly-once is really achieved](#how-exactly-once-is-really-achieved).

With the pieces in place, the next question is how big the topics, partitions and storage must be.

---

## Capacity estimation and back-of-envelope

*Used to estimate rate, partition count, storage and in-flight work, and to show why a saturated queue cannot catch up.*

A broker's size follows from four numbers computed in order: messages per second, bytes per second, partitions, and storage. Take a clickstream ingest for 100M daily active users, each producing 50 events per day.

- Events: 100M users × 50 events = 5B events/day.
- Average rate: 5e9 / 86,400 ≈ 58k events/sec. Peak ≈ 3× average ≈ 175k/sec.
- Bandwidth: at about 500 bytes per event, peak write bandwidth ≈ 175k × 500 B ≈ 87 MB/s, and the average ≈ 29 MB/s.
- Partitions: if one partition sustains about 10 MB/s, a conservative Kafka rule of thumb, throughput needs ≥ 9 partitions. Round up, say to 32, for headroom, consumer parallelism and future growth. The target consumer parallelism also bounds the count.
- Storage: 5e9 events × 500 B = 2.5 TB/day. Replication factor 3 makes it 7.5 TB/day on disk, and 7 days of retention makes it about 52 TB. Long retention at that size is why tiered storage to S3 matters.

Five planning figures cover most estimates:

- Peak runs about 2–3× average for consumer traffic, and higher for spiky events.
- A Kafka partition handles about 10 MB/s of writes and tens of MB/s of reads as a conservative planning number; real limits are higher on good hardware.
- SQS Standard allows nearly unlimited TPS. SQS FIFO allows 300/s, 3,000 batched, and 70k/s per API action in high-throughput mode in some Regions.
- SQS allows approximately 120,000 in-flight messages for most Standard queues. FIFO queues allowed 20,000 until AWS raised their limit to 120,000 in November 2024, per <https://aws.amazon.com/about-aws/whats-new/2024/11/amazon-sqs-increases-in-flight-limit-fifo-queues/>.
- Sequential disk and network throughput, not CPU, is usually the bottleneck for a log broker.

Partition count has a price in both directions. Over-provisioning wastes memory, because each partition costs file handles and memory, and it slows rebalances. Under-provisioning caps consumer parallelism and forces a painful repartition. Estimate for peak consumer parallelism, not throughput alone.

### Little's Law and why a busy queue explodes

A pipeline receives λ = 2,000 msg/s, and each message spends W = 0.25 s in the system, waiting plus processing. **Little's Law**, `L = λ × W`, says the average number of items in a system equals the arrival rate times the average time each one spends there. Here that gives L = 500 messages in flight at steady state. [The fundamentals topic derived the law](/study/system-design/fundamentals-and-framework#queueing-saturation-and-littles-law), and it is the fastest estimate for an async pipeline. It has three consequences for queues:

- Utilization ρ = λ / (c·μ) measures how busy the consumers are, where c is the number of consumers and μ is each consumer's rate. Holding latency W constant while λ rises requires more service capacity, so that ρ stays well below 1. As ρ approaches 1, queueing delay grows non-linearly. In M/M/1, the textbook model of one server with random arrivals, the time a message waits in line is proportional to ρ/(1−ρ), so a queue at 95% utilization waits about 19× as long as one at 50%.
- A steadily growing queue, dL/dt > 0, means λ > c·μ, and no buffer size saves you. You must add consumers or capacity, or shed load. A buffer absorbs bursts, which are temporary spikes in λ, and never a sustained deficit.
- Sizing in-flight messages or a visibility timeout is L = λ × W with W set to the p99 processing time.

Capacity estimates assume each message is processed once, and retries break that assumption.

---

## Retry amplification, retry budgets and metastable failures

*Used to cap retry load so a short failure cannot multiply load and keep the system overloaded after recovery.*

Retries are the most common way a healthy async system tips into an outage that sustains itself after its cause is gone. A request crosses 3 hops, and each hop makes up to 3 attempts. When the deepest service starts failing, one logical request can generate up to 3³ = 27 attempts at that service. **Retry amplification** is this effect: retries multiply through a call graph instead of adding.

During a partial brownout, with the downstream at 50% success, every layer retries, so offered load can spike 3–10× exactly when the system is least able to serve it. A queue makes the spike worse. The broker keeps accepting, so no fast-fail signal reaches producers, and consumers keep re-attempting poison or timed-out work.

Now remove the trigger: the downstream's latency blip ends after a minute, and the system stays overloaded anyway. A brief blip caused timeouts, the timeouts caused retries, the retries raised load, and the higher load caused more timeouts. A **metastable failure** is this pattern. The system has a stable good state and a bad state, and a work-amplifying feedback loop, usually retries or cache-miss storms, sustains the bad state even after the original trigger is gone. Removing the trigger does not recover the system. You must break the loop by draining the queue, dropping retries, shedding load or restarting, which is why an async retry pipeline often does not recover on its own. Bronson et al. describe the pattern in "Metastable Failures in Distributed Systems," HotOS 2021.

A fixed limit of 3 attempts per hop still lets all 27 attempts through, because every request is entitled to its own 3. The main mitigation caps retries as a share of all traffic instead. A **retry budget** allows retries to add at most a fixed fraction of load, for example 10% extra, through a token bucket (a counter that refills at a fixed rate and spends one token per retry) or an adaptive budget, as gRPC and Finagle do. Under normal conditions the budget is never exhausted. During an outage it clamps amplification to a bounded multiplier, which turns an unbounded 27× blowup into a bounded ~1.1×.

Four rules keep retries safe:

- Retry at one layer only, ideally the edge, so retries do not multiply across hops. Lower layers fail fast and let the top layer retry.
- Retry only idempotent operations, and only retryable errors such as timeouts, 503 and 429. A deterministic 400 or validation error never succeeds on retry, which makes it a poison message.
- Add backoff with full jitter to desynchronize the herd, cap total attempts, and add a **circuit breaker**, which stops calling a downstream once its failures cross a threshold and fails fast instead.
- Add [load shedding](/study/system-design/scalability-and-load-balancing#backpressure-and-load-shedding) or admission control at the consumer, so an overloaded system rejects work quickly instead of queueing it into a metastable spiral.

Aggressive retries raise the success rate for transient blips, and they are the primary cause of correlated, self-amplifying outages. Retry budgets and circuit breakers give up a slightly lower transient success rate for a hard ceiling on amplification, which is almost always the right trade at scale.

Retries amplify load from outside a consumer group; rebalances can stall the group from inside.

---

## Rebalance protocols, storms and mitigation

*Used to keep a consumer group consuming through deploys, restarts, slow polling and unstable membership.*

A naive rebalance pauses the whole consumer group, and a group that keeps rebalancing makes no progress while every consumer reports healthy. A group of 6 consumers on 48 partitions loses one pod in a rolling deploy. Under the oldest protocol, all 48 partitions stop until the survivors agree on a new assignment. A rebalance reassigns partitions among group members when membership or topic metadata changes, and done naively it is a stop-the-world event.

A **rebalancing storm** is a run of repeated rebalances that keeps the group mostly paused. Storms are a top cause of runaway lag, and they look like "the consumers are up but nothing is progressing."

### Three timeouts that decide when a member is dead

Three Kafka consumer settings decide when the coordinator considers a member dead, and each detects a different failure:

| Setting | Meaning | Typical | Failure it detects |
|---|---|---|---|
| `heartbeat.interval.ms` | how often the consumer pings the coordinator | 3s | — (liveness signal) |
| `session.timeout.ms` | no heartbeat for this long ⇒ member declared dead | 45s | crashed/partitioned consumer |
| `max.poll.interval.ms` | max gap between `poll()` calls ⇒ member evicted | 5m | *slow processing* (livelock) |

The classic storm runs in a loop. A batch takes longer than `max.poll.interval.ms`, the coordinator evicts the consumer as dead and triggers a rebalance, the consumer rejoins and takes too long again, and the cycle repeats indefinitely. Heartbeats run on a background thread (since KIP-62), so a slow poll does not miss heartbeats. A separate `max.poll.interval.ms` therefore has to exist to catch stuck processing.

### Four protocols, from stop-the-world to incremental

The protocols differ in how many partitions stop during a rebalance. The eager protocol is stop-the-world: every member revokes all its partitions, and the leader recomputes the assignment, so nobody consumes during the round. Eager rebalancing is simple, and it pauses everything.

The cooperative, or incremental, protocol (KIP-429, `CooperativeStickyAssignor`) revokes only the partitions that need to move, so everything else keeps consuming. One big pause becomes small, targeted moves.

A rolling deploy restarts every pod once, and each restart would otherwise trigger a rebalance. **Static membership** (KIP-345, set by `group.instance.id`) gives a member a stable identity across brief restarts. If the member rejoins within `session.timeout.ms`, it reclaims its partitions with no rebalance at all, which suits rolling deploys of stateful stream applications.

Cooperative rebalancing still computes the assignment in one client, the group leader, and still needs a group-wide synchronization round. The next-generation protocol (KIP-848) moves assignment logic to the broker, which makes rebalances fully incremental and the client lighter, so disruption shrinks further. KIP-848 shipped as early access in Kafka 3.7 and became generally available in Kafka 4.0, where consumers opt in with `group.protocol=consumer`.

The mitigation checklist has four items. Raise `max.poll.interval.ms` or lower `max.poll.records` so batches finish in time. On the classic protocol, use cooperative rebalancing with static membership. Avoid autoscaling that flaps group membership. Keep processing off the poll thread if it can stall.

Each timeout trades tolerance against detection speed. A larger `max.poll.interval.ms` tolerates slow batches and delays detection of a stuck consumer. Static membership speeds restarts, and a static member that dies holds its partitions idle until `session.timeout.ms` expires. Pick the timeout to balance restart smoothness against failover speed.

Rebalances exist because a log keeps one offset cursor per partition and so assigns each partition to a single consumer, and the next section traces that cursor design to its root.

---

## The log versus queue distinction at depth

*Used to derive retry, ordering, poison-message and replay behavior from Kafka's per-partition offset versus a queue's per-message ack.*

The acknowledgment model separates a log from a queue more deeply than retention does, and it explains the redelivery, ordering and poison-message differences below. A consumer finishes offset 4 while offset 3 is still failing. A queue lets it acknowledge message 4 alone. A log cannot.

A queue such as SQS or RabbitMQ tracks each message individually. A consumer can acknowledge message 7 while message 4 is still in flight, negatively acknowledge (nack) a single message for redelivery, or set a per-message visibility timeout. Each message is an independent unit of work.

A log such as Kafka tracks a single committed offset per partition, a cursor that says "I have processed up to offset N." You cannot durably mark offset 7 done while leaving offset 4 outstanding, because committing 7 implies offsets 0–7 are handled. Redelivery means rewinding the cursor, which reprocesses everything after it.

| Property | Queue (per-message ack) | Log (offset cursor) |
|---|---|---|
| Redelivery granularity | just the one failed message | rewind offset ⇒ reprocess the tail |
| Selective / out-of-order ack | yes | no (one monotonic offset) |
| Head-of-line blocking | none for unordered work — other workers grab other messages | yes *within a partition* (order is the point) |
| Per-message TTL / priority / delay | native (Rabbit/SQS) | not native (offset log) |
| Redelivery of a poison message | isolated; DLQ that one message | must skip/park or it blocks the partition |
| Fan-out to N consumers | duplicate the queue | free: add consumer groups |
| Replay old data | no (deleted on ack) | yes (rewind to earlier offset) |
| Throughput ceiling | high | very high (sequential append) |

Queues fit independent, parallelizable tasks, where each unit can fail, retry and be dead-lettered on its own and ordering does not matter. A poison message inconveniences one worker, not the whole flow. Logs fit ordered event streams, replay and multi-consumer fan-out, and you inherit head-of-line blocking within a partition and coarse offset-based redelivery, which is why retry-topic and DLQ patterns exist for Kafka.

Using a log as a task queue is a common anti-pattern. You lose per-message acknowledgment, priorities and cheap isolated redelivery, and one bad record can stall a partition. Using a queue for event history or replay fails too, because acknowledged messages are gone. Kafka 4.2 narrows the per-message-acknowledgment gap with share groups (KIP-932), now production-ready, which let several consumers process records from the same partition with individual acknowledgment.

A log keeps old messages, so its consumers must still read them after the producer's code has changed, and the next section covers that contract.

---

## Schema evolution and message contracts

*Used to change fields so old and new producers and consumers stay compatible and retained records do not become poison messages on replay.*

Producers and consumers are decoupled in time, so they almost never run the same code version, and the message schema is the API contract between them. A producer ships a release that renames `amount` to `amount_cents` on Monday, and a consumer deployed last week throws on every new message. Evolving the schema wrongly is a leading cause of poison messages and silent data corruption.

A **schema registry** stores every schema version for a topic and checks each new version against a compatibility mode before a producer may use it. Confluent Schema Registry offers these modes, plus a transitive variant of the first three that checks a new schema against every earlier version instead of only the latest:

- **Backward compatible**: a new consumer can read data written by the old producer. You may add fields with defaults and remove fields, and you upgrade consumers first. Backward is the most common default.
- **Forward compatible**: an old consumer can read data from the new producer, so you upgrade producers first.
- **Full**: compatible in both directions.
- **None**: no checks, which is dangerous.

A few rules keep changes safe. Prefer a schema format with defaults and explicit field IDs, such as Avro or Protobuf, over ad-hoc JSON. Never reuse a field tag or number for a new meaning. Protobuf identifies each field in the bytes by its tag number, and a decoder gives that number whatever meaning its own schema assigns, so bytes written under the old meaning decode as the new one. Never remove a required field, and add new fields as optional with defaults. Register schemas so the registry rejects an incompatible producer at publish time, instead of the bad message poisoning every consumer at read time.

Retention makes the contract long-lived. A log keeps data for days, so a consumer replaying old offsets must decode old schema versions too, and you cannot fix a break by redeploying everyone at once. Schema compatibility becomes a hard, long-lived requirement instead of a deploy-time nicety.

Strict compatibility, Full mode, maximizes safety and constrains how messages can change. Looser modes move faster and risk breaking one side. A registry with enforced compatibility is the standard way to get the safety without manual coordination.

A schema break is one way async fails later and elsewhere, and the next section collects the rest.

---

## When async messaging hurts, deeper failure modes

*Used as the cost list the decision guide sets against the first section's buffering and decoupling benefits.*

Async moves failure later and elsewhere, so a design that adopts it must name which of these costs it accepts. A customer reports that an order placed 20 minutes ago never shipped, and no stack trace exists to read. The six costs below are the counterweight to the benefits in the first section, and an async design is the wrong choice when it cannot say specifically why it accepts them.

- Debugging and observability collapse. A synchronous stack trace becomes a causal chain scattered across producers, brokers and consumers over time. Without a propagated correlation or trace ID and distributed tracing, "where is my message and why didn't it process?" is nearly unanswerable. That tooling is mandatory and it is a real cost.
- Latency and tail latency rise. You added at least one hop and often poll intervals and batching delays. For user-facing, latency-critical paths async is slower, and end-to-end [p99 latency](/study/system-design/fundamentals-and-framework#tail-latency-percentiles-and-coordinated-omission) is now the sum of several queue-wait distributions.
- The client gets no backpressure. A synchronous 503 or 429 tells the caller to slow down immediately. A queue absorbs overload silently, so you can ingest far more than you can process and discover it only through lag alarms. By then the backlog may exceed retention, which is data loss, or take hours to drain.
- Eventual consistency leaks to users. Read-your-writes, monotonic reads and causal ordering across topics become your problem, and "I placed the order but don't see it" is the canonical bug. [The consistency topic defined those guarantees](/study/system-design/cap-theorem-and-consistency#session-and-client-centric-consistency-guarantees).
- Ordering and exactly-once add complexity. The earlier sections showed both as a pure tax that a single synchronous transaction would not pay.
- Async hides failure rather than removing it. A failed synchronous call fails loudly and immediately. A failed async message fails later, elsewhere, possibly silently in a DLQ nobody watches. You have traded immediate, local failure for deferred, distributed failure, which is sometimes a bad trade.

The rule of thumb follows. Reach for async when work is genuinely deferrable, load is spiky, or you need fan-out and decoupling. If the operation is a simple, low-latency, strongly consistent request and response, a synchronous call plus a database is simpler, faster and easier to debug. Do not pay the async tax for nothing.

Those six costs are the price side of every choice in the decision guide that closes this topic.

---

## Trade-offs and when to use what

*Used as the final decision guide that applies the earlier broker, guarantee, ordering, retry and consistency choices to one design; it adds no new mechanism.*

Every async design bets that decoupling and buffering are worth added latency, eventual consistency, and the work of handling duplicates and ordering, and each choice below prices one part of that bet. The post pipeline from the opener shows the bet applied once. Posts can be deferred, because the search index, notifications and analytics need not finish before the author gets a response, load is spiky, and three consumers need the same event. So it uses a log with one consumer group per consumer, at-least-once delivery, and a dedup check on the post ID in each consumer.

Async pays off when work can be deferred, load is spiky, or you need decoupling or fan-out. Use sync when the user needs the result immediately or the flow is simple and low-latency, and do not add a broker "because scale" without a number that justifies it.

A task done once goes on a queue, and a broadcast goes on pub/sub. Replay, history, high throughput, multiple independent consumers or CDC go on a log, at the price of managing offsets and retention yourself.

Among brokers, Kafka fits high-throughput streaming and replay, and RabbitMQ fits routing, priority and RPC at modest scale. SQS/SNS fits zero-ops, AWS-native async, and Pulsar fits a unified queue and stream with multi-tenancy and geo-replication.

For delivery, default to at-least-once with idempotent consumers, and use at-most-once only for lossy telemetry. Use exactly-once through Kafka transactions only for in-cluster stateful stream processing where duplicates are unacceptable and you can pay the throughput cost.

Order per business key through partitioning, and avoid global order, which serializes everything. Add version numbers for conflict detection.

Async means eventual consistency for users. If a user must see their write immediately, either do it synchronously or serve read-your-writes from the write path while the event propagates.

Six building blocks make an async design safe to run: capped retries with backoff and jitter, a DLQ with alarms, idempotency for safe replay, an outbox for atomic publish, consumer-lag alarms, and circuit breakers to stop retry storms.

> [!KEY-TAKEAWAY]
> Every async design is a bet that decoupling and buffering are worth added latency, eventual consistency, and duplicate and ordering handling. Name that bet, the guarantee each piece of work needs, and its price, and the price of each.

---

## Common interview follow-up questions

*Drill list for applying the file's mechanisms to concrete design and failure scenarios; no later section depends on it.*

1. "You have at-least-once delivery. A payment charge could be processed twice.
   How do you prevent double-charging?" → idempotency key + dedup table in the
   same transaction as the charge.
2. "Kafka claims exactly-once. Is that real end-to-end?" → No; only Kafka→Kafka
   via txn + idempotent producer; external sinks need idempotency/2PC.
3. "Your consumer lag is growing. Walk me through diagnosis and fixes." → check
   producer rate spike vs consumer throughput, scale consumers up to partition
   count, add partitions, batch, watch max.poll.interval rebalances.
4. "A malformed message keeps crashing your consumer and blocks the partition.
   What do you do?" → retry with backoff, cap attempts, route to DLQ / retry
   topic, alarm on DLQ.
5. "How do you publish an event and update your DB atomically?" → transactional
   outbox + CDC (Debezium); explain why 2PC is avoided.
6. "Design a notification fan-out to 100M users." → SNS→SQS or Kafka groups; feed
   fan-out-on-write vs read vs hybrid; hot-key handling.
7. "Kafka vs SQS for this system — defend your choice." → replay/throughput/
   ordering vs zero-ops/managed; tie to constraints.
8. "How do you guarantee ordering while retrying failures?" → per-key partition,
   in-flight limits, blocking vs non-blocking retry trade-off.
9. "When would you choose RabbitMQ over Kafka?" → complex routing, priorities,
   per-message TTL, RPC, lower volume.
10. "Batch or stream for fraud detection / for daily revenue reports?" → stream vs
    batch by latency-value decay; Lambda vs Kappa.
11. "How big should your Kafka cluster be for X events/sec?" → the QPS→bandwidth→
    partitions→storage estimation above.
12. "Your DLQ has 10k messages. Now what?" → inspect, fix root cause, redrive;
    the DLQ is not a graveyard.

## References

*Source list only: supplies provenance for claims, versions, limits and named mechanisms; no later claim depends on reading it.*

- Alex Xu, *System Design Interview* Vol 1 & 2, and the ByteByteGo blog/newsletter
  (bytebytego.com) — messaging, notification systems, fan-out, Kafka deep dives.
- Martin Kleppmann, *Designing Data-Intensive Applications* (DDIA), Ch. 11
  "Stream Processing" and Ch. 4/5 — logs, delivery semantics, CDC, ordering.
- Apache Kafka documentation — kafka.apache.org/documentation (exactly-once,
  idempotent producer, transactions, KRaft, tiered storage).
- KIP-833 (KRaft production-ready in Kafka 3.3), the Apache Kafka 3.9.0 release announcement (tiered storage production-ready), the
  4.0 upgrade notes (ZooKeeper mode removed), the KIP-848 consumer rebalance
  protocol docs (early access 3.7, GA 4.0), and the 4.2.0 release announcement
  (share groups, KIP-932, production-ready).
- Confluent blog — "Exactly-once semantics in Kafka" and "Transactions in Apache
  Kafka" (zombie fencing by `transactional.id` epoch; 3% throughput cost for 1 KB
  records committed every 100 ms).
- AWS docs — SQS (Standard vs FIFO, high-throughput mode, DLQ redrive, quotas,
  visibility timeout), SNS fan-out, aws.amazon.com/sqs/features. AWS What's New,
  "Amazon SQS increases maximum message payload size to 1 MiB" (Aug 4, 2025), and
  "Amazon SQS increases in-flight limit for FIFO queues from 20K to 120K"
  (Nov 21, 2024).
- Stripe API reference — idempotent requests (keys may be removed after 24 hours).
- Apache Pulsar docs — pulsar.apache.org (subscription modes, BookKeeper,
  geo-replication).
- RabbitMQ docs — quorum queues, streams, dead-letter exchanges, prefetch/QoS.
- Debezium documentation — CDC and the outbox pattern (debezium.io).
- microservices.io (Chris Richardson) — Transactional Outbox, Saga, CQRS patterns.
- Uber Engineering blog — "Building Reliable Reprocessing and Dead Letter Queues
  with Apache Kafka".
- Netflix / Discord / Stripe engineering blogs — Kafka usage, idempotency keys
  (Stripe API), event-driven architectures.
- Nathan Bronson et al., "Metastable Failures in Distributed Systems," HotOS 2021.
- system-design-primer (GitHub, donnemartin) — messaging and async sections.
- YouTube: ByteByteGo ("Kafka vs RabbitMQ", "Exactly Once"), Hussein Nasser
  (messaging/queues playlist), Gaurav Sen ("Message Queues", "Kafka"), "Jordan
  has no life" (Kafka internals, log-based streaming), System Design Interview
  channel.
