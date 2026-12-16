# Scalability and Load Balancing

Scalability is the ability to handle a larger workload by adding resources while keeping latency and cost per request within acceptable limits. Load balancing makes horizontal scaling useful by spreading traffic across a fleet and routing around failed nodes.

You will learn about sublinear gains, scaling choices, traffic steering, overload control, failure isolation, global routing, cells, and data-tier limits. It prepares you for caching by showing why one hot key can defeat an otherwise balanced fleet.

These mechanisms can appear together in one request path. A CDN cache hit can end the request at the edge. A miss can continue to the origin.

```mermaid
flowchart TD
    Clients["clients"]
    DNS["DNS or GSLB: choose a region"]
    CDN["Anycast edge and CDN: cache, terminate TLS, scrub DDoS traffic"]
    L4["L4 load balancer: place connections"]
    L7["L7 proxy: route requests, retry, and enforce policy"]
    App["stateless application fleet"]
    Cache["cache: absorb repeated reads"]
    Queue["queue: smooth write spikes"]
    Data["data tier: primary, replicas, or shards"]
    Clients --> DNS --> CDN --> L4 --> L7 --> App
    App --> Cache -->|"Cache miss"| Data
    App -->|"Delay-tolerant write"| Queue --> Data
    App -->|"Synchronous write"| Data
```

---

## Why scaling is sublinear, Amdahl and the Universal Scalability Law

The 200-million-DAU service from topic 1 needs 62 serving servers and one spare for 80,000 peak reads per second under its linear estimate. That estimate assumes each new server adds the same useful capacity. A shared write path, lock, counter, or coordinator breaks that assumption. The **serial fraction** is the share of work that only one worker can perform at a time.

*If I double the number of servers, can I double my system's capacity?*

Intuitively, you might think yes. If one server handles 2,000 queries per second (QPS), then:
- 2 servers → 4,000 QPS
- 10 servers → 20,000 QPS
- 100 servers → 200,000 QPS

This is called **linear scaling**.

Unfortunately, real-world distributed systems rarely scale perfectly linearly. Adding more servers introduces shared-resource contention, communication overhead, synchronization, and coordination.

Shared bottlenecks explain why real fleets often fall short of that ideal.

### First, understand linear vs. sublinear scaling

Imagine you're running an image-processing service. Each server receives an image, processes it, and returns the result.

Initially, you have one server:

```mermaid
flowchart TD
    subgraph OneServer ["One server"]
        direction TB
        S1["🖥️<br/><b>Server 1</b><br/><span style='color:#3b82f6; font-weight:bold'>2,000 QPS</span>"]
    end
```

Now you add three more servers. If requests are independent and there are no shared bottlenecks:

```mermaid
flowchart TD
    subgraph FourServers ["Four servers"]
        direction TB
        subgraph Grid [" "]
            direction LR
            subgraph Col1 [" "]
                direction TB
                FS1["🖥️<br/><b>Server 1</b><br/><span style='color:#3b82f6; font-weight:bold'>2,000 QPS</span>"]
                FS3["🖥️<br/><b>Server 3</b><br/><span style='color:#3b82f6; font-weight:bold'>2,000 QPS</span>"]
            end
            subgraph Col2 [" "]
                direction TB
                FS2["🖥️<br/><b>Server 2</b><br/><span style='color:#3b82f6; font-weight:bold'>2,000 QPS</span>"]
                FS4["🖥️<br/><b>Server 4</b><br/><span style='color:#3b82f6; font-weight:bold'>2,000 QPS</span>"]
            end
        end
        Total["<span style='color:#22c55e; font-size:18px; font-weight:bold'>8,000 QPS</span><br/><span style='color:#a1a1aa; font-size:12px'>Ideal linear capacity</span>"]
        Grid ~~~ Total
    end

    %% Styling to match the dark theme aesthetic
    classDef container fill:#09090b,stroke:#27272a,stroke-width:1px,color:#f4f4f5,rx:8px,ry:8px;
    classDef serverCard fill:#09111e,stroke:#172554,stroke-width:1px,color:#f4f4f5,rx:6px,ry:6px;
    classDef invisible fill:transparent,stroke:none;
    classDef totalBox fill:transparent,stroke:#27272a,stroke-width:1px,rx:6px,ry:6px;

    class OneServer,FourServers container;
    class S1,FS1,FS2,FS3,FS4 serverCard;
    class Grid,Col1,Col2 invisible;
    class Total totalBox;
```

But imagine all four servers need to update the same shared database counter before completing their work.

Now the database counter becomes a bottleneck.

Even though four servers are processing requests, they must wait for one another when accessing that shared resource.

This is where scaling becomes sublinear.
- Linear scaling: 4 servers give you 4× capacity.
- Sublinear scaling: 4 servers give you less than 4× capacity.
- Negative scaling: Adding servers actually reduces total capacity.

### Amdahl's Law – The cost of serial work

**What problem does it solve?**

Amdahl's Law answers this question:

If some portion of my workload cannot execute in parallel, how much faster can my system become by adding more workers?

The key concept is the serial fraction.

**What is a serial fraction?**

Consider a request-processing workflow that has two parts:
1. Parallel work: Can be distributed across multiple servers.
2. Serial work: Must happen sequentially, or only one worker can perform it at a time.
Consider a fixed batch of work. On one worker, 95% of the time goes to processing images that can run independently. The remaining 5% goes to updates that must run one at a time under a shared lock.

With 10 workers, the 95% parallel portion can be distributed across all 10. However, the 5% serial portion cannot benefit from adding more servers. Even if you add 1,000 servers, that serial portion remains a bottleneck.

That's the central idea behind Amdahl's Law.

Amdahl's Law turns the serial fraction into an upper bound. If `s` is the serial fraction and `N` is the number of workers, the best possible speedup is:

```text
speedup(N) = 1 / (s + (1 - s) / N)
as N approaches infinity, speedup approaches 1 / s
```

Let's derive the intuition.

Imagine the original workload takes 100 seconds:
- 5 seconds are serial.
- 95 seconds are parallel.
With 10 workers:
- Serial work = 5 seconds.
- Parallel work = 95 / 10 = 9.5 seconds.
- Total = 14.5 seconds.
Therefore:
```text
speedup = 100 / 14.5 = 6.90x
```

Notice something interesting: We added 10 workers, but got only 6.9× improvement.

Why? Because those 5 seconds of serial work never got faster.

Calculate the speedup at different worker counts. Suppose 5% of the work must run serially, so `s = 0.05`.

| Workers  | Speedup | Ideal speedup |
| -------- | ------- | ------------- |
| 1        | 1.0×    | 1×            |
| 10       | 6.9×    | 10×           |
| 100      | 16.8×   | 100×          |
| 1,000    | 19.6×   | 1,000×        |
| Infinite | 20×     | Infinite      |

The important observation is that the improvement gradually approaches a ceiling. This is the most important takeaway from Amdahl's Law:

Even if you have unlimited servers, you cannot achieve more than 20× speedup when 5% of the workload remains serial.

### A practical distributed-systems example

Imagine you're building an e-commerce application. Every incoming order goes through these operations:
1. Validate the order.
2. Calculate the price.
3. Check inventory.
4. Reserve inventory using a shared inventory coordinator.
5. Generate the order confirmation.

Suppose the inventory reservation requires a shared lock, and this accounts for 5% of the total processing time. Adding more application servers can parallelize validation, price calculation, and other independent operations. But if every request must wait for the same inventory lock, eventually that shared operation limits throughput.

So, for this situation where shared operation is limiting our throughput, we can think of suggesting some possible improvements:
- Partition inventory by product ID.
- Use independent locks for independent products.
- Reduce the time spent holding locks.
- Avoid unnecessary shared counters.
- Distribute coordination across multiple partitions.
Notice that we're not simply adding hardware anymore. We're redesigning the architecture to reduce serial work.

That's an important distinction in system design interviews.

### How Amdahl's Law affects server capacity

Imagine you're running an API service.
- One server can process 2,000 requests per second.
- You want to handle 80,000 requests per second.
- You plan to add more servers to distribute the traffic.

If every request could be processed independently, the calculation would be straightforward:
```text
80000/2000 = 40 servers
```

But real systems often have shared work that cannot be parallelized. For example, imagine every request must update a single shared counter:

```text
Request 1 ──┐
Request 2 ──┤
Request 3 ──┼──> Shared counter
Request 4 ──┤
Request 5 ──┘
```
Even if five servers process requests independently, they may have to take turns when updating that counter. That shared operation becomes a serial part of the workload. 
Exchanging cache invalidations, gossip updates, or cross-shard messages adds coordination overhead. The serial fraction covers work that must run one worker at a time.

Now, suppose one server can handle 2,000 QPS at its full capacity.

With a 65% target utilization, we should plan for:
```text
2000 X 0.65 = 1300 QPS
```

At 80,000 QPS, round `80,000 / 1,300 = 61.54` up to 62 serving servers under the linear estimate. A 63rd server covers one server failure.

Now model a 5% serial fraction. If that fraction represents a shared bottleneck across the fleet, the same speedup formula gives an illustrative capacity multiplier.

```text
server_equivalents(N) = 1 / (0.05 + 0.95 / N)
```

| Physical servers | Effective server-equivalents |
| ---------------- | ---------------------------- |
| 40               | 13.6                         |
| 63               | 15.4                         |
| 400              | 19.1                         |
| Infinite         | 20                           |

For example, 400 servers might theoretically provide:

```text
400 X 2000 X 0.65 = 520000 QPS
```

under linear scaling.

With the 5% serial fraction, 400 servers yield about 19.09 server-equivalents. At the same illustrative planning rate of 1,300 QPS per equivalent, that is about 24,800 QPS. Measure throughput under representative load before using this model to size a fleet.

**Server-equivalents** measure the effective processing capacity of a fleet, expressed as the number of ideal, independently working servers it would take to deliver the same capacity.

For example, suppose:
- You have 63 physical servers.
- Amdahl's Law assumes 5% of the workload is serial.
- The resulting speedup is approximately 15.4×.
That means: *63 physical servers provide approximately the same effective capacity as 15.4 ideal servers under this model.*

### Why adding servers can make things worse

So far, we've seen that Amdahl's Law puts a ceiling on speedup because some work cannot be parallelized.

But distributed systems have another problem. Adding servers can increase the amount of coordination  or round-trips required between servers.

Suppose four application servers handle requests. Each has its own CPU and memory. All four still compete for the same database capacity or a shared lock.

Now imagine increasing the fleet to 100 servers.

The application has more processing power, but the shared dependency might not have become any faster.

In fact, the situation could become worse:
- More servers compete for the same database connections.
- More workers try to acquire the same lock.
- More nodes exchange cache invalidation messages.
- More nodes participate in membership updates or gossip.
- More cross-shard communication may be required.

The extra servers are not necessarily doing useful application work. Some of their resources are now spent waiting or coordinating.

Our service experiences two kinds of overhead costs:

1. Contention (α)

**Contention** is the delay workers face when they compete for the same limited resource.

Example:

Imagine 100 application servers accessing one database connection pool or one heavily contended lock. They all need the resource, but only a limited number can use it simultaneously. So, the remaining servers wait. As the number of workers increases, contention can increase.

2. Coherency cost (β)

**Coherency cost** is the work of keeping distributed workers' views of shared information aligned. With `N` nodes, there are `N(N - 1)` possible ordered pairs. That count grows in proportion to `N²`. The model captures the cost of pairwise coordination when it occurs.

Imagine 10 servers maintaining copies of the same data. When Server 1 updates that data, other servers might need to be notified or have their caches invalidated. This requires communication.
Now increase the number of servers to 100. More coordination relationships may exist, increasing communication and synchronization overhead.

The **Universal Scalability Law (USL)** models contention and coordination. When the coordination coefficient is zero, the formula has the same shape as Amdahl's Law, with `α` in place of the serial fraction.

```text
capacity(N) = N / (1 + α(N - 1) + βN(N - 1))

α = contention from sharing a serial resource
β = coherency cost from pairwise coordination
```

Try to understand each part of the above formula.

| Component          | Meaning                 |
| ------------------ | ----------------------- |
| N                  | Number of servers/nodes |
| 1                  | Baseline work           |
| α(N-1)             | Contention overhead     |
| βN(N-1)            | Coherency overhead      |


The numerator represents the additional processing capacity we get by adding servers. The denominator represents the overhead introduced as we add more servers. Think of it this way:

```text
Normalized capacity = Worker count / (Baseline + contention cost + coordination cost)
```

So, bigger the overhead, the less useful capacity we get from additional hardware.

With enough coordination cost, the USL curve can rise, peak, and decline. The continuous model gives the peak at this worker count.

```text
N* = sqrt((1 - α) / β)
```

The formula assumes `0 ≤ α < 1` and `β > 0`. On a real fleet, compare the whole node counts around the peak. If the calculated peak is below one, the maximum for a fleet of one or more nodes is at one node. The coefficients come from fitted load-test results. They summarize the measured workload and its shared dependencies. Each service and workload produces its own coefficients.

Consider a labeled illustration with `α = 0.005` and `β = 0.000001`. At 63 nodes, `capacity(63) = 47.95`, so the fleet delivers about 48 server-equivalents. The running example needs `80,000 / (2,000 × 0.65) = 61.5` server-equivalents at 65% target use. Under these fitted values, it takes about 90 servers to reach that capacity.

A second illustration uses `α = 0.01` and `β = 0.00001`. The curve peaks near 315 nodes, where capacity is about 61.4 server-equivalents. This fitted system never reaches the 61.5 needed by the running example. Added nodes increase coordination faster than useful work near the peak.

> [!KEY-TAKEAWAY]
> A 5% serial fraction caps ideal speedup at 20×. Measured contention and pairwise coordination can set a lower peak. Scaling works longer when you remove shared work and coordination before adding hardware.

### Amdahl's Law vs. Universal Scalability Law

Now that we've covered both, let's understand why we need two different laws.

| Aspect           | Amdahl's Law                         | Universal Scalability Law                   |
| ---------------- | ------------------------------------ | ------------------------------------------- |
| Main concern     | Serial work                          | Contention and coordination                 |
| Bottleneck       | Work that cannot execute in parallel | Shared resources and communication overhead |
| Scaling behavior | Rises and flattens                   | Rises, flattens, potentially declines       |
| Maximum capacity | \\(1/s\\)                            | Depends on α and β                          |
| Parameters       | Serial fraction                      | Contention and coherency coefficients       |

Here's an easy way to remember:

- **Amdahl:** Some work cannot be parallelized.
- **USL:** Even parallel workers introduce overhead when they interact.

