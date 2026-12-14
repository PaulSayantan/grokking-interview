# System Design Fundamentals and Interview Framework

The foundations of system design include a framework for running a system design interview. You will learn a structured interview method, turn vague prompts into requirements, make back-of-the-envelope estimates, and learn key latency numbers. You will set reliability targets, calculate availability, compare latency with throughput, and reason about scaling, state, failure, workload shape, CAP, consistency, and trade-offs. Every later system design topic builds on this vocabulary and method.

The Appendix covers tail latency, durability, MTBF and MTTR, and modern architecture patterns.

---

## Structured interview approach

*Used to reserve time within a timed (about 45-to-60-minute) design session for estimation, API design, failure analysis, and trade-off discussion.*

A structured system design interview follows a fixed path from a vague prompt to a testable design.

The structure keeps the API discussion from using up a 45-to-60-minute session. It reserves time for scale, failures, and trade-offs.

RESHADED is a memory aid for requirements, estimation, storage schema, high-level design, API design, detailed design, evaluation, and a distinctive deep dive.

A simple 45-minute schedule is:

| Time | Work |
|---:|---|
| 0–7 min | Clarify scope and requirements. |
| 7–12 min | Estimate traffic, storage, network, and memory. |
| 12–15 min | Name the core entities and API. |
| 15–30 min | Draw the main design and trace reads and writes. |
| 30–45 min | Examine scaling, failures, and trade-offs. |

Adapt the path to the problem. A pipeline needs sources, sinks, schemas, and data flow more than endpoints.

