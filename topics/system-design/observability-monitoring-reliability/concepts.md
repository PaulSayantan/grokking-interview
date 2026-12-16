# Observability, Monitoring and Site Reliability

The previous topic shipped the 200 ms timeline page with a 780 ms p99, while every service's dashboard showed a healthy average and nothing recorded what each hop cost for one request. [Distributed tracing and OpenTelemetry](#distributed-tracing-and-opentelemetry) settles it with spans: one record per hop, tied together by an ID that every hop passes on.

A checkout dashboard shows the error rate rising and the p99 latency at 800 ms. The chart proves that something is wrong. It cannot say which of 30 services is slow, which query, or which customers are affected, unless someone added those dimensions in advance. Every extra dimension, log line and stored trace also costs money and memory. Reliability work then adds a second question: how much failure the service may have before people stop shipping features, and who gets woken up when that allowance runs out. How do you collect enough telemetry to explain a failure nobody predicted, at a cost you can pay, and turn it into targets and pages that people act on?

> [!TIP]
> **Reading map.** About 59 minutes. The first nine sections cover what to collect and how to store it. If you already run Prometheus and know RED and USE, start at [SLI, SLO, SLA and error budgets](#sli-slo-sla-and-error-budgets), where the reliability half begins. [Graceful degradation and resilience patterns](#graceful-degradation-and-resilience-patterns) mostly recalls patterns that earlier topics built, so skip it if you have read those.

---

## Monitoring versus observability

*Used to decide which questions telemetry must answer before a failure and which only after, which sets later cost choices.*

*Used to decide which questions telemetry must answer in advance and which it must answer after the fact, which sets every cost choice later.*

Monitoring answers questions someone wrote down before the failure, and observability answers the ones nobody wrote down.

A dashboard can tell you that CPU is above 80% or that the error rate is above 1%, because someone chose those checks ahead of time. **Monitoring** is that practice: dashboards and alerts defined in advance for failure modes you already know.

Now suppose requests from Android users in Frankfurt on API v3 are slow, and only when the cart holds more than 20 items. No predefined chart has a cart-size axis. **Observability** is the property of a system that lets you answer that question from data you already collected, without shipping new code. A common way to put the difference: monitoring covers *known-unknowns*, and observability covers *unknown-unknowns*.

The answer has to come from telemetry you can slice by any dimension after the fact. A pre-aggregated counter such as `http_errors_total` tells you that errors went up and nothing more, because the per-request details were summed away before storage. A **wide event** keeps those details: one structured record per request with many attributes, for example 50 of them (user tier, region, build ID, feature flags, database shard, upstream service). Filtering those records by cart size answers the Frankfurt question without a redeploy. Data of this shape is high-dimensional, because each event has many attributes, and high-cardinality, because an attribute such as user ID takes millions of distinct values. Charity Majors argues for this shape: prefer wide events with many dimensions over many narrow pre-aggregated metrics.

Observability buys faster diagnosis of novel failures, which lowers MTTR, the mean time to recover that [fundamentals](/study/system-design/fundamentals-and-framework#availability-math-mtbf-mttr-and-the-cost-of-nines) defined. The gain is largest in microservices, where a failure is often an emergent interaction between services rather than one crashed machine. You pay in storage and indexing, and unbounded cardinality can bankrupt a metrics system, as the [metrics section](#metrics-counters-gauges-histograms-and-cardinality) shows. Lean on monitoring for a stable, well-understood system such as a single database or a batch job, where the failure modes can be listed and cheap dashboards cover them. Lean on observability for distributed microservices with high change velocity, novel failure modes and tight MTTR requirements. Modern practice does both: cheap aggregate metrics for alerting, and rich events and traces for investigation.

Choosing what to collect starts with where you watch from: inside the process, or from outside it as a user would.

---

## White-box versus black-box monitoring, synthetic monitoring and RUM

*Used to choose external probes that page on user-facing reachability and internal signals that explain the cause.*

*Used to decide which probes page on user reachability and which signals explain internal cause, so paging covers failures that happen before your code runs.*

A process can report healthy while every user gets an error, so you need probes from outside the process as well as signals from inside it.

Suppose a load balancer's TLS certificate expires at night. Every request fails at the edge, before it reaches your code, and your service's own metrics stay green because the service receives nothing to fail on. **White-box monitoring** reads the signals code emits about its own internals: queue depth, GC pauses, cache hit ratio, connection-pool waiters. Every white-box signal comes from your process, so it cannot see a failure that happens before the request reaches your code.

**Black-box monitoring** watches from outside, as a user would: it sends a request to the front door and checks what comes back, with no knowledge of internals. In the Google SRE framing, white-box tells you *why* the system is sick, and black-box tells you *whether users can reach it right now*. You need both, because they catch different failures. Black-box probes sit outside the boundary white-box cannot cross, so they catch DNS misconfiguration, a CDN outage, an expired load-balancer certificate, an unroutable region, and other third-party, network, TLS and edge failures.

Black-box telemetry comes in two forms, and each one exists because the other has a blind spot. At 3 a.m. real traffic can drop to zero, so a signal built from real user requests has nothing to report. **Synthetic monitoring** fills that gap with active probing: scripted robots call your endpoints on a schedule, from an uptime ping to a full scripted login-and-checkout journey, from several geographic vantage points. It answers whether the critical path is up right now, from Frankfurt, over the real internet. Because it runs with zero real traffic, it detects an outage before the first customer does. Its limit is the script: it tests only the journeys someone thought to write down, and it shows nothing about the actual population of users.

Now suppose one Android build in one region loads pages slowly. No script runs that build, so the synthetic probes stay green. **Real User Monitoring (RUM)** captures telemetry passively from real browsers and apps: actual page-load times, Core Web Vitals, JavaScript errors, broken down by device, geography and browser. It reflects the true user population, including that slow build. It reports only on paths users exercised, though, and it goes quiet exactly when traffic dies, which is when you most need a signal.

White-box signals and RUM give root cause and the real-population picture, and both are blind when the door is locked before anyone reaches your code. Synthetic probes give a constant heartbeat for up-or-down and external-dependency failures, and they tell you nothing about why, or about the long tail of real-user diversity. Page on a synthetic or black-box check that the user journey is up, as the outermost safety net. Use white-box signals and RUM to diagnose and to understand the real population. Relying on only one of them leaves a whole class of failure unseen.

Inside the process, telemetry takes three shapes with very different costs: metrics, logs and traces.

---

## The three pillars: metrics, logs, and traces

*Used to pick the signal for each job: metrics to detect and page, traces to localize, logs to explain the root cause.*

*Used to pick the signal for each job: metrics to detect and page, traces to localize the hop, logs to explain the root cause.*

Metrics tell you that something is wrong and page you, traces tell you where, and logs tell you why.

Return to the 800 ms p99. A metric shows the error rate up and the p99 latency at 800 ms, and an alert fires. A trace of one slow request shows the time going to the `payment-svc -> fraud-db` span. That service's logs give the cause: the `fraud-db` connection pool is exhausted, with N waiters. The three signals are complementary views of the same system:

- Metrics are numeric time series (counters, gauges, histograms). They are cheap and aggregatable, which makes them the basis for dashboards and alerts. They answer how much, how many and how fast, over time.
- Logs are discrete, timestamped event records with high detail, used for root-cause forensics. They answer what exactly happened at one moment.
- Traces record the causal path of one request across many services, with the timing of each hop. They answer where the time or the error went in the call graph.

```mermaid
flowchart TD
    METRICS["METRICS"] -->|"detects a problem"| M_OUT["error rate up, p99 latency 800ms"]
    METRICS -->|"alert fires, cheap, aggregate"| TRACES["TRACES"]
    TRACES --> T_OUT["the slow span is payment-svc -> fraud-db"]
    TRACES -->|"localize: which service/hop"| LOGS["LOGS"]
    LOGS -->|"root cause: exact error/context"| L_OUT["fraud-db: connection pool exhausted, N waiters"]
```

A correlation ID carried by all three signals for one request stitches them together; the [logging section](#structured-logging-and-correlation-ids) builds it. The three differ most in cost per unit and in how they fail at volume:

| Pillar  | Data shape          | Cost per unit | Cardinality risk | Query pattern            | Retention typical |
|---------|---------------------|---------------|------------------|--------------------------|-------------------|
| Metrics | Numeric time series | Very low      | High (labels)    | Aggregate over time      | 13-15 months      |
| Logs    | Text/JSON events    | Medium-high   | Low-medium       | Search / filter          | Days-weeks        |
| Traces  | Span trees          | High (raw)    | Medium           | Per-request drill-down   | Days (sampled)    |

Metrics are the cheapest and most aggregatable signal, which makes them the place for alerting and SLOs. They are pre-aggregated, so per-request detail is gone, and you cannot slice by a dimension you did not add as a label. Adding labels raises cardinality. Logs carry maximum detail in any structure you like, and they are expensive at volume and slow to query at scale; unstructured logs are hard to correlate. Traces attribute latency across services better than either, and they are heavy. Almost every system samples them, so the trace for this specific incident may be gone.

The pillars are converging. OpenTelemetry treats all three as one set of signals. Vendors follow the same direction: Honeycomb builds on wide events, Grafana correlates metrics, logs and traces, and ClickHouse-backed stores increasingly derive metrics from events and link traces to logs automatically. Some practitioners argue that "three pillars" is dated and that the real unit is the wide event, which you can aggregate into a metric, read as a log, or connect into a trace.

Metrics stay the cheapest pillar until one label multiplies their series count, so their types and labels come next.

---

## Metrics: counters, gauges, histograms and cardinality

*Used to choose metric types that aggregate correctly and labels that stay bounded, so time-series storage stays affordable.*

*Used to choose metric types that aggregate correctly and labels that stay bounded, which keeps the metrics store from running out of memory.*

Each metric type answers a different question about a number, and each label multiplies the number of series you store.

A metric is a named number sampled over time and tagged with **labels**, the dimensions you filter and group by. For example, `http_requests_total{service="checkout", method="POST", status="500"}` counts failed checkout POSTs. The right type depends on how the value moves and on whether you must combine it across instances.

A **counter** only increases, as with requests served or bytes sent. It restarts from zero when the process restarts, so you query its *rate* with `rate()` and never read its absolute value.

A **gauge** goes up and down, as with queue depth, memory in use or temperature. You read its current value.

A **histogram** sorts observations such as request durations into buckets, which lets you compute percentiles (p50, p90, p99). Prometheus histograms use cumulative buckets, and `histogram_quantile()` computes the quantile at query time.

A **summary** computes quantiles in the client. It is cheaper to query and is *not aggregatable* across instances, because you cannot average percentiles. Prefer histograms whenever you need to aggregate across replicas.

Alert and set SLOs on percentiles such as p99 and p99.9. A mean latency of 50 ms can hide 1% of requests taking 2 s. [Fundamentals](/study/system-design/fundamentals-and-framework#tail-latency-percentiles-and-coordinated-omission) worked the fan-out arithmetic. If a page makes 100 *independent* backend calls, the probability that at least one call lands in the p99 tail is `1 - 0.99^100 ≈ 0.63`. That is about 2 in 3 renders (63%): fewer than "nearly every" render, and far more than the 1% intuition suggests.

At 250 calls the probability is `1 - 0.99^250 ≈ 92%`. This **tail amplification** is the classic Dean and Barroso result ("The Tail at Scale"), and it is why Google measures and optimizes the long tail rather than the average.

### What a label costs: series multiplication

Suppose an engineer adds `user_id` as a label to debug one customer. With 10M users and 5 other labels, each user creates its own set of series, tens of millions in total, and the time-series database (TSDB) runs out of memory. **Cardinality** is the number of unique label-value combinations, which equals the number of distinct time series. Each combination is a separate series stored in memory and in the index, so each new label multiplies the series count by its number of distinct values.

The rule follows from that multiplication: every label must be bounded and low-cardinality, such as status code, region, or the endpoint template `/users/{id}` rather than `/users/12345`. High-cardinality identifiers belong in logs and traces, which index them per event instead of creating a series for each value. More labels buy more query power, and the series count grows exponentially with them.

The histogram-or-summary choice has the same shape. Histograms aggregate across instances and let you change the quantile at query time. They cost more series, one per bucket, and their quantile accuracy depends on where the bucket boundaries fall. Summaries are cheap to query and accurate per instance and cannot be aggregated. Use a histogram for anything you will aggregate. How the numbers reach the store, by pull or by push, is a separate choice covered with [Prometheus](#prometheus-grafana-and-the-metrics-stack).

Metrics drop per-request detail by design, so that detail lives in logs, which need structure before anyone can search them.

---

## Structured logging and correlation IDs

*Used to make logs queryable and to join one request's logs and trace across every service by trace ID.*

*Used to make logs queryable, and to join one request's logs across services through the same trace ID that traces use.*

A log line becomes queryable when it is structured, and joinable across services when it carries the request's ID.

The line `"payment declined for user"` names no user, no reason and no request. Finding every such line takes a brittle regex that breaks when someone rewords the message. **Structured logging** emits each event as key-value pairs or JSON instead: `{"ts":..., "level":"ERROR", "trace_id":"abc", "user_tier":"gold", "msg":"payment declined", "err_code":"INSUFFICIENT_FUNDS"}`. Each field can be filtered and aggregated, so counting declines by `err_code` for gold-tier users becomes a query rather than a grep.

One user action can fan out across 30 services, and each service writes its own logs. Without a shared key, the logs from those 30 services cannot be joined, and the request's story is scattered noise. A **correlation ID** is that key: an ID generated at the edge, usually the API gateway, and propagated in headers (for example W3C `traceparent`) through every downstream call, so you can gather *all* logs for one request across all services. When the correlation ID is the `trace_id`, the same value connects the logs to the trace, and you can jump from a trace span straight to that span's logs.

At scale, applications log to stdout, and an agent or collector (Fluent Bit, Vector, the OTel Collector) ships the lines to a store: Elasticsearch/OpenSearch, Loki, ClickHouse, Splunk or CloudWatch Logs. Stores differ in what they index. Loki indexes only labels, which is cheap, and brute-forces the log body at query time. Elasticsearch indexes everything, which makes arbitrary search fast and storage expensive. Log levels (DEBUG, INFO, WARN, ERROR) and sampling control volume.

Structured logs are queryable, machine-parseable and correlatable, and they cost verbosity and discipline, because schema drift is real. Unstructured logs are easy to write and painful to operate at scale. Logging everything gives complete forensics, but at high volume logs cost 10x or more what metrics cost and can dominate the observability bill. Sample or aggregate high-volume INFO logs and always keep ERRORs. Dynamic sampling, keeping 100% of errors and 1% of successes, is common. Pick Elasticsearch/OpenSearch when investigation speed dominates, because full-text search is fast at high storage and compute cost. Pick Loki when volume and cost dominate and you mostly filter by labels, accepting slow ad-hoc search of log bodies.

> [!WARNING]
> Redaction is easy to file as a later cleanup step, and that is how personal data ends up in a 30-day log store. Logs are the top source of accidental PII and secret leakage. Structured logging makes field-level redaction possible, because a collector can mask or drop a named field before storage, and that redaction is a compliance requirement.

The trace ID joins a request's logs; the trace itself records how long each hop took, which is what the 780 ms timeline page was missing.

---

## Distributed tracing and OpenTelemetry

*Used to split one request's latency into per-hop spans and to supply the context that sampling, exemplars, and backend choice build on.*

*Used to split one request's latency into per-hop spans, which settles the 780 ms page and feeds the sampling and exemplar choices that follow.*

A trace splits one request's total time into per-hop records, so a 780 ms request shows which hop spent the time.

The timeline page from the previous topic shipped with a 780 ms p99 while every service's average looked healthy. An average over all requests hides the slow ones, and a per-service metric cannot say which downstream call made one particular request slow. What was missing is a record, for each request, of what every hop cost. The figure shows one 780 ms checkout request recorded that way.

```mermaid
flowchart TD
    root["Trace: checkout request (total 780ms)"]
    root --> edge["edge-gateway — 780ms"]
    edge --> checkout["checkout-svc — 740ms"]
    checkout --> cart["cart-svc — 40ms"]
    checkout --> payment["payment-svc — 520ms (culprit)"]
    payment --> fraud["fraud-db query — 480ms (slow span)"]
    checkout --> inventory["inventory-svc — 60ms"]
```

Each box is a **span**: one unit of work, such as an HTTP handler, a database query or an RPC, with a start time, a duration, attributes and the ID of its parent span. The root span is the edge request, and its children are downstream calls.

A **trace** is the tree of spans for one request. Read this one top-down: `checkout-svc` spent 740 ms, `payment-svc` spent 520 ms of that, and the `fraud-db` query spent 480 ms inside `payment-svc`. The other two children took 40 ms and 60 ms, so the slow span is the fraud query. A trace answers "where did the 780 ms go?" and "which service returned the error?" in a call graph too large to hold in your head.

The tree exists only if each service knows which trace and which parent a call belongs to. `payment-svc` creates its span in its own process. Unless the incoming call tells it the trace ID and the caller's span ID, its span floats free and the tree breaks at that hop. **Context propagation** passes the `trace_id` and `span_id` across every process boundary along with the call. So the answer to what a request must carry through every hop is its trace ID and its parent span ID.

The **W3C Trace Context** standard carries those IDs in the `traceparent` and `tracestate` HTTP headers, and it is the modern portable format; the older B3 headers did the same job for Zipkin.

Downstream services sometimes need request context that is not timing, such as the tenant a request belongs to, so they can tag their own telemetry. **Baggage** propagates arbitrary key-value pairs, for example `tenant_id`, alongside the trace. It travels in headers to every hop, so keep it small and free of sensitive values.

Instrumenting 30 services with each vendor's own agent ties every service to that vendor. **OpenTelemetry (OTel)** is the vendor-neutral CNCF standard, formed by merging OpenTracing and OpenCensus, for generating traces, metrics and logs. Per-language SDKs and auto-instrumentation emit spans. OTLP is the wire protocol. The OTel Collector is a pipeline of receivers, processors and exporters that ingests, batches, filters, samples and fans out telemetry to backends such as Jaeger, Zipkin, Tempo, Datadog, Honeycomb and X-Ray. Because applications talk only to the Collector, you can swap Jaeger for Datadog without touching application code.

```mermaid
flowchart LR
    sdk["SDKs / auto-instrumentation"] -->|"OTLP"| recv["Collector receivers"]
    recv --> proc["Collector processors: batch, filter, sample"]
    proc --> exp["Collector exporters"]
    exp --> backends["Jaeger, Zipkin, Tempo, Datadog, Honeycomb, X-Ray"]
```

### What tracing costs: overhead, lock-in and backends

The 780 ms trace above holds six spans, and a request that touches 30 services produces at least 30, each with timestamps and attributes, on every request. Tracing gives cross-service latency attribution and dependency mapping that metrics and logs cannot give, and it ends "it's not my service" finger-pointing. The price is instrumentation effort, which auto-instrumentation reduces, and performance overhead from context propagation and span creation. The larger price is cost: raw traces are huge, so you sample them, as the next section describes, and you may miss the incident's trace.

OTel avoids lock-in and unifies the signals. It is younger and more do-it-yourself, and you run the Collector yourself. A proprietary agent such as Datadog's is turnkey, locks you in, and bills aggressively. The modern default is to instrument with OTel and export wherever you like.

Backends differ in what they index. Zipkin is the simplest and oldest. Jaeger is the CNCF standard, with a richer UI and adaptive sampling. Grafana Tempo stores traces in object storage, which is very cheap, with minimal indexing. The cheapest way in is a trace ID from logs, metrics or exemplars, and TraceQL search covers the rest at a higher query cost.

Raw traces are the heaviest signal, so most of them are dropped on purpose, and the question becomes when to decide which ones to keep.

---

## Sampling: head-based versus tail-based

*Used to keep rare error and slow traces while dropping most healthy ones inside a fixed pipeline budget.*

*Used to keep the error and slow traces that matter while dropping most healthy ones, within a fixed pipeline budget.*

Deciding before a trace finishes is cheap and blind to errors, and deciding after it finishes keeps the errors at the price of memory.

Keeping every trace at scale, millions per second, is prohibitively expensive and mostly redundant, because 99% of requests are healthy and look alike. **Sampling** keeps a representative or interesting subset.

The cheapest place to decide is the root span, when the request arrives. **Head-based sampling** decides there, before the outcome is known, usually probabilistically by hashing the trace ID (keep 1%, for example). The decision is deterministic on the trace ID, and the root's decision also travels downstream in the `traceparent` sampled flag. When every service honors the flag or hashes the same trace ID, either the whole trace is kept or none of it, and no trace is broken. It is cheap, simple and stateless, and it runs in the SDK. Its blind spot follows from its timing: it decides before it knows whether the request errored, so it cannot keep all errors, and it drops most of the rare, interesting traces.

Suppose instead you must store every trace that contains an error, and errors are rare. A 1% head sample keeps about 1 in 100 of them. **Tail-based sampling** waits: it buffers all spans of a trace until the trace completes, then decides on the whole trace, keeping it if it errored, if its latency exceeded p99, or if it touched a specific tenant. It runs in the Collector and is stateful, and it captures the interesting traces. The Collector must hold all in-flight spans in memory and reassemble traces across nodes, which is expensive and hard to operate at scale, and the decision is delayed until the trace ends.

| Aspect            | Head-based (probabilistic)     | Tail-based                          |
|-------------------|--------------------------------|-------------------------------------|
| Decision time     | At trace start                 | After trace completes               |
| Keeps all errors? | No                             | Yes (can)                           |
| Cost              | Low, stateless                 | High, stateful buffering            |
| Where             | SDK / any pipeline stage       | Collector cluster                   |
| Broken traces     | Never                          | Possible if spans routed to diff nodes without consistent-hash on trace id |
| Best when         | Uniform traffic, cost-sensitive| Need to catch rare errors/slow tails|

A common production pattern combines them: head-sample aggressively to protect the pipeline, then tail-sample in the Collector to keep the error and slow traces. The OpenTelemetry docs describe this pairing for very high-volume services. The tail stage sees only what the head stage kept, so its guarantee to keep every error covers only traces the head sampler passed.

### Where tail sampling breaks: split traces and the trace you need

Spread tail sampling over 10 Collector instances behind a plain load balancer, and the spans of one trace land on different instances. No instance sees the whole trace, and each decides on a fragment, which is the table's "Possible" broken-trace row. One Collector cannot hold every in-flight span for a large system, so a fleet is unavoidable. The fix is a routing step that hashes the trace ID, so every span of one trace reaches the same instance.

A second gap remains. A dashboard shows a p99 spike, and the trace you need to explain it was dropped by head sampling. An **exemplar** closes that gap: a concrete `trace_id` attached to a *specific sample inside a histogram bucket*, for example one of the requests that landed in the p99 latency bucket. Exemplars are a first-class Prometheus and OpenTelemetry feature. Clicking the spike jumps straight to an actual slow trace for that spike.

Exemplars survive sampling because the kept trace is the one the metric links to. OpenTelemetry's default exemplar filter, `TraceBased`, makes a measurement eligible only when it is recorded inside a sampled trace. Prometheus stores exemplars only when started with `--enable-feature=exemplar-storage`; it is off by default. The link holds only while the trace is stored, so a tail sampler that later drops that trace as healthy leaves its exemplar pointing at nothing.

Sampling decides which data survives; deciding which measurements to look at first is the job of three checklists.

---

## RED, USE, and the Four Golden Signals

*Used to choose the first metrics for every service and every resource, exposing user pain and emerging saturation.*

*Used to choose the first metrics for every service and every resource, so both user pain and a saturated resource show up.*

RED watches a service from the user's side, USE watches each resource from the machine's side, and the Four Golden Signals add saturation to RED.

Checkout's error rate rises while every CPU sits well below its limit: a request-level view sees the pain, and a machine-level view sees nothing. Reverse it, with a connection pool full of waiters while requests still succeed, and the machine-level view sees the problem first. The three checklists below answer one question, what to measure first, and they are complementary lenses rather than competitors.

**RED**, from Tom Wilkie, measures three things for every request-serving service: Rate (requests per second), Errors (failed requests per second, or the error ratio) and Duration (the latency distribution, as percentiles). RED is the customer's view of a service, and it maps directly to SLIs. Applied uniformly to every microservice, it gives a consistent operational view.

**USE**, from Brendan Gregg, measures three things for every resource (CPU, memory, disk, network, connection pools): Utilization (the percentage of time the resource was busy), Saturation (extra work it cannot service yet, such as run-queue length or queue depth) and Errors (error events for that resource). It finds the saturated resource behind a bottleneck. Gregg reports that it "solves about 80% of server issues with 5% of the effort."

Google SRE's **Four Golden Signals** are Latency, Traffic, Errors and Saturation, which is RED plus saturation. It is the most quoted checklist for user-facing services.

Use RED or the Golden Signals for request-driven services and SLOs, the outside-in view. They will not name the bottleneck resource. Use USE for infrastructure and for stateful or queue-driven systems, the inside-out view. It will not tell you whether users are unhappy. RED is weak for batch, streaming and queue workers, which have no requests; there, measure queue lag or [consumer lag](/study/system-design/message-queues-and-async#consumer-groups-offsets-backpressure-and-consumer-lag), throughput, and USE on the workers. The usual combination is RED at the service boundary and USE on its resources, which catches both "users are seeing errors" and "the connection pool is saturated."

Those checklists need a system that collects, stores and queries the numbers, and in open source that system is usually Prometheus.

---

## Prometheus, Grafana and the metrics stack

*Used to decide how metrics are collected, queried, alerted on, retained, and scaled past one Prometheus server.*

*Used to pick how metrics are collected, stored, alerted on and scaled past one server, and what each step costs to run.*

Prometheus pulls metrics from each target, stores them locally and evaluates alert rules, and it needs other systems to scale past one server.

A checkout pod exposes its counters as plain text at a `/metrics` HTTP endpoint. **Prometheus**, the de facto open-source metrics system, is a pull-based time-series database: on a fixed interval it scrapes that endpoint and stores the samples locally. Grafana is the visualization and dashboard layer on top, and it reads logs and traces too.

```mermaid
flowchart LR
    app["app /metrics"] -->|scrape| prom["Prometheus"]
    prom --> tsdb["local TSDB (short-term)"]
    prom -->|"rules (recording/alerting)"| am["Alertmanager"]
    am --> notify["PagerDuty/Slack"]
    prom -->|remote_write| lts["long-term store (Thanos/Cortex/Mimir/VictoriaMetrics)"]
    prom -->|"query (PromQL)"| grafana["Grafana"]
    lts -->|"query (PromQL)"| grafana
```

Queries run in PromQL, Prometheus's query language, which computes `rate()`, aggregations and `histogram_quantile()` at query time. That flexibility has a cost: a dashboard panel computing a fleet-wide p99 recomputes it from raw samples on every refresh. A **recording rule** precomputes an expensive query on a schedule and stores the result as a new series.

Alerting rules evaluate in Prometheus too. One failing database can trip the same alert on every pod that uses it, and dozens of pages for one cause is noise. **Alertmanager** receives the fired alerts and handles grouping, deduplication, silencing and routing to PagerDuty or Slack.

A single Prometheus is vertically limited and non-HA: its history fits on one server's disk, and when that server dies its alerts stop. Thanos, Cortex, Grafana Mimir and VictoriaMetrics, fed by `remote_write`, add long-term retention, global query across many Prometheus instances and HA, and Thanos also downsamples. Thanos, Cortex and Mimir keep long-term data in object storage.

### What each choice costs: pull, scale-out and managed services

Prometheus pulls. Pull gives simple service discovery and central configuration, plus free liveness detection: a failed scrape means the target is down. Pull struggles with short-lived jobs, serverless functions and clients behind NAT or firewalls, and the Prometheus Pushgateway exists as an awkward bridge for them. Push (StatsD, OTLP push, Pushgateway) handles batch jobs, serverless and edge workloads. It shifts burst handling and authentication to the receiver, which must absorb bursts, and it loses the free "target down" signal. Pick pull for long-lived services in a cluster, and push for ephemeral, batch, serverless and edge workloads.

A local Prometheus is simple and low-latency, and it caps retention and has no HA or global view. The horizontally scalable options add operational complexity and object-storage latency, and in return give retention of a year or more, multi-tenancy and deduplication. Pick plain Prometheus for a single cluster or team, and Mimir or Thanos for org-wide, long-retention, HA metrics.

Self-hosting is cheaper at scale and avoids lock-in, and it is real operational load, because you are now running a stateful, cardinality-sensitive distributed database. Managed services (Grafana Cloud, Amazon Managed Service for Prometheus, Datadog) are turnkey, and their per-series or per-ingest billing can dwarf the infrastructure cost.

With the numbers collected, the next question is what target they should meet and how much failure that target allows.

---

## SLI, SLO, SLA and error budgets

*Used to turn request counts into an SLI, a target, and an error budget whose remaining allowance drives release policy and alerts.*

*Used to turn request counts into an SLI, a budget and a remaining allowance, which burn-rate alerts and launch freezes then act on.*

An SLO turns into a count of failures the service may spend, and the count left decides whether to ship features or fix reliability.

Over a 28-day window a service handled 1,000,000,000 requests, and 700,000 of them returned 5xx. [Fundamentals](/study/system-design/fundamentals-and-framework#sla-slo-sli-and-error-budgets) defined the three terms: the SLI is measured, the SLO is the target for it over a window, and the SLA is the contract that adds consequences. Here they become numbers. Measure the SLI as a ratio of good events to valid events, for example "fraction of HTTP requests served < 300ms and non-5xx," and prefer percentiles over averages. The SLO is an internal goal such as "99.9% of requests succeed over 28 days." The SLA adds refunds or penalties for missing it, and the test is "what happens if we miss it?" If money changes hands, it is an SLA. Keep the internal SLO stricter than the SLA, as a safety margin.

Written in PromQL, the availability SLI is the fraction of non-5xx requests over the 28-day window:

```promql
sum(rate(http_requests_total{status!~"5.."}[28d]))
  /
sum(rate(http_requests_total[28d]))
```

Plug in the counts. Good = 1,000,000,000 − 700,000 = 999,300,000.

- SLI = 999,300,000 / 1,000,000,000 = 0.99930 = 99.93%.
- SLO = 99.9%, so the allowed failures = 0.1% × 1,000,000,000 = 1,000,000, the total error budget for the window.
- Failures used = 700,000. Budget consumed = 700,000 / 1,000,000 = 70% of the 28-day budget. The service is *meeting* the SLO (99.93% ≥ 99.9%) and has already burned 70% of its budget with a week still to go. Read the counts as a window budgeted for 1,000,000,000 requests, with 700,000 failures reached on day 21.

That last number is what the burn-rate alerting section acts on. Spending 70% with time left is a slow burn that deserves a ticket, and it does not deserve a page. This is how an abstract good/total ratio turns into a concrete decision between reliability and feature velocity.

The budget is `error_budget = 1 - SLO`. A 99.9% SLO permits 0.1% failures. Over 30 days that is about 43m 12s of allowed downtime; 99.99% allows about 4m 19s, and 99.999% about 26s. The budget links reliability to velocity: while budget remains, ship features fast; when it is exhausted, freeze risky launches and spend engineering time on reliability. Product and SRE own that policy jointly, so "how reliable?" is settled by data instead of argued from conviction.

The nines, as downtime per 30-day month and per year:

| Availability | Downtime / month | Downtime / year |
|--------------|------------------|-----------------|
| 99%   (2 nines) | ~7.2 h    | ~3.65 days |
| 99.9% (3 nines) | ~43.2 min | ~8.76 h    |
| 99.99%(4 nines) | ~4.32 min | ~52.6 min  |
| 99.999%(5 nines)| ~25.9 s   | ~5.26 min  |

### What the target costs: extra nines and over-achievement

Each extra nine cuts the monthly allowance by a factor of ten, from 43.2 minutes to 4.32, and the cost of meeting it rises steeply. An extra nine typically requires multi-region deployment, more redundancy, and heroics. Do not buy nines users cannot perceive: if the client network is 99.9% available, a 99.999% backend is invisible to them. Set SLOs from what users need, not from the service's current best-case performance.

An SLO that is too tight fires alerts constantly, keeps the budget red, burns the team out and freezes velocity. An SLO that is too loose leaves users unhappy while the dashboards stay green. Keep few SLOs, and make each one defensible: too many SLOs dilute focus, and no one can defend them. Start loose and tighten over time.

> [!WARNING]
> Beating the SLO every month looks like free reliability, and it creates a hidden dependency. Users build on the availability you deliver, not the one you promised, so they come to rely on it. Google's Chubby lock service introduced planned outages because it was overly available, which flushed out services that had wrongly assumed it would never go down. Advertise conservatively and keep a margin.

A budget helps only if someone hears when it is burning fast, and a static error threshold hears either too much or too little.

---

## Alerting: symptom versus cause, and burn-rate alerts

*Used to page only when the error budget burns fast enough to need a human now, and to route slow burns and causes elsewhere.*

*Used to page only when the error budget is burning fast enough to need a human now, and to send slower burns to tickets.*

Page on symptoms that burn the error budget fast, and send causes and slow burns to tickets and dashboards.

An alert should mean that a human needs to act now. It fails in two directions: it misses a real problem (low recall), or it fires on noise (low precision). Noise is the dangerous one, because a team paged too often starts ignoring pages and misses the real one. That failure is **alert fatigue**.

A node's CPU reaches 90% during a batch job while every request still succeeds, and a CPU alert wakes someone for nothing. Alert on symptoms users feel, such as a rising error ratio or latency SLO burn, rather than on causes such as CPU at 90%, a full disk or one pod restarting. High CPU may be fine while users are happy. A symptom alert catches a problem whatever its cause and generates far fewer false pages. Keep cause signals for dashboards and investigation: page on symptoms, ticket or dashboard the causes.

A static threshold on the error rate fails in a measurable way. Take a 99.9% SLO over 30 days and a rule that pages when the error rate over the previous 10 minutes reaches 0.1%. One such page fires on an event that consumes only 0.02% of the monthly budget. The SRE Workbook notes that this rule could fire 144 times a day, every day, without anyone acting, while the service still meets its SLO. Tighten the threshold and it stays noisy; loosen it and it misses a slow burn.

Alert on how fast the budget is being consumed instead. Burn rate, as [fundamentals](/study/system-design/fundamentals-and-framework#slo-windows-error-budgets-and-target-costs) introduced it, compares the current bad-event rate with the rate the SLO can sustain. A burn rate of 1 exhausts the budget exactly at the end of the SLO window. A burn rate of 14.4 exhausts it in about 1/14.4 of the window, roughly 2 days of a 30-day window. Equivalently, it burns about 2% of the budget in a single hour, which is why the table below pairs 14.4x with 2% consumed over a 1-hour window.

### Where one window breaks: multi-window, multi-burn-rate

A 1-hour window at 14.4x pages within the hour of a sharp outage. After the errors stop, the hour's average stays above the threshold, so the alert keeps firing for up to an hour. **Multi-window, multi-burn-rate alerting**, the pattern the SRE Workbook recommends, pairs each long window with a short one, about 1/12 of its length, and fires only when both exceed the burn rate. The long window shows that enough budget burned to matter. The short window confirms that the burn is still happening, which kills false positives and resets fast: in the workbook's example the alert stops 5 minutes after the errors stop, rather than 60.

Several burn rates run side by side, so a severe burn pages fast and a gentle one opens a ticket. The recommended starting point for a 99.9% SLO:

| Severity | Long window | Short window | Burn rate | Budget consumed |
|----------|-------------|--------------|-----------|-----------------|
| Page     | 1 hour      | 5 min        | 14.4      | 2%              |
| Page     | 6 hours     | 30 min       | 6         | 5%              |
| Ticket   | 3 days      | 6 hours      | 1         | 10%             |

A static threshold is simple to reason about, and it forces a choice between noisy (tight) and blind to slow burns (loose). Burn-rate alerts balance precision, recall, detection time and reset time, at the cost of more parameters to tune and a model people must learn. Page only for user-impacting events that need action now, because over-paging is the leading cause of on-call burnout. Anomaly-detection and ML alerts catch unforeseen patterns, and they produce many false positives and are hard to explain during an incident. Use them sparingly, with SLO-based symptom alerts as the paging backbone.

Alerts tell people when to act; health checks tell machines, and a load balancer acting on a badly designed check can remove a whole fleet.

---

## Health checks and probes

*Used to separate restart, routing, and startup decisions so a shared-dependency failure does not take out the whole fleet.*

*Used to let Kubernetes restart wedged processes and route around unready ones, without turning a shared-dependency blip into a fleet outage.*

A probe that checks a shared dependency can fail every instance at once, so keep liveness local and make readiness about this instance alone.

A shared database blips for 10 seconds. Every service instance runs a readiness probe that does a deep database check, so every instance fails at the same moment and the load balancer pulls the entire fleet. The database recovers in 10 seconds, and the outage lasts until the probes pass again. [Scalability](/study/system-design/scalability-and-load-balancing#health-checks-and-failover) introduced liveness and readiness checks for load-balancer membership. Kubernetes formalizes three probe types, each answering a different question:

- Liveness asks whether the process is wedged. A failed liveness probe *kills and restarts* the container.
- Readiness asks whether the instance can serve traffic right now. A failed readiness probe *removes it from the load balancer* without killing it, which suits warm-up, or a dependency that is temporarily down.
- A **startup probe** asks whether a slow-starting app has finished booting. It gates liveness and readiness, so slow starters are not killed prematurely.

A shallow check returns 200 if the process is up. A deep check also verifies dependencies, such as whether the database and the cache are reachable. Deep readiness checks give accurate routing and carry the trap the opening showed: when a shared dependency blips and every instance's deep check fails at once, the load balancer pulls the whole fleet and a minor blip becomes a total outage. This is a correlated, cascading failure built from health checks.

> [!WARNING]
> Pointing liveness at the database looks like extra safety, and it is a classic outage cause. If a liveness probe depends on a downstream, or has too tight a timeout, a downstream slowdown makes Kubernetes restart-loop the whole fleet and amplifies the incident. Keep liveness shallow and local, and keep readiness to this instance's own ability to serve.

A shallow readiness check is safe and may route to a broken instance; a deep one routes accurately and risks fleet-wide removal. The mitigation is to make readiness reflect *this instance's* ability to serve: its own connection pool, warm-up state and loaded config count, and a shared database does not. When the shared dependency is down, the instance keeps serving what it can, fails open, or sheds load, because an error response for some requests beats removing every instance for all of them. Probe frequency and timeout trade the same way: aggressive probes detect failures fast and add load and flapping, and lax probes are stable and slow to react.

Removing one sick instance is a single defense; keeping one sick dependency from spreading through the call graph takes several more.

---

## Graceful degradation and resilience patterns

*Used to choose which pattern stops which kind of failure spread, and when to fall back or fail open.*

*Used to recall which pattern stops which kind of spread, and to choose fail-open or fail-closed for each feature.*

A failing dependency spreads by holding its callers' threads and connections, and each resilience pattern except retries removes that fuel at one boundary.

Suppose `recommendations-svc` hangs. Each checkout page that calls it holds a thread until the call returns, which it never does. Within seconds the shared thread pool is full, and calls to `payment-svc` stall too, although `payment-svc` is healthy. Graceful degradation does not happen by accident: it comes from a small toolbox of patterns that keep one sick dependency from taking down the whole system. Picture the failure as a fire moving up the call graph, with callers' threads and connections as its fuel, and each pattern as a firebreak that removes fuel at one boundary. The picture stops working for retries, which add fuel unless backoff and a cap bound them.

Earlier topics built each pattern from its own failure case, and the [resilience deep-dive](/study/system-design/resilience-tradeoffs-deep-dive#circuit-breakers) takes them further. This section recalls what each one stops.

Timeouts come first. A caller with no timeout, talking to a hung dependency, ties up a thread or connection per request until its own pool is exhausted, and the outage propagates *upward*. Every network call needs a bounded timeout, as the [networking topic](/study/system-design/networking-and-protocols#timeouts-retries-with-backoff-and-jitter-and-circuit-breaking) set out.

In a call chain A -> B -> C, the timeout must *shrink* with depth, which makes it a **timeout budget**. If the user-facing budget is 1000 ms and A has already spent 200 ms before calling B, B gets at most about 800 ms, and C less again. A common bug is a leaf service with a longer timeout than its caller: the caller gives up while the leaf keeps working, wasting the capacity the timeouts were meant to protect. A propagated deadline carries the shrinking budget down the chain.

Retries help with a transient blip and hurt during an overload. Naive immediate retries let every caller add load at the worst moment; at three attempts per call the struggling dependency receives 3x its traffic, a retry storm that keeps it down. Wait an exponentially growing delay between attempts (for example 100 ms, 200 ms, 400 ms) plus random jitter, so retries from thousands of clients do not synchronize into a thundering herd. Cap total attempts, and never retry non-idempotent writes blindly.

A [circuit breaker](/study/system-design/networking-and-protocols#failing-fast-with-circuit-breakers-and-bulkheads) wraps a downstream call in a state machine. Closed passes calls through normally. When failures cross a threshold, it trips to Open, where calls fail immediately without touching the sick dependency, which gives it room to recover and frees the caller's threads. After a cool-down it moves to Half-Open and lets a few trial calls through; success closes it, and failure re-opens it. The breaker is what stops a slow dependency from consuming all of the caller's threads.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: failures over threshold
    Open --> HalfOpen: after cool-down
    HalfOpen --> Closed: trial calls succeed
    HalfOpen --> Open: trial call fails
```

A breaker trips on a failure threshold, and until it trips, slow calls still hold threads in the pool the caller shares across all its dependencies. A bulkhead, named after a ship's watertight compartments and covered in the [microservices topic](/study/system-design/microservices-monolith-api-design#resilience-patterns-circuit-breaker-bulkhead-backoff-and-jitter), gives each downstream its own bounded thread or connection pool. A hang in `recommendations-svc` then exhausts only its own small pool, and calls to `payment-svc` keep flowing, instead of one slow dependency draining a shared pool and stalling every endpoint.

[Load shedding](/study/system-design/scalability-and-load-balancing#backpressure-and-load-shedding) handles total overload. When the service is over capacity, it rejects a fraction of requests fast, with HTTP 429 or 503, to protect the rest, because serving 80% of traffic well beats melting down and serving 0%. Shed low-priority work first: drop the recommendations widget and keep checkout.

Backpressure moves the overload to the edge. Instead of accepting unbounded work, the system signals upstream to slow down, with bounded queues that block or reject when full, or gRPC and reactive flow control. The excess load then reaches the edge, where it can be shed cheaply, rather than growing queues without bound deep inside the system.

### What each pattern costs: amplification, false trips and fail-open

At three attempts per call, a dependency already at its limit receives up to 3x its normal load. Retries trade availability against amplification. They mask transient faults and raise the success rate, and every retry multiplies load, which is the wrong thing during an overload. Combine them with circuit breakers and backoff plus jitter, and retry only idempotent operations. The condition that flips the decision: if the downstream is *saturated* rather than blipping, retries make it strictly worse, so shed instead.

Circuit-breaker sensitivity trades protection against false trips. A tight threshold trips early and protects the caller, and on a brief blip it fails requests that would have succeeded. A loose threshold rarely trips falsely and lets the caller bleed threads longer before it protects itself. Tune the threshold per dependency, by how critical that dependency is.

Load shedding is instant and drops user requests. Autoscaling preserves every request and takes minutes to warm up, which is useless against a sudden spike. Real systems shed to survive the seconds while autoscaling catches up.

When a dependency fails, choose per feature whether to fail closed or to [fail open](/study/system-design/rate-limiting-and-consistent-hashing#option-a-centralized-store-redis--memcached). A fraud check might fail closed and block the risky action, while a recommendations widget fails open and the page renders without it. The right default depends on whether the dependency is a safety gate or an enhancement.

Patterns contain a failure automatically, and people still have to respond to it, which takes owners, roles and a process.

---

## On-call and incident management

*Used to staff incident response sustainably, assign roles, and measure detection, acknowledgment, and recovery times.*

*Used to staff and run incident response so it stays sustainable, and to measure it by detection and recovery times.*

Sustainable on-call caps the incidents each shift must absorb, and a large incident needs separate people to coordinate, fix, communicate and record.

Google's SRE book measures one on-call incident, from root-cause analysis and remediation through the postmortem and bug fixes, at about 6 hours on average. A 12-hour shift therefore fits at most 2 incidents, so Google's guideline caps page volume at about 2 incidents per shift, leaving time to handle each one well. Someone must own production 24/7 and respond when alerts fire, and a structured process keeps the chaos of an incident from compounding.

Rotations come in two shapes. Follow-the-sun rotations hand off between regions so nobody is paged at night, which is humane at global scale and needs staff in several time zones. Single-region weekly rotations need fewer people and include night pages. Severity levels set the response: SEV1 is a major outage that pulls in everyone, SEV5 is minor, and the severity decides who is paged and how fast the incident escalates.

In a large incident, one engineer who is fixing the database, updating the status page, answering executives and keeping the timeline does all four badly. The **Incident Command System (ICS)** separates those roles. The Incident Commander coordinates and decides and does not fix. Operations or subject-matter leads fix. A Communications lead updates stakeholders and the status page. A Planning lead or Scribe records the timeline. One person doing all four is how incidents spiral.

Incident response is measured by four times: MTTD (time to detect), MTTA (time to acknowledge), MTTR (time to resolve or recover) and MTBF (time between failures). Observability mainly shortens MTTD and MTTR, because you detect faster and diagnose faster.

Escalating early costs coordination, and it keeps one tired engineer from thrashing alone; for anything user-visible and non-trivial, structure wins. Automated remediation, such as auto-rollback or auto-restart, cuts MTTR, and it can act on a false signal and *cause* an outage, or mask a real bug. Automate safe, well-understood mitigations such as rolling back a bad deploy or draining a bad host, and keep humans in the loop for ambiguous ones. Every alert should link a runbook, because runbooks speed response and reduce reliance on tribal knowledge. Stale runbooks are worse than none, so they need maintenance discipline.

When the incident is over, the team has to learn from it without giving anyone a reason to hide what happened.

---

## Blameless postmortems

*Used to turn an incident into owned, tracked system fixes while keeping people willing to report honestly.*

*Used to turn an incident into tracked fixes to the system, which works only when people report honestly what they did.*

A postmortem produces fixes only when people report honestly what they did, and they report honestly only when the analysis examines systems rather than individuals.

An engineer runs a command that drops a production table. In a team that punishes the engineer, the next person who makes a similar mistake hides it, and the organization stops learning. A **postmortem** is the written analysis after a significant incident: the timeline, the impact, the root causes, what went well and what went poorly, and concrete action items.

Blameless means the postmortem analyzes systems and contributing factors, and it assumes everyone acted reasonably given the information they had. Postmortems are triggered by criteria set in advance, such as a SEV threshold, data loss, customer impact or a manual mitigation. The analysis asks why the guardrail did not catch the mistake, why the alert did not fire, and why the deploy passed CI, rather than recording that person X ran the wrong command. Action items get owners and due dates and are tracked to completion. A postmortem whose follow-ups never get done is theater.

> [!WARNING]
> Blameless is often read as "nobody is accountable." Accountability remains, and it is directed at fixing the system and following through, not at punishing an honest mistake. Overcorrecting into "no one is ever responsible" loses urgency; the balance is accountability for follow-through, not for the honest mistake.

Depth costs senior time. A deep root-cause analysis, with techniques such as the 5 whys or causal analysis, takes hours of experienced engineers. Reserve full postmortems for high-severity or recurring incidents and write lightweight ones for the rest; a postmortem for everything causes fatigue and box-ticking. Mature organizations also reject the framing of "the one root cause." Complex outages always have multiple contributing factors, and fixing only the trigger leaves the latent conditions in place.

Postmortems learn from failures that already happened; chaos engineering causes small failures on purpose, to learn before a large one.

---

## Chaos engineering

*Used to prove redundancy, failover, and degradation by breaking one thing under a stop condition before a real failure does.*

*Used to prove that redundancy, failover, timeouts and degradation work, by breaking one thing on purpose under a stop condition.*

A failover path is proven only after it has been seen to work, so chaos engineering injects a controlled failure and checks that the system's healthy behavior holds.

A team has three replicas, a circuit breaker and a recommendations fallback, and has never watched any of them fire. **Chaos engineering** injects controlled failure, such as killing instances, adding latency, dropping packets, exhausting CPU, failing a dependency or black-holing an AZ, to *validate* that redundancy, failover, timeouts, retries and graceful degradation work, before a real outage runs the experiment for you. Netflix pioneered it with Chaos Monkey and the Simian Army, and the "Principles of Chaos" formalized it.

An experiment runs four phases. Define the **steady state**: a measurable output that shows normal behavior, such as orders per second within the normal band. Hypothesize that the steady state holds under a specific fault. Inject the fault, ideally in production, with a small blast radius, meaning a small share of users and systems the experiment can affect. Measure: if the steady state breaks, you found a weakness.

```mermaid
flowchart LR
    steady["Define steady state"] --> hyp["Hypothesize it holds under a fault"]
    hyp --> inject["Inject the fault, small blast radius"]
    inject --> measure["Measure steady state"]
    measure -->|"holds"| keep["Hypothesis survives: record it"]
    measure -->|"breaks or abort condition fires"| stop["Stop the fault, fix the weakness"]
```

Start in staging, with a small blast radius, an automatic abort or stop condition, and business-hours "game days." Tools include Chaos Monkey, Gremlin, AWS Fault Injection Service, LitmusChaos and Chaos Mesh.

Production experiments find *real* emergent failures, from real traffic, data and dependencies, that staging never reproduces, and they risk real customer impact. Limit that risk with a tiny blast radius, feature-flag kill switches, off-peak timing and strong observability to detect trouble and abort. Staging is safe and low-fidelity. Chaos also has a prerequisite: run it without good monitoring, or before you have redundancy, and it only causes outages you cannot explain. It validates resilience and is no substitute for building it. Continuous chaos, with Chaos Monkey always killing instances, keeps resilience honest and forces good design, and it needs mature guardrails. Scheduled game days are safer to adopt and better for organizational learning, and they give only point-in-time assurance.

Chaos tests whether capacity survives a lost instance; sizing that capacity in the first place is arithmetic.

---

## Capacity planning and back-of-envelope estimation

*Used to size compute, pools, and storage for peak load plus the loss of a failure domain.*

*Used to size instances, pools and storage for peak load plus failure headroom, and to show in numbers why logs get sampled.*

Size for peak load plus the loss of a failure domain, at a utilization low enough that queues stay short.

A service peaks at 10k req/s with 50 ms latency. By [Little's Law](/study/system-design/scalability-and-load-balancing#backpressure-and-load-shedding), `concurrency L = arrival rate lambda x latency W`, so the average number of in-flight requests is 10000 x 0.05 = 500 concurrent, and the thread and connection pools must be sized to hold them. Capacity planning answers how much hardware serves the projected load at the SLO, with headroom for spikes and failures.

Size for the peak, not the average. Peak is often 2-5x average: a daily peak factor of about 2-3x, plus seasonal spikes (Black Friday at 10x), drives sizing, and the plan covers peak plus headroom.

Never plan to 100% utilization. Keep enough instances that losing one (N+1) or a whole AZ (N+2, or lose-one-of-three) still serves peak, as [N+1 redundancy](/study/system-design/scalability-and-load-balancing#n-plus-one-redundancy-and-capacity-planning) set out. If you run 3 AZs and must survive one failing, each AZ runs at no more than about 66% of its capacity, so the other two can absorb its load. That idle third is the real cost of resilience.

Storage grows as `bytes/event x events/s x seconds x retention x replication`. For example, 1KB logs x 50k eps x 86400 x 30 days x 3 replicas ≈ 388 TB/month raw, which is exactly why you sample logs.

Aim for about 50-70% steady-state CPU, so bursts and failovers have room. Queues grow non-linearly with utilization: in an M/M/1 queue, latency grows as 1/(1-utilization), so latency explodes as utilization approaches 100%, and past 100% the queue grows without bound, as [fundamentals](/study/system-design/fundamentals-and-framework#queueing-saturation-and-littles-law) derived.

Static over-provisioning guarantees headroom and simple behavior, and it wastes money. Autoscaling saves cost and has lag, minutes to warm up, which is bad for sudden spikes. Keep a warm baseline plus burst autoscaling, and pre-scale for known events. Headroom also has a shape: bigger boxes reduce coordination and raise the blast radius of each failure, while more small boxes give finer failover granularity at higher overhead.

The 388 TB a month is one line of the telemetry bill, and the whole bill has a few dominant drivers and levers.

---

## Cardinality and the cost of observability

*Used to keep the telemetry bill below its diagnostic value through bounded dimensions, sampling, aggregation, filtering, and tiered retention.*

*Used to keep the telemetry bill below the diagnostic value it buys, by bounding labels, sampling, aggregating and tiering retention.*

At scale the telemetry bill can rival or exceed the production infrastructure bill, and series count, log volume and trace retention drive it.

Managed vendors bill per active time series. Add `user_id` with 10M values to one metric and you are billed for about 10M series where you had one, so a single unbounded label linearly multiplies the monthly invoice by its number of distinct values. The dominant cost drivers are cardinality (distinct metric series), log volume and trace retention. Controlling them without going blind is a core design skill.

One unbounded label, such as `user_id`, `request_id` or a `url` with IDs in it, can take a metric from thousands of series to millions. It runs Prometheus out of memory, and it multiplies a managed vendor's per-series bill. Vendors bill on active time series, ingested GB and events, so a single careless label can 10x a bill overnight.

Every cost lever removes or shrinks data before it is stored and billed, without losing what an investigation needs.

- **At the source:** bound labels as the [metrics section](#metrics-counters-gauges-histograms-and-cardinality) described. Keep only low-cardinality dimensions as labels, templatize URLs, and move high-cardinality IDs to traces and logs.
- **In the pipeline:** sample traces with head plus tail sampling, and sample logs dynamically, keeping all errors and 1% of successes. Pre-aggregate at the edge with the OTel Collector and recording rules to reduce series before storage. Drop or filter noisy, unused metrics and debug logs.
- **In storage:** tier retention and downsample. Keep raw data for days and, where the backend downsamples (Thanos does), 5m or 1h rollups for months. Keep recent data on hot SSD storage and old data on cheap object storage (Thanos, Mimir, Tempo).

The billing units differ by signal. Metrics bill per series, while logs and events bill per ingested GB, so the cheapest lever depends on which signal dominates your bill.

### What cutting costs: fidelity, flexibility and the vendor curve

Cut trace retention from 7 days to 1 and trace storage drops by about 86%, and an incident noticed on day 2 has no traces left to read. Fidelity against cost is the central tension. More dimensions, retention and traces give faster, deeper debugging and a lower MTTR, at higher cost. Under-instrument and you are blind during incidents, and MTTR explodes, which is *also* expensive; over-instrument and you burn cash on data no one queries.

Pre-aggregated metrics are cheap and fast for known questions, and they destroy the ability to ask new ones. Raw wide events keep that flexibility at higher cost. Honeycomb-style advocates keep raw events and sample them; Prometheus-style practice keeps cheap aggregates and accepts limited slicing. Sampling cuts cost, and you may lack the trace or log for *this* incident; tail-sampling errors and linking metrics to kept traces through exemplars reduce that risk.

The vendor cost curve bends the other way at scale. Managed vendors are cheap to start and painful at scale, because per-series billing punishes cardinality. Self-hosting flips the curve: high operational effort, and far cheaper per GB at large volume. Many organizations move from Datadog to self-hosted or ClickHouse-backed stacks once the bill dominates.

Several of these levers run in the OTel Collector, one of the newer patterns that push instrumentation lower and cheaper.

---

## Modern patterns: OTel pipelines, eBPF, and AI observability

*Used to place OTel, eBPF, columnar stores, and LLM telemetry by what each one sees and misses.*

*Used to place OTel pipelines, eBPF, columnar stores, LLM telemetry and per-cell tagging by what each one sees and what it misses.*

Instrumentation is consolidating into one standard pipeline and moving down into the kernel, and each move trades business context or privacy for coverage.

OpenTelemetry is becoming the universal standard: instrument once with the OTel SDK and export anywhere. The Collector becomes a central control plane for filtering, sampling, redaction, tail sampling and routing, which decouples applications from backends and lets you swap vendors freely. It is the strongly recommended modern default.

A team inherits 40 services in four languages with no instrumentation, and adding an SDK to each would take months. **eBPF** is a Linux kernel feature that runs small sandboxed programs on kernel events. Observability tools built on it (Cilium/Hubble, Pixie, Parca for profiling, and OpenTelemetry eBPF Instrumentation, formerly Grafana Beyla) capture network, syscall and even HTTP/gRPC telemetry *without code changes or sidecars*. They produce RED metrics and traces automatically. The approach is zero-code and low-overhead.

It also has limits. It is kernel-version-dependent and needs privileged access. It sees only what is visible at the syscall layer, so it cannot see the business context and attributes an application would add.

Columnar backends (ClickHouse-based SigNoz and ClickStack, and Tempo's Parquet blocks) store high-cardinality wide events cheaply. They drive the trend toward one store for logs, traces and metrics, and they undercut per-series vendor pricing.

An LLM feature's cost can double while its request rate stays flat, because the change is in tokens per request, which RED metrics do not record. GenAI applications need new signals: token usage and cost per request, prompt and response capture, latency and streaming (time-to-first-token), hallucination, quality and eval scores, retrieval quality for RAG, and guardrail triggers. OpenTelemetry has emerging GenAI semantic conventions, `gen_ai.*` attributes for the model, tokens and temperature. Tools include LangSmith, Langfuse, Arize Phoenix and OpenLLMetry. Capturing full prompts and responses is invaluable for debugging and evaluation, and it is a cost and privacy (PII) bomb, so sample and redact.

Now take a [cell-based](/study/system-design/scalability-and-load-balancing#cell-based-architecture) design with 20 cells, partitioned and isolated stacks. One cell fails every request, and the fleet-wide error rate reads 5%, which may look like a minor blip. Telemetry must be *tagged per cell*, so you can see per-cell health, run per-cell canaries and confirm that blast-radius isolation holds. Aggregate-only dashboards hide a single sick cell.

Auto-instrumentation, through eBPF or agents, gives about 80% coverage in minutes with no code changes, and it misses business-level context and custom spans. Manual instrumentation is precise and semantically rich, and it is real engineering effort. The modern default is auto-instrumentation for baseline RED and infrastructure signals, plus manual spans and attributes on business-critical paths. One unified store simplifies correlation and billing and may be weaker per signal than specialized tools. Separate best-of-breed tools are powerful individually and leave correlation to you, which is the problem OTel, the shared `trace_id` and exemplars solve.

Each section priced its own choices, and the next section lines them up with the condition that flips each one.

---

## Trade-offs and when to use what

*Used to look up each major choice in this file with its default and the condition that flips it.*

*Used to look up each choice in this file with its default and the condition that flips it.*

Each choice in this file has a default and a condition that flips it, and the signal to reach for depends on the question being asked.

| Question | Reach for |
|---|---|
| Alert, SLO or dashboard, cheap and aggregate | Metrics |
| Where in the call graph is the latency or error? | Traces |
| Exactly what happened and why, with full context | Logs, joined by `trace_id` |
| A question nobody anticipated | Wide events in a high-cardinality store |

| Decision | Default | Flips when |
|---|---|---|
| Sampling | Head sampling for uniform, cheap, cost-sensitive traffic | You must catch rare errors or slow tails: tail sampling. Usually both (head to protect the pipeline, tail to keep errors), plus exemplars |
| Push or pull metrics | Pull (Prometheus) for long-lived services in a cluster | Ephemeral, batch, serverless or edge workloads: push (OTLP, StatsD, Pushgateway) |
| Alerting | Page on symptoms (SLO burn); ticket or dashboard the causes; multi-window, multi-burn-rate as the paging backbone | Never page on raw resource metrics |
| SLO targets | Derive from user needs; keep the internal SLO stricter than the SLA; few defensible SLOs; start loose and tighten; keep a safety margin | Extra nines users cannot perceive: do not chase them |
| Metrics scale | Plain Prometheus for a single cluster or team | Org-wide, long-retention or HA: Thanos, Mimir, Cortex, VictoriaMetrics, or a managed service |
| Log store | Loki when volume and cost dominate and you filter by labels | Investigation speed dominates: Elasticsearch/OpenSearch. Unified high-cardinality: ClickHouse-backed |
| Build or buy | Managed vendor when starting out or at small volume (turnkey) | Large volume where the bill dominates: self-hosted OTel plus ClickHouse (cheaper per GB, high operational cost) |
| Instrumentation | eBPF or auto-instrumentation for baseline coverage, fast | Business-critical paths and custom context: manual OTel spans and attributes. Instrument with OTel either way to avoid lock-in |
| Health checks | Liveness shallow and local (restart only wedged processes); readiness reflects this instance's ability to serve | Never use deep checks that fail the whole fleet on a shared-dependency blip |
| Reliability or velocity | Govern with an error budget: budget remaining, ship | Budget exhausted: freeze and invest in reliability |

Taken together, the choices form one loop: telemetry detects and explains failures, SLOs and error budgets decide how much failure is acceptable, and incident practice turns each failure into a fix to the system.

---

## Common interview follow-up questions

- "Walk me through debugging a latency spike in a 30-service system using the three
  pillars." (metrics page -> trace localizes -> logs root-cause, joined by trace_id).
- "We generate 5M spans/sec and can't store them all. Design the sampling strategy."
  (head to protect pipeline + tail to keep all errors/slow + exemplars; cost math).
- "Our Prometheus keeps OOMing. What happened and how do you fix it?" (cardinality
  explosion from an unbounded label; bound/templatize labels, move IDs to traces/logs).
- "Design SLOs for a checkout service and an alerting strategy that won't fatigue on-call."
  (good/total ratio SLI, 99.9% SLO, multi-window multi-burn-rate, symptom alerts).
- "A shared DB blipped and the whole fleet went down even though the DB recovered in 10s.
  Why?" (deep readiness checks failed fleet-wide / correlated failure; fix probe design).
- "How do you decide between 99.9% and 99.99%?" (cost per nine, user-perceptible ceiling,
  dependency reliability, error-budget policy).
- "How would you observe a RAG/LLM feature?" (token cost, TTFT, retrieval quality, eval
  scores, prompt capture with redaction, GenAI semantic conventions).
- "Metrics vs logs vs traces for an SLO: which and why?" (metrics: cheap, aggregatable,
  the SLI computation lives here).
- "Push vs pull for a fleet of Lambda functions?" (push/OTLP; pull can't scrape ephemeral).
- "How do you run chaos safely in production?" (steady-state hypothesis, small blast
  radius, abort conditions, observability first).
- "Estimate the storage cost of retaining all logs for 30 days at 50k events/sec." (BOE:
  volume x retention x replication; motivates sampling).
- "What's the difference between blameless and no-accountability?" (accountable for
  systemic fixes/follow-through, not for the honest mistake).

## References

- Google, *Site Reliability Engineering* (the "SRE Book"), esp. "Service Level
  Objectives", "Monitoring Distributed Systems", "Being On-Call", "Postmortem Culture" —
  https://sre.google/sre-book/
- Google, *The Site Reliability Workbook*, "Alerting on SLOs" (multi-window multi-burn-rate)
  — https://sre.google/workbook/alerting-on-slos/
- Brendan Gregg, "The USE Method" — https://www.brendangregg.com/usemethod.html
- Tom Wilkie / Grafana, "The RED Method: how to instrument your services" —
  https://grafana.com/blog/2018/08/02/the-red-method-how-to-instrument-your-services/
- OpenTelemetry docs: Signals, Sampling (head vs tail), Collector, Trace Context —
  https://opentelemetry.io/docs/concepts/
- OpenTelemetry Metrics SDK specification, ExemplarFilter (default `TraceBased`) —
  https://opentelemetry.io/docs/specs/otel/metrics/sdk/
- W3C Trace Context standard — https://www.w3.org/TR/trace-context/
- Charity Majors et al., *Observability Engineering* (O'Reilly) — wide events,
  high-cardinality, monitoring vs observability.
- Martin Kleppmann, *Designing Data-Intensive Applications* — reliability, monitoring,
  fault tolerance concepts.
- Jeffrey Dean and Luiz André Barroso, "The Tail at Scale," *Communications of the ACM*,
  February 2013.
- Netflix, "Principles of Chaos Engineering" / Chaos Monkey & Simian Army —
  https://principlesofchaos.org/ ; https://netflixtechblog.com/
- Prometheus docs (data model, histograms, remote_write) — https://prometheus.io/docs/
- Prometheus feature flags, `exemplar-storage` —
  https://prometheus.io/docs/prometheus/latest/feature_flags/
- Kubernetes documentation, "Liveness, Readiness, and Startup Probes."
- Grafana Mimir / Loki / Tempo docs — https://grafana.com/docs/
- AWS Well-Architected — Operational Excellence & Reliability pillars;
  Amazon Builders' Library, "Instrumenting distributed systems for operational visibility"
  — https://aws.amazon.com/builders-library/
- OpenTelemetry GenAI semantic conventions —
  https://github.com/open-telemetry/semantic-conventions-genai
- ByteByteGo / Alex Xu, *System Design Interview* Vol 1 & 2 and blog (metrics/monitoring,
  observability) — https://bytebytego.com/
- eBPF observability: Cilium/Hubble, Pixie, OpenTelemetry eBPF Instrumentation (formerly Grafana Beyla) docs.
- YouTube: ByteByteGo ("Observability vs Monitoring", "SLI SLO SLA"), Hussein Nasser
  (tracing/logging), Gaurav Sen (system design), "Jordan has no life" (SRE/observability
  interview walkthroughs).