Amdahl's Law captures the limitation of parallelizing work. USL extends the model to capture scalability losses associated with contention and coordination.


These limits explain why the next choice, a larger machine or more machines, depends on where shared work lives.

---

## Horizontal versus vertical scaling

This is one of the most important decisions in system design because it determines how your system grows when traffic, data, and workload increase. Vertical scaling makes that machine larger. Horizontal scaling adds machines and divides work among them, as introduced in [fundamentals and framework](/study/system-design/fundamentals-and-framework).

The simplest way to understand the difference:
- Vertical scaling (scale up): Make an existing machine more powerful.
- Horizontal scaling (scale out): Add more machines and distribute the workload among them.

Let's use one application throughout the explanation and gradually build the concepts.

### Vertical scaling: make one machine more powerful

Imagine you have an application backed by a PostgreSQL database.

Initially, your database runs on a machine with:
- 4 CPU cores
- 16 GB RAM
- Standard SSD storage

Your application receives more traffic. Database queries take longer, CPU utilization increases, and memory becomes insufficient. 

One solution is to upgrade the existing database machine.

We haven't introduced another database node. We've simply given the existing database more resources.

Vertical scaling can involve:
- More vCPUs: execute more work concurrently.
- More RAM: keep more frequently accessed data and indexes in memory.
- Faster NVMe storage: improve disk I/O performance.
- Better network capacity: handle more database traffic.

Let's look into another example of upgrading an EC2 instance from:
```text
m5.large → m5.24xlarge
```

The exact instance families and specifications can change over time, but the underlying idea remains the same: replace a smaller machine with a larger one.

**Why is vertical scaling attractive?**

The biggest advantage is simplicity. Suppose your application executes this SQL transaction:

```sql
BEGIN;

UPDATE accounts
SET balance = balance - 100
WHERE account_id = 101;

UPDATE accounts
SET balance = balance + 100
WHERE account_id = 202;

COMMIT;
```

This transfers money between two accounts. Both rows are updated as part of one database transaction. PostgreSQL can manage the transaction, locking, and commit on one database instance.

If you simply upgrade that database machine, the application usually doesn't need to know that anything changed. The database still owns the transaction.

This is why *vertical scaling is particularly attractive for transaction-heavy databases*.

**What are its limitations?**

Vertical scaling has three major limitations:
1. **Hardware ceiling**: You cannot keep upgrading forever. Eventually, you reach the largest practical machine available.
2. **Increasing cost**: Very large database instances can become disproportionately expensive.
3. **Scaling events**: Resizing may require a restart, failover, or maintenance event, potentially causing downtime.

And there's another important issue: if that one database machine fails, your database service can become unavailable. This is called a **Single Point of Failure (SPOF)**.


### Horizontal scaling: add more machines

Now imagine your application becomes significantly more popular.

Instead of upgrading one machine repeatedly, you add more machines and distribute incoming work among them. That's horizontal scaling. Instead of one application server handling all requests, three replicas can share the work.


**What exactly is a replica?**
A replica here means another running copy of the application. Each replica runs the same application code and can independently handle incoming requests.

For example:
- App Server 1 handles Request A.
- App Server 2 handles Request B.
- App Server 3 handles Request C.

If one server becomes unhealthy, the load balancer can stop sending requests to it and route new requests to the remaining healthy servers. This is one of the major benefits of horizontal scaling.

**How do we add and remove replicas?**
Three common approaches:
| Technology              | How it helps                                                |
| ----------------------- | ----------------------------------------------------------- |
| Kubernetes Deployments  | Maintain a desired number of application pods               |
| EC2 Auto Scaling Groups | Add or remove EC2 instances based on scaling policies       |
| AWS Lambda concurrency  | Run more function executions as concurrent demand increases |

For example, suppose your application normally needs three replicas.

During a traffic spike, demand increases, so your platform scales from three to ten replicas. When traffic decreases, it can scale back down.

This is called **elastic (horizontal) scaling**.

### The most important requirement: application replicas should be stateless

**Any client state needed by future requests must be accessible to whichever replica handles them.**

Let's understand why.

Imagine you log in to an application. Your first request reaches App Server 1.

App Server 1 creates a session:

```text
User: David
Session ID: abc123
Logged in: Yes
```

Now suppose the next request reaches App Server 2.

How does App Server 2 know that you're already logged in?

If the session exists only in App Server 1's memory, App Server 2 doesn't know anything about it. This is a problem because a load balancer can send requests to different replicas.

Solution: move shared state outside application replicas. Instead of storing the session only in local memory, store it in a shared external system such as Redis or a database.

Now:
1. Request 1 reaches App Server 1.
2. App Server 1 retrieves or creates the user's session in Redis.
3. Request 2 reaches App Server 2.
4. App Server 2 retrieves the same session from Redis.

Both servers can serve the user correctly. This is what we mean by a *stateless application tier*. We'll learn more about it in this chapter.

The application server doesn't depend on its own local memory to remember information required by future requests.
Does stateless mean the application stores absolutely no state?

No. That's an important distinction.

A server can still have:
- Local caches.
- Temporary variables.
- Request-processing state.
- Connection pools.
- In-memory objects.

The important requirement is that **essential state needed by subsequent requests must not exist exclusively inside one replica**.

| State                    | Suitable location             |
| ------------------------ | ----------------------------- |
| User session             | Redis or database             |
| User profile             | Database                      |
| Shopping cart            | Database or distributed cache |
| Uploaded file            | Object storage such as S3     |
| Temporary calculation    | Application memory            |
| Database connection pool | Local application memory      |

This makes replicas replaceable. A new replica can start up and serve requests without needing to recover another server's private memory.

One more nuance: the state must be accessible and recoverable, not merely moved elsewhere. Redis, databases, and object storage also need appropriate availability, durability, and recovery strategies.

### Why databases often scale vertically before horizontally

*"If horizontal scaling is so useful, why don't we simply run ten PostgreSQL databases instead of one?"*

The answer is that distributing a database is significantly more complicated than distributing stateless application servers.

Consider our earlier money-transfer transaction:

```sql
BEGIN;

UPDATE accounts
SET balance = balance - 100
WHERE account_id = 101;

UPDATE accounts
SET balance = balance + 100
WHERE account_id = 202;

COMMIT;
```

Both accounts are managed by one PostgreSQL database.

It can execute the transaction and maintain ACID properties:
- Atomicity
- Consistency
- Isolation
- Durability


Now imagine horizontally partitioning the database:

In this case, the money transfer needs to update two different database nodes.

What happens if:
- Database A successfully commits its update.
- Database B fails before committing its update?

The transfer may leave the accounts in an inconsistent state unless the system has a mechanism to coordinate the operation and recover safely. Distributed transactions, such as two-phase commit, can help with certain cross-node transactions, but they introduce additional coordination, latency, and failure-handling complexity.

### Why vertical scaling is often preferred for databases

| Reason               | Explanation                                                        |
| -------------------- | ------------------------------------------------------------------ |
| Simpler transactions | Cross-row transactions remain within one database instance.        |
| Simpler consistency  | One primary provides a straightforward source of truth for writes. |
| Less coordination    | No need to coordinate every transaction across multiple shards.    |
| Easier operations    | Backups, schema changes, monitoring, and recovery can be simpler.  |

Eventually, though, even a powerful database machine has limits.

A team might then introduce:
- Read replicas to distribute read traffic.
- Sharding to distribute data and writes.
- Partitioning to organize large datasets.
- Distributed databases designed for horizontal scaling.

**Important distinction**: Read replicas and sharding solve different problems. Read replicas can help with read capacity, while sharding distributes the dataset and can distribute write load. Neither automatically makes every transaction globally simple.

### Comparing vertical and horizontal scaling

Let's now revisit the book's comparison table, but understand the reasoning behind each dimension.

| Dimension              | Vertical scaling                         | Horizontal scaling                           |
| ---------------------- | ---------------------------------------- | -------------------------------------------- |
| Capacity ceiling       | Limited by the largest practical machine | Can grow by adding nodes                     |
| Application complexity | Usually simpler                          | Requires distribution and state management   |
| Fault tolerance        | One machine can be a SPOF                | Other healthy nodes can continue serving     |
| Consistency            | Simpler with one database primary        | Replication and coordination add complexity  |
| Cost                   | Large machines can be expensive          | Capacity can be added in smaller increments  |
| Scaling event          | May require restart or failover          | Can often use rolling changes                |
| Request path           | No additional distribution hop           | Load balancing and network hops add overhead |

A few dimensions are worth understanding in-depth.

**A. Fault tolerance**

Suppose you have one application server. If it crashes, the application becomes unavailable. Now suppose you have five replicas behind a load balancer. If one crashes, the other four can continue handling requests. This is called **graceful degradation**: the system loses some capacity but does not necessarily become completely unavailable.

However, horizontal scaling alone doesn't guarantee fault tolerance. If all five replicas depend on one database that crashes, the application may still become unavailable.

Also, replicas placed in the same availability zone can all be affected by one zone-level failure. Placement across failure domains matters.

**B. Consistency and replication**

Suppose you have three database nodes:

```text
       Primary
       /     \
      /       \
Replica 1  Replica 2
```

When the primary receives a write, the replicas need to receive the change. Depending on the replication mechanism, the update might not be visible on every replica immediately.

This creates **replication lag**.

For example:
1. A user updates their profile.
2. The primary commits the new name.
3. The next read reaches a replica.
4. The replica hasn't received the update yet.
5. The user sees the old name.

This is one of the additional consistency challenges that come with distributed database architectures.

**C. Request-path overhead**

With one application server, the request may follow a relatively direct path. With a horizontal fleet, requests may pass through a load balancer and possibly additional routing or coordination layers.

That introduces **network overhead**.

However, the extra hop is often a worthwhile tradeoff because it provides distribution, elasticity, and fault isolation.

### When to Choose Vertical Scaling

* **Early-stage products and MVPs:** Upgrading an instance takes minutes and avoids the operational tax of distributed systems before traffic justifies it.
* **Write-heavy relational databases:** Keeping a primary database (e.g., PostgreSQL, MySQL) on a larger single node preserves fast joins and strict ACID transactions without the complexity of sharding or distributed consensus.
* **Legacy or stateful monoliths:** Applications that rely on local in-memory sessions, local file locks, or shared memory cannot be duplicated across servers without refactoring.
* **Low-latency inter-process communication:** Keeping everything on one machine replaces network hops with local memory access.

---

### When to Choose Horizontal Scaling

* **Stateless web servers and microservices:** APIs, workers, and queue consumers that store state externally (in a database or cache) scale out cleanly behind a load balancer.
* **High availability and zero-downtime deployments:** Running multiple instances across availability zones can keep the service available during a hardware failure or rolling deployment when the remaining replicas and shared dependencies can carry the load.
* **Spiky or unpredictable traffic:** Auto-scaling groups can add nodes during peak load and terminate them afterward, avoiding overpaying for idle peak capacity.
* **Massive datasets and throughput:** When storage or writes exceed one machine's limit, partitioning data across nodes can distribute that load. Read replicas and caches can address a read-only bottleneck.

### **A quick mental comparison**

| Question                                        | Think about                            |
| ----------------------------------------------- | -------------------------------------- |
| Need more CPU or RAM on one machine?            | Vertical scaling                       |
| Need to handle more independent requests?       | Horizontal scaling                     |
| Want to survive an application-server failure?  | Multiple replicas                      |
| Need to preserve sessions across replicas?      | Externalized state                     |
| One database primary cannot sustain write load? | Database scaling, potentially sharding |
| Requests may be retried?                        | Idempotency                            |
| New replicas overload the database?             | Cache warming and load protection      |

**My biggest takeaway from this section:** Horizontal scaling is not simply running more copies of your application. It requires designing the application so that any healthy replica can handle any eligible request, while shared dependencies remain available and protected.

This connects directly to our previous topic: even after you add more servers, contention and coordination can limit the useful capacity you actually gain.

The natural next topic to study after this is **stateless architecture, stateful architecture, and session management**—because understanding where application state lives is the foundation of effective horizontal scaling.

Choose **vertical scaling** (scaling up) when you need fast, simple capacity gains for stateful or tightly coupled workloads without changing application code. Choose **horizontal scaling** (scaling out) when you need high availability, elastic traffic handling, or capacity beyond a single machine's hardware ceiling.

---

## Stateless design and scaling the app tier

This topic builds directly on horizontal scaling. In the previous section, we learned that we can run multiple copies of an application behind a load balancer.

But there's one important question:

If a user's request reaches App Node A, and their next request reaches App Node B, how does Node B know what happened during the previous request? 

That's the problem stateless design solves. Let's break it down.

**Why do we need stateless application nodes?**

Imagine an application running on two servers:

```mermaid
flowchart TD
U["User"] -->|"1. Login request"| A["App Node A"]
A -->|"Stores session in local memory"| S[("App A's Memory")]
U -->|"2. Next request"| B["App Node B"]
B -->|"Looks for session"| M["Session not found"]
M --> E["Authentication may fail"]
```

This creates a problem when we scale horizontally.

Suppose we have 10 application nodes. If a user must always return to the same node to preserve their session, we've created a dependency on a particular server.

**What happens if that server crashes?**

Problem: The user's session disappears with it.

Solution: Don't make an application node the only place where important client state exists.

### Move state outside the application process

Store uploads, jobs, and sessions in systems that other nodes can reach. 

```mermaid
flowchart TD
U["Client"] --> LB["Load Balancer"]

    LB --> A["App Node A"]
    LB --> B["App Node B"]
    LB --> C["App Node C"]
    
    A --> R[("Redis / DynamoDB<br/>Shared sessions")]
    B --> R
    C --> R
    
    A --> S3[("S3<br/>Files and uploads")]
    B --> S3
    C --> S3
    
    A --> Q[("SQS / Kafka<br/>Background jobs")]
    B --> Q
    C --> Q
    
    A --> DB[("Database<br/>Application data")]
    B --> DB
    C --> DB
```

Let's understand what belongs in each external service.

**A. Files and uploads → Object storage**

Imagine a user uploads a profile picture.

A problematic implementation:
1. User uploads a picture to App A.
2. App A saves it to its local disk.
3. The next request reaches App B.
4. App B cannot find the picture because it exists only on App A's disk.

Instead, a better solution would be to store the picture in object storage such as AWS S3. Now any application node can retrieve it.

```mermaid
flowchart TD
    U["User uploads profile.jpg"] --> A["App Node A"]
    A -->|"Stores file"| S3[("Amazon S3")]
    S3 -->|"File can be retrieved"| B["App Node B"]
    B --> R["Serves the file when needed"]
```