The [Appendix](#detailed-interview-timing-and-reshaded) keeps the full sequence, diagram, timing notes, and senior-level expectations.

---

## Functional and non-functional requirements

*Used to decide which latency, availability, and staleness targets the design must protect, and which consistency, caching, replication, and latency mechanisms satisfy them.*

Functional requirements describe what a system must do.

Non-functional requirements describe how well it must work.

For a timeline, posting and following are functional requirements. A target where 99 of 100 requests finish under 200 ms is non-functional. This is a p99 latency target. Availability, consistency, data survival, security, compliance, and cost are also non-functional.

These requirements matter because the same feature can need different designs. A bank balance must stay exact. A social feed may arrive a few seconds late. That tolerance allows caches and asynchronous updates.

Start with three to five core features. When the prompt supplies targets, record them. Otherwise label estimates as assumptions. Confirm both before choosing components.

The [Appendix](#requirement-details-and-operating-targets) defines availability, p99 latency, daily active users (DAU), queries per second (QPS), and other detailed targets.

---

## Back-of-the-envelope estimation

*Used to convert usage assumptions, such as daily users, into the QPS, storage, bandwidth, cache, and fleet sizes that later sections design against.*

**Back-of-the-envelope estimation** turns expected usage into approximate traffic, storage, memory, and network needs.

Estimates show whether one machine can handle the system or a fleet is necessary. Preserve the order of magnitude and state each assumption.

Suppose 200 million daily users load a timeline 20 times per day. That makes 4 billion daily reads. A day has 86,400 seconds, which you can round to 100,000. The result is about 40,000 average read QPS. Assuming a 2-times peak gives about 80,000 QPS.

Use these basic formulas:

| Quantity | Formula |
|---|---|
| Average QPS | requests per day ÷ 86,400 |
| Peak QPS | average QPS × assumed peak factor |
| Daily storage | writes per day × stored bytes per write |
| Network rate | QPS × bytes per response |

The [Appendix](#estimation-details-and-capacity-arithmetic) keeps the powers of two (`2^10`, `2^20`, and `2^30` roughly map to KB, MB, and GB) and the full storage, media, network, cache, and replica arithmetic.

---

## Latency numbers every engineer should know

*Used to decide which disk, memory, and network operations can fit within the request's latency budget, such as a 200 ms p99 target.*

Latency measures how long one operation takes. Remember the relative cost of memory, storage, and network operations.

A memory access takes nanoseconds. A random SSD read takes microseconds. A data-center round trip takes fractions of a millisecond. A cross-continent round trip can take about 150 ms.

That last trip can consume most of a 200 ms p99 budget. A nearby cache or replica can avoid a longer disk or network path.

Treat these values as a teaching hierarchy, not permanent hardware facts. Measure the device, load, and route used by the real system.

The [Appendix](#latency-ratios-and-request-path-implications) preserves the historical table, exact ratios, sequential versus random access, and request-path examples.

---

## SLA, SLO, SLI and error budgets

*Used to turn a measurable reliability target, such as a success percentage, into a failure allowance that controls release risk and that later availability math spends.*

A service level indicator (SLI) measures service behavior.

A **service level objective (SLO)** sets a target for that measurement.

A service level agreement (SLA) is a customer contract that may add consequences.

Suppose a service records 99.94% successful requests. Its internal target is 99.95%, while its customer promise is 99.9%. These are the SLI, the SLO, and the SLA, in that order.

An error budget is the failure allowance left by an SLO. A 99.9% objective permits 0.1% bad events. Over a 30-day month, a time-based approximation allows 43.2 minutes of failure.

Teams can accept measured release risk while most of the budget remains. They may freeze risky launches when failures consume it early.

The [Appendix](#slo-windows-error-budgets-and-target-costs) explains measurement windows, failed-request budgets, burn rates, target costs, and contract examples.

---

## Availability nines and downtime math

*Used to calculate downtime allowances and show how extra synchronous dependencies and shared zones lower the availability ceiling (the nines) you can promise.*

Availability is the share of time, or of eligible requests, in which the service works correctly. The table below uses time.

Each extra nine cuts the allowed failure time by a factor of ten. The following values use a 30-day month.

| Availability | Downtime per 30-day month |
|---:|---:|
| 99% | 7.2 hours |
| 99.9% | 43.2 min |
| 99.99% | 4.32 min |
| 99.999% | about 25.9 s |

Required dependencies reduce end-to-end availability. Three independent services at 99.9% compose to about 99.7% when every request needs all three.

Replicas help only as far as their failures are independent. Two replicas in one availability zone can fail together.

The [Appendix](#availability-composition-and-dependency-math) contains yearly and daily downtime, series and parallel formulas, dependency examples, and cross-region caveats.

---

## Latency versus throughput

*Used to reason about how batching, queue growth, backpressure, and saturation raise throughput while hurting latency, and to judge remaining capacity headroom.*

Throughput measures completed work per unit of time.

Improving one can worsen the other. Batching can raise throughput by sharing setup costs. The first item waits for the batch to fill, so its latency rises.

A queue can absorb a short burst. During sustained overload, arrivals exceed completions, so the queue and latency grow. Backpressure slows producers. Load shedding rejects lower-value work before the service becomes unusable.

The [Appendix](#queueing-saturation-and-littles-law) explains Little's Law, parallel work, fan-out, saturation math, headroom, and latency percentiles.

---

## Vertical versus horizontal scaling

*Used to decide when measured capacity or recovery limits justify moving from one host to a distributed, coordinated fleet.*

**Vertical scaling** gives one machine more CPU, memory, or faster storage.

Horizontal scaling adds machines and distributes the work.

A PostgreSQL database may grow from one modest machine to a larger one. This keeps data and coordination local. Hardware eventually reaches a ceiling, and one host may remain a failure risk.

More machines offer greater capacity. They can keep serving when one machine fails, if the copies sit in separate failure domains.

More machines also require load balancing, partitioning, replication, and recovery from partial failures.

| Choice | Main benefit | Main price |
|---|---|---|
| Larger machine | simple local coordination | hardware ceiling and one-host risk |
| More machines | capacity and failure tolerance | distributed coordination |

Start with the larger machine while measured capacity and recovery targets allow it. Add machines when those limits become real.

The [Appendix](#scaling-limits-and-distributed-coordination) compares cost curves, scaling events, shared bottlenecks, and database growth paths.

---

## Stateless versus stateful services

*Used to decide which tiers can add machines freely (stateless) and which must route to a state owner for session storage, connection ownership, and recovery (stateful).*

A stateless service keeps no per-client state between requests. Any healthy instance can serve the next request.

A **stateful service** keeps local data or connections that later work needs. Databases, Kafka brokers, and WebSocket servers are common examples.

Three stateless API instances can share traffic while Redis stores their sessions. Losing one instance removes compute capacity, but it does not lose the authoritative session. Redis then becomes a shared latency and availability dependency.

A WebSocket connection stays on one server. A failure requires reconnection, migration, or routing to the state owner.

Keep replaceable compute stateless when the shared-store call fits the latency budget. Keep state local when its speed or ownership benefit justifies harder recovery.

The [Appendix](#state-ownership-tokens-and-connection-routing) explains JWT limits, session stores, consistent hashing, and state rebalancing.

---

## Single points of failure

*Used to require a replacement path for every component the request path cannot skip, accounting for correlated failures, failover decisions, and split-brain protection.*

A single point of failure (SPOF) is one component whose failure stops a required service.

Two application servers still share a SPOF when both need one database primary or one certificate for TLS, the encryption protocol behind HTTPS. Trace the full request path, including control planes and credentials.

**Failover** moves work from a failed component to a healthy replacement.

A **correlated failure** takes down several components through one shared cause.

For each required component, name its replacement path and the decision that activates it. Replication alone is incomplete protection.

The [Appendix](#failover-correlated-failures-and-split-brain) covers split brain, quorum, fencing, graceful degradation, automated promotion, shared failure causes, and fault isolation.

---

## Read-heavy versus write-heavy systems

*Used to pick caches, replicas, logs, partitions, and fan-out strategies, including LSM structures, based on the read-to-write ratio.*

A **read-heavy system** performs far more reads than writes.

A **write-heavy system** receives enough writes that ingestion and storage become its main limits.

A timeline with 40,000 average read QPS and 4,000 write QPS has a 10:1 ratio. Caches, read replicas, and precomputed views can reduce read work. Their price is staleness, invalidation, and extra write work.

A sensor service receiving 500,000 events each second may partition by device and append events to a durable log. Consumers can process batches at a sustainable rate. This adds queue delay and broker operation.

Use the ratio as a starting clue. Measure the actual bottleneck before adding caches, replicas, or partitions.

The [Appendix](#read-and-write-path-mechanics) explains cache choices, replica lag, read-your-writes, denormalization, LSM trees, compaction, and timeline fan-out.

---

## CAP, PACELC and consistency trade-offs

*Used to choose reject, stale-read, or reconciliation behavior according to the business invariant during a network partition.*

A network partition is a network fault that splits nodes into groups that cannot reach each other. Clients may still reach both sides.

**Consistency** describes which values reads may return after writes.

**Linearizable consistency** makes operations behave as if every client used one current copy. It also preserves real-time order.

The CAP theorem says a partitioned system cannot guarantee both linearizable consistency and availability for every request. A CP system rejects or delays work that cannot reach enough nodes. An AP system keeps serving and reconciles divergent values later.

An inventory reservation may reject checkout rather than sell the final item twice. A social like counter may accept temporary disagreement rather than return an error.

PACELC adds the normal case. During a partition, choose availability or consistency. Else, choose lower latency or consistency.

The business invariant decides the trade. Balances, reservations, locks, and leader election often need stronger consistency. Feeds, likes, counters, and catalogs often tolerate bounded staleness.

The [Appendix](#deep-cap-pacelc-quorum-and-spanner-details) covers system examples, TrueTime, commit wait, quorum overlap, sloppy quorums, repair, and per-operation choices.

---

## Trade-offs and when to use what

*Used as the checklist to defend each component by naming its requirement, mechanism, price, and the condition that flips the choice.*

A **trade-off** exchanges one useful property for another. Every component should buy a named benefit at a stated price.

| Decision | Choose the first option when | Choose the second option when | Price being compared |
|---|---|---|---|
| Vertical or horizontal scaling | one machine meets capacity and recovery targets | capacity or failure tolerance requires a fleet | local simplicity or distributed capacity |
| Stateless or stateful service | any instance should serve a request | local data or a live connection needs an owner | easy replacement or local-state speed |
| Strong or eventual consistency | stale data can break an invariant | bounded staleness causes less harm than rejection | current reads or availability and latency |
| Synchronous call or event | the caller needs an answer now | consumers may process later | immediate coupling or delayed visibility |
| Cache or origin-only reads | repeated reads tolerate a freshness rule | every read needs the current value | latency and capacity or freshness simplicity |
| Batching or immediate work | throughput matters most | interactive latency matters most | throughput or waiting time |

A payment ledger usually chooses transactions and strong consistency. A large timeline can use caches and read replicas when seconds of staleness are acceptable.

State the requirement, mechanism, price, and condition that would change each choice. The [Appendix](#detailed-trade-off-boundaries) keeps the complete comparison and regional examples.

---

## Common interview follow-up questions

Some of these draw on material in the Appendix.

1. You estimated 40,000 read QPS. How did you derive it, and how would you size the cache?
2. What happens when the database primary fails, and what do users observe during failover?
3. The measured p99 is 400 ms against a 200 ms objective. Which path measurements would you inspect first?
4. Show one stale-read scenario under eventual consistency and one way to protect read-your-writes.
5. A publisher has 50 million followers. Which part of fan-out-on-write reaches its limit?
6. Which SLO would you choose, and what business need would justify 99.999%?
7. How would the service survive an availability-zone or regional failure?
8. Why would this workflow use events instead of a synchronous call, and what price does that impose?
9. Two required components each provide 99.9% availability. What is their independent series availability?
10. Write traffic rises tenfold. Which bottleneck would you measure first, and which write-scaling mechanism fits it?

---

## Appendix

These sections go deeper than a first chapter needs. Return to them after the fundamentals feel solid.

The detail sections follow the body in order, followed by advanced sections on modern patterns, tail latency, reliability, durability, NFR budgets, and senior-level trade-offs.

### Detailed interview timing and RESHADED

A system design interview usually runs 45 to 60 minutes, so it needs a structured track.

A 45-minute session can lose its design depth when an API discussion consumes the first 20 minutes. Lack of structure is the #1 failure mode because it leaves no time for the hard trade-offs.

The first 5 to 10 minutes should fix the scope and usable targets. Adjust that split when the prompt needs more discovery.

Use the RESHADED steps in this order:

1. Requirements fix the features, operating targets, and scope.
2. Estimation converts those targets into QPS, storage, network, and memory.
3. Storage schema names the core entities and their relationships.
4. High-level design places clients, load balancers, services, databases, caches, and queues.
5. API design fixes endpoints, request and response shapes, and pagination.
6. Detailed design explains the hard mechanism, such as sharding, fan-out, or deduplication.
7. Evaluation tests the design against its targets and finds bottlenecks or single points of failure.
8. The distinctive deep dive explains the component that makes this problem different.

```mermaid
flowchart LR
    A["Requirements"] --> B["Estimation"] --> C["Entities and API"] --> D["High-level design"]
    D --> E["Deep dives, scale, and trade-offs"]
```

Use the sequence as a time guard and adapt its steps to the system. For a pipeline, replace most endpoint work with schemas, sources, sinks, and data flow. For a machine-learning system, add training data, evaluation, model serving, and feedback paths.

A mid-level answer may stop after producing a sound high-level design. A senior or staff answer uses the back half to trace hard paths, quantify trade-offs, and lead the discussion. The first action on an open prompt is still to clarify scope and operating targets. Those decisions make every later component testable.

A structured session produces targets such as “99.9% successful requests over 30 days.” Reliability vocabulary turns that sentence into a metric, a target, and a contract.

---

### Requirement details and operating targets

A useful design starts by fixing its features and measurable operating targets.

Use the first 5 to 10 minutes to turn a vague opening prompt into a useful, confirmed scope. This early scope determines whether the rest of the design addresses the right system.

A prompt such as “design a timeline for 200 million daily users” can expand without limit. Start with the actions that matter: users post, follow accounts, view a home timeline, and like posts. These actions are **functional requirements**, which state what the system must do through its API and data model. Too little scope leads to the wrong system. Too much scope consumes the time needed to design it.

The same features can support a bank ledger or a social feed. Their required behavior differs. A ledger may require exact balances, while a feed may allow a post to arrive a few seconds late. These constraints are **non-functional requirements**, which state how well the system must work and which qualities the design must protect.

Suppose the availability indicator counts eligible requests that return a correct response on time. **Availability** is the fraction of those requests that meet that condition. The indicator must define “successful” because reachability, timeliness, and semantic correctness are separate properties.

Suppose 99 of 100 timeline loads finish below 200 ms, while the slowest request takes longer. **p99 latency** is the latency that 99% of requests beat; the slowest 1% are at or above it. A p99 target changes cache placement, network paths, and fan-out limits.

Other operating targets include daily active users (DAU), requests per second (QPS), the read-to-write ratio, consistency, data survival, security, compliance, and cost. These targets drive the architecture because they set limits on caching, replication, sharding, and synchronous work.

| Requirement type | Example for the 200M-DAU timeline | What it constrains |
|---|---|---|
| Functional | post, follow, search, like | API, entities, data model |
| Non-functional | p99 under 150 ms, 99.99% availability, stale feeds allowed for a few seconds | replication, caching, sharding, consistency |

Use three moves before drawing components:

1. List three to five core features. Defer the rest explicitly, such as direct messages.
2. (Optional) Quantify the operating targets: DAU, read-to-write ratio, p99 latency, availability, and consistency.
3. Confirm the scope before choosing components.

When the prompt supplies usable targets, state them and use them before choosing components.

A feed that permits a few seconds of staleness can keep serving when replicas lose contact and reconcile later. That choice permits caching, replication, and asynchronous fan-out. A balance that must always be current may reject requests while replicas cannot communicate. It pays with lower availability and more latency to preserve consistency.

Once scope and targets are fixed, estimation turns 200 million users into traffic, storage, memory, and network numbers.

---

### Estimation details and capacity arithmetic

A design for 200 million daily users needs numbers before it needs a cache or database.

Estimation turns user activity into average QPS, peak QPS, stored bytes, network bytes per second, and memory. Its purpose is to separate a single-machine problem from a fleet problem. Precision matters only when it could change that boundary. An error of two orders of magnitude can change the architecture.

The following table maps each binary scale to its useful byte approximation.

| Power | Useful approximation | Unit name |
|---|---:|---|
| `2^10` | about 1 thousand | KB |
| `2^20` | about 1 million | MB |
| `2^30` | about 1 billion | GB |
| `2^40` | about 1 trillion | TB |
| `2^50` | about 1 quadrillion | PB |

A 30-day month has 2,592,000 seconds, or about 2.59 million. One day has 86,400 seconds. For fast mental arithmetic, round a day to 100,000 seconds and say that you rounded.

Use this traffic formula:

`average QPS = requests per day / 86,400`

Peak traffic depends on the workload. A rough interview assumption may put the peak at 2 to 10 times the average. Use 2 times when the prompt gives no traffic shape, label it as an assumption, and replace it with measured peaks in a real design.

Consider the 200M-DAU timeline. Each user posts twice per day, so the service receives 400 million writes per day. Dividing by 100,000 gives about 4,000 average write QPS. Using 86,400 gives 4,630 QPS, so 4,000 is deliberate rounding. A 2-times peak gives about 8,000 write QPS.

Each user also loads the timeline 20 times per day. That produces 4 billion reads per day, about 40,000 average read QPS after the same rounding. Peak read traffic reaches about 80,000 QPS. The ratio is about 10:1, so optimize the read path first with a cache and replicas. Verify measured primary capacity before assuming one writer can sustain 4,000 QPS.

Storage follows another short formula:

`daily bytes = writes per day × bytes per write`

Assume one post contains about 300 bytes of text and metadata. Indexes and storage overhead raise that size. Round the stored record to 1 KB for sizing. The service stores about 400 GB per day. That becomes about 146 TB per year. Three copies require about 438 TB, which rounds to 440 TB per year.

Media dominates those bytes. If 10% of posts carry a 200 KB image, the service receives 40 million images per day. Those images consume about 8 TB per day. Blob storage such as S3 should hold the media, while the database holds metadata and object keys.

Network sizing multiplies the peak request rate by the response size:

`read bytes per second = read QPS × response bytes`

At 80,000 QPS and 1 KB per text response, the service sends about 80 MB/s. Media can move this into GB/s. For example, one 200 KB image on each peak response would produce 16 GB/s. A content delivery network (CDN) can serve most of those image bytes near users.

Cache sizing starts with the distinct bytes touched during the chosen window. Use the 80/20 rule as a planning assumption: the hottest 20% may receive about 80% of reads. Suppose daily reads touch 100 GB. The logical hot set is 20 GB. With an assumed 16 GB of usable data memory per Redis node, two shards hold that set. One replica per shard raises the data-node count to four. Memory overhead and failover headroom may raise the production count, so every node estimate must state those assumptions.

> [!INTERVIEW]
> Can you round each calculation aloud, preserve its order of magnitude, and connect the result to one component choice?

#### From estimates to design choices

The arithmetic supports the choices. About 40,000 read QPS and 4,000 write QPS justify a read cache and replicas. About 8 TB of new media per day justifies separate blob storage and a CDN. Long division adds little value once a safe rounded result fixes the design class.

Traffic volume tells you how much work exists; latency numbers show which operations can fit in one request path.

---

### Latency ratios and request-path implications

One cross-continent round trip can consume 150 ms of a 200 ms p99 budget before the service does any work.

The table below preserves a teaching snapshot from the circa-2012 Jonas Bonér gist. Most rows originate in Jeff Dean’s 2009 LADIS keynote, “Designs, Lessons and Advice from Building Large Distributed Systems.” The SSD rows were later additions. Peter Norvig is credited as the table’s original source in the gist. Use the values to remember orders of magnitude, then benchmark the hardware and route that your design will use.

| Operation | Approximate latency in the teaching table | Human scale after multiplying by `10^9` |
|---|---:|---:|
| L1 cache reference | 0.5 ns | 0.5 s |
| Branch misprediction | 5 ns | 5 s |
| L2 cache reference | 7 ns | 7 s |
| Mutex lock and unlock | 25 ns | 25 s |
| Main-memory reference | 100 ns | about 1.7 min |
| Compress 1 KB with Zippy or Snappy | 3,000 ns (3 µs) | about 50 min |
| Send 1 KB over a 1 Gbps network | 10,000 ns (10 µs) | about 2.75 hr |
| Read 4 KB at random from an SSD | 150,000 ns (150 µs) | about 1.7 days |
| Read 1 MB sequentially from RAM | 250,000 ns (250 µs) | about 3 days |
| Round trip within one data center | 500,000 ns (0.5 ms) | about 6 days |
| Read 1 MB sequentially from an SSD | 1,000,000 ns (1 ms) | about 11.5 days |
| Seek on a spinning hard disk | 10,000,000 ns (10 ms) | about 4 months |
| Read 1 MB sequentially from a hard disk | 20,000,000 ns (20 ms) | about 7.5 months |
| Round trip from California to the Netherlands | 150,000,000 ns (150 ms) | about 5 years |

The 0.5 ms data-center round trip is a historical reference point. Some modern local data-center paths may be below 0.1 ms. Queueing, virtualization, switches, protocol work, and distance can raise the result, so measure the deployed path.

The table puts a 100 ns RAM access and a 150 µs random SSD read about 1,500 times apart. It puts that RAM access and a 10 ms hard-disk seek 100,000 times apart. The 150 ms cross-continent trip is 1,500,000 times the RAM access. It puts the SSD read and hard-disk seek about 67 times apart. Rounded ratios remain useful only when you preserve the operations being compared.

Sequential access changes the comparison. An SSD can read a contiguous 1 MB block in about 1 ms in the teaching table. Fifty serial 4 KB reads move only 200 KB and cost about 7.5 ms before queueing. At the same 150 µs per read, 250 serial reads move about 1 MB and cost 37.5 ms. Logs append records in order rather than rewriting scattered records in place. A log-structured merge tree collects writes in memory, flushes them as sorted files, and merges those files later. Kafka brokers append records to ordered log segments. These patterns turn scattered updates into larger sequential writes.

#### What the ratios imply for a request path

A service that performs 100 sequential 0.5 ms data-center round trips spends about 50 ms on network waits alone. Batching combines work into fewer calls. Parallel calls overlap waits, although the slowest call still controls completion.

A cache replaces a disk or network path with a memory path. The latency ratio can justify the cache, while hit rate and freshness determine whether it helps the whole request. A content delivery network removes a long geographic round trip for cacheable data. A nearby read replica can remove that trip for database reads.

Cross-region latency depends on distance and route. An illustrative intercontinental planning range of 70 to 150 ms can consume most of a 200 ms budget. Measure the actual region pair before using that range for capacity or SLO work. Keep chatty exchanges inside one region or availability zone (AZ). Move static content toward users, and make cross-region work asynchronous when the product permits it.

Modern NVMe random-read latency may fall around 20 to 100 µs under some workloads. Device, queue depth, block size, and load control the exact value. Measure the device you plan to use. The historical table still supplies the useful hierarchy.

Latency estimates constrain individual operations. A timed interview also needs a sequence that protects enough time for the hard design choices.

---

### SLO windows, error budgets, and target costs

A service can record 99.94% successful requests this month, target 99.95%, and promise customers 99.9%.

The recorded value is a **service level indicator (SLI)**, which is a measured property of service behavior. Useful indicators include successful-request ratio, latency below a threshold, and data freshness. Define the eligible requests and measurement point, or the percentage can hide user pain.

An **SLO** is a target for an SLI over a window. Teams often keep it as an internal engineering target. One example is “99.9% of eligible requests succeed during a 28-day window.” Another is “99% of eligible requests finish below 200 ms.” The window may roll continuously or reset on a calendar boundary; the service definition must say which.

A **service level agreement (SLA)** is a customer contract that can contain objectives and consequences, such as service credits after a breach. Teams usually set their internal target above the contractual commitment. That margin gives the team time to respond before customers become eligible for compensation.

An SLO creates an **error budget**, which is the allowed fraction of bad events during its window. For a 99.9% success SLO, the budget is 0.1%. A 30-day month has 43,200 minutes, so a time-based approximation permits 43.2 minutes of failure. Many references use the average month of about 30.44 days instead, which gives about 43.8 minutes. Both figures are correct, so say which month length you used. Request-based SLOs spend failed requests rather than downtime minutes.

The team can use that budget to balance releases and reliability work. When most of it remains, the team can accept measured release risk. When 40 of about 43 minutes have burned early in the window, freezing risky launches protects the remaining budget. The team then works on the failures consuming it.

A **burn-rate alert** compares the current bad-event rate with the rate the SLO can sustain. A burn rate of 1 would use the full budget across the compliance window. A fast-burn window catches a sharp outage. A slower window catches persistent low-level errors.

#### What the target costs

Each extra nine cuts the allowed failures by a factor of ten. Moving from 99.9% to 99.99% cuts a 30-day time budget from 43.2 minutes to 4.32 minutes. The design may need more fault isolation, faster failover, additional regions, and fewer synchronous dependencies.

The cost increase is workload-specific. “Each nine costs ten times more” is only a planning rule of thumb. The budget shrinks tenfold, while the actual engineering and infrastructure cost depends on current failure modes and architecture.

Set the lowest objective that still protects the business and its users. A five-nine target allows about 26 seconds per 30-day month. A manual page and recovery cannot reliably fit inside that allowance, so the service needs automated detection and recovery across its hard dependencies.

Choose a small set of user-centered indicators. Latency, correct-response ratio, error rate, and freshness often reveal user harm. A large metric list can create alert noise without improving the contract.

Amazon S3 availability terms illustrate the distinction. Many storage classes use a 99.9% monthly threshold before the first credit tier. Some classes, including certain infrequent-access classes, use 99.0%. The provider can revise percentages and exclusions, so check the current contract. The indicator is measured, the objective sets a target, and the agreement adds consequences.

An SLO states the target for one service. Availability composition shows whether a chain of services can meet it.

---

### Availability composition and dependency math

A 99.99% target permits about 52.6 minutes of failure per year.

Convert a target into downtime by multiplying the failed fraction by the window. The table uses a 365-day year and a 30-day month, so its monthly values match the 43,200-minute base used for error budgets.

| Availability | Downtime per year | Downtime per 30-day month | Downtime per day |
|---:|---:|---:|---:|
| 99% | 3.65 days | 7.2 hours | 14.4 min |
| 99.9% | about 8.76 hours | 43.2 min | 1.44 min |
| 99.99% | about 52.6 min | 4.32 min | about 8.6 s |
| 99.999% | about 5.26 min | about 25.9 s | about 0.86 s |
| 99.9999% | about 31.5 s | about 2.59 s | about 86 ms |

Synchronous dependencies form a series. If service A must call B, and B must call C, all three must work for the request to succeed. With independent 99.9% availability at each component, the chain reaches `0.999 × 0.999 × 0.999 = 99.70%`. Every required synchronous dependency lowers the ceiling.

Independent replicas form a parallel path when either replica can answer correctly. Two 99% replicas both fail with probability `0.01 × 0.01`. Their combined availability is `1 − 0.01² = 99.99%`. For `n` independent replicas with availability `A`, the general formula is `A_total = 1 − (1 − A)^n`. The gain depends on independence and a working failover path.

A chain of five independent 99.95%-available components reaches `0.9995^5 ≈ 99.75%`. The chain loses about a quarter percentage point even though each component individually looks strong.

A third-party dependency with 99.9% availability caps a synchronous request path near 99.9%. A short timeout and fallback can remove it from the required series path. The service may return cached, stale, or partial data instead of failing the whole request.

Additional nines buy a smaller failure allowance and cost more capacity, automation, isolation, and operational work. Core payment infrastructure or a naming service may justify five nines. A best-effort feature often should degrade instead.

Cross-region active-active deployment can improve availability. It also adds cost and may require conflict handling when regions cannot communicate. Synchronous cross-region replication can preserve consistency, but it adds a network round trip and may reject work during a partition.

> [!WARNING]
> Two replicas in one availability zone do not provide independent protection from a zone failure. Shared power, networking, software, credentials, or certificates can remove both paths together.

The formulas give a ceiling only after you identify shared failure causes. Request latency creates a different ceiling because queueing rises as capacity fills.

---

### Queueing, saturation, and Little's Law

A service can finish 2,000 requests each second while each request spends 50 ms inside it.

**Throughput** is completed work per unit time, such as requests per second or bytes per second. Latency measures how long one operation takes. A system can improve one while making the other worse.

The example has 2,000 requests per second and 0.05 seconds of latency. Little’s Law says the average work in a stable system equals the arrival rate times the average time spent there:

`in-flight requests = throughput × latency = 2,000/s × 0.05 s = 100`

The three quantities describe one flow. Throughput counts completions per second. Latency measures each request’s residence time. In-flight work counts requests currently using or waiting for the service. If any two are known under stable conditions, the third follows.

Pipelining and parallel work can raise throughput by overlapping independent waits. They do not guarantee lower latency because contention and the slowest branch can still control completion. A fan-out request that waits for 100 branches completes when its slowest required branch does.

#### Why saturation bends the curve

Let `ρ` mean the fraction of capacity in use. In this idealized single-server queue, total mean response time grows in proportion to `1 / (1 − ρ)`. Incoming work waits longer because fewer idle intervals remain as the server fills. The response-time multiplier is 2 at 50%, 5 at 80%, 10 at 90%, and 100 at 99%. The waiting portion alone follows `ρ / (1 − ρ)`.

A 60% to 70% capacity target is only a planning assumption that leaves room for bursts and failures. Real services have multiple workers, variable service times, retries, and shared dependencies. Set the production limit from load tests and SLOs.

Latency needs a distribution. The mean can hide a small group of very slow requests. Percentiles expose that group. An interactive API often optimizes p99, while an analytics job may accept high per-record latency to maximize total throughput.

| Goal | Useful mechanisms | Price paid |
|---|---|---|
| Lower latency | cache, nearby replicas, smaller batches, spare capacity | money, stale cache entries, unused headroom |
| Higher throughput | batching, asynchronous queues, sharding, pipelining | waiting time, operational work, ordering concerns |

The right target follows the workload. Tail percentiles matter most when users or parent requests touch the service many times.

Capacity can grow through a larger machine or through more machines, and those choices expose different limits.

---

### Scaling limits and distributed coordination

A small product may run for years on one large PostgreSQL machine and a few read replicas.

Vertical scaling gives that machine more CPU, memory, or faster storage. It often needs little application work because data and coordination stay on one host. Hardware has a hard ceiling. Very large machines often cost more than several smaller ones with the same total resources, so the cost curve can become super-linear. One machine can also remain a single point of failure.

**Horizontal scaling** adds more machines and distributes work among them. A load balancer can spread requests that carry no instance-local session state. A partitioning scheme can divide state. Replication can place copies on different machines. The system must then handle partial failure and coordination.

| Axis | Larger machine | More machines |
|---|---|---|
| Application complexity | low while one host owns the work | load balancing, partitioning, and distributed state |
| Capacity ceiling | hard hardware limit | very high ceiling, near-linear at first, then limited by shared and serial work |
| Failure behavior | one machine can stop the service | another machine may continue after one fails |
| Cost curve | can become super-linear for the largest machines | commodity units plus network and operating cost |
| Scaling event | may require a restart | can add live capacity when software supports it |
| Data consistency | local coordination | coordination crosses machines |

Start with a larger machine while the measured workload fits and the recovery plan meets the target. Keeping work on one host avoids distributed coordination. A modest PostgreSQL workload often benefits from this path.

Add machines when one host reaches a measured resource limit, when elastic capacity matters, or when the service must survive a machine failure. Stateless application tiers usually make this move first. Stateful databases often grow vertically, add replicas, and partition only when the earlier steps stop meeting requirements.

Horizontal capacity carries a price. Load distribution can become uneven. Shared databases, locks, network links, and serial code prevent every new server from adding equal throughput. The “near-linear” table entry applies only at first, while those constraints remain small.

A larger machine gives the simpler design while it meets capacity and failure targets. More machines become worthwhile when the single-host ceiling or recovery risk exceeds their coordination cost. Compare actual infrastructure and license prices before claiming either option is cheaper.

Horizontal application tiers work best when any machine can serve any request, which depends on where the service keeps state.

---

### State ownership, tokens, and connection routing

Three application instances can share traffic freely only when a later request does not depend on memory inside one chosen instance.

A **stateless service** keeps no per-client state between requests, so any instance can serve the next request. Each request carries what the service needs or supplies a key for data in a shared store. Losing one instance then removes compute capacity without losing the authoritative data.

A stateful service keeps local data that later work needs. Examples include an in-memory session, a database shard, and a live WebSocket connection. Routing and recovery must preserve access to that state.

A stateless application can put sessions in Redis or a database. That move exchanges a local-memory read for a network call. It buys free load distribution and easier replacement, while the shared store becomes a latency and availability dependency.

A signed JSON Web Token (JWT) can carry claims without a session lookup on each request. A token with an `exp` claim remains acceptable until that expiry time unless validators consult revocation state or retire its verification key. Checking a denylist on every request adds the shared lookup that the token avoided. Short token lifetimes limit exposure but do not revoke a token already issued. Retiring a key rejects every token that depends on that key.

| Aspect | Stateless application instance | Stateful service instance |
|---|---|---|
| Traffic distribution | round-robin or least-connections routing can send any request to any healthy instance | session affinity or consistent hashing may keep work with the state owner |
| Replacement | remove and replace the instance | restore, replicate, or migrate state |
| Common examples | REST API tier, CDN edge, function invocation | database, Kafka broker, WebSocket server, game server |
| Per-request cost | may fetch shared state over the network | local state can be faster |
| Scaling work | add instances behind a load balancer | rebalance state and connections |

WebSocket servers illustrate the trade. A long-lived connection stays on one server, so the connection layer is stateful. A load balancer can use stable routing based on a connection or user key. **Consistent hashing** maps a key around a ring so adding or removing a server moves only part of the key space. Session migration or reconnection handles a failed owner.

State must live somewhere. Keep authoritative data in a replicated tier with an explicit recovery plan. Keep replaceable compute stateless when the extra shared-store call fits the latency budget.

Once state and traffic can move between instances, inspect every component whose failure can still stop the service.

---

### Failover, correlated failures, and split brain

Two application servers or services can still fail together when both depend on one database primary or one TLS certificate.

A **single point of failure (SPOF)** is a component whose failure stops the required service. The component may be a machine, a zone, a control plane, a credential, or a synchronous dependency. Finding it requires tracing the full request path and its recovery controls.

The following table maps each failed component to an independent replacement path.

| Failed component | Replacement path or degraded behavior |
|---|---|
| One load balancer | another load balancer plus DNS or address failover |
| Database primary | replicated candidate, health decision, and controlled promotion |
| Cache node | cache replica or direct origin path that survives misses |
| Availability zone | capacity and data in another zone |
| Region | another region with routing and a data-recovery plan |
| Message broker | replicated broker cluster; Kafka usually chooses a leader from its in-sync replicas (ISR), which are replicas caught up enough to lead safely |
| Configuration, DNS, or discovery service | redundant and cached control data with health checks |
| Synchronous dependency | timeout, failure cutoff, fallback, or partial response |

Replication means keeping data on at least two nodes.

A **load balancer** may expose a floating virtual IP or use DNS failover between independent balancers. Round-robin and least-connections algorithms distribute traffic among healthy backends; they do not fail over the load balancer itself. Each failover method needs independent control and health paths.

A **circuit breaker** stops calls after repeated failures and probes later for recovery. The circuit breaker keeps one failing dependency from consuming every worker.

A **bulkhead** limits the resources one dependency or workload can consume. Timeouts and fallbacks then keep the limited failure from spreading through the request path.

Database failover needs more than a replica. The system detects an unhealthy primary, chooses a sufficiently current replica, and stops the old primary from accepting writes. It then promotes the new primary and redirects clients. A noisy health check can cause flapping between leaders, and a false positive can promote a replica while the old primary still works.

A **quorum** requires agreement from a majority or another configured threshold before leadership changes. A fencing token is a monotonically increasing number that lets storage reject writes from an older leader.

Without fencing, the old primary can recover after a network split and continue writing. The new primary may write at the same time, creating split brain. Quorum limits which side may elect a leader, and fencing gives the data store a way to reject the stale side.

Three replicas in one availability zone share power and network failure. Replicas in different zones can still share a bad deployment, configuration service, certificate, account limit, or destructive request. These shared causes make nominally separate copies fail together.

Fault isolation reduces that correlation. Multi-zone placement separates facilities. Staggered deployments separate software versions over time. Independent cells limit a failed deployment or overload to one customer subset. Graceful degradation removes optional dependencies from the required path.

Perfect independence is unavailable, so prioritize by probability and blast radius. Fix likely failures that remove the whole service before rare failures that affect a small optional feature. Test the promotion and fallback paths because unused redundancy can fail when needed.

---

### Read and write path mechanics

The 200M-DAU timeline handles about 40,000 average read QPS and 4,000 average write QPS.

That 10:1 ratio makes the read path the first scaling target. A cache can absorb repeated access to hot timelines. Read replicas can spread queries. A materialized view can move expensive joins or fan-out work from request time to an earlier update.

A cache can use Redis or Memcached. Redis offers data structures and optional replication. Memcached provides a volatile key-value cache with a smaller feature set. Choose from measured data shape, failover, and operating needs.

Read replicas lag behind their primary. A user may post and then read from a replica before it receives that write. A **read-your-writes guarantee** routes that user to the primary, tracks a version until a replica catches up, or updates the user’s cached view. Each method trades routing or metadata work for a consistent personal view.

Denormalization stores data in the shape that reads need. It can reduce a read to one lookup. Every write must then update more copies, which increases write work and the chance of temporary disagreement.

A write-heavy service may receive 500,000 sensor events each second. It can partition events by device or time and append them to a durable log. Consumers then batch data into a time-series or log-structured store at a sustainable rate.

A **log-structured merge tree (LSM tree)** turns many random updates into sequential files. New writes enter an in-memory sorted structure called a memtable. When it fills, the store flushes one sorted file to disk. Background compaction merges sorted files and discards overwritten or deleted values.

RocksDB, Cassandra, and ScyllaDB are common LSM implementations. B-tree engines favor indexed reads and in-place page updates. LSM engines favor buffered sequential writes, so they append sorted files instead of updating scattered disk pages.

The cost moves to reads: a read may search several files before finding the newest value. A **Bloom filter** is a compact probabilistic index that can prove a file does not contain a key. “Absent” is certain; a “maybe present” result still requires a real lookup. Checking several files for one key is read amplification. Bloom filters and ordinary indexes reduce how often that happens, but they do not remove it.

Compaction consumes CPU and disk I/O and can raise latency.

| Workload pressure | First mechanisms to consider | Price paid |
|---|---|---|
| Repeated hot reads | cache and CDN | staleness and invalidation |
| Many database reads | read replicas and materialized views | replica lag and write work |
| High write rate | partitioning, append log, LSM tree | compaction and read amplification |
| Bursty producers | durable queue and batching | queue delay and broker operation |
| Expensive read shapes | denormalization or CQRS | duplicate state and synchronization |

Fan-out-on-write precomputes each follower’s timeline when a post arrives. Cheap reads are the result for ordinary accounts. An account with millions of followers turns one post into millions of writes. A hybrid pushes ordinary accounts and pulls celebrity posts during reads.

Caching buys latency and read capacity when the workload can tolerate its freshness policy. LSM storage buys write capacity when compaction and read costs fit the workload. The ratio suggests a starting point; measurements identify the final bottleneck and mechanism.

Replication and caches introduce stale views, so the design needs a precise rule for behavior during network partitions and ordinary operation.

---

### Deep CAP, PACELC, quorum, and Spanner details

Two database replicas can remain healthy while a broken network link prevents either one from hearing the other.

That split is a **network partition**, which divides nodes into groups that cannot exchange messages reliably. Clients may still reach both groups. If each side accepts writes, their values can diverge. If one side stops, some reachable clients receive errors or wait.

The **CAP theorem** says a partitioned distributed system cannot guarantee both linearizable consistency and availability for every request. Here, consistency means each operation behaves as if all clients used one current copy. Availability means every request to a non-failing node eventually receives a non-error response.

A CP choice preserves consistency during the partition. ZooKeeper and etcd require enough members for a quorum and reject or block work on a minority side. This protects coordination data but makes that side unavailable.

An AP choice continues serving both sides and reconciles divergent values later. Cassandra, Dynamo-style stores, and suitable DynamoDB configurations support this behavior. Clients may observe stale or conflicting values while the partition lasts and during reconciliation.

CAP describes the forced choice during a partition. **PACELC** adds the normal case: if a partition occurs, choose availability or consistency; else choose lower latency or consistency. Dynamo-style systems are often described as PA/EL. Spanner is commonly described as PC/EC. These labels summarize defaults, while configuration and operation still determine observed behavior.

Google Spanner uses TrueTime's bounded clock uncertainty to order transactions across machines. It provides **external consistency**: committed transactions appear in one order that respects real time. If one transaction finishes before another starts, every observer sees them in that order.

To preserve that order, Spanner waits to acknowledge a transaction until its chosen commit timestamp is definitely in the past. This delay is called commit wait. Spanner's replicas agree on a value using Paxos, and Spanner can run commit wait during that agreement, so the added delay may be small.

#### Why quorum sets overlap

Suppose a key has `N = 3` replicas. The write contacts two replicas. The read also contacts two replicas. With only three replicas, those two sets must share one member. The arithmetic says `R + W = 4 > N = 3`. The shared replica can carry the newest acknowledged version when the protocol compares versions correctly.

R + W > N (the quorum inequality) proves only that the read and write sets overlap under the stated replica placement — it does not by itself guarantee a current read.

A **sloppy quorum** may write temporarily to fallback replicas outside the key's normal replica set, so the read set and the write set can miss each other. Delayed repair can leave an old copy in place. Concurrent writes need a version rule because physical clocks can disagree. A failure can also remove the node holding the newest value. Therefore, the store must compare versions, repair stale copies, and define conflict handling before quorum overlap can support a consistency guarantee.

Larger `R` or `W` waits for more replicas. Requests become slower and fail when too few replicas are reachable. If `R + W ≤ N`, the protocol can answer with smaller sets, which often improves latency and availability but removes guaranteed overlap. `R = 1, W = 1` is fastest and provides no overlap. Systems such as DynamoDB and Cassandra expose consistency choices per request or operation.

Examples of CP systems include ZooKeeper, etcd, HBase, and databases configured for synchronous coordination. Examples of AP systems include Riak and Dynamo-style stores configured to keep serving. Product settings can move a system away from a label’s default behavior.

Choose consistency for balances, inventory reservations, unique constraints, locks, and leader election when stale results violate a business invariant. The service may pay extra latency or reject work during a partition.

Choose availability and later reconciliation for feeds, likes, counters, sessions, and catalogs when bounded staleness causes less harm than an error. Read-your-writes handling can protect a user’s own recent changes without making every read globally linearizable.

A synchronous inventory check needs a current answer before checkout continues. An analytics event can arrive later.

---

### Detailed trade-off boundaries

For each decision, state the requirement, the chosen mechanism, its price, and the condition that would change it.

| Decision | Choose the first option when | Choose the second option when | Price being compared |
|---|---|---|---|
| Fan-out on write or read | ordinary accounts dominate and reads must be cheap | very large publishers make write fan-out excessive | read speed or write amplification |
| SQL or a non-relational store | transactions, joins, and relational constraints dominate | access patterns need partitioned scale or flexible records | relational guarantees or distribution freedom |
| Additional nines | outage cost exceeds added isolation and automation cost | reduced service is acceptable | failure allowance or money and operational work |
| CQRS or one model | read and write shapes need independent scaling, with event sourcing when a replayable event log is worth its cost | simple CRUD meets the targets | specialized paths and history or one source shape |

A region-outage requirement changes placement and capacity. The service needs data and enough spare compute in another region, plus routing that has been tested. Synchronous writes across three regions can preserve a stronger invariant for chat, but their network delay may violate an interactive target. Local acknowledgment with later replication gives lower latency and accepts a recovery or conflict window.

Use the table to check whether each component follows from a measured requirement. A measured requirement points to the mechanism. Its stated boundary prevents premature complexity.

---

### Modern patterns event-driven, CQRS, CDC, and cell-based

An order service can accept an order while email and analytics consumers remain offline for ten minutes.

In an event-driven design, the producer writes an event to a broker such as Kafka, Kinesis, Pulsar, or SNS with SQS. Consumers process it independently. The broker buffers bursts and lets a slow consumer lag without blocking the producer.

This separation helps asynchronous workflows and fan-out. It buffers bursts and allows producers to continue while a consumer is down. It also delays downstream visibility and adds a broker to operate. Events can arrive out of order, so consumers need ordering rules where sequence matters. Debugging also becomes harder because one user action crosses separate processes and no single call stack covers the whole path. A synchronous inventory decision remains a poor fit when checkout needs the answer now.

Many brokers provide at-least-once delivery, so a consumer may receive the same event again after a timeout or crash. **Idempotency** means processing the same operation more than once has the same business effect as processing it once. A producer can attach a stable operation ID. The consumer must commit that ID and the business effect atomically. A unique constraint on the charge’s operation ID, inside the charge transaction, makes a retry return the stored result instead of charging again.

CQRS separates commands that change data from queries that read data. The write model can enforce invariants in a normalized form. The read model can keep denormalized views for fast queries. Events often update the read side, so read-your-writes may require routing, a version token, or a temporary overlay while the view catches up.

CQRS is often paired with **event sourcing**, which stores the ordered event log as the source of truth and rebuilds current state by replaying it. The replay offers a full history and new projections. It also requires stable event schemas, migration rules, and careful side-effect handling.

This separation helps extreme read-to-write skew and complex read shapes. It also creates two models, synchronization lag, and more deployment and debugging work. Simple create, read, update, and delete workloads usually need one model.

**Change data capture (CDC)** copies database changes into a stream. Log-based CDC systems such as Debezium read committed changes from database logs.

A **write-ahead log (WAL)** records a database change before the database writes the changed data page. The WAL must reach durable storage before the changed page does, or recovery may see a page without its preceding log record. Tools can publish committed changes to search indexes, caches, warehouses, and other services.

#### How an outbox closes the dual-write gap

Suppose one request updates an order row and then publishes `OrderCreated` to Kafka. A crash between those actions leaves the database and broker inconsistent. Reversing the order creates the opposite inconsistency.

The transactional outbox writes the order row and an outbox row in the same database transaction. Both commit together or both roll back. CDC reads the committed outbox row from the database log and publishes it. Consumers still handle duplicate delivery with a deduplication key or idempotent upsert.

A cell-based design divides the full service stack into independent copies. Each cell serves a subset of customers, and a thin router maps each customer to a cell. A failed deployment or overload then affects one subset instead of the entire customer base.

AWS, Slack, DoorDash, and Roblox have published material about cell-based or closely related cellular architectures. The exact implementation varies. Cells buy fault isolation, predictable scaling units, and smaller deployment blast radius. They cost spare capacity, routing work, and awkward cross-cell operations.

These patterns solve different pressures. Events let producer and consumer work at different times. CQRS gives reads and writes different data shapes. CDC carries committed database changes to other stores. Cells isolate customer groups and failure domains. Adopt one when its measured benefit exceeds its consistency and operating cost.

Asynchronous work and wide fan-out make averages less useful because one slow branch can control the user’s response.

---

### Tail latency, percentiles, and coordinated omission

A service with 1 million daily requests and p99 of 2 seconds places roughly 10,000 requests in its slowest 1%. With a continuous distribution, about 1% exceed the p99 threshold.

Latency distributions often have a long right tail from cache misses, garbage collection, lock contention, retries, and queueing. A mean of 25 ms can coexist with p99.9 of 3 seconds. The mean does not tell you how often users cross a harmful threshold.

A percentile marks a rank in observed samples. If p50 is 20 ms, half the samples finish within 20 ms. If p99 is 2 seconds, about 99% finish no slower than that boundary. Samples tied at the boundary may fall on either side under different quantile methods. Workloads with many calls per user expose the slowest percentile more often.

Percentiles from separate components do not determine the end-to-end percentile. One request rarely hits every component’s p99 at once, so adding every p99 often overstates the result. Correlated delays can push several components into their tails together, and a fan-out waits for its slowest required branch. In those cases, a budget built from isolated measurements can understate the result. Measure complete requests or model how the component delays occur together.

A request that waits for 100 independent backends amplifies a 1% slow event. The chance of hitting at least one slow backend is:

`P(at least one slow backend) = 1 − (1 − p)^n`

| Fan-out `n` | Slow probability per backend `p` | Requests hitting at least one slow backend |
|---:|---:|---:|
| 1 | 0.01 | 1% |
| 100 | 0.01 | `1 − 0.99^100 ≈ 63.4%` |
| 100 | 0.001 | `1 − 0.999^100 ≈ 9.5%` |

Under the stated independence assumptions, about 63.4% of these fan-out requests hit at least one backend at or beyond its p99. Only about 36.6% finish below the node-level p99 latency. The request's own percentile at that latency is about 37 — not 99.

#### How systems cut and measure the tail

A hedged request sends a duplicate to another replica after the original crosses a delay threshold, then uses the first result. Triggering near p95 duplicates about 5% of calls under that measured distribution. This can cut p99 sharply when rare replica delays dominate. Cancellation timing and downstream work determine the real added load. Hedging needs spare capacity and independent replicas.

A tied request sends two copies but lets the backends cancel one twin as soon as the other starts running. Early cancellation limits duplicate execution when queue delay, rather than service time, creates the tail.

Reduce required fan-out where possible. A hierarchy can combine partial results before they reach the parent, and a cache can skip slow branches. Keep enough capacity headroom to prevent queueing from becoming the tail.

A deadline gives the parent request a fixed completion boundary. When optional branches miss it, the service can return partial results with an explicit omission. Search can return available shards, while checkout should reject an incomplete inventory decision.

Break large requests into bounded pieces so one giant item cannot hold a worker queue for too long. Create many more partitions than machines so the scheduler can move small ownership units between machines and balance load in small steps. This is **micro-partitioning**. One hot key still needs selective replication, which gives a frequently requested item more serving copies. These techniques reduce load differences between nodes but add routing and metadata work.

A cache expiry can wake thousands of requests for the same missing key. **Request coalescing** lets one request refresh that key while the others wait for its result. Jittered time-to-live values spread expirations across time and reduce the thundering herd.

A closed-loop load generator sends the next request only after the previous response. Suppose the intended rate is 100 requests per second and the server stalls for 1 second. The generator records one slow request and omits roughly 100 requests that would have arrived during the stall. Its percentile therefore looks better than the user-facing distribution.

An open-model generator keeps the intended send schedule even while earlier responses are incomplete. A closed-loop generator does not, so it can miss requests that would have waited during a stall.

If the generator paused during the stall, a correction can fill in the requests it never sent. HdrHistogram does this by recording a series of decreasing latency values down to the expected interval between requests. These added values are estimates, not observed requests. Client or edge measurements provide another view because they include queueing and network time that server-only metrics hide.

Jeffrey Dean and Luiz André Barroso described tail-tolerant techniques in “The Tail at Scale,” published in February 2013. Gil Tene’s coordinated-omission work explains why the load generator must preserve the offered schedule.

Tail behavior affects both recovery time and the amount of failure an availability target can tolerate.

---

### Availability math, MTBF, MTTR, and the cost of nines

A service that fails once every 720 hours and needs 1 hour to recover reaches `720 / 721 = 99.86%` steady-state availability.

For this availability model:

`availability = MTBF / (MTBF + MTTR)`

**MTBF** is the mean operating time between failures.

**MTTR** here means mean time to recover, from detecting the failure through restoring and verifying service. Teams sometimes use the same abbreviation for repair time only, so define the measurement boundary. This file counts detection in MTTR.

Keeping the same 720-hour MTBF and reducing MTTR to 1 minute changes the ratio to `43,200 / 43,201`, or about 99.998%. Fast detection, automated failover, tested rollback, and clear runbooks all reduce MTTR.

A service that self-heals in 30 seconds can recover far sooner than one that waits four hours for a manual page and repair. Faster detection and recovery can improve availability even when failures occur at the same rate.

Parallel-replica math assumes failures are independent. A fourth replica adds little protection against a deployment that crashes every replica. It can help when one machine loses power. Place copies and control paths across the failure boundaries that matter.

| Target change | Annual downtime change | Common work needed |
|---|---:|---|
| 99% to 99.9% | 3.65 days to about 8.76 hours | health checks, one independent replica, monitoring |
| 99.9% to 99.99% | about 8.76 hours to about 52.6 minutes | multiple zones, automated failover, on-call response |
| 99.99% to 99.999% | about 52.6 minutes to about 5.26 minutes | regional isolation, tested automation, removal of manual recovery steps |

Each additional nine cuts allowed downtime tenfold. Engineering cost does not follow a universal tenfold formula, so “ten times the cost” remains a rough planning heuristic. Cost rises according to the failures, dependencies, and manual steps still inside the budget.

A five-nine yearly target leaves about 5.26 minutes. A human cannot receive a page, diagnose an unknown failure, and recover reliably inside that total annual allowance. Detection and common recovery paths must be automatic.

An SLA may exclude announced maintenance windows from its availability calculation. That exclusion makes the reported percentage look better without changing the user’s observed interruption. Compare providers only after checking the measurement window, eligible traffic, maintenance treatment, and other exclusions.

A 99.5% optional dependency should not cap a 99.9% parent service. Remove it from the required series path with a deadline and reduced-function response. The parent then keeps serving while the dependency recovers.

Availability measures whether the service can answer now. Durability measures which acknowledged data will still exist after failures and recovery.

---

### Durability, RPO, RTO, and data-loss math

A database can answer every read now and still lose the last 2 seconds of acknowledged writes after its primary fails.

**Durability** is the probability that stored data survives intact over a stated period. A service can be unavailable while its data remains safe. It can also remain available while serving from a system that may lose recent writes.

The recovery point objective (RPO) sets the maximum acceptable data-loss window. An RPO of zero requires every acknowledged write to survive the failures covered by the design. A 2-second asynchronous replication lag implies an RPO near 2 seconds if the primary fails before shipping its newest writes.

The recovery time objective (RTO) sets the maximum acceptable time to restore service. Replication and automated promotion can shorten it. Restoring terabytes from backup can make it much longer.

A database often writes changes to its write-ahead log (WAL) before flushing changed data pages to durable data files. The operating system may still hold WAL bytes in volatile memory. `fsync` asks it to flush those bytes under the platform’s durability contract. A server that acknowledges before the required flush can lose acknowledged writes during power loss or kernel failure. The storage stack must be configured to honor flush requests.

| Replication mode | Data-loss exposure | Price paid |
|---|---|---|
| Synchronous acknowledgment after a remote durable copy | RPO near zero for covered failures | replica round-trip latency; writes stop when too few required replicas are reachable |
| Asynchronous acknowledgment before the replica commits | unshipped writes may be lost | low latency and continued writes during some replica failures |

For any write acknowledged by `W` durable copies, losing at most `W − 1` of those copies leaves one. With `W = 3` among five nodes, the write can lose two acknowledged copies and retain one. It does not survive three losses that include every acknowledged copy. Placement across independent failure domains matters as much as the count.

Erasure coding splits data into fragments with parity. A store can reconstruct data after losing a bounded number of fragments, while using less space than full copies at the same fault tolerance. Encoding, reconstruction, repair traffic, and fragment placement add cost and complexity.

Amazon S3 publishes an annual durability design target of eleven nines (`99.999999999%`) for stored objects. The implied loss rate is `10^-11` per object-year. For 10 million objects, that becomes `10^7 × 10^-11 = 10^-4` expected losses per year. At that average rate, the full 10-million-object population would lose about one object every 10,000 years. This is also one expected loss per `10^11` object-years. Treat these values as population arithmetic, not as a prediction for one customer. S3 availability commitments are separate and vary by storage class.

Choose synchronous replication for a ledger that requires RPO zero for committed writes. Choose asynchronous replication for a like counter that can tolerate a recent-loss window. Asynchronous replication keeps write latency low and can keep accepting writes when a replica is unreachable. The unshipped tail remains vulnerable until another replica stores it.

Ask for RPO and RTO whenever a requirement says “make it durable.” Those two numbers determine acknowledgment, replication, backup, restore, and failover choices.

The design can now turn latency, availability, consistency, and durability targets into explicit budgets and fleet sizes.

---

### Numbers and NFR budgets that drive the design

A 200 ms p99 target already fails when serial work costs `40 + 5 + 20 + 140 = 205 ms`.

A latency budget assigns time to each required step and preserves headroom for queueing, retries, and runtime pauses. One possible path is:

| Required work | Planning allowance |
|---|---:|
| Client to edge, including TLS and round trip | 40 ms |
| Edge to in-region service through the load balancer | 5 ms |
| Service compute and serialization | 20 ms |
| Cache hit | 2 ms |
| Cache miss and database read | 15 ms |
| Overlapped downstream fan-out | 30 ms |
| Headroom | remaining budget |

A 140 ms intercontinental round trip added serially to the first three rows reaches 205 ms. It leaves no room for data access or tail variation. Region-pair latency varies widely, so measure the actual path before allocating this budget. Long remote waits push interactive reads toward local replicas, edge caches, or asynchronous work.

Fan-out branches should overlap where dependencies allow it. Their end-to-end percentile still needs measurement because the slowest required branch controls completion. Component p99 values alone cannot determine that result.

A consistency target can remove otherwise useful shortcuts. Linearizable reads may require the leader or a read quorum, which can prevent serving an arbitrary stale cache entry. A weaker freshness target can permit replicas and caching.

A durability target can add synchronous WAL and replica work. An availability target can require extra zones, fallback paths, and automated promotion. Those choices add cost and may add latency, so budgets interact rather than standing alone.

#### From budgets to capacity

The cache formula works with either average or peak traffic. At 100,000 read QPS, a 95% hit rate sends 5,000 QPS to the database:

`database read QPS = 100,000 × (1 − 0.95) = 5,000`

For the 200M-DAU timeline’s 80,000 peak assumption, the same hit rate sends 4,000 QPS to the database. In both cases, the cache cuts origin reads by a factor of 20.

Little’s Law sizes in-flight capacity. At 50,000 QPS and 20 ms average residence time, the service holds about 1,000 requests:

`50,000/s × 0.020 s = 1,000`

Thread, connection, and database-pool limits must cover that work without driving dependencies into saturation. Asynchronous I/O can handle many in-flight requests with fewer threads, but downstream concurrency limits still apply.

Fleet sizing begins with measured sustainable throughput at the target percentile. Suppose a server can process 2,000 QPS at full tested capacity, but the service targets 65% use. Add one server for N+1 failure headroom:

`servers = ceil(50,000 / (2,000 × 0.65)) + 1 ≈ 40`

The timeline’s separate 80,000-QPS example needs `ceil(80,000 / (2,000 × 0.65)) + 1 = 63` servers under the same assumptions. Change the per-server measurement, target use, or failure headroom and the fleet count changes.

The 100 GB daily working set has a 20 GB hot fraction. With 16 GB of usable Redis data memory per node, two data shards hold it. Replicating each shard produces four data nodes before operational headroom.

A 500 GB working set with a 20% hot fraction needs 100 GB of logical cache. At 64 GB of usable operating-system memory per node, the raw calculation needs `ceil(100 / 64) = 2` nodes. Replication and headroom raise that count.

Three continents and a 100 ms intercontinental round trip make synchronous global writes visible in the latency budget. A chat service may accept local writes and reconcile across regions. A ledger may pay the delay or restrict the write region to preserve its invariant.

These calculations feed one another. Traffic fixes capacity. Consistency restricts cache and replica choices. Durability fixes acknowledgment. Availability adds copies and recovery paths. Cost limits how much headroom and geographic spread the service can buy.

A useful design discussion now has enough evidence to defend each choice and change it when a requirement changes.

---

### Driving the interview and defending trade-offs at senior level

When someone challenges a cache choice at 40,000 read QPS, restate the freshness and p99 targets before changing the design.

Lead the session by proposing a sequence, stating assumptions, and tracking time. Start with scope and operating targets. Then size the workload, draw the high-level path, and reserve time for its hardest mechanism and failure modes.

Tie each choice to a requirement. Given a p99 below 150 ms, 40,000 read QPS, and feeds that may lag by seconds, choose a cache and read replicas. The gain is lower read latency and database load. The price is bounded staleness and invalidation work. A strong read-your-writes requirement would route the author’s reads to the primary or a current replica.

Describe the best alternative before rejecting it. A globally synchronous write path can simplify ordering. A 100 ms intercontinental round trip may break the latency target, so use it only when the consistency invariant is worth that delay.

Numbers make the argument testable. A fan-out of 100 independent calls hits a 1% slow tail about 63.4% of the time. Three required 99.9% components compose to about 99.7%. A 95% cache hit rate reduces origin reads twentyfold.

Volunteer failures while the relevant component is on the board. For a primary database, state detection, promotion, fencing, RPO, and RTO. For a cache, state origin capacity, request coalescing, and jittered expiry. For a zone, state placement and available failover capacity.

#### How to respond when a constraint changes

First restate the requirement that supported the choice. Then identify whether the challenge changes that requirement or exposes a missing failure. Keep the choice when its evidence still holds. Change it when the new condition crosses the stated boundary.

Suppose someone asks whether the service should shard into 16 partitions immediately. If one PostgreSQL primary meets measured write capacity and recovery targets, sharding adds routing, rebalancing, and transaction limits without solving a present constraint. Partition when throughput, storage, maintenance, or fault-isolation measurements exceed the single-primary plan.

Explain asynchronous communication with the same structure. The separation lets the producer survive a slow consumer and absorb bursts. Delayed downstream visibility and idempotency are its price. Use a synchronous call when the user cannot continue without the answer.

Avoid component names without workload reasons. Avoid averages when the target uses a percentile. Treat replicas as correlated until placement and control paths show independence. Stop adding components after the design meets the stated targets with credible headroom.

A defensible answer states the requirement, gives the supporting number, names the price, and identifies the condition that changes the choice.

---

## References

- Alex Xu, *System Design Interview*, volumes 1 and 2, and ByteByteGo articles, for estimation, interview structure, and availability arithmetic.
- Educative, “Grokking the Modern System Design Interview,” for the RESHADED interview framework.
- Martin Kleppmann, *Designing Data-Intensive Applications*, for consistency, replication, partitioning, storage engines, and CAP.
- The System Design Primer, for latency orders of magnitude, powers of two, and availability composition.
- Jeff Dean, “Designs, Lessons and Advice from Building Large Distributed Systems,” LADIS 2009, for the original “Numbers Everyone Should Know” table.
- Jonas Bonér, “Latency Numbers Every Programmer Should Know,” circa 2012, for the later teaching table and SSD additions; the gist credits Peter Norvig as the original source.
- Jeffrey Dean and Luiz André Barroso, “The Tail at Scale,” *Communications of the ACM*, February 2013.
- Google, *Site Reliability Engineering* and *The Site Reliability Workbook*, for SLIs, SLOs, error budgets, burn rates, and rolling-window guidance.
- Gil Tene, coordinated-omission talks and HdrHistogram documentation, for latency measurement and correction.
- Hello Interview, Delivery Framework and system-design materials, for the requirements-to-deep-dive sequence.
- AWS service terms and Amazon S3 documentation, for current availability commitments and stated object durability.
- AWS Well-Architected, “Reducing the Scope of Impact with Cell-Based Architecture,” published September 20, 2023, for cell isolation.
- AWS Builders’ Library materials on shuffle sharding and static stability, for related blast-radius controls.
- Microsoft Azure Architecture Center, for event-driven architecture, CQRS, and event-sourcing guidance.
- Debezium documentation, “Outbox Event Router,” and Confluent CDC materials, for transactional outbox and change streams.
- Apache Kafka design documentation, for ISR leadership and unclean leader election.
- RFC 7519 and RFC 7009, for JWT expiry and revocation boundaries.
- RocksDB architecture documentation, for memtables, sorted files, and compaction.
- Google Spanner papers and write-path documentation, for TrueTime and commit wait.
- AWS, Slack, DoorDash, and Roblox engineering publications on cell-based or cellular architectures, for fault-isolation examples.
- Linux `fsync(2)` and PostgreSQL WAL documentation, for durable flush behavior.
