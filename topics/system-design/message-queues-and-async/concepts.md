# Message Queues, Streaming and Asynchronous Processing

An author publishes a post. Search, notifications, and analytics all need to hear about it. The timeline serves 200 million daily users and peaks at about 8,000 posts per second. Three calls per post would produce 24,000 downstream calls per second before retries. If the author waits for all three, the slowest service sets the wait. A notification deployment can hold up publishing even though the post itself could have been saved.

A broker lets the post service save the post and hand off the other work. The services can then run at different times, scale at different speeds, and change independently. The application now needs a way to handle delayed updates, duplicates, and work that never completes. Which parts of the request should wait, and what should the broker and consumers promise for the rest?

The previous topic followed a relay that published `OrderPlaced{id=812}` twice after a crash. The payment example below shows how a consumer can recognize both deliveries and apply the effect once. [How exactly-once is really achieved](#how-exactly-once-is-really-achieved).

> [!TIP]
> Reading map. Allow about 62 minutes for the full guide. For a first pass, read the queue, pub/sub, and log comparison, then follow the payment and outbox examples. Use the sizing, retry, and rebalance sections when you need to design for peak traffic or diagnose a backlog.

---

## Why asynchronous messaging, and when it hurts

A customer places an order while the email service is restarting. If checkout calls email by synchronous HTTP or gRPC, checkout waits for a reply or a timeout. If email is deferred, checkout can confirm the saved order while an email worker catches up later.

A **message broker** accepts messages from producers and makes them available to consumers. With a durable handoff, a worker can disappear and leave unacknowledged work available for another worker. The guarantee depends on how the producer confirms the write, how the broker stores it, and how long it retains it.

```mermaid
flowchart TD
    U["Customer places an order"] --> C["Checkout saves the order"]
    C --> H["Record a durable handoff"]
    H --> A["Confirm the saved order"]
    H --> Q["Broker buffers email work"]
    Q --> W["Email worker sends when available"]
```

A producer can publish an event without knowing who reads it. Search, analytics, and cache invalidation can deploy and scale independently. The broker also separates their processing rates. Suppose jobs normally arrive at 100 per second and workers can complete 200 per second. A 30-second burst at 1,000 per second leaves `(1,000 - 200) × 30 = 24,000` jobs waiting. After traffic returns to 100 per second, the fleet can drain 100 extra jobs per second. The backlog takes another 240 seconds to clear. This is **load leveling**. It works when the work can wait, the queue can hold the burst, and the consumers will eventually have spare capacity.

The user still needs feedback. An accepted job and a completed job mean different things. If an image resize takes minutes, return a job ID and expose status by polling, callback, or WebSocket. If the user cannot continue until they know a price or whether login succeeded, keep that decision synchronous. Publishing a request and blocking on a reply queue adds a broker hop and more failure paths. Request/reply messaging fits when the work and reply really need to survive independently, such as a long-running job.

| Requirement | First choice | Reason |
| --- | --- | --- |
| User needs an immediate answer, as with a price or login | Synchronous RPC | The result and failure are visible in the same call. |
| Work can wait, as with email, image resize, or analytics | An async queue | The producer can continue after a durable handoff. |
| A user must see a write on refresh | Confirm the write synchronously and serve the user from a current view | Search and other derived systems can update later. |
| Short bursts exceed a downstream's capacity | A bounded async buffer | Workers drain after the spike. A sustained deficit still needs more capacity or less work. |
| Simple request and response with a tight latency budget | A direct call | A broker would introduce another hop, queue wait, and operational dependency. |

The broker is itself stateful infrastructure. Someone has to manage availability, storage, capacity, and upgrades, even if a provider runs the servers. Consumers can process messages out of order, repeat a side effect, or lag behind a write. Carry a trace or correlation ID so you can follow one operation across those boundaries. A synchronous `503` can tell a caller to slow down. An async path needs explicit limits and alarms so a growing backlog sends a signal too. [Backpressure and load shedding](/study/system-design/scalability-and-load-balancing#backpressure-and-load-shedding).

---

## Queue vs pub-sub vs log-based streaming

An image service has 1,000 resize jobs and four interchangeable workers. A job should go to one worker at a time. If they share the work evenly, each gets about 250 jobs. A **work queue**, or point-to-point queue, distributes messages among competing workers. Acknowledging or deleting a job tells the queue that it can remove it from active work. A crash or a lost acknowledgment can lead to redelivery, so the resize effect still needs to be safe to repeat. RabbitMQ classic queues, SQS, and ActiveMQ support this style. Celery and Sidekiq are job frameworks that use queue backends.

```mermaid
flowchart TD
    P["Image service submits 1,000 jobs"] --> Q["Work queue"]
    Q --> A["Worker A handles a subset"]
    Q --> B["Worker B handles a different subset"]
    A -->|"Acknowledges its finished job"| Q
```

Now consider one `OrderPlaced` event. Search, email, and analytics each need an opportunity to process it. **Publish-subscribe**, or pub/sub, distributes an event to each matching subscription. It copies work across subscriptions and can still share work among workers inside each subscription. A bare RabbitMQ fanout exchange routes to bound queues. SNS can deliver to separate durable SQS queues. An offline subscriber needs a configured queue, durable subscription, or another recovery path to receive what it missed.

```mermaid
flowchart TD
    P["Order service publishes one event"] --> T["Pub/sub topic"]
    T --> S["Search subscription"]
    T --> E["Email subscription"]
    T --> A["Analytics subscription"]
```

Next month, a fraud team wants 30 days of old orders. An acknowledged work item is usually gone from the queue. A **log-based stream** retains records for a configured period or size independently of who has read them. It appends entries to an ordered sequence, divided into **partitions**, which are separate logs that can live on different brokers. Kafka, Amazon Kinesis Data Streams, Pulsar, and Redpanda offer partitioned streams. Google Cloud Pub/Sub also offers retained-message replay with seek under its retention settings. Its subscriptions have different semantics from Kafka's raw partition offsets.

A consumer group reads each partition at its own rate. An **offset** identifies a record's position. In Kafka, the committed group offset records the next position to resume from. Moving the position backward lets the group replay records that are still retained.

```mermaid
flowchart LR
    subgraph P["One partition with seven-day retention"]
        O1["Offset 1"] --> O2["Offset 2"] --> O3["Offset 3"] --> O4["Offset 4"] --> O5["Offset 5"]
    end
    A["Search group resumes at 2"] -.-> O2
    B["Analytics group resumes at 5"] -.-> O5
```

In a classic Kafka consumer group, one member owns a given partition at a time, which divides work like a queue. Different groups read the same retained data independently, which provides fan-out without storing a separate broker copy per group.

### What each model costs: history, ordering and operations

Worker B acknowledges resize job 412. It is no longer available to a new consumer. If job 412 was instead an event in a retained log, a future consumer could start at or before its position and see it.

| Question | Work queue | Pub/sub | Retained log |
| --- | --- | --- | --- |
| Who receives the work? | One worker per delivery, with possible redelivery | Each matching subscription | Each group reads independently and divides partitions among members |
| What happens after acknowledgment? | The broker can remove the item | Depends on durability and retention for the subscription | The record stays available within retention |
| Can a new consumer read historical data? | Usually no | Only when the product retains history and supports replay | Yes, within retention |
| Where does order hold? | Depends on the queue, workers, and retry behavior | Depends on the subscription and its ordering options | Within a partition in stored order |
| What does the team manage? | Per-message acknowledgments, retries, and dead letters | Subscriptions, filters, and buffering for slow consumers | Offsets, partitions, retention, and replay |
| Typical use | Independent tasks | Notifications and fan-out | Event history, analytics, event sourcing, or change data capture (CDC) |

Queues can process independent tasks at high rates and isolate a failed item. Each additional recipient usually needs its own queue or subscription. Logs can support high throughput through sequential appends and batching, but a slow reader still uses read bandwidth and may fall outside retention. For a simple email job, per-message retry is often more useful than a retained history. For a search index that must be rebuilt after a schema change, the history can be the reason to choose a stream.

---

## Kafka vs RabbitMQ vs SQS-SNS vs Pulsar

A payments pipeline needs to replay months of events. A background job system needs priority, per-message expiry, and selective retry. Those requirements start in different parts of the broker landscape. Choose by the required behavior, then measure throughput and latency with the actual messages.

### Kafka and RabbitMQ

**Apache Kafka** stores replicated, partitioned logs. Readers pull batches and advance offsets. Retention does not depend on acknowledgment. Kafka can reach millions of small messages per second across a suitably sized cluster. Apache Kafka Connect integrates sources and sinks, Kafka Streams processes streams, and ksqlDB adds a SQL interface in the Kafka ecosystem. Kafka transactions can make a consume-transform-produce pipeline's results visible once inside Kafka.

Classic groups commit a position per partition. They do not have individual durable acknowledgments, arbitrary per-record TTL, or priority queues. Group membership changes can interrupt processing. Kafka's newer share groups add a separate per-record acknowledgment model, covered later. Managed services like Amazon MSK and Confluent Cloud reduce cluster operations.

**RabbitMQ** routes AMQP messages through exchanges. A direct exchange matches an exact routing key, a topic exchange matches a pattern, a fanout exchange uses all bindings, and a headers exchange matches configured headers. Workers can acknowledge or reject individual messages. Queue type and configuration determine features such as message TTL and priority. Plugins or dead-letter routing can support delayed work. Quorum queues use Raft to replicate data. RabbitMQ introduced Streams in 3.9 for retained, replayable logs.

Routing flexibility and per-job control are useful for tasks and RPC. Replication, durable confirms, persistent messages, and deep backlogs all affect performance. Published rates can range from tens to low hundreds of thousands of messages per second in particular queue benchmarks. Use load tests for sizing. A long queue can indicate that workers are falling behind and may increase disk or memory pressure.

### SQS, SNS, and Pulsar

**Amazon SQS Standard** is a managed work queue that delivers at least once with best-effort order. It scales to high request rates. **SQS FIFO** preserves delivery order within a message group and lets different groups progress independently. The baseline is 300 API transactions per second per action per partition. Batching up to 10 messages can turn that into 3,000 messages per second per action per partition. High-throughput mode has Region-specific request quotas, up to 70,000 unbatched transactions per second per action in some Regions. Distribute work across message group IDs to use that parallel capacity. [Amazon SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html).

FIFO send deduplication uses a content hash or a stable `MessageDeduplicationId` within a five-minute window. That protects a repeated send during the window. A worker can still process a delivery again if it fails to delete it on time. Retention can be up to 14 days, and acknowledged messages cannot be replayed as a log. In August 2025, AWS raised the maximum SQS message payload from 256 KiB to 1 MiB for Standard and FIFO. [AWS payload announcement](https://aws.amazon.com/about-aws/whats-new/2025/08/amazon-sqs-max-payload-size-1mib/).

**Amazon SNS** publishes to protocol-specific subscriptions, including SQS, Lambda, HTTP endpoints, and email where supported. For durable fan-out, give each service its own SQS queue. The provider manages broker servers. The team still owns quotas, policies, dead-letter queues, visibility, and request cost. SQS/SNS fit AWS-integrated workflows that do not need replay or partition offsets. Moving those workflows to another provider can require changing the application's messaging APIs and policies.

**Apache Pulsar** separates serving from durable storage. Brokers handle client requests and Apache BookKeeper stores the data, so each layer can scale separately. Pulsar offers multi-tenancy, geo-replication, tiered storage, and Functions for lightweight processing. Its subscription modes are Exclusive, Failover, Shared, and Key_Shared. Shared can distribute individual messages among workers. Key_Shared keeps a key on one consumer at a time under its ordering and batching rules. Pulsar transactions can commit supported publishes and acknowledgments together across topics and partitions. Pulsar gives a single platform both queue-like delivery and replay. It also adds BookKeeper and a metadata service to operate, and its ecosystem is smaller than Kafka's.

| Need | Kafka | RabbitMQ | SQS and SNS | Pulsar |
| --- | --- | --- | --- | --- |
| Replay | Retained log | Streams | Separate archive needed | Retained topics and subscription cursors |
| Individual job control | Share groups add record acknowledgments | Acks, priority and TTL by queue type | Receive, delete, and change visibility | Individual acks where the mode supports them |
| Ordering scope | Partition in a classic group | Queue delivery order, subject to worker and retry behavior | Message group in FIFO | Topic partition, key, or subscription mode |
| Message priority | Use separate topics or application scheduling | Native on supported queue types | Use separate queues or application scheduling | Use separate topics or application scheduling |
| Duplicate protection | Idempotent producer and Kafka transactions protect different boundaries | Consumers handle redelivery with application idempotency | FIFO send deduplication has a five-minute window | Transactions can cover publishes and acknowledgments inside Pulsar |
| Throughput and operations | Partitioned scale, with a cluster to operate or procure | Per-queue rates depend on routing, replication, and queue type | Managed service with request, batching, and FIFO quotas | Brokers and storage scale separately, with more components to operate |
| Main reason to choose it | Event streaming, CDC, or reprocessing | Flexible task routing | Managed queues and fan-out on AWS | Combined stream and queue use, multi-tenancy, or independent storage scaling |

### The version-specific truth: KRaft and tiered storage

Older Kafka clusters used a separate ZooKeeper ensemble for metadata. **KRaft** puts metadata in a Kafka controller quorum that uses Raft. It was early access in Kafka 2.8, in preview in 3.0, and production-ready for new clusters in 3.3 under KIP-833. Kafka 4.0 removed ZooKeeper mode.

Keeping months of log segments on local disks can be expensive. Tiered storage under KIP-405 can move older closed segments to a remote layer such as object storage while readers still use offsets. Kafka 3.9 marked the feature production-ready. A deployment still needs a compatible remote storage implementation and a retention plan for both tiers.

---

## Delivery semantics: at-most-once, at-least-once, exactly-once

A worker receives an order and writes an invoice. At what point should it tell the broker the work is complete? A crash on either side of that acknowledgment changes what happens next.

```mermaid
flowchart TD
    M["Invoice job arrives"] --> A["Acknowledge first"]
    M --> B["Commit the invoice first"]
    A --> AC["Crash before storing invoice"]
    AC --> AL["Job may be lost"]
    B --> BC["Crash before acknowledgment"]
    BC --> BR["Broker can redeliver the job"]
```

With **at-most-once**, the operation may be skipped but is never attempted twice within the guarantee's scope. Committing a Kafka offset before processing uses that trade-off on the consumer side. A fire-and-forget send, such as UDP-style telemetry or Kafka `acks=0`, also gives up confirmation and can lose records. The producer setting alone does not guarantee that the rest of the pipeline cannot introduce duplicates. A lossy metrics sample may be cheap enough to skip.

With **at-least-once**, an unacknowledged record remains eligible for another delivery while it is durable, retained, and retryable. A worker may commit the result and crash before its acknowledgment reaches the broker. The next worker can repeat the task. This is a common starting point when missing an event matters and the consumer can make repeats harmless.

SQS makes the gap visible. A received message normally becomes hidden for the visibility timeout, which defaults to 30 seconds. If a worker takes 45 seconds, a second worker may receive the message after second 30 while the first is still running. Set the timeout using measured processing times and add room for deletion, or extend it while working with `ChangeMessageVisibility`. The maximum is 12 hours from the receive request. A timeout that is too long also delays retry after a crash. [Amazon SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html).

With **exactly-once effects**, the system changes the relevant state once for each logical message. It may still attempt the work more than once. If a reply goes missing, the sender cannot tell whether the request failed or succeeded and lost its reply. That is the acknowledgment ambiguity illustrated by the two generals problem. The design needs a protocol that can recognize or atomically commit the result.

| Guarantee | What a crash can do | When it fits |
| --- | --- | --- |
| At-most-once | Skip work after early acknowledgment | Loss-tolerant telemetry |
| At-least-once | Repeat work after a late or lost acknowledgment | Durable jobs with duplicate-safe effects |
| Exactly-once within a transactional scope | Retry work while exposing one committed result | Stateful stream processing with output and checkpoints in the same scope |
| Effectively-once at a sink | Receive repeated messages but apply one business effect | Database writes or external APIs that can recognize stable operation IDs |

A transactional broker pays for coordination and can make readers wait for commit. A database sink can instead make its own effect idempotent. The next two designs show where each guarantee starts and ends.

---

## How exactly-once is really achieved

The outbox relay publishes `OrderPlaced{id=812}` twice. Each copy requests a $40 payment. If a consumer applies both copies as new work, the total is $80. The fix depends on where the result lives. A Kafka transaction can cover Kafka results and offsets. A payment consumer needs a guarantee at the ledger or payment provider that owns the effect.

### Kafka's route: the idempotent producer, transactions and read_committed

A producer sends a batch. Kafka stores it, but the acknowledgment is lost. The producer sends the same batch again. Kafka's **idempotent producer** gives sends a producer ID (PID) and a sequence number per partition. The broker can recognize a repeat of that batch within the producer session. Publishing the same business event twice as two new sends can still create two records.

The setting is `enable.idempotence=true`. Modern Kafka clients enable it by default if there are no conflicting settings. It requires `acks=all`, retries enabled, and `max.in.flight.requests.per.connection` no greater than 5. Those are producer guarantees. Consider a processor that reads order offset 90, publishes an invoice, and then commits its input position. If it crashes after publishing but before committing offset 91, it can reread offset 90 and produce a new invoice record. Producer retry deduplication alone does not cover that crash.

```mermaid
sequenceDiagram
    participant P as Stream processor
    participant K as Kafka
    participant D as Downstream reader
    K-->>P: Read order at offset 90
    P->>K: Begin transaction and produce invoice
    P->>K: Add input offset 91 to the transaction
    Note over P,K: Commit makes output and offset durable together
    P->>K: Commit transaction
    K-->>D: Read committed invoice
```

A transactional producer sets `transactional.id` and calls `initTransactions`. It calls `beginTransaction` before writing outputs and uses `sendOffsetsToTransaction` to include its input progress. `commitTransaction` commits those writes and offsets together. Writes can span partitions. If the transaction aborts, neither the invoice nor the offset is committed. The work can then be attempted again.

Suppose an old producer resumes after a long garbage collection pause. Its replacement may already be processing the same work. When the replacement initializes with the same logical `transactional.id`, Kafka advances the producer epoch. The broker rejects the old instance's writes and commits with the stale epoch. This is **fencing**. The transaction API also needs current consumer-group metadata when committing the group's offsets.

Consumers that must see only committed output set `isolation.level=read_committed`. They skip aborted transactional records. An open transaction can hold back later records in the same partition until it resolves. Kafka Streams exposes these guarantees with `processing.guarantee=exactly_once_v2`. This covers Kafka input positions, outputs, and supported Kafka Streams state. An external database or API call does not join that transaction just because the processor called it.

### Your own route: commit the effect and the dedup marker together

Suppose the payment effect is a $40 debit recorded in the consumer's own PostgreSQL ledger. Both deliveries carry the same stable **idempotency key**, `812`, for this operation. That key can come from the business operation or a UUID generated once at the source. If one order can have several legitimate payments, use a payment operation ID instead of reusing the whole order ID.

Insert the key under a unique constraint and write the debit in the same transaction. Let the database handle two workers racing to insert the same key. The worker that wins applies the debit. The other worker finds the marker and acknowledges its delivery without applying the debit. The unique marker table is the **dedup store**.

```mermaid
sequenceDiagram
    participant R as Outbox relay
    participant B as Broker
    participant C as Payment consumer
    participant D as Ledger database
    R->>B: Publish copy 1 of payment 812 for $40
    R->>B: Publish copy 2 after relay restart
    B->>C: Deliver copy 1
    C->>D: Commit unique marker 812 and $40 ledger debit
    Note over C,D: Worker crashes before acknowledgment
    B->>C: Redeliver copy 1
    C->>D: Try to insert marker 812
    D-->>C: Marker already exists
    C->>B: Acknowledge copy 1 without another debit
    B->>C: Deliver copy 2
    C->>D: Try to insert the same marker
    D-->>C: Marker still exists
    C->>B: Acknowledge copy 2 without another debit
```

An equivalent PostgreSQL transaction for a $10 debit with ID `abc` can use `ON CONFLICT DO NOTHING RETURNING` to distinguish a new marker from a duplicate. That lets the transaction finish normally in either case.

```text
BEGIN
    INSERT INTO processed_messages (id) VALUES ('abc')
        ON CONFLICT (id) DO NOTHING RETURNING id
    If the insert returns a row, record the $10 debit in the ledger
COMMIT
Acknowledge the delivery
```

A crash before commit rolls back the marker and the debit. A crash after commit leaves both. A standalone Redis marker and a PostgreSQL debit do not share that outcome. If the marker is saved first, a crash can cause the retry to skip a debit that never occurred. If the debit is saved first, a crash can leave the retry free to charge again.

An external card charge needs a different boundary. The worker calls the provider with the same payment key on every attempt. If it loses the reply, it can retry with that key and recover the provider's prior result, subject to the provider's guarantees. The worker then records the result and the local marker together. A database transaction around the API call alone cannot roll back the provider's charge.

### Where it breaks: the Kafka boundary and the dedup store's price

A Kafka transaction has a coordinator, markers, and a commit round trip. In one Confluent benchmark with 1 KB messages and 100 ms transactions, the transactional producer achieved about 3% less throughput than an ordered at-least-once producer. A separate Kafka Streams test with a 100 ms commit interval measured a drop of about 15% with 1 KB records and 30% with 100-byte records. Each figure belongs to its own test. Measure your throughput at the required batch size and commit interval. Open transactions and rebalances can increase consumer lag. [Confluent's benchmark and configuration](https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/).

A database dedup design pays for a unique index lookup or conditional insert and storage for the marker. Keep it at least as long as a duplicate can return, including retries, redrive, or replay. Longer retention costs storage. Expiring keys earlier leaves a path for older repeats.

An external sink can also use a connector protocol that coordinates the sink's durable state and input progress. Some use two-phase commit (2PC) where the participants support it. A prepared transaction can block while its coordinator recovers. Plain Kafka transactions do not enroll PostgreSQL or a payment provider automatically. For each path, find the component that owns the effect and identify what it can commit or deduplicate. [Distributed transactions and two-phase commit](/study/system-design/databases-sql-nosql-sharding-replication#distributed-transactions-and-two-phase-commit).

---

## Idempotency and deduplication

Apply `SET status = 'shipped'` twice and the status stays shipped. Apply `balance = balance + 10` twice and the balance increases by $20. An operation is **idempotent** when applying it repeatedly has the same effect as applying it once. Check what the operation changes. A repeated status update can still send two emails if the handler emits email on every call.

| Technique | What a repeated delivery does |
| --- | --- |
| Absolute set, full-resource `PUT`, or delete by key | Writes the same end state again or finds it already present. A handler must also account for any extra effects it triggers. |
| Stable request key | A provider such as Stripe can return the previously stored result for the same `Idempotency-Key`. Stripe can remove keys once they are at least 24 hours old. |
| Natural business key | A unique constraint on `order_id` can prevent a duplicate order row when each ID is allowed only one. |
| Version check or conditional write | An update with version 7 can be rejected once version 8 is stored. This is optimistic concurrency. It works for newer snapshots that supersede older ones. Ordered deltas need a gap policy as well. |
| Upsert absolute state | Replacing a value with the desired state makes a retry harmless if a delayed update cannot overwrite newer state. |
| Broker deduplication window | SQS FIFO filters repeated sends with the same deduplication identity for five minutes. Kafka's idempotent producer filters producer retry duplicates within its session. |

Redis `SETNX` illustrates a fast check-and-claim. Use an atomic set with an expiry if a temporary claim is enough. Redis still cannot atomically protect an effect in another database. A PostgreSQL unique constraint next to the effect costs index and table writes but can commit with the state. A **Bloom filter** uses compact memory to answer “possibly seen” or “definitely not seen.” If “possibly seen” makes you drop a record, a false positive can discard valid work. Confirm the hit in an authoritative store unless a rare skip is acceptable.

At 2,000 distinct IDs per second, a 24-hour window keeps `2,000 × 86,400 = 172.8 million` IDs. At an assumed 64 bytes per stored ID, that is about 11 GB before extra index, replication, or storage overhead. Extending the window to 48 hours doubles the estimate. Set it from the actual duplicate horizon and the cost of missing an old replay. If the operation needs permanent protection, prefer a durable business key or ledger constraint.

For an email with no natural request key, decide what users consider the same send. `(user, template, day)` might fit a daily reminder. It would suppress legitimate repeat messages if used for all email. If the provider lacks durable deduplication, the system may have to accept rare duplicates or reconcile before retrying. For a card API with a stable key, retry the same key and ensure redrive stays within the provider's window or can look up the original payment.

A stable ID protects one effect from duplication. A version or ordering rule protects the relationship between different effects on the same object.

---

## Ordering and partitioning

User 42 changes their profile and then deletes the account. Applying the update after the deletion can bring the profile back. User 99 can update an unrelated profile at the same time. The design needs order for user 42's two events, with freedom to distribute unrelated events.

A Kafka partition stores records in offset order. A producer can route by key using a rule such as `hash(key) % numPartitions`. Under a stable mapping, events for one key reach the same partition. Events in different partitions have independent offsets. Kafka preserves the broker's append order within a partition. The application still needs to account for concurrent producers, versions, and parallel consumer processing if those might reverse the intended business order.

```mermaid
flowchart TD
    U["User 42 profile events"] -->|"Same key"| P["Partition 1"]
    V["User 99 profile events"] -->|"Different key"| Q["Partition 3"]
    P --> A["Offset 12 applies edit"]
    A --> B["Offset 13 applies delete"]
    Q --> C["Independent offsets"]
```

Changing the partition count can remap a key. With an illustrative hash of 42, `42 % 8 = 2` but `42 % 16 = 10`. The older edit can still be waiting in partition 2 while a consumer reads the new deletion from partition 10. If order matters during a repartition, drain or fence the old route before switching, or use versions and an explicit migration rule.

Classic groups assign a partition to one member at a time. Twelve partitions let at most 12 members consume that topic at once in a group. More partitions can expose more parallelism, while also adding file, memory, and balancing overhead. One partition gives one stored order and one active member for that partition per classic group. Choose the narrowest business scope that preserves required ordering.

One celebrity key can overload its partition. A composite key or a salt can split work into several streams. For example, eight suffixes can divide 8,000 independent events per second into about 1,000 per suffix if the split is even. That gives up the original key's single order unless the application restores it. A dedicated stream can give a heavy key isolated capacity and preserve order there, although one strictly ordered partition still has a limit. [Hot shards and hot keys](/study/system-design/databases-sql-nosql-sharding-replication#hot-shards-and-hot-keys-detection-and-mitigation).

Producer retries can reorder sends when idempotence is disabled and several requests are in flight. Setting `max.in.flight.requests.per.connection=1` serializes those requests. With idempotence enabled and a limit of 5 or less, Kafka uses per-partition sequences to preserve order on retry. Consumer retries can still run a later record first. Pause that key or partition, use a per-key holding area, or reject a stale version when the operation can safely skip it.

SQS Standard offers best-effort ordering. SQS FIFO uses the message group ID as its ordering and concurrency unit. Different groups can progress independently. Keep related work in one group and avoid processing two dependent messages concurrently if application-level order matters.

---

## Consumer groups, offsets, backpressure and consumer lag

A Kafka topic has 12 partitions. Four members of one group can each own three. When a fifth member joins, a balanced assignment could give two members three partitions and three members two partitions. Redistributing partitions is a **rebalance**. Another group can read the same topic without sharing this group's assignments or progress.

Kafka records committed group offsets in `__consumer_offsets`. If a worker has processed offset 40 and commits 41, a replacement starts reading at 41. If the worker crashes after applying 40 and before that commit, the replacement can repeat 40. Committing 41 before applying 40 can skip it. Auto-commit is controlled by `enable.auto.commit`. With the Java client's classic settings, the default auto-commit interval is 5 seconds. If work escapes the poll loop or is still running at commit, the committed position can get ahead of completed work. Commit manually after the contiguous completed range when correctness depends on that boundary.

Kafka **consumer lag** typically compares an end offset with the group's committed position. If the log ends at 11,700 and the group has committed 10,900, the distance is 800 offsets. It is typically about 800 records on a simple uncompacted, nontransactional stream. Offset gaps and in-flight work can make the exact count differ. Also measure the age of the oldest unprocessed work and time until retention expires. A stable backlog can be healthy within its latency target. A growing backlog calls for diagnosis.

```mermaid
flowchart TD
    K["Kafka partition retains input"] -->|"Poll a bounded batch"| W["Consumer"]
    W -->|"Write or batch requests"| D["Database"]
    D -->|"Slow or saturated"| S["Pause partitions or reduce in-flight work"]
    S -->|"Continue polling for group membership"| W
    W -->|"Commit only completed progress"| O["Group offset"]
```

Kafka pull lets consumers decide how quickly to fetch. Buffer limits still matter in the consumer, the network, and the database. Otherwise a fast poll loop can move a broker backlog into memory until the process runs out of memory. RabbitMQ can push messages to consumers. A prefetch limit set with AMQP `basic.qos` bounds unacknowledged work. Push can avoid a client polling loop. Kafka can also long-poll, so pull alone does not imply a high idle delay.

Compare incoming and completed rates. If 6,000 events per second arrive and four consumers finish 1,200 each, lag grows by about `6,000 - 4,800 = 1,200` events per second. Six consumers at the same rate would finish 7,200 and clear 72,000 queued events in a minute while arrivals stay at 6,000. That estimate assumes the work is balanced and the database can sustain the new rate. More than 12 members for this topic would leave members idle.

Batching or asynchronous I/O can raise per-worker throughput. A larger `max.poll.records` may also make a batch take too long. At 700 ms per record with serial processing, 500 records take 350 seconds. That exceeds a five-minute `max.poll.interval.ms` and can trigger a rebalance. Adding capacity or partitions helps only after you rule out hot partitions, slow downstream writes, repeated failures, and group churn. [Rebalance protocols, storms and mitigation](#rebalance-protocols-storms-and-mitigation).

---

## Dead-letter queues, retries and poison messages

An order event is missing a required customer ID. It fails validation on every attempt. A **poison message** repeatedly fails because of its data, a missing dependency that will not return on its own, or a software bug. If the worker keeps trying it at the front of an ordered partition, the next records wait. That is **head-of-line blocking**.

Retry errors that can recover. One quick retry may work for a short network blip. For sustained failures, a schedule such as 1, 2, and 4 seconds adds seven seconds of waiting before the fourth attempt. **Exponential backoff** increases each delay. **Jitter** spreads attempts so workers do not all wake at the same instant. A validation error can go straight to inspection. A timeout or temporary throttle can be tried again within an attempt and time budget.

```mermaid
flowchart TD
    M["Process a delivery"] --> R{"What happened?"}
    R -->|"Success"| A["Commit result and acknowledge"]
    R -->|"Transient and budget remains"| W["Wait with backoff and jitter"]
    W --> M
    R -->|"Permanent or retry limit reached"| D["Send to dead-letter destination"]
    D --> I["Alert and inspect the failure"]
    I --> F["Fix the cause and redrive safely"]
```

A **dead-letter queue (DLQ)** stores failed work outside the main flow. Record the event ID, error, attempt count and source so someone can diagnose it. **Redrive** moves selected messages back for reprocessing after the cause is fixed. Alert on new dead letters or depth above zero when each item matters. A queue nobody monitors can quietly accumulate lost business work. Control redrive rate and keep effects idempotent, because redrive increases load and can repeat old effects.

| Broker | How failed messages move |
| --- | --- |
| Amazon SQS | A redrive policy uses `maxReceiveCount` to move repeatedly received messages to a DLQ. AWS offers a redrive API. Normal expiry through retention is separate from DLQ routing. |
| RabbitMQ | Configure a dead-letter exchange (DLX), for example via policy or `x-dead-letter-exchange`. Rejection without requeue, TTL expiry, and some queue limits can dead-letter a message. |
| Kafka | The application or framework publishes to a dead-letter topic (DLT), such as `orders.DLT`. Spring Kafka and Kafka Connect offer mechanisms for supported failures. Protect the handoff before advancing the input position. |

Kafka can move transient failures through topics such as `main → retry-5s → retry-1m → retry-10m → DLT`. A consumer or framework enforces each delay. Uber described such non-blocking reprocessing. Moving the failed record lets the main partition progress, but a later event for the same key may overtake it. Blocking retries preserve order by waiting. If later events depend on the failed one, block that key, park its later work, or use a version-aware recovery rule. Moving a message out of an ordered FIFO queue can break business order too.

For an application-managed retry topic or DLQ, confirm the new message is durable before acknowledging the original or committing past its offset. A crash between those steps can publish the failed work twice. Preserve the event ID so the retry consumer can recognize both copies. When both topics and the offset are in Kafka, a supported Kafka transaction can make the handoff atomic.

Retries should have a limit even when the downstream is usually healthy. Circuit breakers can stop calls during repeated dependency failures. Otherwise a fleet can spend all its capacity retrying jobs that cannot succeed.

---

## Fan-out patterns

An order produces one `OrderPlaced` event. Search, email, and analytics each have a job to do. **Fan-out** gives one event several independent destinations. The main design choice is who tracks success and retries for each destination.

```mermaid
flowchart TD
    A["One order event"] --> B["SNS topic, Kafka topic, or RabbitMQ exchange"]
    B --> S["Search queue or group"]
    B --> E["Email queue or group"]
    B --> N["Analytics queue or group"]
    E -.->|"Email failure stays on its own path"| R["Email retries or DLQ"]
```

An SNS topic can fan out to three durable SQS queues. Each queue has its own workers and retry policy. SNS filter policies can route only the events a queue needs. In RabbitMQ, a fanout exchange routes to every bound queue. In Kafka, each group reads from the same retained topic. If the source writes 8,000 events per second and all three Kafka groups read every record, the system serves about 24,000 record reads per second. It keeps one logical copy of the log before replication. Read work and network traffic still grow with the number of groups. Separate queues can also multiply storage and per-message charges.

In **application-side fan-out**, a worker calls or writes to the destinations itself. It can transform each payload differently. If two of five targets finish and the third times out, someone must remember which succeeded and which need retry. Repeating all five calls can reapply the first two effects. Independent subscriptions let each destination track that outcome without a shared worker coordinating every call.

### Push and pull for a timeline

A timeline can **fan out on write**. When someone posts, add it to every follower's inbox. Reading is fast because the feed is already assembled. A user with 100 followers causes roughly 100 inbox writes. A celebrity with 100 million followers could cause 100 million. Even at an assumed 500,000 inbox writes per second, one such post could occupy that entire capacity for about 200 seconds. Concurrent posts and a skewed key distribution can make the result worse.

With **fan-out on read**, the system merges posts from followed accounts when somebody opens the timeline. Publishing is cheaper. Each read has more queries or merging to do. A hybrid precomputes feeds for ordinary accounts and fetches posts from high-follower accounts at read time. This is a common design example for large feeds such as Twitter or Instagram. A threshold depends on follower activity, read frequency, latency, and how quickly the fan-out pipeline can drain. For instance, a worker budget of 50,000 inbox writes per second for two seconds covers 100,000 pushes under ideal conditions. A substantially larger audience may need a different path.

Broker fan-out gives destinations independent progress. The timeline example also asks when the destination needs the result. Some work can finish in a nightly batch. Other decisions lose value in seconds.

---

## Batch vs stream processing

A revenue report can wait until 2 a.m. A fraud signal may need to arrive before a card charge is accepted. Both read events, but the result has a different deadline.

**Batch processing** works on a bounded input, such as yesterday's 5 million orders. An hourly, nightly, or on-demand job can amortize setup and storage work across the whole input. An incorrect report is often repaired by rerunning the job and replacing its output. Hadoop MapReduce, Spark, warehouse jobs, and ETL systems commonly run this way.

**Stream processing** works continuously on events that keep arriving. Systems can process one record at a time or use small **micro-batches**, which collect records for a short interval. Kafka Streams, Flink, Spark Structured Streaming, and Amazon Managed Service for Apache Flink, formerly Kinesis Data Analytics, support stream processing. If arrivals are 2,000 events per second, a five-second micro-batch gathers about 10,000 events. A record can wait nearly five seconds to enter the next batch before processing and output add their own latency.

| Need | Batch | Stream |
| --- | --- | --- |
| Freshness | Minutes or hours can be acceptable | Milliseconds or seconds may matter |
| Efficiency | Large units amortize setup cost | Continuous work and small units may cost more per record |
| Reprocessing | Recompute a bounded input and replace the output | Restore state or replay within retention, with safe output handling |
| Operational load | Scheduled resources and bounded runs | An always-on pipeline with state, windows and late data |
| Examples | Reports, training and reconciliation | Fraud signals, alerts, personalization and live dashboards |

### Count events that arrive out of order

A service counts clicks in five-minute **tumbling windows**, which are fixed and non-overlapping. The click that happened at 12:04:50 belongs in the 12:00–12:05 window even if it arrives at 12:05:20. The timestamp at the source is **event time**. The time the worker handles it is **processing time**.

```mermaid
flowchart TD
    E["Click happened at 12:04:50"] --> R["Worker receives it at 12:05:20"]
    R --> W{"Can the 12:00 to 12:05 window still accept updates?"}
    W -->|"Yes"| A["Add one click to that window"]
    W -->|"No"| B["Apply late-event policy: correct, route aside, or drop"]
```

A **watermark** is the engine's estimate of how far event time has progressed. A window can publish when the watermark passes its end. The engine may keep window state longer so accepted late events can update the result. If a watermark is estimated as the largest seen event time minus 30 seconds, seeing an event dated 12:05:30 can advance that estimate to 12:05:00 in this simplified single-input example. Waiting longer can improve completeness and adds delay. Distributed windows also need to combine progress across inputs.

**Sliding windows** overlap. A five-minute window started every minute can include the same click in several counts. **Session windows** group activity until a gap, such as 15 minutes without a new click. A streaming worker keeps counts and other intermediate state. Checkpoints or a durable changelog let another worker restore that state after failure. Replayed output still needs safe handling at the sink.

Lambda architecture runs a batch correction path and a fast serving path, then combines their views. It pays for two paths and their reconciliation. Kappa architecture uses one streaming path and replays the retained log when the computation changes. It reduces duplicate code and needs enough retained history and replay capacity. Tiered storage can make that history easier to keep. If a daily answer meets the requirement, a bounded batch is often simpler.

---

## The outbox pattern and change data capture

An order service writes the order to PostgreSQL and publishes `OrderPlaced` to Kafka. If the database commits and the process crashes before the publish, downstream services never hear about the order. If it publishes first and the database rolls back, downstream services can see an order that never existed. Two independent writes create the **dual-write problem**.

A **transactional outbox** puts the business update and an event row in one database transaction. Both rows commit or both roll back. The event row is a durable instruction to publish. A separate relay does the publishing, so accepting the order can survive a temporary broker outage.

```text
BEGIN
    Insert order 812 into orders
    Insert event 812 and its payload into outbox
COMMIT
```

```mermaid
sequenceDiagram
    participant S as Order service
    participant D as Order database
    participant R as Relay
    participant K as Broker
    S->>D: Commit order 812 and its outbox row
    D-->>S: Both rows committed
    R->>D: Read unpublished row 812
    R->>K: Publish OrderPlaced 812
    K-->>R: Acknowledge durable publish
    Note over R,D: Crash before marking sent can cause another publish
    R->>D: Mark row sent or remove it
```

If the broker acknowledges and the relay crashes before marking the row sent, the relay can publish it again. If publish fails, the row remains available for retry. Wait for confirmation before marking it sent. Keep the event ID stable. The guarantee is local atomicity of the order and publish intent, followed by at-least-once publication if the relay keeps retrying and the infrastructure recovers. The consumer still needs a duplicate-safe effect. [How an outbox closes the dual-write gap](/study/system-design/fundamentals-and-framework#how-an-outbox-closes-the-dual-write-gap).

A **polling publisher** can query `SELECT ... WHERE published=false` using an index and a bounded batch. With a two-second interval, an event may wait nearly two seconds to be found, plus publishing and processing time. More frequent polling can lower that wait while increasing database queries. Multiple relays need a claim or partitioning rule so they can work safely.

**Change data capture (CDC)** reads committed changes from a database log, such as the MySQL binlog or PostgreSQL write-ahead log (WAL). Debezium can stream those changes through Kafka Connect. Capturing the outbox table preserves a deliberate business event contract. Capturing business tables directly can require no application publishing code, but consumers then depend on the database row-change contract. CDC avoids table polling and adds connector operations, database log permissions, replication lag, and log retention to monitor. It also feeds cache invalidation, search indexing, other replicas or stores, and data lake ingestion. [Change data capture and keeping systems in sync](/study/system-design/databases-sql-nosql-sharding-replication#change-data-capture-and-keeping-systems-in-sync).

An XA or 2PC design would need a coordinator and participants that support the protocol. A prepared participant can keep resources locked while a failed coordinator recovers. Kafka's transaction API does not provide a general XA transaction with a database. The outbox is a local alternative with a separate delivery path. It costs an outbox table, publishing infrastructure, and duplicate handling. Keep per-aggregate IDs and sequence rules when a relay could publish updates for the same entity in a different order. Events for different aggregates can interleave.

On the receiving side, the **inbox pattern** records processed message IDs. Put the inbox marker in the same transaction as the local effect so the next delivery can recognize work that committed. [How exactly-once is really achieved](#how-exactly-once-is-really-achieved).

---

## Capacity estimation and back-of-envelope

A clickstream receives events from 100 million daily users. Each sends 50 events per day. Each event is about 500 bytes. Estimate rate first, then bandwidth, then partitions and storage.

| Step | Arithmetic | Estimate |
| --- | --- | --- |
| Events per day | 100 million × 50 | 5 billion |
| Average rate | 5 billion ÷ 86,400 seconds | 57,870 events/s, about 58,000 |
| Peak at three times average | 57,870 × 3 | About 174,000 events/s, or 175,000 when rounded for planning |
| Producer payload bandwidth | 500 bytes × average or peak rate | About 29 MB/s average and 87 MB/s at peak |
| Minimum partitions by write rate | Round 87 MB/s ÷ 10 MB/s up | 9 partitions if every partition sustains the assumption and traffic is even |
| Storage for one logical copy | 5 billion × 500 bytes | 2.5 TB/day |
| Seven days, with three copies | 2.5 TB/day × 7 × 3 | 52.5 TB before overhead or compression |

This example uses decimal MB and TB. It also uses a peak multiplier of 3. A factor of 2–3 can be a starting assumption for a consumer workload. Use observed peak traffic for a launch, outage replay, or other workload with sharp spikes.

The 10 MB/s per partition is an illustrative Kafka planning rate. Reads may sustain tens of MB/s per partition in some configurations. Benchmark your batch size, replication and acknowledgment settings, hardware, encryption, and target tail latency. Sequential disk and network capacity can dominate a log workload. Compression, validation and transformation can also make CPU the limit.

The write-rate estimate gives nine partitions. Suppose a worker processes at most 8,000 events per second at a safe utilization. At a 175,000-event peak, the group needs at least `ceil(175,000 ÷ 8,000) = 22` active consumers. A classic group needs at least that many usable partitions for its workers. Choosing 32 gives room for uneven load and growth. It costs more metadata, file handles, memory and assignment work. A hot key may still dominate one partition.

Replication also raises network work. At 87 MB/s of producer payload, copying the data to two followers adds about 174 MB/s of inter-broker payload before protocol overhead. Consumer reads add more. Tiered storage can move older segments off local disks. Estimate the retained local and remote bytes, plus the bandwidth for restoring consumers after an outage.

For SQS, check request quotas separately from messages per second. Standard scales to high request rates. FIFO's baseline 300 API transactions/s can carry up to 3,000 messages/s when full batches of 10 fit the operation. High-throughput Regions can support up to 70,000 unbatched transactions/s per API action, subject to the applicable quotas and distribution across groups. Standard queues commonly allow approximately 120,000 in-flight messages. AWS raised FIFO's in-flight limit from 20,000 to 120,000 in November 2024. [AWS FIFO in-flight limit announcement](https://aws.amazon.com/about-aws/whats-new/2024/11/amazon-sqs-increases-in-flight-limit-fifo-queues/).

### Little's Law and why a busy queue explodes

A stable pipeline completes 2,000 messages per second. On average, each spends 0.25 seconds waiting and processing. **Little's Law** relates average count `L`, throughput `λ`, and time in the system `W`. Here `L = λ × W = 2,000 × 0.25 = 500` messages in the measured system at any time on average. To estimate messages that are hidden after an SQS receive, use the time from receive to delete for that boundary. A p99 duration can help plan visibility or headroom, but plugging p99 into Little's Law does not compute a p99 in-flight count. [Queueing saturation and Little's Law](/study/system-design/fundamentals-and-framework#queueing-saturation-and-littles-law).

If there are `c` workers at a service rate of `μ` each, fleet utilization is `ρ = λ / (c × μ)` under the simple balanced model. As utilization nears 100%, one late job has less spare capacity behind it. In an M/M/1 queue, a model with one worker, Poisson arrivals, and exponential service times, mean wait in line is `ρ / (μ × (1 - ρ))`. For a worker capable of 100 messages per second, 50% utilization gives a 10 ms mean wait. At 95%, it gives 190 ms, or 19 times as long. The comparison holds that worker's service rate fixed.

```mermaid
flowchart TD
    I["Compare arrival rate with sustainable completion rate"] --> D{"Can workers finish more than arrive?"}
    D -->|"Yes, with spare capacity"| A["Backlog drains at completions minus arrivals"]
    D -->|"Rates are equal"| B["Existing backlog has no spare drain capacity"]
    D -->|"No"| C["Backlog grows until capacity, traffic, or admission changes"]
```

If a backlog of 60,000 messages is draining at 2,500 per second while 2,000 more arrive each second, it takes `60,000 ÷ 500 = 120` seconds to catch up. If arrivals stay above completions, a larger queue only postpones the limit. Add service capacity, remove avoidable work, or shed load before retention or the latency target is breached.

---

## Retry amplification, retry budgets and metastable failures

A request goes through three layers. Each layer is allowed three total attempts, including its first try. If every layer retries the operation below it, the deepest service can see `3 × 3 × 3 = 27` attempts for one original request. This is **retry amplification**. Attempts multiply when each upper-layer retry starts a fresh lower-layer retry sequence.

Even one layer can add a lot of work. Suppose each attempt has an independent 50% chance of failing and the caller allows three total attempts. Every request makes its first attempt. Half make a second. A quarter reach the third. The mean is `1 + 0.5 + 0.25 = 1.75` attempts per request. At 10,000 new requests per second that is about 17,500 attempts per second. Failures in an outage are often correlated, so use measured success and retry rates. A threefold or tenfold increase fits within the 27-fold worst case of the layered example.

```mermaid
flowchart TD
    T["Short downstream slowdown"] --> F["More requests time out"]
    F --> R["Callers retry timed-out work"]
    R --> H["Retries add load and fill queues"]
    H --> F
    R -->|"Cap or suppress retry traffic"| S["Leave capacity for new work and recovery"]
```

A **metastable failure** can continue after the original slowdown ends. Heavy retry traffic or a cache-miss storm keeps the system overloaded. Timeouts create more retries, and live queues continue feeding old work into the same dependency. Stopping the original trigger is only one step. The system may also need to shed work, drop retries, drain or isolate a backlog, or restart a component whose old work keeps the loop alive. [Metastable Failures in Distributed Systems](https://sigops.org/s/conferences/hotos/2021/papers/hotos21-s11-bronson.pdf).

A **retry budget** limits retry load across requests. Suppose one layer admits 10,000 original requests per second and grants retry tokens equal to 10% of that rate. In steady state it allows 1,000 more attempts per second, or about 11,000 total at that layer. A **token bucket** stores and spends tokens. Its burst capacity can admit extra retries for a short interval. Lower layers must avoid independent retries if you want the same ceiling at the deepest service. If the downstream can finish only 8,000 attempts per second, the retry budget alone still leaves too much work. Admitting 7,000 original requests plus up to 700 retries would fit that reduced capacity under a steady rate. Finagle has retry budgets. gRPC provides retry throttling that reduces retries when failures dominate.

- Give one layer ownership of retries. An edge service is often a good place when it knows the end-to-end deadline.
- Retry operations whose effect is safe to repeat. Retry temporary failures such as a timeout, `503`, or a retryable `429` according to policy. Skip deterministic validation errors and respect a server's retry guidance.
- Cap attempts and elapsed time. Use exponential backoff with full jitter, which picks a randomized delay from zero to the current backoff limit.
- Use a **circuit breaker** to stop making calls when a dependency keeps failing. Allow controlled probes as it recovers. Combine the breaker with admission control or load shedding so excess work does not accumulate unchecked.

These controls leave some transient failures unretried. They preserve resources for first attempts and recovery. Async workers should also make retry and backlog metrics visible upstream. [Backpressure and load shedding](/study/system-design/scalability-and-load-balancing#backpressure-and-load-shedding).

---

## Rebalance protocols, storms and mitigation

A classic Kafka group has six members and 48 partitions. Each owns eight. One member goes away during a deployment. The group must move its eight partitions to the surviving members. An eager rebalance temporarily revokes all 48. An incremental protocol can leave unrelated partitions with their existing owners.

Several events can trigger reassignment, including member joins, failures, and topic metadata changes. A **rebalance storm** is repeated reassignment that interrupts processing faster than the group can settle. Consumers can look healthy while committed offsets barely move and lag keeps rising.

### Three timeouts that decide when a member is dead

A worker sends heartbeats while its handler processes a long batch. The heartbeats show the client can still talk to Kafka. They do not show that the application is fetching work or making progress. One setting controls the heartbeat cadence. Two timeouts track lost heartbeats or stalled polling.

| Classic Java consumer setting | Default | What it controls |
| --- | --- | --- |
| `heartbeat.interval.ms` | 3 seconds | How often the client sends a heartbeat |
| `session.timeout.ms` | 45 seconds | How long the coordinator waits without heartbeats before removing the member |
| `max.poll.interval.ms` | 5 minutes | How long the client can go between calls to `poll()` before it is considered stalled |

The values above are for the classic protocol. Under the newer consumer protocol, the broker controls them through `group.consumer.heartbeat.interval.ms` and `group.consumer.session.timeout.ms`. Client-side poll progress still matters. Background heartbeats, introduced by KIP-62, let a long handler keep sending liveness signals. The poll-interval guard detects a handler that never gets back to the poll loop.

```mermaid
flowchart TD
    P["Consumer polls a large batch"] --> H["Handler takes longer than max.poll.interval.ms"]
    H --> E["Member stops making valid group progress"]
    E --> R["Group reassigns its partitions"]
    R --> J["Consumer rejoins"]
    J -->|"Batch size and handler latency stay the same"| P
```

A 500-record batch at 0.7 seconds per record needs 350 seconds. Reducing the batch to 300 records would bring the same serial work to 210 seconds before overhead. Measure slow batches as well as averages. Raising the poll limit can help long work finish, but it can also extend the time before a stuck member is replaced.

### Four protocols, from stop-the-world to incremental

In the six-member example, an even assignment after the departure needs two members at nine partitions and three at ten. Only eight additional placements are needed if the survivors can keep the 40 partitions they already had. The assignment protocols differ in how much of the group pauses. Static membership is an identity mechanism that can be combined with assignment.

| Mechanism | What changes during reassignment |
| --- | --- |
| Classic eager assignment | Members revoke all partitions, rejoin, and receive a new assignment. |
| Classic cooperative assignment (KIP-429) | `CooperativeStickyAssignor` keeps assignments where possible and revokes partitions that need to move. The client group still coordinates assignment and can need more than one round. |
| Static membership (KIP-345) | `group.instance.id` gives a member a stable identity. A brief restart can recover the same assignment without a full rebalance if it returns in time and membership is otherwise stable. Static membership can be combined with cooperative assignment. |
| New consumer rebalance protocol (KIP-848) | The broker coordinates assignment incrementally. It does not need the classic group-wide synchronization barrier. It shipped in early access in 3.7 and reached general availability in Kafka 4.0. A compatible client opts in with `group.protocol=consumer`. |

Static membership can smooth rolling deploys. If a static member dies, its partitions can remain idle until the session expires. A static member that exceeds its poll interval stops heartbeating. Its assignment can stay in place until the applicable session timeout expires. Balance restart tolerance against failover time. New protocol rollout and classic assignors have different settings and compatibility rules. [Kafka consumer rebalance protocol](https://kafka.apache.org/40/operations/consumer-rebalance-protocol/).

Limit batch size with `max.poll.records` and bound handler time. If workers run separately from the poll thread, pause partitions at the in-flight limit and commit only contiguous completed progress. Stop or fence old work when ownership moves. Avoid autoscaling that repeatedly adds and removes members near one threshold. Track rebalance rate, time unavailable, processing duration, and lag together.

---

## The log versus queue distinction at depth

A worker finishes offset 4 before offset 3. An SQS or RabbitMQ worker can usually acknowledge the equivalent independent message on its own. A classic Kafka group cannot record offset 4 as durably complete while keeping offset 3 pending with the same partition cursor.

A queue tracks each message separately. It can acknowledge one job while an earlier one is still running. RabbitMQ supports negative acknowledgment, or **nack**, for rejection or requeue. SQS can change visibility or let a delivery become visible again. Dead-lettering one job can leave independent jobs unaffected. An ordered queue or message group can still block behind a failure.

```mermaid
flowchart TD
    P["Partition records at offsets 2, 3 and 4"] --> R["Offset 2 done, offset 3 pending, offset 4 done"]
    R --> C["Commit next offset 3"]
    C --> X["If the worker crashes, resume at 3"]
    X --> Y["Offset 4 may be processed again"]
    R -.->|"Unsafe advance"| S["Commit next offset 5 and risk skipping offset 3"]
```

The classic Kafka commit tells the group where to resume, not which individual records finished. Committing 7 means the group can resume at 7, so it assumes all relevant work before 7 was handled. After a crash, replay can repeat a completed tail. To retry just one record while committing later work, durably move the failed record to another recovery path and accept the ordering consequences.

| Property | Per-message queue | Classic Kafka partition cursor |
| --- | --- | --- |
| Selective acknowledgment | An individual message can complete separately | Commit the contiguous finished range |
| Failed work | Retry that delivery or dead-letter it | Retry at the current position, or publish elsewhere before advancing |
| Ordering | Independent jobs can progress separately. Ordered queues may block a group. | A failure can stall a partition when later work must stay in order. |
| Retention | Completion can remove the message. Old jobs need a separate archive for replay. | Retained history can be replayed with offsets. |
| Task features | TTL, priority, or delay depend on broker and queue type | No arbitrary per-record TTL, native priority queue, or delayed job timer in a classic log |
| Additional recipients | Independent queues or subscriptions | Additional groups share the retained data and generate more reads |
| Throughput | Can be high with parallel workers | Sequential appends and batching support high throughput across partitions |

Independent jobs often fit a queue because each failed unit can be handled on its own. Ordered event processing and replay often fit a log. If you use a classic log for jobs, plan for the cursor and poison records. If you use a queue for jobs that later need historical replay, keep an archive before acknowledgment removes the records.

Kafka 4.2 made share groups, introduced through KIP-932, production-ready. A share group can let multiple consumers process records from one partition with individual acknowledgments. It gives Kafka a queue-like option and changes the classic one-owner and replay assumptions. Evaluate order and processing behavior under the group type you use. [Kafka 4.2 upgrade notes](https://kafka.apache.org/42/getting-started/upgrade/).

---

## Schema evolution and message contracts

A producer renames `amount` to `amount_cents` on Monday. An older worker still expects `amount` and might reject the record. If the producer instead keeps the old field name but changes its units from dollars to cents, the worker may silently interpret 1,299 cents as $1,299 instead of $12.99. Field names, types, and units are part of the message contract.

A **schema registry** stores schema versions and can reject registration of incompatible versions. Consumers can use a schema identifier to decode older records. Enforcing the policy at publish time depends on producer integration or broker-side validation. The registry does not automatically inspect every message sent directly to the broker.

| Compatibility mode | What must work | Deployment consequence |
| --- | --- | --- |
| Backward | New readers can read records written with the old schema. | Upgrade consumers before producing records old consumers cannot read. |
| Forward | Old readers can read records produced with the new schema. | A producer can roll out first, provided new readers can also handle any older records they will encounter. |
| Full | Both directions work for the checked versions. | The producer and consumer have more deployment freedom, at the cost of stricter changes. |
| None | Registration skips the compatibility check. | The team must manage breaking changes explicitly. |

A **transitive** mode checks against all earlier registered versions within the subject. A non-transitive mode checks the latest one. Confluent Schema Registry defaults to backward compatibility. If the stream retains records from versions 1 through 4, a version 5 consumer may need to read all four, even if its compatibility check against version 4 succeeds. [Confluent schema evolution](https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html).

```mermaid
flowchart TD
    O["Retained events use schema v1 and v2"] --> D["Deploy readers that understand old and new records"]
    D --> P["Enable the new producer schema"]
    P --> R["Replay old offsets with the new reader"]
    R --> V["Validate decoded values and business meaning"]
```

Use a defined format such as Avro or Protobuf. In Avro, adding a field with a default can let a new reader fill it when an old record lacks it. A new reader can also ignore fields it no longer needs, subject to the required compatibility modes. Protobuf encodes field numbers in the wire format. Never reuse a retired number for a new meaning. Reserve it, use another number, and follow the rules of the format and readers. Avoid removing required fields while active readers depend on them.

A registry can check structure. It may not detect that a producer changed dollars to cents while retaining the same integer field. For a units change, introduce an explicit field or version, define how to convert old records, and test the transition with retained messages. A topic that can replay a month of data needs readers that can still interpret that month's contracts.

---

## When async messaging hurts, deeper failure modes

A customer paid 20 minutes ago. The order exists, but fulfillment never ran. The request that accepted payment already returned. Now the team has to find the failure across a publisher, a broker and one or more workers.

| Failure or cost | What happens | What makes it visible or manageable |
| --- | --- | --- |
| Debugging across time and services | A single stack trace cannot follow the message. | Carry a stable message ID plus correlation or trace context. Record publish, receive, attempt, and result. |
| End-to-end latency | Broker writes, wait time, polling and batching add delay. | Measure from submit to completed effect. Stage p99s do not generally add up to the end-to-end p99. |
| Slow feedback on overload | Producers may see success while downstream lag grows. | Use admission limits, lag and oldest-message-age alarms, and explicit rejection or throttling. |
| Stale reads | An order commits before the search index or history view catches up. | Serve an authoritative status or read-your-writes path. Carry version or dependency information when monotonic or causal reads matter across views. |
| Ordering and duplicate handling | Replays and multiple consumers can repeat or reverse effects. | Define the required ordering key, commit boundary, and idempotency rule. |
| Deferred failure | An accepted job can later fail in a worker or stay in a DLQ. | Expose completion separately from acceptance. Alert and make failed work recoverable. |

Suppose an order takes 80 ms to save and typically waits 400 ms for the worker. The worker then takes another 120 ms. That particular order completes about 600 ms after it started. During a replay or deployment, queue wait may dominate. Measure the actual distribution for whole requests or trace their stages to understand the tail. Backlogs that outlast retention can lose unprocessed data, and a short outage can take hours to drain if there is little spare capacity. [Tail-latency percentiles](/study/system-design/fundamentals-and-framework#tail-latency-percentiles-and-coordinated-omission).

Async is useful for deferrable work, bursts, and fan-out. A synchronous transaction can be simpler when the result has to be immediate and strongly consistent. If the user must see an order right away, confirm the transaction and serve a current view, then let notifications and analytics catch up. [Session and client-centric consistency guarantees](/study/system-design/cap-theorem-and-consistency#session-and-client-centric-consistency-guarantees).

---

## Trade-offs and when to use what

Return to the timeline at 8,000 peak posts per second. Saving the post is the immediate job. Search indexing, notifications, and analytics can follow later. Publish one durable event and give each destination its own group or subscription. Use a stable event ID or a post ID plus version so retries do not reapply work and a delayed edit cannot overwrite newer state.

| Requirement | Design to consider | Cost to account for |
| --- | --- | --- |
| User needs the outcome before continuing | Direct call or local transaction | Caller waits and needs an explicit timeout and failure response. |
| Independent jobs can retry individually | A work queue such as SQS or RabbitMQ | Historical replay needs separate storage. |
| The same event reaches several services | SNS fan-out to queues, RabbitMQ exchange routing, or independent stream groups | More recipients use more resources and can fail at different times. |
| The team must replay events or feed analytics | A retained log such as Kafka or Pulsar | Plan partitions, retention, offsets, and the cost of replay. |
| Tasks need priorities, routing, or per-message expiry | RabbitMQ with the appropriate queue and exchange types | Broker topology and limits matter. |
| AWS integration matters and the work fits a managed queue | SQS and SNS | Plan quotas, visibility timeout, and per-request costs. |
| One platform needs replay, queue-style subscriptions, and geo-replication | Pulsar | Operate or procure brokers, BookKeeper, and metadata services. |
| A durable message may be delivered again | At-least-once with an idempotent consumer or transaction | A stable ID and effect boundary matter on retries and redrive. |
| A metric sample can be lost | At-most-once for the lossy path | No retry can recover a missed sample on that path. |
| A Kafka pipeline needs output and input progress committed together | Kafka transactions | Coordination costs latency and throughput. External sinks need separate guarantees. |
| Related updates must apply in sequence | Per-entity partition key, version, and an ordered failure strategy | A key can be hot. Global order restricts parallelism. |

Keep the write and immediate read path strong where a user's next action depends on it. For the deferred work, decide what counts as durable acceptance, what a retry can repeat, and how to detect missing progress. A practical design has bounded retries with jitter, a dead-letter destination with alarms, safe effects, an outbox if the producer updates a database, lag and age alarms, and circuit breakers where failing dependencies would otherwise amplify load.

---

## Common interview follow-up questions

1. How do you avoid charging a payment twice under at-least-once delivery?

   Commit the debit and a unique operation marker in one ledger transaction. For an external charge, send the provider the same idempotency key on every retry and record its result.

2. What is the boundary of Kafka's exactly-once processing?

   Kafka can atomically commit output records and consumed offsets. An external sink needs its own idempotency, an atomic checkpoint design, or a compatible transaction protocol.

3. Consumer lag keeps growing. Where do you start?

   Compare production and completion rates. Inspect hot partitions, downstream saturation, errors, and rebalances. Add consumers up to the assignment limit, improve batching, or add partitions with an ordering plan.

4. A malformed message keeps stalling a partition. What should happen?

   Classify permanent failures early. Cap retries on transient errors, send failed work to an observable dead-letter destination, and decide whether to park later records for the same key.

5. How do you save a business row and reliably publish its event?

   Commit the row and outbox record together. A polling or CDC relay publishes after commit. Keep the event ID stable because the relay can publish twice.

6. How would you design notification fan-out to 100 million users?

   Give delivery services independent queues or consumer groups. Partition by recipient or another useful key. For a feed, compare the cost of writing every inbox with merging at read time. Isolate accounts that generate disproportionate work.

7. When would you choose Kafka over SQS?

   Choose Kafka when retained history, independent offsets, partition order, or stream processing matter. Choose SQS when the requirement is a managed work queue with per-message acknowledgment and no need to replay acknowledged jobs.

8. How can retries preserve per-key order?

   Keep related records together at the producer. Use safe in-flight settings. On the consumer, block the affected key or partition until it can proceed, or use version rules that safely handle later arrivals.

9. When would you choose RabbitMQ over Kafka?

   When flexible routing, individual job acknowledgments, priority, expiry, or task RPC are central. If replay is also needed, evaluate RabbitMQ Streams or another log.

10. What belongs in a batch, and what belongs in a stream?

    Use batch when a bounded report or training dataset can wait. Process fraud or alert signals continuously when a delay reduces their value. Compare Lambda's two paths with replaying one stream under Kappa.

11. How do you size a Kafka cluster?

    Estimate events per second, payload bandwidth, partition throughput and per-group worker parallelism. Multiply retained bytes by the replication factor and add read, replication, and replay load. Validate the assumptions under load.

12. The DLQ has 10,000 messages. What now?

    Sample the failures and find the root cause. Fix it, then redrive a small group at a controlled rate. Monitor duplicate effects, downstream capacity, and whether the DLQ starts growing again.

## References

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
- Apache Kafka reference for idempotence, producer ordering, and classic versus consumer group settings. [Producer configuration](https://kafka.apache.org/40/configuration/producer-configs/), [consumer configuration](https://kafka.apache.org/40/configuration/consumer-configs/), and [Kafka 4.2 upgrade notes](https://kafka.apache.org/42/getting-started/upgrade/).
- Confluent's description of producer deduplication, Kafka transactions, and its benchmark conditions. [Exactly-once semantics in Apache Kafka](https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/).
- RabbitMQ Streams and the difference from traditional queues. [RabbitMQ Streams overview](https://www.rabbitmq.com/blog/2021/07/13/rabbitmq-streams-overview).
- Stripe reference for stable request keys and retention of prior results. [Idempotent requests](https://docs.stripe.com/api/idempotent_requests).