The key idea is that the file is no longer tied to the lifetime of App A.

**B. In-flight jobs → Message queues**

Consider an e-commerce application.

A user places an order. The system needs to:
- Generate an invoice.
- Send an email.
- Update analytics.
- Trigger a shipment workflow.

We don't necessarily want the HTTP request to wait for all these operations. Instead, App A can publish jobs to a message broker such as SQS or Kafka. Another worker can process them.

**Why does this help statelessness?**

Imagine Worker A receives a job and crashes halfway through processing it. If the job was only stored in Worker A's memory, it could be lost.

With a durable message queue, the job can be made available for another worker to process, subject to the queue's delivery and acknowledgement semantics.

```mermaid
flowchart TD
    A["App Node A"] -->|"Publishes job"| Q[("SQS / Kafka<br/>Durable message")]
    Q --> WA["Worker A"]
    Q -.->|"Job becomes available again<br/>after failed processing"| WB["Worker B"]

    WA --> F["Worker A crashes"]
    WB --> P["Worker B processes job"]
```

> [!TIP]
> A durable queue doesn't automatically guarantee that a job executes exactly once. Depending on the broker and failure scenario, a message can be delivered more than once. Workers should generally be designed to handle duplicate processing safely.

**C. Shared sessions → Redis, Memcached, or DynamoDB**
Sometimes the server needs to maintain session information.

For example:
- User ID
- Login session ID
- Session expiration
- Temporary workflow state

Instead of storing this information inside App A's memory, store it in a shared external system. When the next request reaches App B, it retrieves the same session.

```mermaid
sequenceDiagram
    participant U as User
    participant A as App Node A
    participant R as Redis
    participant B as App Node B

    U->>A: Login request
    A->>R: Store session abc → user 123
    A-->>U: Login successful

    U->>B: Next request with session ID abc
    B->>R: Look up session abc
    R-->>B: user 123
    B-->>U: Request succeeds
```

Now App A and App B can independently serve the same user.

A small distinction: Redis and Memcached are commonly used as fast shared session stores, but they have different persistence and recovery characteristics. Don't assume every cache configuration provides durable session storage.

### JWT: Moving authentication state into a token

So far, we've stored session information in a shared external system. But what if we could avoid looking up the session on every request?

This is where JWT comes in.

**JWT = JSON Web Token**

A JWT carries claims, which describe a user or authentication context. In this example, the issuer signs the token so the API can verify those claims came from a trusted issuer and have kept their original values.

For example, after login, the server might issue a token containing:

```json
{
  "sub": "user-123",
  "role": "customer",
  "iat": 1797264000,
  "exp": 1797267600
}
```

**How JWT authentication works**

```mermaid
sequenceDiagram
    participant U as User / Client
    participant A as Authentication Service
    participant B as App Node B

    U->>A: Login with credentials
    A->>A: Create claims and sign JWT
    A-->>U: Return signed JWT

    U->>B: API request + JWT
    B->>B: Verify signature, issuer, audience, and expiry
    B->>B: Check permissions
    B-->>U: Return authorized response
```

The important differences between a traditional shared session and JWT:

| Traditional shared session     | JWT                            |
| ------------------------------ | ------------------------------ |
| Client sends session ID        | Client sends signed token      |
| Server looks up session        | Server verifies signature      |
| Session data lives on server   | Claims are carried in token    |
| Easy to invalidate centrally   | Immediate revocation is harder |
| Requires shared session lookup | Can avoid session lookup       |

**A crucial security detail:** A normal signed JWT is not encrypted. Anyone who obtains it can generally decode and read its claims. The signature protects integrity and authenticity; it does not hide the contents. Never put passwords or sensitive secrets inside an ordinary JWT.

### The JWT problem: Revocation

JWTs are convenient, but they introduce an important problem. Imagine this scenario:

1. You log in to an application.
2. The server issues a JWT valid for 24 hours.
3. You log out after 30 minutes.
4. Someone has stolen a copy of your token.

**What happens?**

The stolen token can still be used until it expires, because the application can verify its signature and expiration without knowing that you logged out. A bearer token is a credential: whoever possesses it can present it and exercise its authority, subject to the token's permissions and validity.

#### **3 approaches to managing this problem**

**Approach 1: Short-lived access tokens**

Instead of issuing a token valid for 24 hours, issue one valid for perhaps 5–15 minutes.

```mermaid
flowchart LR
    I["Token issued"] --> V["Token is valid"]
    V --> E["Token expires"]

    style V fill:#d1fae5,stroke:#059669,color:#064e3b
    style E fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

If someone steals the token, its useful lifetime is shorter.

But it doesn't solve immediate revocation. The token remains valid until expiry unless the server checks additional state.

**Approach 2: Refresh tokens**

A refresh token is a longer-lived credential used to obtain a new access token.

Think of it this way:

- Access token: short-lived pass to access APIs.
- Refresh token: longer-lived credential to obtain another access pass.

Example:

| Credential    | Example lifetime | Purpose                   |
| ------------- | ---------------- | ------------------------- |
| Access token  | 10 minutes       | Access application APIs   |
| Refresh token | Several days     | Obtain a new access token |

The flow:

```mermaid
sequenceDiagram
    participant C as Client
    participant API as Application API
    participant AUTH as Authentication Server

    C->>API: Request with access token
    API-->>C: Access token expired

    C->>AUTH: Send refresh token
    AUTH->>AUTH: Validate refresh token
    AUTH-->>C: Issue new access token

    C->>API: Retry request with new access token
    API-->>C: Request succeeds
```
Refresh tokens are usually managed with additional server-side controls, such as rotation, expiration, and revocation.

**Approach 3: Token denylist**

Suppose a particular token is stolen or a user logs out.

The server can add that token's unique identifier to a denylist.

On every request:

1. Verify the JWT signature and expiration.
2. Check whether its token ID is on the denylist.
3. Reject the request if it is listed.

```mermaid
flowchart TD
R["Incoming request with JWT"] --> V["Verify JWT signature and expiry"]
V --> D{"Token ID in denylist?"}
D -->|"Yes"| X["Reject request"]
D -->|"No"| P["Continue authorization"]
```

This restores the ability to revoke selected tokens before their expiration.

But notice the trade-off: the application now needs a shared lookup, such as Redis, to check the denylist. That's why refresh and denylist checks restore some shared server state.

**The underlying trade-off:** JWTs reduce dependence on centralized session lookups, but stronger revocation controls reintroduce some centralized state.

### The 12-factor app principle: Processes should be stateless

The section then connects stateless application design to the 12-factor app methodology.

Its process rule says:

**Processes are stateless and share nothing.**

Let's translate that into practical engineering terms. Suppose Kubernetes is running three application pods:

- Pod A
- Pod B
- Pod C

Kubernetes may terminate Pod A and start a replacement Pod D.

**Why should this be safe?**

Because Pod A should not contain the only copy of important application state.

**Pod replacement**

```mermaid
flowchart TD
    subgraph BEFORE["Before"]
        A["Pod A<br/>Serving requests"]
    end

    subgraph AFTER["After"]
        D["Pod D<br/>Replacement"]
    end

    S[("External state<br/>Database · Redis · S3 · Queue")]

    A -.-> S
    D -.-> S

    A --> X["Pod A terminates"]
    X -->|"Kubernetes starts a replacement"| D
```

Replaceable nodes give infrastructure platforms more freedom:

- Kubernetes can reschedule a pod.
- An EC2 Auto Scaling Group can replace an unhealthy instance.
- The platform can increase or decrease the number of application instances.
- Deployments can replace old instances with new ones.

The application is no longer dependent on the lifetime of a specific machine.

**But does stateless mean no local memory at all?**

No. This is an important distinction. The application can still use local memory for temporary or disposable data.

| Local state                       | Safe? | Why?                           |
| --------------------------------- | ----- | ------------------------------ |
| Temporary variables               | Yes   | Used only during a request     |
| Local LRU cache                   | Yes   | Can be rebuilt after losing it |
| Database connection pool          | Yes   | Can be recreated               |
| User's only login session         | No    | Other nodes cannot access it   |
| Only copy of an uploaded file     | No    | Losing the node loses the file |
| Pending job stored only in memory | No    | A crash can lose the job       |

The rule is not "never store anything in memory." 

> [!KEY-TAKEAWAY] 
> The stateless rule is: *Never make local application memory the only source of important state that must survive requests or process failures.*

### The hidden cost of statelessness

Stateless design gives us elasticity and failover, but it isn't free.

Remember the architecture we drew earlier?

Every application node now depends on external services:

- Redis for sessions.
- S3 for files.
- SQS or Kafka for jobs.
- A database for application data.

This introduces network calls. For example, previously App A could retrieve a session directly from its own memory. Now it needs to make a network request to Redis.

That means additional:

- Network latency.
- Dependency failures.
- Connection management.
- Capacity requirements.
- Operational complexity.

> [!TIP]
> And here's the important architectural lesson:
> **We haven't eliminated state. We've moved state somewhere else.**

Those external systems now need their own scaling and reliability strategies.

| External dependency | Scaling and reliability concern                   |
| ------------------- | ------------------------------------------------- |
| Redis               | Memory capacity, replication, partitioning        |
| Database            | Connections, read/write capacity, replication     |
| S3                  | Availability, access patterns, request throughput |
| SQS / Kafka         | Message throughput, retention, consumer capacity  |

For example, imagine scaling from 5 application nodes to 100. All 100 nodes may now access the same Redis cluster. If Redis cannot handle the increased request volume, it becomes the new bottleneck.

This is why stateless application design doesn't automatically make the entire system infinitely scalable.

### Why local caches are still useful ?

A local cache can store a disposable copy of data that the application can read again.

Suppose every application node frequently needs a user's public profile information.

Without a local cache:

```mermaid
flowchart LR
    R["Request"] --> A["App Node A"]
    A --> DB[("Database")]
    DB --> A
    A --> U["Response"]
```

With a local LRU cache:

```mermaid
flowchart TD
    R["Request"] --> A["App Node A"]
    A --> C{"Profile in local cache?"}
    C -->|"Yes"| HIT["Return cached profile"]
    C -->|"No"| DB[("Database")]
    DB -->|"Fetch profile"| A
    A -->|"Update cache"| CACHE["Local LRU Cache"]
    A --> MISS["Return profile"]
```

An LRU cache evicts the *Least Recently Used* item when it needs space.

Imagine App A has cached 1,000 profiles. App A crashes, and the cache disappears. Is that a data-loss incident?

Not necessarily. App B can retrieve those profiles from the database and rebuild its own cache.

The cache is an optimization, not the authoritative source of truth. This gives us a useful test:

> [!TIP]
> If this application instance disappears right now, can another instance reconstruct everything it needs to continue correctly?
> - If yes, the local state is probably disposable.
> - If no, important state may be trapped inside that instance.

One caveat: local caches can still affect performance and load. If many replacement nodes start with empty caches simultaneously, they can cause a cache stampede against the database. Disposable state can still have operational consequences.

### How all of this connects with load balancing ?

Previously, we had a problem:

- User logs in through App A.
- Next request reaches App B.
- App B doesn't know the user's session.

After introducing stateless design:

- Sessions are shared or authentication is verified through a token.
- Files are stored outside the app process.
- Jobs are stored in a durable queue.
- Application data is stored externally.
- Local caches can be reconstructed.

Now any healthy node can serve the request.

**Before stateless design**

The user depends on a particular application node.

```mermaid
flowchart TD
    U["User"] --> A["App Node A"]
    A --> S["Session stored locally"]
    U -.->|"Next request routed elsewhere"| B["App Node B"]
    B --> F["Session unavailable"]
```

**After stateless design**

The load balancer has freedom to choose any healthy node.

```mermaid
flowchart TD
    U["User"] --> LB["Load Balancer"]

    LB --> A["App Node A"]
    LB --> B["App Node B"]
    LB --> C["App Node C"]

    A --> S[("Shared state")]
    B --> S
    C --> S

    A --> R["Response"]
    B --> R
    C --> R
```

> [!KEY-TAKEAWAY]
> Statelessness makes horizontal scaling practical. Load balancing takes advantage of that statelessness to distribute requests across healthy instances.

---

## Load balancer fundamentals, L4 versus L7

A service may run on ten healthy app nodes, but clients still need one stable address such as `api.example.com`. A **load balancer** sits behind that address and chooses a backend for incoming traffic. It solves three basic problems:

1. **Distribution:** avoid sending all traffic to one node.
2. **Availability:** stop choosing nodes that are unhealthy or draining.
3. **Indirection:** let backends appear, disappear, or move without changing the client-facing address.

The important interview question is not merely "Do we need a load balancer?" It is **what information must the balancer inspect before it can make the routing decision?** That answer separates Layer 4 from Layer 7.

### The decision boundary: connection or request

An **L4 load balancer** works at the transport layer. It can inspect the source and destination IP addresses, source and destination ports, and transport protocol such as TCP or UDP. It normally chooses a backend for a **connection or flow**.

An **L7 load balancer** understands an application protocol such as HTTP. It can inspect a host name, path, method, header, cookie, or other protocol field. It can therefore choose a backend for an individual **request or stream**, depending on the protocol.

```mermaid
flowchart LR
    C["Client"] --> V["api.example.com<br/>virtual endpoint"]
    V --> L4{"L4 decision<br/>IP, port, protocol"}
    L4 -->|"TCP or UDP flow"| T["One backend for the flow"]
    L4 -->|"Forward to HTTP proxy tier"| L7{"L7 decision<br/>host, path, headers"}
    L7 -->|"/checkout"| PAY["Checkout fleet"]
    L7 -->|"/images"| IMG["Image fleet"]
    L7 -->|"canary header"| CAN["Canary fleet"]
```

This distinction matters with persistent connections. If one HTTP/1.1 connection carries 100 requests, an L4 balancer usually sends all 100 to the same backend because it placed the connection once. An L7 proxy can inspect the requests and may route them separately. With HTTP/2 or gRPC, many concurrent streams share one connection; an L7 proxy can understand those streams, while a generic L4 balancer sees one transport connection.

### How an L4 balancer forwards traffic

Suppose the client opens a TLS connection to `203.0.113.10:443`. An L4 balancer can hash the connection's identifying fields, often called the **five-tuple**:

```text
(source IP, source port, destination IP, destination port, protocol)
```

For example, it might map that TCP flow to app node B. The balancer does not need to decrypt TLS or understand HTTP. It only needs to keep later packets in the same flow going to node B.

Two common forwarding paths are **network address translation (NAT)** and **direct server return (DSR)**.

- With **NAT**, the balancer rewrites packet addresses on the way in and reverses that rewrite on the way out. Requests and responses both cross the balancer. This is simpler to reason about, but response traffic also consumes balancer capacity.
- With **DSR**, the balancer handles the inbound choice, but the backend sends the response directly to the client. This removes the balancer from the response path, which helps when responses are much larger than requests. It requires more careful network configuration because the backend must accept traffic for the virtual service address and reply correctly.

```mermaid
flowchart TB
    subgraph NAT["NAT: balancer stays on both paths"]
        C1["Client"] -->|"request"| LB1["L4 balancer"]
        LB1 -->|"rewritten request"| B1["Backend B"]
        B1 -->|"response"| LB1
        LB1 -->|"reverse rewrite"| C1
    end

    subgraph DSR["DSR: backend returns directly"]
        C2["Client"] -->|"request"| LB2["L4 balancer"]
        LB2 -->|"forwarded request"| B2["Backend B"]
        B2 -->|"direct response"| C2
    end
```

An L4 fleet also needs consistent flow placement. Balancer A may record that a flow belongs to node B, but a later packet could reach balancer C, whose local connection table has no record of it. **Maglev** addresses this with local connection tracking plus a deterministic lookup table built from the same backend membership on every balancer. A known flow uses the local record. An unknown flow falls back to the shared table calculation, so another balancer reaches the same answer without synchronously sharing every flow entry. When membership changes, the table is rebuilt and some flows can move.

### How an L7 balancer routes requests

Now suppose both of these requests arrive on port 443:

```http
POST /checkout HTTP/1.1
Host: api.example.com

GET /images/logo.svg HTTP/1.1
Host: api.example.com
```

The IP address and port are identical, so L4 information cannot separate them. An L7 proxy parses HTTP and can send `/checkout` to a payment-oriented fleet and `/images` to an image service. The same visibility enables:

- host- and path-based routing;
- header- or cookie-based canary releases;
- request-level timeouts and rate limits;
- web application firewall rules;
- request and response rewriting;
- protocol-aware observability; and
- carefully controlled retries.

Those features cost work. The proxy must accept the client connection, parse the application protocol, maintain its own backend connections, and often decrypt and re-encrypt traffic. It also becomes part of the application's failure and security surface.

Retries illustrate why application awareness helps but does not remove risk. Retrying a failed `GET` is often safe. Retrying a `POST /charge` after the backend processed the payment but the response was lost can charge twice unless the API uses an idempotency key. An L7 proxy can implement retries, but the retry policy must match the operation's semantics.

### TLS decides what the balancer can see

TLS encryption hides the HTTP method, path, and headers. That creates two main designs:

1. **TLS pass-through:** an L4 balancer forwards encrypted bytes and the backend terminates TLS. The balancer cannot route by HTTP path because it cannot read the encrypted request.
2. **TLS termination at the L7 proxy:** the proxy ends the client TLS session, reads the HTTP request, and may open a new encrypted connection to the backend. This enables content routing and a web application firewall, but plaintext exists at the proxy.

```mermaid
sequenceDiagram
    participant C as Client
    participant LB as Load balancer
    participant B as Backend

    alt L4 TLS pass-through
        C->>LB: Encrypted TLS records
        LB->>B: Same encrypted TLS records
        Note over LB: Sees flow metadata, not the HTTP path
        B-->>C: Backend owns the TLS session
    else L7 TLS termination and re-encryption
        C->>LB: Client TLS session
        Note over LB: Decrypt, inspect HTTP, choose route
        LB->>B: Separate backend TLS session
        B-->>LB: HTTP response over backend TLS
        LB-->>C: HTTP response over client TLS
    end
```

Mutual TLS adds an identity detail. In **mutual TLS (mTLS)**, the client presents a certificate during the handshake. If the L7 proxy terminates that handshake, the proxy verifies the client certificate; the backend does not directly participate in the original client handshake. The proxy must propagate the verified identity over an authenticated, trusted channel, and the backend must reject spoofable identity headers from any untrusted source.

### Comparing L4 and L7

| Property | L4 load balancer | L7 load balancer |
| --- | --- | --- |
| Main routing unit | Connection or transport flow | HTTP request, protocol stream, or connection |
| Information available | IP addresses, ports, TCP or UDP | Host, path, method, headers, cookies, and protocol metadata |
| TLS options | Commonly passes encrypted traffic through; some products also terminate TLS | Usually terminates TLS when HTTP inspection is required |
| Protocol reach | Any supported TCP or UDP traffic | Protocols the proxy understands, commonly HTTP/1.1, HTTP/2, gRPC, and WebSocket |
| Typical strengths | Low processing overhead, generic protocols, end-to-end TLS pass-through | Content routing, canaries, WAF, request policy, retries, richer telemetry |
| Main trade-off | Cannot make decisions from encrypted application data | More CPU, memory, configuration, and security responsibility |

The labels describe the routing decision, not a universal implementation. An L4 product may use NAT, DSR, or a full transport proxy. An L7 product may make some decisions once per connection and others per request or stream. State the concrete behavior instead of assuming every product with the same label works identically.

### Choosing a Load Balancer

Choose **L4** when the service uses a non-HTTP protocol, requires TLS pass-through to the backend, or needs a simple high-throughput connection distributor. Choose **L7** when routing depends on application data or when the edge must enforce request-level policy.

Many large systems use both:

```mermaid
flowchart LR
    U["Clients"] --> E["Provider L4 edge<br/>DDoS absorption and flow placement"]
    E --> P1["L7 proxy A"]
    E --> P2["L7 proxy B"]
    P1 --> S1["Service fleet 1"]
    P1 --> S2["Service fleet 2"]
    P2 --> S1
    P2 --> S2
```

The L4 edge spreads connections across a scaled-out L7 proxy fleet and can route around a failed proxy. The L7 tier then performs HTTP routing, authentication integration, rate limiting, and other application policy. This is not "two load balancers doing the same job"; each layer makes a different decision from different information.

A strong interview answer therefore starts with requirements: **What protocol is this? Must TLS remain end to end? Do we route by host, path, or header? Are retries safe? Where should policy live?** Those answers determine whether L4, L7, or a layered design fits.

L7 health checks can inspect an HTTP status or response body, while an L4 check may only prove that a TCP connection opened. That visibility difference leads to the next problem: deciding which backends are healthy enough to receive traffic.

---

## Load balancing algorithms

Four healthy backends are waiting: A, B, C, and D. The load balancer receives the next request and must decide which backend should receive it. A load-balancing algorithm is the rule that makes that choice.

No rule wins for every workload. The choice depends on what makes requests different:

- If requests cost about the same, simple rotation is enough.
- If server capacities differ, the rule must account for capacity.
- If request durations differ, the rule needs a signal about current work.
- If the same key must return to the same owner, the rule needs stable affinity.

### Round robin: take turns

Suppose eight equal-cost requests reach four equal backends. **Round robin** sends each new request to the next backend in order:

```text
Request:  1  2  3  4  5  6  7  8
Backend:  A  B  C  D  A  B  C  D
```

After eight requests, every backend has received two. The balancer only needs to remember whose turn comes next. This makes round robin cheap, stable, and easy to debug.

The rule breaks when equal request counts do not mean equal work. Suppose request 1 on A runs for 30 seconds while requests 2, 3, and 4 finish in 100 milliseconds. Round robin still sends request 5 to A because it cannot see that A remains busy.

Use round robin when backends have similar capacity and requests have similar cost. Do not choose it merely because the backend counts look even; user-visible load may still be uneven.

### Weighted round robin: give larger servers more turns

Now replace D with a server that can handle about twice as much traffic as A, B, or C. Equal turns waste D's extra capacity. **Weighted round robin** assigns more turns to backends with larger configured weights.

With weights `A=1, B=1, C=1, D=2`, one five-request cycle can look like this:

```text
Request:  1  2  3  4  5
Backend:  A  B  C  D  D
```

D receives two-fifths of the requests while each smaller backend receives one-fifth. The exact order varies by implementation, but the long-run ratio follows the weights.

This rule needs little live state, but its weights describe expected capacity rather than current load. If D becomes slow because of a noisy neighbor, its configured weight still sends it extra work. Use weighted round robin for known, stable capacity differences such as a mixed 4-core and 16-core fleet.

### Least connections: look at unfinished work

Suppose active connection counts are `A=12, B=3, C=8, D=5`. **Least connections** sends the next connection to B because B has the fewest active connections.

```mermaid
flowchart LR
    N["New connection"] --> C{"Active connections"}
    C -->|"A = 12"| A["Backend A"]
    C -->|"B = 3: choose"| B["Backend B"]
    C -->|"C = 8"| D["Backend C"]
    C -->|"D = 5"| E["Backend D"]
```

This rule adapts when connection durations vary. A backend holding several long-lived connections receives less new work while the others catch up.

Connection count is still only a proxy for load. One connection may stream a large file while another sits idle. A single HTTP/2 or gRPC connection can also carry many concurrent streams. Use least connections when active connections roughly track work; use a request- or stream-aware signal when they do not.

### Least response time: use a live performance signal

Connection counts can look equal while one backend responds slowly. If A, B, C, and D report 40, 35, 220, and 45 milliseconds, the next request should avoid C. **Least-response-time routing** uses a live signal such as observed latency, outstanding requests, or both; this sample sends the request toward B.

The signal can lie by being late. Several balancers may all see B as fastest, send it a burst, and overload it before their measurements update. The next measurement then points everyone elsewhere, creating oscillation. Use this family only when the metric updates quickly enough and the implementation smooths noisy samples. Round robin is less adaptive, but its blindness also makes it stable.

### Power of two choices: sample instead of ranking the whole fleet

A fleet with 10,000 backends makes a global "least loaded" ranking expensive and quickly stale. The **power of two choices (P2C)** avoids that ranking:

1. Pick two healthy backends at random.
2. Read the load signal for those two.
3. Send the request to the less loaded one.

If the samples are A with 12 active requests and D with 5, P2C chooses D. It does not need to prove that D is the least loaded backend in the entire fleet.

```mermaid
flowchart LR
    R["New request"] --> S["Randomly sample two backends"]
    S --> A["A: 12 active"]
    S --> D["D: 5 active"]
    A --> P{"Compare the sample"}
    D --> P
    P -->|"choose lower load"| W["Send to D"]
```

Two random choices sharply improve on one random choice while keeping the comparison work constant per decision. Independent balancers also sample different pairs, so they are less likely to herd onto one globally advertised winner. A sample can miss the most overloaded backend, but the method works well when a large fleet needs cheap adaptive placement.

### Hash routing: keep related work together

Some systems care more about returning a key to the same backend than about perfect balance. A cache lookup for product `42`, for example, should keep reaching the node that already holds product `42`. **Hash routing** turns a stable input such as a cache key, tenant ID, or client IP into a backend choice.

A naive rule is:

```text
backend = hash(key) % number_of_backends
```

With four backends, a key whose hash is `14` goes to backend `14 % 4 = 2`. Add a fifth backend and the same key goes to `14 % 5 = 4`. Changing the divisor changes the answer for most keys, so a scale-out can trigger widespread cache misses or data movement.

Source-IP hashing uses the same idea for client affinity, but many users behind one carrier-grade NAT address can all land on one backend. A stable mapping is useful only when the chosen key is well distributed.

### Consistent hashing: move only a small part of the keyspace

A four-slot modulo changes nearly every mapping when the backend count changes. **Consistent hashing** instead places both keys and backend positions on a fixed ring. A key moves clockwise to the first backend it meets.

Consider a ring with 400 positions:

- A sits at 100.
- B sits at 200.
- C sits at 300.
- A key at 150 goes to B.
- A key at 250 goes to C.
- A key at 350 wraps around to A.

```mermaid
flowchart LR
    A["A at 100"] -->|"key 150 lands here"| B["B at 200"]
    B -->|"key 250 lands here"| C["C at 300"]
    C -->|"key 350 wraps"| A
```

If B disappears, only keys in B's ownership range move to C. With evenly spread nodes and keys, removing one of `N` backends moves about `1/N` of the keys rather than nearly all of them.

Three limits matter:

1. Physical backends may land unevenly on the ring. **Virtual nodes**, often called vnodes, place each backend at many ring positions so ownership is smoother and a failure spreads across several survivors.
2. One popular key still has one owner. Consistent hashing reduces remapping; it does not automatically split a hot key.
3. The mapping gives affinity, not health. An unhealthy backend must first leave the eligible set.

Use consistent hashing for distributed caches, tenant placement, or other workloads where preserving ownership during membership changes matters.

### Keeping a hash ring within capacity

Suppose four nodes each carry an average of 100 load units. A policy allows a node to reach at most 5% above average, so the cap is:

```text
(1 + 0.05) × 100 = 105 load units
```

The next placement would raise node B from 105 to 106. The algorithm skips B and tries the next eligible node on the ring. **Bounded-load consistent hashing** adds this capacity cap to consistent hashing.

The placement unit determines what this protects. If the system places whole keys, one hot key stays together and may be moved to another owner; its individual requests are not split. A per-request implementation can spill separate requests elsewhere. Always ask whether the algorithm places keys, requests, or connections before claiming it fixes a hot key.

### Maglev: make independent L4 balancers agree

Packet 1 of TCP flow X reaches balancer A, which chooses backend C. Packet 2 of the same flow reaches balancer B. Balancer B must also choose C even though the two balancers do not synchronously share every connection record.

Maglev uses a deterministic lookup table built from the same backend set on every balancer. A balancer first uses its local connection record when one exists. Otherwise, it hashes the flow into that table. Equal tables produce the same fallback answer on independent balancers.

```mermaid
sequenceDiagram
    participant C as Client flow X
    participant A as Balancer A
    participant B as Balancer B
    participant T as Identical lookup table
    C->>A: First packet
    A->>T: Hash flow X
    T-->>A: Backend C
    Note over A: Store local flow record
    C->>B: Later packet
    B->>T: No local record, hash flow X
    T-->>B: Backend C
```

When backend membership changes, each balancer rebuilds the table. The design limits how many flows move, but it cannot promise zero disruption. Maglev solves agreement and remapping for transport flows; it is not an HTTP path router.

### Choosing the algorithm

| Workload clue | Start with | Why | Watch for |
| --- | --- | --- | --- |
| Equal servers and similar request cost | Round robin | Minimal state and predictable turns | Long or expensive requests create hidden imbalance |
| Different server capacities | Weighted round robin | Static weights match known capacity | Weights become stale when live performance changes |
| Connections have very different lifetimes | Least connections | Avoids adding work to a backend holding many active connections | Connection count may not equal actual work |
| Large fleet needs cheap live adaptation | P2C | Uses two load readings without a global ranking | A random pair can miss an overloaded node |
| Same key or tenant should return to one owner | Consistent hashing | Preserves affinity and limits remapping on membership change | Skew and hot keys can still overload one owner |
| Hash affinity must also respect a load cap | Bounded-load hashing | Spills placement when an owner reaches its cap | Behavior depends on whether it places keys or requests |
| Independent L4 balancers must agree on a flow | Maglev-style table | Deterministic fallback without shared per-flow state | Membership changes still move some flows |

The algorithm only chooses among opportunities it receives. Suppose 100 gRPC clients each hold one long-lived HTTP/2 connection, with 25 connections on each of four old backends. Adding four new backends does not move those existing connections, so the new nodes can remain idle.

Three remedies create new placement opportunities:

- balance individual requests or streams at an L7-aware hop;
- set a maximum connection age so clients periodically reconnect; or
- use client-side balancing so clients learn the current backend set and open new connections across it.

Health checks decide which nodes may receive traffic. The algorithm uses that eligible set when placing new work.

---

## Health checks and failover

Backend A still accepts TCP connections, but every checkout request returns `500`. Backend B is healthy. A load balancer that keeps sending half of the traffic to A turns one failed node into a user-visible outage.

Two mechanisms prevent that outcome:

A **health check** controls the eligible routing pool.

**Failover** moves new work from an unusable target to an alternative.

They answer different questions. Health checking asks, "Can this target serve traffic?" Failover asks, "Where does traffic go after a failure?"

### Active checks: send a known probe

A new backend does not yet serve users. Thus, real traffic gives no evidence about it. The balancer sends a synthetic request such as `GET /healthz` and judges the result. This is an **active health check**.

The probe needs four controls:

| Control | Example | Purpose |
| --- | --- | --- |
| Interval | every 10 seconds | How often to test |
| Timeout | wait at most 2 seconds | When one probe counts as failed |
| Unhealthy threshold | 3 consecutive failures | When to remove the target |
| Healthy threshold | 2 consecutive successes | When to restore the target |

Suppose A fails just after a successful probe at `t=0`. The next probes start at `t=10`, `t=20`, and `t=30`. The balancer removes A after the third failed probe. An immediate failure can put removal near `t=30`. If the third probe uses the full two-second timeout, removal happens around `t=32`, assuming probes start on schedule.

```mermaid
sequenceDiagram
    participant LB as Load balancer
    participant A as Backend A
    participant B as Backend B

    LB->>A: t=10 GET /healthz
    A--xLB: timeout, failure 1 of 3
    LB->>A: t=20 GET /healthz
    A--xLB: timeout, failure 2 of 3
    LB->>A: t=30 GET /healthz
    A--xLB: timeout, failure 3 of 3
    Note over LB,A: Remove A from the eligible pool
    LB->>B: Send new traffic to B
```

Thresholds create **hysteresis**. Hysteresis requires more evidence than one noisy observation before a state change. One failed probe does not eject A. One successful probe does not immediately restore it. Thus, a brief pause or dropped packet does not make the target flap.

Aggressive settings reduce the time users spend on a failed target, but they increase false ejections. Conservative settings resist noise, but they expose users to a real failure for longer. Choose the interval and thresholds from the service's detection objective, probe reliability, and capacity headroom rather than copying one universal value.

### L4 and L7 probes answer different questions

A successful TCP connection proves that a TCP endpoint accepted the handshake. It does not prove that checkout works. An HTTP probe can ask for `/healthz`, verify a status code, and optionally inspect a response.

```text
TCP connect succeeds       -> network path and listener are available
GET /healthz returns 200   -> application endpoint can answer
POST /checkout succeeds    -> a much deeper user path works
```

Each deeper probe represents the user path more closely, but it also depends on more components. The probe's depth must match the decision it controls.

A useful distinction is:

- A **liveness check** asks whether the process is stuck and needs a restart.
- A **readiness check** asks whether the process can receive new traffic now.

A process can be alive but not ready while it starts, warms a cache, or drains before shutdown. Restarting each not-ready process can cause a restart loop during a temporary dependency problem. Load-balancer membership normally follows readiness. A process supervisor can use liveness for restart decisions.

### Passive checks: learn from real requests

Backend B can return `200` from `/healthz` while real checkout requests time out. A corrupt local cache can cause this difference. Synthetic probes and production traffic now disagree.

A proxy can observe the requests it already forwards. Repeated timeouts, connection failures, or `5xx` responses provide evidence that one backend is an outlier. This is **passive health checking**, also called outlier detection.

```mermaid
flowchart LR
    R["Real requests"] --> A["Backend A<br/>200, 200, 200"]
    R --> B["Backend B<br/>timeout, 500, timeout"]
    A --> K["Keep in pool"]
    B --> O{"Failure threshold reached?"}
    O -->|"No"| W["Keep observing"]
    O -->|"Yes"| E["Temporarily eject B"]
    E --> P["Probe or wait before retrying B"]
```

Active and passive checks cover each other's blind spots:

| Evidence | Strength | Blind spot |
| --- | --- | --- |
| Active probe | Works before a backend receives user traffic. It tests a known path regularly. | The synthetic path can differ from real requests |
| Passive observation | Measures failures users actually experience | Needs enough real traffic and reacts after some requests fail |

A **grey failure** occurs during a disagreement between health viewpoints. The component looks healthy from one viewpoint and fails from another. A corrupt local cache can produce this state. One broken network path can also produce it. Passive detection and service-level-objective alerts compare probe health with real outcomes.

### Keep the membership check local

Consider three app nodes that all depend on one database. Each app process can still serve cached catalog pages during a brief database outage. A deep membership check calls the database anyway:

```mermaid
flowchart TB
    DB[("Shared database fails")]
    DB --> H1["App A deep check fails"]
    DB --> H2["App B deep check fails"]
    DB --> H3["App C deep check fails"]
    H1 --> LB["Load balancer removes A, B, and C"]
    H2 --> LB
    H3 --> LB
    LB --> OUT["Self-inflicted total outage"]
```

The shared database failure makes each backend fail the same deep check. The balancer then removes the entire app fleet. Some nodes can still return cached or degraded responses. Thus, the probe increases the blast radius.

Keep the load-balancer membership check **shallow and local**: can this process accept and serve a minimal request? Monitor deep dependencies separately. Application logic can then return a degraded response, use cached data, or reject only the operations that require the failed dependency.

A deep end-to-end probe is still valuable for alerts and user-journey monitoring. However, this failure must not remove each usable backend from the pool.

### Fail open only as a last safety valve

Three app nodes can all report unhealthy during one database outage. The balancer then needs a policy for an empty pool. It can retain or restore targets instead of routing to nobody. This behavior is called **fail-open**.

Fail-open helps with a wrong or correlated health signal. The database example can keep the app nodes reachable for degraded service. It does not repair dead targets. If each process crashes, fail-open sends traffic to failures.

Use fail-open only as a last-resort availability policy. Good health checks are still necessary. An "all targets unhealthy" alert identifies a service failure or a health-system failure.

### Recovery needs a state machine, not a switch

A backend must not jump between healthy and unhealthy states after single observations. Its membership moves through states:

```mermaid
stateDiagram-v2
    [*] --> Healthy
    Healthy --> Suspect: one or more failures
    Suspect --> Healthy: success before threshold
    Suspect --> Unhealthy: unhealthy threshold reached
    Unhealthy --> Recovering: probe succeeds or ejection time ends
    Recovering --> Healthy: healthy threshold reached
    Recovering --> Unhealthy: probe fails again
    Healthy --> Draining: deploy or scale-in begins
    Draining --> OutOfService: in-flight work finishes
```

`Draining` is an operator decision rather than a health failure. The balancer stops assigning new work but gives in-flight requests or connections time to finish. Without draining, a rolling deployment can cut healthy requests even though no node failed.

Recovery can also need a slow start. A cold backend can pass `/healthz` before its caches and connection pools are warm. Full traffic can then overload it and cause another ejection. A gradual traffic increase gives the backend time to become fully ready.

### Failover has four separate delays

Removing one backend from one load balancer is local failover. Moving users away from an entire region is a wider control-plane operation. Both pass through the same four stages:

1. Detect: gather enough failures to trust the signal.
2. Decide: mark the target or region ineligible.
3. Propagate: distribute the new routing state.
4. Recover: let clients reconnect or resolve a new destination.

```mermaid
flowchart LR
    F["Failure begins"] --> D["Detect<br/>probes or real errors"]
    D --> C["Decide<br/>remove target"]
    C --> P["Propagate<br/>update routers or DNS"]
    P --> R["Recover<br/>new connection reaches healthy target"]
```

For one backend, propagation can be an in-memory pool update. New requests can move quickly. An existing TCP connection can stay pinned until it closes or resets.

For regional DNS failover, the authoritative DNS service can publish a new answer. However, resolvers, runtimes, and clients can continue to use cached addresses. A 60-second time-to-live does not guarantee that all users move in 60 seconds. A client can keep an old connection. It can also cache the address for longer. Network-layer global routing can move new flows without another DNS lookup.

### A practical design checklist

For each health-controlled routing layer, answer these questions:

| Question | Why it matters |
| --- | --- |
| What exact capability does the probe prove? | A TCP accept, HTTP response, and full checkout test prove different things |
| Is the check local or dependent on shared systems? | Shared dependencies create correlated ejection |
| How long can detection take? | Interval, timeout, and failure threshold set exposure time |
| How do recovered targets return? | Success thresholds and slow start prevent flapping and overload |
| What catches grey failures? | Real-traffic outlier detection covers synthetic-probe blind spots |
| What happens if every target fails the check? | Fail-closed can cause a total outage. Fail-open can preserve degraded service. |
| What happens to in-flight work? | Draining prevents deploy and scale-in from cutting healthy requests |
| How does routing state reach clients? | Local pool updates, connection reuse, and DNS caching have different delays |

Use a shallow readiness check, passive detection, separate dependency monitoring, and explicit recovery behavior. Failover can move a client to a backend that cannot see its previous session.

---

## Sticky sessions and session affinity

A shopper adds an item to a cart. Node A saves the cart in memory. If the next request goes to node B, B may show an empty cart. It has no way to read A's memory.

**Session affinity**, also called a **sticky session**, keeps routing a client's requests to the same backend while that backend is eligible. At Layer 7, the load balancer can issue its own cookie, such as `AWSALB`, or use an application cookie. The browser sends the cookie on later requests. The balancer uses it to select the original backend.

```mermaid
sequenceDiagram
    participant C as Browser
    participant L as Load balancer
    participant A as Node A
    participant B as Node B
    C->>L: Add item to cart
    L->>A: Choose node A
    A-->>L: Save cart in local memory
    L-->>C: Return response with affinity cookie
    C->>L: View cart with cookie
    L->>A: Route back to A
    A-->>L: Cart contains the item
    L-->>C: Show cart
    Note over L,A: Node A fails and leaves the pool
    C->>L: View cart again
    L->>B: Choose a healthy node
    B-->>L: Cart state is unavailable
    L-->>C: Return result from B
```

An L4 or L7 balancer can also hash the **source IP**. Requests from the same public address go to the same backend while the mapping stays stable. A mobile client can change addresses when it switches networks. At the other extreme, **carrier-grade NAT (CGNAT)** lets an ISP put many subscribers behind one public IP. Thousands of users can then hash to one backend. Cookie affinity can distinguish those users, but an individual session can still send a disproportionate amount of work to its node.

Affinity usually expires after a configured period. A failed or removed backend can force reassignment sooner. Moving the request leaves any state stored only on that backend behind. If the cart lives in a shared store, B can read it after reassignment.

| Question | Sticky session with local state | Stateless app with shared state |
| --- | --- | --- |
| Can the fleet spread work evenly? | A few busy sessions can overload one node | Each request can go to an eligible node |
| What happens during scale-in or a deploy? | Sessions may need time to finish or a way to move | The balancer can drain requests and replace the node |
| What survives a node failure? | Local session data can become unavailable or be lost | A new node reads the session if the shared store is available |
| What does a request cost? | A local memory read can be fast and simple | A shared lookup adds a network hop and serialization |

An open WebSocket stays on its chosen backend for the life of that connection. This is connection pinning. A reconnect is a new placement and can reach another node. Store any state needed to resume, such as the last acknowledged event, outside the WebSocket process.

Affinity can improve the hit rate of a measured, disposable local cache. After reassignment, a miss should only make the request slower. For login sessions that must survive rolling deploys or node loss, use a shared session store or appropriately scoped signed tokens with an explicit revocation policy. Keep durable business state such as carts in shared storage.

---

## Reverse proxy versus forward proxy

A browser requests `api.example.com`. The connection ends at a proxy. The proxy chooses `app-1` or `app-2` and sends the request there. This is a **reverse proxy**. The client sees one public entry point for the service, and the proxy selects the backend.

Now picture a company laptop requesting an external site through its corporate internet gateway. The laptop sends the request to a proxy, which connects to the destination on its behalf. This is a **forward proxy**. The destination sees the proxy as its immediate network peer.

```mermaid
flowchart TB
    subgraph Forward["Forward proxy represents the client"]
        FClient["Company laptop"] --> FProxy["Corporate proxy"] --> Site["External site"]
    end
    subgraph Reverse["Reverse proxy represents the service"]
        User["Internet client"] --> RProxy["api.example.com"]
        RProxy --> A["App 1"]
        RProxy --> B["App 2"]
    end
```

| | Reverse proxy | Forward proxy |
| --- | --- | --- |
| Which side sets it up? | The service operator | The client or its network administrator |
| What can it do? | Terminate TLS, route requests, balance load, cache or compress responses, and enforce web application firewall (WAF) rules | Control outbound access, filter destinations, cache eligible responses, or give clients a shared outbound identity |
| What are common examples? | NGINX, Envoy, AWS Application Load Balancer (ALB), and Cloudflare | Corporate egress proxies and Squid. A VPN exit can also provide a shared outbound IP, though a VPN typically forwards network traffic rather than proxying HTTP requests. |

A backend usually sees the reverse proxy as its immediate peer. If it needs the original client IP, the proxy can supply it in forwarding metadata. Configure the application to trust that metadata only from known proxies. Content filtering and caching also depend on what the proxy can see. An HTTPS tunnel through a forward proxy can hide the request and response contents from it.

A reverse proxy lets applications share inbound TLS and routing policy. It adds a network hop, and a single proxy can limit capacity or become a single point of failure (SPOF). A redundant L4 entry point can spread connections across multiple reverse proxies. A cache hit at one of those proxies can skip the entire backend path.

---

## Caching and CDNs to reduce load

Imagine 100,000 people watching the same live event at 5 megabits per second. If the **origin**, the server or store that supplies the video, sends a separate copy to every viewer, it needs this much outbound bandwidth.

```text
100,000 viewers × 5 Mbps = 500,000 Mbps = 500 Gbps
```

Many viewers request the same video segment. A **content delivery network (CDN)** can fetch that segment from the origin, store a copy near viewers, and serve it many times. A CDN serves traffic from geographic locations called **points of presence (PoPs)**. A nearby PoP can save a long network trip. A round trip of 10 to 30 ms is possible near an edge, depending on routing and how networks interconnect. Providers can have hundreds of PoPs, with the footprint and user latency varying by provider, location, and workload.

### Follow a cache hit and a cache miss

On the first request for a segment at an edge, the CDN checks its cache. If it has no reusable copy, the request is a **cache miss**. The CDN fetches the segment from the origin and stores it if the response is cacheable. A later request for the same fresh, reusable copy is a **cache hit**. That request ends at the edge.

```mermaid
sequenceDiagram
    participant A as Viewer A
    participant E as CDN edge
    participant O as Origin
    participant B as Viewer B
    A->>E: Request segment 42
    E->>O: Cache miss, fetch segment 42
    O-->>E: Segment 42
    E->>E: Store the cacheable response
    E-->>A: Segment 42
    B->>E: Request segment 42
    E-->>B: Cache hit, return stored segment
```

A **cache key** tells the CDN which requests can reuse the same response. Include the parts that change the content, such as a relevant query parameter or language variant. If two requests use the same key, the response must be safe to reuse across them. Personalized pages often have little cross-user reuse. Keep private responses out of shared caches unless the design explicitly controls who can receive each copy.

Each cache layer saves a different amount of work. A hit in the browser skips the network request. A hit at the CDN skips the trip to the origin and the work behind it. A hit at an origin proxy saves application and database work. An application cache can skip a database query, and the database's own cache can save disk I/O.

```mermaid
flowchart TD
    B["Browser cache"] -->|"No reusable response"| E["CDN edge cache"]
    E -->|"No reusable response"| P["Origin proxy cache"]
    P -->|"No reusable response"| A["Application cache"]
    A -->|"No reusable value"| D["Database and its own cache"]
```

For repeated reads, the difference can be large. An in-process memory lookup can take less than 1 ms. A database read can take several milliseconds, depending on the network, hardware, query, and load. A 95% CDN **byte hit ratio** in the video example would leave about 25 Gbps for the origin to supply during that interval, assuming the remainder all comes from the origin and ignoring overhead. Viewers still collectively receive 500 Gbps. The CDN supplies most of it.

### Choose who reads and writes the cache

Suppose the application needs the current catalog price for product 42. In **cache-aside**, the application checks the cache. On a miss, it reads the database, fills the cache, and returns the value. In **read-through**, the application asks a cache layer for the value. That layer fetches and stores a missing value. The same miss logic can then serve several callers.

```mermaid
flowchart TD
    App["App checks cache for product 42"] --> Hit{"Usable value?"}
    Hit -->|"Yes"| Return["App returns the value"]
    Hit -->|"No"| Read["App reads database"]
    Read --> Fill["App fills cache"]
    Fill --> Return
```

Writes need a separate decision. With **write-through**, the write path updates the source and the cache before reporting success. The source write adds latency. Define what happens if only one update succeeds, and coordinate concurrent writes so an older value cannot overwrite a newer cache entry. With **write-back**, the cache accepts the write and flushes it to the source later. This can reduce write latency and batch work. A failure before the flush can lose acknowledged writes unless the write buffer is durable and recoverable.

### Decide how long a copy can be stale

Imagine the price changes from $20 to $25. The origin has the new price, but an edge can still have the old one. A **time to live (TTL)** tells a cache how long it may treat a copy as fresh. With a five-minute TTL, a copy fetched just before the update can serve the old price for nearly five more minutes. That estimate assumes no stale-serving override and no other layer that restarts the freshness clock. A purge or explicit **invalidation** makes the old copy unusable sooner. Purges can take time to reach all locations.

For HTTP responses, `Cache-Control: max-age=300` defines five minutes of freshness. If a response also has `s-maxage`, that value takes precedence in shared caches such as a CDN. `private` tells shared caches to skip storage while allowing a browser cache to store the response if it is otherwise cacheable. `no-store` tells every cache to skip storage.

A database commit and a separate cache delete can partly succeed. The price may change even if the delete fails. **Change data capture (CDC)** lets a consumer observe the committed change and invalidate the cached key. The application only needs to make the database write. The consumer still needs retries or replay after failure, and a late or missed event can leave a stale copy until a later invalidation or expiry.

```mermaid
flowchart TD
    DB["Database commits price change"] --> Log["CDC reads committed change"]
    Log --> Clear["Consumer invalidates product 42"]
    Clear --> Outcome{"Invalidation succeeded?"}
    Outcome -->|"Yes"| Next["Next miss fetches the price from the source"]
    Outcome -->|"No"| Retry["Retry or replay the change"]
    Retry --> Clear
```

There is also a race on refill. A read can fetch $20 before the commit, then insert it after the consumer deletes the old entry. If the consumer records the new version when it invalidates the key, the cache can reject a fill based on an older version. TTL remains a fallback when delayed invalidation is acceptable. For an operation that requires the current price, such as confirming checkout, read from the authoritative source or use a cache design that provides the required consistency.

### Keep simultaneous misses from overwhelming the origin

If a popular entry expires just as thousands of requests arrive, each miss may try to refill it. This is a **cache stampede**, also called a thundering herd. With **single-flight request coalescing**, one request loads the missing key and the other callers share the result. The protection applies within the scope of the coalescer. With one coalescer per PoP, several PoPs can still fetch at once.

```mermaid
flowchart LR
    A["Viewer A"] --> C["One fill for segment 42"]
    B["Viewer B"] --> C
    D["Viewer C"] --> C
    C -->|"One upstream fetch"| O["Origin"]
    O -->|"Result shared by all waiters"| C
```

Stagger TTLs so groups of keys or replicas do not all refresh together. Pre-warm popular entries before a known peak so the first wave finds a hit. Staggering helps with synchronized expiry across entries. A single heavily requested key can still need coalescing or replicated copies if one owner cannot serve it fast enough.

Start with shared, read-heavy data such as video segments, catalog pages, or feeds that can tolerate a measured stale window. Frequently updated or strongly consistent data needs an explicit freshness rule and reliable coordination. The origin can serve requests directly where reuse is low or where a cache cannot meet the freshness requirement.

---

## Auto-scaling policies

A sale begins at noon. Requests jump from 1,000 to 20,000 per second. The fleet needs time to detect the increase, start instances, warm them up, and register them with the load balancer. During that time, the original fleet still serves the traffic.

```mermaid
flowchart TD
    Demand["Demand goes up"] --> Metric["Metric records the rise"]
    Metric --> Policy["Scaling policy asks for more instances"]
    Policy --> Boot["Instances start and warm up"]
    Boot --> Ready["Health checks pass"]
    Ready --> Traffic["Load balancer sends traffic to new instances"]
```

**Autoscaling** changes the amount of capacity in response to demand or a schedule. The policy specifies the signal, the target or thresholds, and how far and how quickly capacity can change.

| Policy | How it works | Good fit |
| --- | --- | --- |
| Target tracking | Adjusts the fleet to keep a metric near a target, like a thermostat. Examples include 60% CPU or 1,000 requests per target per minute. | Demand changes gradually and the metric responds predictably to more capacity. |
| Step scaling | Maps threshold bands to a configured change. For example, add two instances when CPU crosses 80% and more for a higher band. | Different levels of pressure need different responses. |
| Scheduled scaling | Adds capacity at a known time, before it is needed. | The noon sale or a known daily peak. |
| Predictive scaling | Forecasts demand from historical patterns and provisions capacity in advance. | Demand has a recurring pattern, but the exact required size varies. |

A team can schedule extra capacity for the sale and still use target tracking as it runs. A forecast can be wrong, so keep a reactive policy and enough headroom to cover the measured startup delay. Virtual machines can take roughly 1 to 5 minutes to boot and warm in some environments. Containers can be ready in seconds if the image and application start quickly. A managed serverless service may hide fleet startup from the application while cold starts still delay individual requests. Measure the time from the scaling decision to the first useful work in your own deployment.

Choose a metric that tracks the work you need to scale. CPU fits compute-bound services. Memory, requests per second, or concurrent connections can be better when those resources limit capacity. A database-bound service can time out while app CPU stays low. For asynchronous workers, **backlog per worker** tracks unfinished work relative to available workers. p99 latency shows slow requests, but a noisy tail or a slow shared dependency can trigger unstable scaling. Smooth the signal and verify that adding workers improves it.

A **warm-up window** gives new instances time to contribute before the policy treats their metrics as representative. A **cooldown** can delay another action so the fleet has time to react to the previous one. Exact behavior varies by policy. If a controller keeps evaluating the same overload while new instances are still starting, it can add more capacity than needed. If it removes that capacity too quickly, the fleet can repeatedly add and remove instances. This is **flapping**.

Set a minimum fleet size to preserve a baseline. Set a maximum based on what downstream systems can handle. For example, 50 app nodes with 20 database connections each can open 1,000 connections. A database that can safely serve 600 needs a smaller fleet cap, fewer connections per node, or a separate connection limit. Caching and backpressure can further reduce the work reaching it.

For scale-in, use a lifecycle hook or equivalent coordination to begin **connection draining** before termination. The balancer stops sending new work to the instance and gives in-flight work a bounded time to finish. A short drain window can cut requests or long-lived connections. During scale-out, the matching problem is protecting the fleet until new instances are ready.

---

## Backpressure and load shedding

The fleet safely serves 2,000 requests per second (RPS). A flash sale brings in 6,000 RPS. New instances will take 90 seconds to become ready. If the fleet keeps completing 2,000 RPS and accepts everything, arrivals add 4,000 requests per second to the queue. That is 360,000 extra requests after 90 seconds if none are rejected or abandoned.

**Little's Law** describes a system in steady state. Average concurrency equals throughput multiplied by average time in the system. At 2,000 RPS and 50 ms, that is `2,000 × 0.05 = 100` requests on average. A fleet that already sustained 6,000 RPS at the same latency would average 300. The overloaded fleet cannot assume that latency. Its queue keeps growing while arrivals exceed completions.

```mermaid
flowchart TD
    A["Arrivals exceed service capacity"] --> Q["Queue and wait times grow"]
    Q --> T["Clients time out"]
    T --> R["Some clients retry"]
    R -->|"Retries add more arrivals"| Q
    T --> W["Servers may finish requests clients have abandoned"]
```

The servers can be busy while users receive almost no useful responses. The rate of useful completions is called **goodput**. The design can preserve goodput by rejecting work it cannot serve or by signaling the sender to slow down.

### Decide what work enters the fleet

**Load shedding** rejects selected requests early so accepted work can still finish. It helps while new capacity is starting or when the bottleneck is a downstream dependency the team cannot scale. An **edge admission control** gate can let roughly 2,000 RPS reach the fleet and reject the excess. Return `429 Too Many Requests` for a rate limit. A service can use `503 Service Unavailable` for temporary overload. Clients need a retry policy that avoids sending the rejected work straight back at the same rate.

With **prioritized shedding**, decide who loses service first. A site can defer anonymous refreshes and background tasks before paid or interactive requests. If attempts can be identified reliably, it can shed retries before first attempts. If the service is only 10% over its acceptance limit, dropping roughly the lowest-priority tenth of incoming work can leave enough capacity for the rest. A limit that is too low leaves capacity idle. A limit that is too high lets overload through.

A **token bucket** refills at a fixed rate. Each accepted request spends one token. A bucket with room for 150 tokens and a refill rate of 100 per second can accept 150 requests back-to-back when full. It then sustains 100 per second as new tokens arrive. A strict 100-per-second quota with no saved allowance can reject part of the same burst.

A **leaky bucket** used for traffic shaping holds incoming work and releases it at a steady rate. The downstream sees smoother traffic. Requests accepted into the bucket may wait, so the queue needs a size limit.

### Tell the sender to slow down

**Backpressure** tells a producer that a consumer has reached its limit. In response, the producer pauses or sends less. A **bounded queue** can buffer a short burst of delay-tolerant writes and let the database drain them at a sustainable rate. Once full, the queue must make producers wait or reject new work. An unlimited queue lets waiting time and storage use keep growing.

- **TCP flow control** uses the receiver's advertised window to limit how much data the sender can have outstanding. A slow receiver advertises less room, and a zero window pauses new data until space is available.
- In a **credit-based protocol**, the consumer grants permission to send a number of messages or bytes. The producer stops when it spends the credits and resumes when the consumer grants more.

### Stop adding work to a failing dependency

Suppose an inventory service starts timing out. Each waiting call ties up a thread or connection slot. A **circuit breaker** watches those failures and temporarily fails new calls fast or uses a fallback. In-flight calls still need timeouts or cancellation to release their slots.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: failure threshold reached
    Open --> HalfOpen: cooldown ends
    HalfOpen --> Closed: trial calls succeed
    HalfOpen --> Open: trial calls fail
```

A **closed** breaker allows normal calls. An **open** breaker fails fast or serves a fallback. A **half-open** breaker admits a few trial calls to test recovery. Failing fast reduces the time new calls spend holding resources. A breaker that opens too readily or never tests recovery can block a healthy dependency.

At the sale, admit about 2,000 RPS under the example's assumptions. Queue only bounded, delay-tolerant work. Shed the rest until capacity arrives and the fleet proves it can accept more. A global routing layer can also steer new traffic to a region with spare capacity, subject to how quickly clients pick up routing changes.

---

## DNS load balancing and GSLB (geo and global)

A browser in Tokyo needs an address for `api.example.com`. It asks a **recursive resolver**, which can return a cached answer or look it up. The service's authoritative DNS can choose to answer with a regional endpoint. The client then connects to that endpoint and a regional L4 or L7 balancer picks a backend.

**Global Server Load Balancing (GSLB)** steers users across regional endpoints or global entry points. A policy can use endpoint health, geography, measured latency, or configured weights.

| DNS policy | What the answer does |
| --- | --- |
| Round robin | Returns multiple addresses and may rotate their order. It needs separate health or load inputs to react to those signals. Clients decide which address to use. |
| Geo or latency routing | Chooses an endpoint using estimated location or network latency. |
| Weighted routing | Gradually changes the share of DNS answers for a new region, such as 5%, 25%, then 100%. Cached answers and shared resolvers mean these weights need not match request percentages. |
| Health-checked failover | Removes an unhealthy endpoint from new authoritative answers while an eligible alternative is available. |

```mermaid
sequenceDiagram
    participant C as Client
    participant R as Recursive resolver
    participant D as Authoritative DNS
    C->>R: Resolve api.example.com
    R->>D: Look up regional address
    D-->>R: Region A, TTL 60 seconds
    R-->>C: Region A
    Note over D: Region A fails a health check
    C->>R: Resolve again while answer is cached
    R-->>C: Cached Region A address
    Note over R: Cached answer expires
    R->>D: Look up regional address again
    D-->>R: Region B
    R-->>C: Region B
```

A DNS **TTL** limits how long a conforming cache can reuse the record as fresh. The example shows only the DNS lookup path. An application can reuse an existing connection even after the DNS TTL expires. Runtimes and resolvers can also impose their own cache behavior. Users can take minutes to move even with a 60-second authoritative TTL. Lower TTLs can shorten ordinary cache reuse and increase DNS query volume.

### Route a stable address with Anycast

With **Anycast**, several locations announce the same IP prefix through **Border Gateway Protocol (BGP)**. Routers use network policy to choose a reachable route. This can lead to a nearby PoP by network path. A geographically closer PoP can still have a slower path.

```mermaid
flowchart TD
    C["Client connects to the same IP"] --> R["Network selects a BGP route"]
    R -->|"Normally selected route"| A["PoP A announces the prefix"]
    R -->|"Alternative after A withdraws"| B["PoP B announces the same prefix"]
```

If a failed PoP withdraws its route, traffic can move after networks learn the change. Some deployments converge within seconds. The timing depends on routing policy and failure scope. Once traffic moves, a new PoP may lack the connection state for an existing flow, so long-lived connections can reset. Cloudflare, Google Cloud global load balancing, and AWS Global Accelerator are examples of providers that operate global network infrastructure for applications.

DNS routing works with any IP protocol once the address is resolved and gives operators explicit endpoint weights. Anycast gives clients a stable IP and can change the network path without another DNS lookup. A design can use GeoDNS for its broad policy and send clients to an Anycast entry point for faster recovery from some network failures.

Check where user data lives before choosing a geographic policy. A fast edge may still need to fetch data from a distant region. Data residency rules can restrict which region may handle a request. A corporate or VPN resolver can also cause GeoDNS to infer the resolver's location instead of the user's.

---

## Multi-AZ and multi-region architecture

An application runs in three Availability Zones. One zone loses power. The regional load balancer stops sending new traffic there. The other two zones can keep serving if they have enough spare capacity and can still reach the database.

An **Availability Zone (AZ)** contains one or more data centers within a cloud region. AWS uses separate power, cooling, and physical security for its AZs and connects them with redundant, low-latency networks. A **region** groups AZs in one geographic area. A service can spread compute across two or more zones to survive a zone failure.

```mermaid
flowchart TD
    L["Regional load balancer"] --> A["App fleet in AZ A"]
    L --> B["App fleet in AZ B"]
    L -.->|"Stops routing after failure"| C["App fleet in AZ C"]
    A --> P[("Primary database in AZ A")]
    B --> P
    P -->|"Synchronous replication"| S[("Standby database in AZ B")]
```

A zonal database failure needs its own recovery path. With synchronous replication, the primary waits for a standby to confirm a write before acknowledging it, according to the database's durability settings. This can give **recovery point objective (RPO)** near zero for acknowledged writes under the failure the design covers. RPO measures how much recent data you can afford to lose. The wait makes writes slower. Inter-AZ network latency can be around 1 to 2 ms on some paths, so measure the actual round trip and commit latency.

**Recovery time objective (RTO)** measures how long service can be unavailable. A standby can protect the data immediately while recovery still needs failure detection, promotion or leader election, and client reconnection. That can take seconds to minutes, depending on the system.

### Decide what happens when a whole region fails

In **active-passive**, one region serves traffic. A warm standby already has some running capacity. A cold standby needs more setup before it can serve. If the primary region fails, the system promotes the standby and DNS or GSLB steers clients there. The routing layer moves traffic. Database promotion makes the standby ready to accept writes.

In **active-active**, multiple regions serve traffic in normal operation. A design can give each user or data partition a home region that owns writes. Another design lets multiple regions update the same data. That second design needs a way to reconcile conflicts.

Cross-region round trips can take roughly 50 to 150 ms or more, depending on distance and routing. Synchronous writes wait for that round trip when they need a remote acknowledgment. Asynchronous replication lets the local write finish sooner. If the local region fails with the standby seconds or minutes behind, the acknowledged changes from that window can be lost.

### Repairing concurrent writes after a partition

A **network partition** prevents the regions from communicating. At 10:00 UTC, region A accepts the profile name “Ana.” Region B accepts “Anya” for the same profile. Each region stores its own version. When the link returns, the system must decide what that profile should show.

```mermaid
flowchart TD
    A["Region A accepts Ana"] --> M["Link recovers and replicas exchange versions"]
    B["Region B accepts Anya"] --> M
    M --> R["Apply the chosen conflict rule"]
    R --> C["Replicas converge on the resolved value"]
```

- **Last-write-wins** chooses the version with the highest timestamp or logical version, using a deterministic tie-breaker if needed. A clock error can change the winner. Even with accurate clocks, one concurrent update can disappear.
- A **conflict-free replicated data type (CRDT)** defines how replicas combine updates and converge. For example, a set that only allows additions can preserve two independent additions by taking their union. The rules depend on the type and operation.
- An **application merge** uses domain rules. A cart can keep two independent item additions. Two different names for a single field may need a winner or human review.

A partition can also cause **split-brain** if two sides that should share one write authority each act as the sole leader. They can accept conflicting changes. Fence off the old leader during promotion, or use agreement among a majority to keep write authority on one side. A deliberate multi-writer design still needs the conflict rules above.

| Question | Multi-AZ in one region | Multi-region active-passive | Multi-region active-active |
| --- | --- | --- | --- |
| What failure does it cover? | A data center or AZ failure | A region failure after promotion and traffic movement | A region failure while other regions keep serving their own traffic |
| What can happen to writes? | Synchronous replication can protect acknowledged writes | An asynchronous standby can lose changes that never reached it | Single-owner partitions need a failover plan. Multi-writer data can conflict. |
| What adds latency? | Synchronous replication across AZs | Active-region writes stay local. Readers on a standby can see lag. | Local writes are fast. Cross-region coordination adds network time. |
| How long can recovery take? | Often seconds or minutes for detection and reconnection | Often minutes for promotion, warm-up, and DNS | Other regions can keep serving immediately. Moving affected traffic and recovering its state still take time. |
| What adds cost and effort? | Extra capacity across AZs, often two or three deployed groups, plus replication | Standby capacity and data transfer, plus promotion and routing | Multiple serving stacks, data transfer, traffic recovery, and possibly conflict resolution |

A shared global database, DNS dependency, or control plane can still fail across every region. Test the actual recovery path in game days. A standby that exists on paper may have stale configuration or insufficient capacity.

During a region-separating partition, keeping a single strongly consistent view can require some regions to stop accepting writes. Letting each side accept local writes preserves availability and low local latency. Those writes may diverge until the regions can exchange and reconcile them.

Use multi-AZ to cover failures within one region. Use multiple regions when disaster recovery, data residency, or user latency requires them. Active-passive limits the coordination needed for disaster recovery. Active-active can be justified by low-latency writes in several regions or by regional write capacity.

---

## N plus one redundancy and capacity planning

How many servers do you need at peak if one fails? In the earlier 200-million-daily-user example, peak demand is 80,000 read queries per second (QPS). A server measured at 2,000 QPS runs at a 65% target, giving 1,300 QPS per server under the linear estimate. You need `ceil(80,000 / 1,300) = 62` working servers. Provisioning 63 leaves 62 after one fails.

| Design | Capacity to provision | Failure it covers |
| --- | --- | --- |
| **N+1** | The required `N` units plus one spare | One unit fails |
| **N+2** | The required `N` units plus two spares | Two units fail |
| **2N** | Two independent groups, each large enough to serve the full load | One complete group fails |

A unit can be a server or an entire failure domain, depending on the requirement. Two copies attached to the same rack power supply can both disappear in one event. Count independent failure domains when sizing redundancy.

### Convert rate to capacity and concurrency

Put demand and per-server capacity in the same units. Two million requests per minute is about 33,333.3 RPS. At 500 RPS per server, round `33,333.3 / 500` up to 67 serving nodes. Add one spare for 68.

Rate alone can hide a resource limit. A service can still receive 2,000 RPS while average request time rises from 50 ms to 200 ms. In steady state, **Little's Law** links average concurrency (`L`), throughput (`λ`), and average time in the system (`W`).

```text
L = λ × W
2,000 requests/s × 0.05 s = 100 requests
2,000 requests/s × 0.20 s = 400 requests
3,000 requests/s × 0.04 s = 120 requests
```

If each instance safely handles 40 concurrent requests and each in-flight request occupies a thread, the first case needs at least `ceil(100 / 40) = 3` instances before headroom and redundancy. The second case needs at least 10 under the same assumptions. Average concurrency is a starting point. Use measured latency distributions and load tests to decide how much headroom meets the service-level objective (SLO). A burst of slow requests can fill thread or connection pools even when the average looks safe.

### Sizing for the instant of failure

With three equal AZs, each normally handles one-third of peak traffic. If one AZ fails, each survivor must take half. Size each AZ for 50% of peak so the survivors have enough capacity from the start.

```mermaid
flowchart TB
    P["Peak traffic"] --> N["Normal operation"]
    P --> F["After one AZ fails"]
    N --> N1["AZ A handles one-third"]
    N --> N2["AZ B handles one-third"]
    N --> N3["AZ C handles one-third"]
    F --> F1["AZ A handles one-half"]
    F --> F2["AZ B handles one-half"]
    F -.-> F3["AZ C is unavailable"]
```

| Equal zones | Normal peak share per zone | Required capacity per zone | Normal use of provisioned capacity |
| --- | --- | --- | --- |
| 2 | 50% | 100% | 50% |
| 3 | 33.3% | 50% | 66.7% |
| 5 | 20% | 25% | 80% |

With `N` equal zones, each zone must cover `1 / (N - 1)` of peak demand to survive one loss. Each survivor handles `N / (N - 1)` times its old load. Three zones hold about one-third of provisioned capacity in reserve. Five zones hold about one-fifth because each failed zone represents a smaller share. This calculation assumes the healthy zones can share the traffic evenly.

**Static stability** means continuing to serve during a failure with the resources and routing information already in place. Pre-provision enough capacity in the surviving zones so serving peak traffic does not depend on the control plane starting replacements. Autoscaling can restore spare capacity after the immediate loss.

N+1 across three zones is a common starting point. Critical shared control planes may need N+2 or more independent failure domains. Headroom has a recurring cost. A shared database, a configuration push, or a common network dependency can also remove several units in one event, so check whether those failures fit the independence assumed by the calculation.

---

## Cell-based architecture

A platform serves 2,000 tenants. The team wants a single isolated failure to affect at most 5%, or 100 tenants. It can divide the platform into 20 independent groups with 100 tenants each. Each group is a **cell**. It has its own compute and data and serves an assigned set of tenants or keys.

The **cell router** maps a key such as tenant ID to the right cell. Keep it thin. Each request needs the mapping, but the router should have little logic and should avoid depending on the cell's database. A separate **control plane** creates cells, updates assignments in a **placement store**, and moves tenants.

```mermaid
flowchart TD
    T["Request from tenant 417"] --> R["Cell router"]
    R -->|"Tenant 417 maps here"| C2["Cell 2 with its own app and data"]
    R --> C1["Cell 1 with its own app and data"]
    R --> C20["Cell 20 with its own app and data"]
    P["Placement control plane"] --> S[("Placement store")]
    S -.->|"Publish placement snapshots"| R
    C2 -.-> F["If only Cell 2 fails, up to 100 tenants are affected"]
```

A placement service outage can become a fleet outage if every request needs a live placement lookup. Routers can keep serving with previously loaded placement snapshots when the control plane is impaired. That is static stability for routing. New assignments and moves can wait until the control plane recovers.

| Gain | Cost |
| --- | --- |
| One isolated cell failure affects about `1 / K` of tenants when `K` cells have equal placement | Teams operate and monitor many independent stacks |
| A heavy tenant or a request that repeatedly crashes workers can stay within assigned cells | Spare resources in one cell may be unavailable to another |
| Each cell scales up to its own tested limit | Teams must plan placement, rebalancing, and migration |
| Teams can target a failure test or deployment wave at a few cells | The router and some placement infrastructure remain shared |
| A cell's database failure can stay local | Global queries and joins may need to contact several independent stores |

### Reducing overlap with shuffle sharding

Some services assign each customer more than one serving cell. **Shuffle sharding** gives each customer a small, stable subset drawn from a larger pool. With eight worker cells and two per customer, there are `C(8, 2) = 28` possible pairs. If selections are independent and uniform, a second customer has a `1 / 28`, or about 3.6%, chance of getting the first customer's exact pair.

Suppose a customer's request repeatedly triggers excessive work or a worker bug. This is a **poison request**. If it exhausts both cells assigned to that customer, another customer with the same pair can lose all service. A customer who shares one cell can still use the healthy cell if routing detects the failure and that cell has capacity. A partial overlap can still reduce throughput. Amazon's Route 53 example uses shuffle sharding to reduce how many workloads share the same fate.

```mermaid
flowchart TD
    A["Tenant A uses Cells 1 and 2"] --> C1["Cell 1 fails"]
    A --> C2["Cell 2 fails"]
    B["Tenant B uses Cells 2 and 3"] --> C2
    B --> C3["Cell 3 can still serve Tenant B"]
```

### Roll out changes and move tenants safely

A release deployed to every cell at once can undo the 5% isolation goal. A **wave deployment** updates a bounded group, checks its health, and stops if the change causes errors. To cap the impact of an unproven release at one evenly sized cell, expose only one cell before the check. The 5% calculation assumes even placement and a failure confined to one cell.

A **whale** is a tenant whose load is much larger than the typical share. One whale can exhaust a cell while other cells have room. **Tenant migration** moves the tenant and its state to another cell. Copy the state, coordinate writes during the handoff, update the routing assignment, and verify the new copy before cleanup. The old and new cells need an agreed write owner throughout the move.

```mermaid
flowchart TD
    C["Copy tenant data"] --> W["Coordinate writes during handoff"]
    W --> R["Update tenant routing"]
    R --> V["Verify service in the new cell"]
    V --> D["Retire the old copy"]
```

Cells fit a large multi-tenant service with a measured limit on failure impact. They add operating cost and make global queries harder. For a smaller service, that cost may exceed the benefit until fault isolation or heavy tenants become a specific requirement.

---

## Scaling the data tier

An app server has a pool of 20 database connections. If you grow from one app server to ten, the database can now receive up to 200 connections. If you add ten servers to a fleet of `N`, its connection limit grows by a factor of `(N + 10) / N` when every pool is the same size. Adding app servers can make a shared database reach its limit sooner.

Find the database constraint first. Is it read traffic, write throughput, storage size, or open connections? Protect the durability and consistency each operation needs as you change the design.

### Get more from one primary

A larger database can provide more CPU, memory, storage, or I/O while preserving local joins and transactions. If reads are the problem, add **read replicas**. Each replica copies changes from the primary and can answer queries. Writes still go through the primary.

Suppose you change your profile to “Anya.” The primary acknowledges the write. You refresh the page, and the replica still shows “Ana.” That is **replication lag**. If a user must see their own changes immediately, route that read to the primary. Another option is to record a **log sequence number (LSN)** or equivalent replication position after the write. The read waits for a replica to apply at least that position. The first option spends primary capacity. The second can add read latency.

```mermaid
sequenceDiagram
    participant U as User
    participant P as Primary
    participant R as Read replica
    U->>P: Update profile to Anya
    P-->>U: Write committed at position 42
    U->>R: Read profile
    R-->>U: Ana, position 42 has not arrived
    P-->>R: Replicate change at position 42
    U->>R: Read after replica applies position 42
    R-->>U: Anya
```

A cache can absorb repeated hot reads where stale results are acceptable. A bounded queue can absorb a write burst and let workers drain it at the database's sustainable rate. Batching groups writes so they share network and commit overhead. It raises throughput when that overhead is material, but the oldest item waits for the batch to fill or its timer to expire.

### Split data when a single writer reaches its limit

With **functional partitioning**, different domains use separate databases. For example, users and orders can each have a primary. Their capacity can grow independently. A transaction or join spanning both domains now needs a distributed path.

With **horizontal sharding**, several databases hold rows of the same logical dataset. A **shard key** determines where each row lives. A good key fits common queries and distributes the busy parts of the workload.

| Shard key or lookup | Where a row goes | What can go wrong | How data moves |
| --- | --- | --- | --- |
| Hash of a key | A hash spreads diverse keys across shards. | Range scans touch multiple shards. One popular key still has one owner. | A changing `% N` moves most keys. A consistent hash usually moves fewer. |
| Range | A shard owns a range, such as a month of orders. | Recent orders can overload the current range. Queries within a range stay local. | Split a range and move part of it. |
| Directory | A placement directory records the shard for a key or group. | The lookup itself becomes a dependency. Range queries depend on where the data was placed. | Update the mapping as you move the data. |
| Geography or tenant | One owner holds the data for a region or tenant. | Reads within the owner stay local. A very large tenant or busy region can create a hot shard. | Migrate the owner and its data to a different shard. |

A naive `hash(key) % N` changes the assignment for most keys when `N` changes by one. Consistent hashing limits how much ownership moves. Either approach can still overload the owner of one very popular key. Cross-shard joins may need to run in the application or an analytical system. That adds work and can increase latency. Plan for skew and the extra traffic generated by resharding under load.

### Keeping derived stores in step

A product changes in the database. A search index, cache, analytics stream, and read model all need the update. If the application writes to each directly, some writes can succeed while others fail. The systems then disagree.

**Change data capture (CDC)** reads committed changes, often from the database transaction log. For example, Debezium can publish the changes to Kafka. Each downstream consumer can process the relevant events. It can retry or replay them after failure. Track ordering where it matters, such as changes to the same product key. A CDC pipeline can lag or deliver a change more than once. Consumers should be **idempotent**, so repeating a change has the same effect as applying it once.

```mermaid
flowchart TD
    P["Product update commits in the database"] --> C["CDC publishes the change"]
    C --> S["Search index updates"]
    C --> K["Cache invalidates product key"]
    C --> A["Analytics consumes the event"]
    C --> R["Read model updates"]
```

**Command Query Responsibility Segregation (CQRS)** separates the representation used for writes from the one used for reads. A command can update normalized order records. A read model can store a ready-to-display order summary assembled from those records. Events or CDC can build the summary. The two sides can scale independently. With asynchronous updates, the summary can lag behind the accepted write.

**Event sourcing** makes domain events the source of truth. For example, keep “Item added” and “Order placed” and derive the current order from those events. Replay supports auditing and rebuilding. A **projection** turns events into a view that can serve queries efficiently. Old events must still make sense when the schema evolves.

These streams can feed purpose-built stores. Elasticsearch can serve search, a time-series database (TSDB) can serve measurements over time, and a graph database can follow relationships. Each store adds a pipeline to monitor, recover, and replay. Its answers can lag the authoritative write.

### Coordinating writes across shards

Placing an order updates inventory on shard A and creates the order on shard B. If each shard commits independently, one can succeed while the other fails. The system needs to decide whether the two writes must commit atomically or whether the business can handle intermediate states.

With **two-phase commit (2PC)**, a coordinator first asks each participant to prepare. A prepared participant reserves resources and promises it can commit. The coordinator records a commit if all participants agree, or an abort if they cannot all prepare. Participants act on that shared decision. If the network or coordinator fails after prepare, a participant may hold locks until it learns the outcome.

```mermaid
sequenceDiagram
    participant C as Coordinator
    participant A as Inventory shard
    participant B as Order shard
    C->>A: Prepare inventory update
    A-->>C: Prepared
    C->>B: Prepare order write
    B-->>C: Prepared
    C->>C: Record commit decision
    C->>A: Commit
    C->>B: Commit
```

A **saga** commits each step as a local transaction. Reserve inventory, then try to create the order. If the order step fails, a **compensating action** releases the reservation. Other requests may see the reservation before the saga finishes. Compensation can fail and need a retry. It can also leave a valid business result different from the original state, such as a record of the attempt. Make steps and compensation idempotent.

Use 2PC when an operation needs a shared commit decision and the database supports its coordination cost. Use a saga when the business accepts intermediate states and can compensate. You can also change the data or the operation so it fits within one shard. Sharding removes the assumption that a local ACID transaction can cover all rows. CQRS, CDC, and event sourcing address different read, integration, and history needs once a simpler database design reaches its limits.

---

## Trade-offs and when to use what (summary)

Start with the requirement your current design cannot meet. A small database that needs cross-row transactions may benefit from a larger primary. A 2,000-tenant platform that needs to contain a bad deploy to 100 tenants may need separately deployable cells. The capacity, latency, and failure targets determine how much complexity to add.

| Requirement | First choice | What to account for |
| --- | --- | --- |
| Keep cross-row transactions simple as load grows | Scale the database up and use multi-AZ for availability | The machine has a ceiling, and the primary still limits writes. |
| Make app capacity elastic | Scale stateless replicas behind a load balancer | External state and downstream dependencies must keep up. |
| Distribute high-throughput flows, non-HTTP traffic, or encrypted connections with TLS pass-through | L4, such as NLB or a Maglev-style system | The balancer cannot route by HTTP content. |
| Route by path, run canaries, control retries, or apply a WAF | L7, such as ALB, Envoy, or NGINX | Parsing and often terminating TLS add work. Retries need safe operation semantics. |
| Spread variable or long-lived work | Least connections when connection counts represent load, or P2C with a suitable signal | The load signal can be stale or miss expensive work. |
| Keep keys on stable owners | Consistent hashing with virtual nodes | Membership changes still move some keys. One popular key can still overload its owner. |
| Remove faulty nodes quickly | Shallow active checks plus passive outlier detection | Thresholds balance detection time and false ejections. |
| Reuse shared responses and cut origin load | CDN for cacheable HTTP responses, application cache for repeated data reads | Freshness rules, invalidation, and refill bursts need a plan. |
| Recover global traffic quickly from some network failures | Provider-operated Anycast with a geographic policy when needed | BGP chooses paths and can move long-lived flows. |
| Contain cost for regional disaster recovery | Health-checked DNS and an active-passive region | Cached answers, warm-up, and promotion increase recovery time. |
| Survive region loss or meet data residency needs | Start with active-passive when it meets those requirements | Asynchronous replication can lose recent writes. Active-active may need conflict handling. |
| Survive one AZ failure | Provision headroom across AZs, commonly three | The survivors must absorb the load immediately. The headroom costs money. |
| Limit one isolated failure to 5% of tenants | At least 20 evenly sized cells, with bounded deployment waves | More stacks, less shared spare capacity, and tenant migration work. |
| Scale database reads | Read replicas plus caching where freshness allows | Replicas can lag and cached entries can be stale. |
| Scale writes or storage beyond one node | Horizontal sharding | Cross-shard work and resharding get harder. |
| Give reads and writes different access patterns | CQRS with read stores fed by CDC or events | Read models can lag and add pipelines to recover. |
| Absorb a short spike in delay-tolerant writes | Bounded queue with a controlled drain rate | Some requests take longer to complete. |

For the 2,000-tenant platform, put 100 tenants in each cell and trial a deployment in one cell before expanding. A thin router keeps tenant placement on the request path simple. If a very large tenant fills its cell, move it to a cell with room or give it dedicated capacity. A smaller platform can start with a stateless app tier and protect its shared database until a measured capacity or isolation requirement calls for more distribution.

---

## Common interview follow-up questions

1. **The app tier scales, but the site still fails under load. What do you check?** Look for saturation in a shared dependency. Check database connections, query latency, and throughput. Protect it with connection limits and backpressure before choosing caches, replicas, or shards.
2. **What changes when you add a node to a consistent-hash ring?** On a simple ring, ownership changes only in the arc taken by the new node. With virtual nodes, it changes in several smaller arcs. Raising the divisor in `hash(key) % N` can remap most keys and send a burst of cache misses to the origin.
3. **How can a deep health check make an outage larger?** A shared dependency can make every node fail the same check. The balancer can eject nodes that could still serve cached or degraded responses.
4. **You need regional failover within 60 seconds, but clients reuse DNS answers for five minutes. What can help?** Provider-operated Anycast or a global entry point that can steer new connections without changing DNS. Measure end-to-end recovery, including detection, routing changes, and reconnects.
5. **When is affinity acceptable?** A WebSocket is pinned for the life of its connection. Optional affinity can help if it measurably warms a disposable local cache. Plan for uneven load, deploy draining, and loss of backend-local state.
6. **How do you contain a bad deploy to 5% of tenants?** Use at least 20 evenly sized, isolated cells and validate the release in one cell before expanding. Shuffle sharding helps limit overlap where tenants need multiple serving cells.
7. **Why might a user miss their own write on a replica?** The replica can lag the primary. Read from the primary or wait until a replica has applied the write's log position.
8. **How much of each AZ's capacity is in use before one of three equal AZs fails?** Each carries a third of peak and is sized for half. That uses about 66.7% of the capacity in each AZ.
9. **How do active-active regions repair concurrent writes after a partition?** Pick a rule that matches the data. Last-write-wins chooses one value, a CRDT combines defined operations, and an application merge applies business rules.
10. **Why put L4 in front of an L7 fleet?** L4 distributes connections across proxy instances. Each L7 proxy then makes decisions using the individual request or stream.
11. **How can you relieve database pressure before sharding?** Batch writes to cut per-write overhead. Queue delay-tolerant bursts at a controlled rate. Use caches where they eliminate read work, and partition independent domains when their transactions can stay local.
12. **How can batching improve throughput and increase latency?** Several writes share network and commit work. The first item can wait for the others to arrive.
13. **Why might adding servers flatten or reduce throughput?** Serial work caps ideal gains under Amdahl's Law. The Universal Scalability Law models contention and coordination that can grow as the fleet gets bigger.
14. **At 3,000 RPS and 40 ms average latency, how much work is in flight?** At steady state, Little's Law gives `3,000 × 0.04 = 120` requests on average, before a capacity margin.
15. **What protects a fleet during a 90-second, threefold spike?** Enforce a safe admission rate, shed low-priority work, and use bounded queues for work that can wait. Circuit breakers limit new calls to failing dependencies.
16. **Why can new gRPC backends sit idle after scale-out?** Existing HTTP/2 connections can stay on old backends. L7 stream balancing, client-side balancing, or a maximum connection age can create new placements.
17. **A popular CDN object expires everywhere at once. What protects the origin?** Coalesce requests for the same key so callers share a refill. Stagger expirations where possible and pre-warm popular content ahead of a known peak.

## References

Use the HTTP caching standard for freshness and cache directives. The operations references cover health checks, recovery, and isolation. The storage references cover replication and derived data.

- Amazon Web Services, “Reducing the Scope of Impact with Cell-Based Architecture,” AWS Well-Architected guidance.
- Amazon Builders' Library, “Workload isolation using shuffle-sharding.”
- Amazon Builders' Library, “Implementing health checks.”
- Kubernetes documentation, “Liveness, Readiness, and Startup Probes.”
- Martin Kleppmann, *Designing Data-Intensive Applications*, chapters on replication, partitioning, transactions, and derived data.
- Google, “Maglev: A Fast and Reliable Software Network Load Balancer,” NSDI 2016.
- Mirrokni, Thorup, and Zadimoghaddam, “Consistent Hashing with Bounded Loads,” arXiv 2016; SODA 2018.
- Envoy documentation, “Load balancing,” for weighted round robin, P2C least-request, and ring-hash behavior.
- Michael T. Nygard, *Release It!*, material on circuit breakers and failure isolation.
- AWS documentation for Elastic Load Balancing target health checks and fail-open behavior, Route 53 routing and health checks, EC2 Auto Scaling, and Global Accelerator.
- Envoy documentation for outlier detection and other upstream traffic-management policies.
- Mike Furr, Amazon Builders' Library, “Static stability using Availability Zones.”
- The Twelve-Factor App, “VI. Processes.”
- Alex Xu, *System Design Interview*, Volumes 1 and 2, and ByteByteGo material on load balancing and scaling.
- donnemartin/system-design-primer, sections on load balancing, caching, sharding, proxies, and DNS.
- ByteByteGo, Gaurav Sen, Hussein Nasser, and Jordan Has No Life video explanations on load balancing, consistent hashing, proxies, sharding, CQRS, CDC, and replication.
- IETF, [HTTP Caching (RFC 9111)](https://www.rfc-editor.org/rfc/rfc9111).
- IETF standard for TCP and receiver-window flow control. [Transmission Control Protocol (RFC 9293)](https://www.rfc-editor.org/rfc/rfc9293).
