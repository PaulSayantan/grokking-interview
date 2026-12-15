# Microservices, Monolith and API Design

The previous topic ended on a mobile retry: a second `POST /charges` carrying `Idempotency-Key: 7f3a` arrives while the first request with that key is still uncommitted. [Pagination, filtering and idempotency keys](#pagination-filtering-and-idempotency-keys) settles what the server returns to that retry and what it must store beside the key.

The 200M-DAU timeline could ship as one deployable unit: posting, the 80,000-per-second peak of timeline reads, search and notifications in one codebase, one build and one database. A call from posting to notifications is then an in-process function call that takes nanoseconds, cannot get lost and can share a transaction. Split the four into services and that call becomes a network hop measured in milliseconds that can fail halfway. Each team gains its own deploy, and the system gains a pipeline, a dashboard and a pager per service. Microservices move complexity out of one large codebase and into the network and operations. When is that move worth its price, and how should the resulting services and their APIs be shaped?

---

## Monolith vs microservices vs modular monolith

*Used to choose the starting deployable shape, and to judge when independent services are worth their distributed-systems cost.*

Independent deployability is the property that separates microservices from a monolith, and it holds only while each service keeps its data private.

Picture the 200M-DAU timeline built as one codebase, one build and one process, possibly running as many replicas behind a load balancer and usually backed by one database. That shape is a **monolith**, a system that ships as one deployable unit. A change to search ships together with every other change, so a broken notifications build blocks the search team's release.

The opposite shape splits the system into many small services, each deployed on its own schedule and each owning its own data. That shape is **microservices**: independently deployable services, each with private data.

Between the two sits a shape that gets less attention than it deserves. It ships as one deployable unit, but its internal module boundaries are strictly enforced. Modules talk through clear interfaces and never reach into each other's tables, so the system could be split later. That middle shape is the **modular monolith**.

```mermaid
flowchart TD
    subgraph Monolith
        M["orders, users, payments, ship (one process)"]
        MDB[("one DB")]
        M --> MDB
    end
    subgraph "Modular monolith"
        MM["[orders] [users] [pay] [ship] (1 deploy, enforced module APIs)"]
        MMDB[("one DB")]
        MM --> MMDB
    end
    subgraph "Microservices (independent deploy + data)"
        MSO["orders"] --> MSODB[("DB")]
        MSU["users"] --> MSUDB[("DB")]
        MSP["pay"] --> MSPDB[("DB")]
    end
```

Independent deploys break as soon as two services share tables. Suppose search and posting both read and write one `posts` table. A column rename in posting now breaks search at runtime, so the two services must ship together. The fix keeps each service's data private, so no other service reads its tables directly. That rule is **database-per-service**, and it is what makes independent deployability possible.

Services that share a database anyway form a **distributed monolith**: they pay the operational cost of microservices and keep none of the benefits.

The split also changes every call between modules. In a monolith, module A calls module B with an in-process function call, which takes nanoseconds, is reliable and can join a transaction. In microservices the same call becomes a network hop, which takes milliseconds, can fail and has no shared transaction. That difference is the **distributed-systems tax**, the cost each boundary adds because a local call became a remote one.

Amazon, Netflix and Uber run thousands of services, and all three started as monoliths and split under scaling pressure. Shopify, GitHub and Stack Overflow still run large, successful monoliths or modular monoliths. Shopify moved to a modular monolith, which it calls componentization, in place of microservices. Segment went the other way: in 2018 it consolidated about 140 microservices back into one service, a story its engineers retold at QCon London in 2020. The operational overhead had become crushing for a small team, with three full-time engineers spending most of their time keeping the system alive.

The table compares the three shapes, and each row answers one question: which shape makes this property cheap?

| Dimension | Monolith | Modular monolith | Microservices |
|---|---|---|---|
| Deploy independence | None (all-or-nothing) | None (still 1 deploy) | High (per service) |
| Team scale | Poor past ~1-2 teams | Good to several teams | Best for many teams |
| Runtime latency | Best (in-process) | Best (in-process) | Worse (network hops) |
| Consistency | Easy (ACID txns) | Easy (ACID txns) | Hard (eventual, sagas) |
| Fault isolation | Poor (one bug -> whole app) | Poor (same process) | Good (blast radius per svc) |
| Operational complexity | Low | Low | High (mesh, tracing, CI/CD) |
| Tech heterogeneity | One stack | One stack | Per-service stack |
| Refactoring boundaries | Easy (compiler helps) | Easy | Hard (network contract) |
| Onboarding / debugging | Easy (one repo, one trace) | Moderate | Hard (distributed traces) |

### When the split pays: team count and scaling profile

Operational surface grows with the number of services. N services means N pipelines, N dashboards, N on-call runbooks and N sets of dependencies to patch. A 3-service system is manageable. A 300-service system needs a platform team, a service mesh, centralized tracing and a service catalog. The overhead of microservices pays off only once enough teams exist that coordinating deploys in one monolith has become the bottleneck. That threshold is often stated as Amazon's two-pizza team per service, a team small enough to be fed by two pizzas.

The team threshold follows from **Conway's Law**: "organizations design systems that mirror their own communication structure." Service boundaries that fight the org chart create constant cross-team coordination, and boundaries that match it let teams ship independently. Architecture is a people problem as much as a technical one, so a microservice migration is often an org-scaling move presented as a technical one.

Three conditions decide the starting shape. A new product or startup should start with a modular monolith, because nobody knows the right boundaries yet. Moving a module boundary is a refactor the compiler checks, while moving a service boundary is a migration across a network contract. Martin Fowler's Monolith First argument makes the same case, and Fowler summed up the prerequisites for microservices with the sign "You must be this tall to use microservices."

Move to microservices when many teams block on each other's deploys, or when components have very different scaling profiles, such as a CPU-heavy transcoder beside a light metadata API. Independent fault isolation and independent tech stacks are the other two reasons.

In 2024-2025 thinking the modular monolith is the best default. It delivers most of the boundary discipline of microservices with none of the network tax, plus a clean seam for extracting a service later. The extraction technique is the **strangler fig**: stand up the new service and route new traffic to it while the old code still serves the rest. You migrate incrementally until the old path is strangled and can be deleted.

> [!INTERVIEW]
> The topic arrives in two forms. The explicit one is "monolith or microservices, and how would you decompose this?" The implicit one hides inside every product design: "how do the order service and the payment service communicate?" Can you name what the split gains, what it gives up, and the condition under which the swap is worth it?

Choosing microservices still leaves open where to cut the system into services.

---

## Service boundaries and Domain-Driven Design

*Used to cut the system so each service owns cohesive business capabilities, its own data and its transactional invariants, and can deploy alone.*

A service boundary is right when the service can deploy alone, owns its data and rarely calls other services, and Domain-Driven Design supplies the vocabulary for finding such cuts.

A team creates a `Customer` service and a separate `Address` service, and almost every operation makes the two call each other synchronously. Neither can change without the other, so they deploy together, which makes them a distributed monolith produced by a bad cut. Good services are loosely coupled: a change in one rarely forces a change in another. They are also highly cohesive, so code that changes together lives together. Both properties come from aligning services to business capabilities, such as billing or shipping, and never to technical layers.

Domain-Driven Design (DDD) starts from the observation that one word can mean two things. Sales may model a customer as a lead with a deal stage, while Support models a customer as an account with open tickets. An explicit boundary inside which a model and its terms have one consistent meaning is a **bounded context**. A bounded context is the natural candidate for a microservice, or for a module in a modular monolith. Inside one context, engineers and domain experts share one set of terms, called the ubiquitous language.

An order and its line items change together, because adding a line changes the order's total. A cluster of objects treated as one unit for data changes, with one root object, is an **aggregate**. An aggregate is a good unit of transactional consistency, and it is often the unit that maps to one service's data ownership.

Billing reads customer data that Sales owns, so Billing sits downstream of Sales. A **context map** records such relationships between bounded contexts: which side is upstream, which is downstream, and whether they meet through an anti-corruption layer or a shared kernel.

Four cuts fail in predictable ways:

- Decomposing by technical layer produces a "UI service", a "business-logic service" and a "database service". Every feature touches all three, so they deploy in lockstep.
- Entity or CRUD services, one service per database table, are hyper-chatty and have no cohesion. A `Customer` service and an `Address` service that always call each other should be one service.
- Nanoservices are so small that the coordination cost dwarfs the code.
- A god service, which every other service depends on, becomes a deploy bottleneck.

Amazon organizes services around business capabilities, each owned by a two-pizza team. Uber, which ran about 2,200 critical microservices, adopted Domain-Oriented Microservice Architecture (DOMA), which groups services into about 70 domains behind clear layered gateways. Uber made that move because the complexity of operating that many services had become unmanageable.

Finer boundaries buy independent scaling and clearer ownership, and they cost more network chatter, more distributed transactions and more cognitive load. Coarser boundaries buy fewer hops and simpler consistency, and they cost a larger blast radius and more teams sharing a service. Take the finer cut only when the domain is understood well enough that the boundary will not move.

A wrong boundary costs far more across services than inside one codebase. Moving a method between modules in a monolith is a refactor. Moving a responsibility between services is a data migration, an API contract change and a dual-write period. That cost is the main reason to defer decomposition until the domain is well understood.

A proposed boundary passes three tests: the service deploys without coordinating with others, it owns its data, and its cross-service calls are rare relative to its in-service work. A failure on any of the three means the cut needs another look.

### Sizing services with aggregates

An `Order` and its `OrderLine` rows change together in one checkout, while an `Order` and its `Customer` change on different days for different reasons. That difference is what an aggregate captures, because an aggregate is a transactional consistency boundary. Everything inside one aggregate can change atomically in a single local ACID transaction. Anything across aggregates must be eventually consistent, through events or sagas.

Vaughn Vernon gives three rules of thumb. Keep aggregates small, and reference other aggregates by id instead of embedding them. Change one aggregate per transaction. Update other aggregates asynchronously.

Those rules turn into a decomposition heuristic: a service should own one or a few closely related aggregates. Any invariant that must hold synchronously has to live inside a single aggregate. If a proposed split would put a must-be-atomic invariant across two services, the split is wrong. If two aggregates only ever need eventual consistency, the line between them is a candidate seam. In the checkout example, the `Order` + `OrderLine` cluster is one aggregate that changes together, and `Order` and `Customer` are separate aggregates linked by `customerId`, a reference by id.

### Mapping relationships between contexts

A new Billing context must integrate with a legacy ERP whose data model you cannot change. If Billing adopts the ERP's field names and quirks, every flaw in the ERP model spreads into Billing's code. How two contexts relate is a design decision, and the patterns below differ on one question: whose model wins at the boundary?

Both sides share a model in one pattern. A **shared kernel** is a small model that both contexts depend on and evolve together; avoid it, because it couples their deploys.

In three patterns the upstream model is the one that crosses the boundary. In Customer-Supplier, the downstream team can influence the upstream team's roadmap. In Conformist, the downstream team accepts the upstream model as it is. In Open Host Service plus Published Language, the upstream team offers a stable public protocol for many consumers.

In one pattern the downstream model holds at the boundary, and it is the answer for Billing. The downstream context translates the upstream model into its own at the boundary, so a messy or legacy upstream cannot leak in. That translator is an **anti-corruption layer (ACL)**, and it is the safest default when you integrate with a system you do not control. An ACL is how you keep a legacy or third-party model from corrupting a clean new context.

Bounded contexts are the strategic unit and aggregates are the tactical consistency unit, so together they form a two-level tool for sizing services. [The DDD and service-boundaries topic](/study/system-design/microservices-ddd-and-boundaries#context-mapping-and-integration-patterns) goes deeper on strategic versus tactical DDD, on event storming (a workshop where domain experts lay out business events to discover contexts), and on the context-map patterns.

With boundaries drawn, each service still needs a style for the calls that cross them.

---

## API styles REST, GraphQL and gRPC

*Used to pick the protocol for a call that crosses a boundary, weighing client flexibility, caching, throughput and coupling.*

REST, GraphQL and gRPC trade flexibility, performance and coupling against each other, so the right style depends on who calls the API and over what network.

A phone renders a feed screen of 20 posts, each showing its author's name. With a resource API, `GET /posts?limit=20` returns 20 posts carrying only author ids. The client then fires `GET /users/{id}` once per post, which is 1 + 20 = 21 round trips to fill one screen. **Under-fetching** is this failure: one response lacks data the screen needs, so the client makes N+1 round trips to assemble it.

Each of those user calls also returns the full user record, with address, settings and avatar, when the screen wanted only `name`. **Over-fetching** is the mirror image: a response carries fields the client never uses.

The resource API in that example is REST (Representational State Transfer), a resource-oriented style over HTTP and JSON. It uses HTTP verbs (GET, POST, PUT, PATCH, DELETE), status codes and HTTP caching. REST is ubiquitous, human-readable and cache-friendly, because a GET is cacheable at a CDN or proxy, which makes it a strong fit for public APIs. Its weaknesses are the over-fetching and under-fetching above, plus no strict schema by default, although OpenAPI adds one.

GraphQL attacks the round-trip count. GraphQL is a query language served from a single endpoint, usually `POST /graphql`, and the client names exactly the fields it wants across several resources in one request. One query, `{ posts(limit:20){ title author{ name } } }`, returns exactly those fields in 1 network request. The schema is strongly typed. Facebook invented GraphQL for mobile feeds, and GitHub, Shopify and Netflix (internally) use it.

GraphQL pays for that flexibility in three places. HTTP caching is hard, because every query goes to one endpoint in a POST body. Complex or malicious queries can hammer the backend, because each nested level multiplies the resolver calls it triggers. A resolver is the server function that fetches one field. A public endpoint therefore needs query depth limits (reject queries nested past a set depth), cost analysis (score each query and reject those over budget) and persisted queries (the server runs only pre-registered queries, identified by id). Server complexity is also higher.

### Where it breaks: the N+1 moves into the server

The same feed query shows what the server-complexity cost looks like. Run naively, the server executes the `posts` resolver once, which is 1 query returning 20 posts, then executes the `author` resolver once per post, for 1 + 20 = 21 database queries. The N+1 pattern has moved inside the server, where the client cannot see it. For 200 posts the server runs 201 queries, and the fan-out lands on the database.

The fix waits before querying. It collects every author-id lookup requested within one tick of the event loop, removes duplicates, and issues one batched query, `SELECT * FROM users WHERE id IN (7, 3, 9, ...)`. The 20 author resolvers then read from that single result, so the screen costs 1 query for posts plus 1 batched query for authors, 2 queries total regardless of post count. A batching loader that works this way is **DataLoader**. It also caches within one request, so two posts by the same author collapse to one id.

### gRPC for internal traffic

A service that makes millions of internal calls per minute spends real CPU and bandwidth parsing JSON text on every hop. gRPC replaces the text with a binary, contract-first format. gRPC is an RPC framework that sends **Protocol Buffers**, a compact binary serialization generated from a `.proto` schema, over HTTP/2. gRPC is fast and compact, supports bidirectional streaming, enforces typed contracts and generates client code in many languages. Those properties make it the fit for internal service-to-service calls and for low-latency, high-throughput paths. Google uses it pervasively, and many companies use it internally for east-west traffic, the calls between services inside one system.

gRPC gives up four things in exchange. Browsers cannot call it natively, so a browser client needs gRPC-Web plus a proxy. Binary payloads are not human-readable. Edge and CDN caching is less mature, and the tooling has a steeper learning curve.

```mermaid
flowchart LR
    A["Public / browser edge"] --> B["REST or GraphQL (JSON, cache-friendly / flexible)"]
    C["Internal east-west"] --> D["gRPC (protobuf, HTTP/2, fast, streaming)"]
    E["Rich aggregated UI"] --> F["GraphQL (or BFF) to avoid N+1 round trips"]
```

| Dimension | REST | GraphQL | gRPC |
|---|---|---|---|
| Payload | JSON (text) | JSON (text) | Protobuf (binary) |
| Transport | HTTP/1.1 or 2 | HTTP (usually POST) | HTTP/2 |
| Schema/contract | Optional (OpenAPI) | Required (SDL) | Required (.proto) |
| Over/under-fetch | Yes (fixed shapes) | No (client picks) | Fixed (RPC methods) |
| Caching | Excellent (HTTP GET) | Hard | Hard |
| Streaming | Limited (SSE/WS) | Subscriptions | First-class bidi |
| Browser support | Native | Native | Needs gRPC-Web |
| Best for | Public APIs, CRUD | Aggregating rich UIs | Internal microservices |
| Latency/throughput | Good | Good | Best |

Each style buys one thing and charges for it. REST buys simplicity, broad compatibility and HTTP caching for a public API, and it is the default unless you have a specific reason to choose otherwise. GraphQL buys tailored data for many different clients (web, iOS, Android) when round trips hurt, as they do on mobile, and it charges you caching difficulty and server-side query-cost governance. gRPC buys speed for internal, high-volume, low-latency calls, especially in polyglot backends and streaming paths, and it charges you human readability and easy browser or CDN access. A common real-world combination runs gRPC internally and REST or GraphQL at the edge, with a gateway translating between them.

Whichever style the services expose, clients still need one place to enter the system.

---

## API gateway and Backend for Frontend

*Used to give clients one entry point for shared edge concerns, and a response shaped per client when client needs diverge.*

An API gateway gives every client one entry point and centralizes the work all services would otherwise repeat, at the price of a component that every request must pass through.

Suppose a mobile app calls 30 services directly. Each call is a separate round trip over a cellular network, the app learns the internal topology, and all 30 services implement authentication on their own. A single entry point that routes requests to backend services and centralizes these cross-cutting concerns is an **API gateway**.

A gateway centralizes the work that every service would otherwise repeat. That work falls into four groups:

- **Security:** authentication and authorization, rate limiting and throttling, and TLS termination.
- **Traffic:** routing, caching, and protocol translation such as REST in and gRPC out.
- **Shaping:** request and response transformation, plus fanning out to several services and combining their responses.
- **Observability:** correlation IDs and metrics.

Kong, AWS API Gateway, Apigee, NGINX, Envoy and Zuul or Spring Cloud Gateway all fill this role.

The mobile app from the example still makes several calls to render one screen. When the gateway calls those services itself and returns one combined response, it is doing **gateway aggregation**. The pattern cuts client round trips over high-latency networks such as cellular.

A different problem appears once web, iOS and Android all share one generic API. The mobile screen needs a small payload and the web dashboard needs a large one. Every change to the shared API needs agreement between frontend and backend teams, so the API becomes a coordination bottleneck, and the mobile client over-fetches. The fix gives each client type its own gateway or backend, so there is a web BFF, an iOS BFF, an Android BFF and a partner BFF. Each one tailors payloads and aggregation to its own client. That pattern is the **Backend for Frontend (BFF)**, which SoundCloud and Netflix popularized.

```mermaid
flowchart LR
    Web["Web"] --> WebBFF["Web BFF (tailors payloads for web)"]
    iOS["iOS"] --> iOSBFF["iOS BFF (tailors payloads for mobile)"]
    Android["Android"] --> AndroidBFF["Android BFF"]
    WebBFF --> Svc["[order] [user] [catalog] ... (internal services)"]
    iOSBFF --> Svc
    AndroidBFF --> Svc
```

Each of the three patterns buys one benefit and charges a specific cost.

- The API gateway buys centralized cross-cutting concerns, a large win. The gateway is also a single point of failure and a potential bottleneck, so it must be highly available and horizontally scaled. Keep it thin. Business logic in the gateway turns it into an ESB (enterprise service bus, a central hub that accumulates logic), which is a new monolith.
- The BFF buys decoupled client teams and payloads optimized per device. It costs N gateways with duplicated logic, such as auth and common aggregation. Choose a BFF when client needs genuinely diverge, as mobile, web and partner clients often do, and skip it when clients are similar, because the duplication is not worth it.
- Gateway aggregation buys fewer client round trips. It couples the gateway to backend response shapes, and one slow backend makes the whole aggregated response slow. Protect it with per-call timeouts, partial responses and circuit breakers. When aggregation needs real domain logic, put that logic in a dedicated aggregation service behind the gateway, never in the gateway itself.

The gateway fixes where clients enter. The contract they call through it still has to change over time without breaking them.

---

## API versioning and evolution

*Used to change a public or internal contract without breaking deployed consumers you do not control.*

An API is a contract with clients you do not control, so the default is to make only backward-compatible, additive changes and to cut a new version only when a change must break.

A mobile app released last year still calls `GET /orders` and reads the field `total`. If the server renames `total` to `amount`, every installed copy of that app breaks, and some users will not update for months. Additive changes avoid that break. A new version is the tool for a change that cannot be additive, and four schemes exist for naming one:

- URI versioning puts the version in the path, as in `/v1/orders` and `/v2/orders`. URI versioning is the most visible scheme and the easiest to route and cache. REST purists call it wrong, because the resource itself did not change, yet it is the most common scheme in practice; Stripe-style major versions, Twitter and GitHub have used it.
- Header or media-type versioning puts the version in a header, as in `Accept: application/vnd.myapi.v2+json`. URIs stay cleaner, but the version is less visible and harder to test in a browser.
- Query-parameter versioning appends `?version=2`, which is simple and pollutes caching.
- Date-based versioning pins each account to the API version in effect on the date it started, then transforms newer internal responses back into the older shapes. Stripe uses this scheme, which lets it evolve continuously without ever breaking an existing integration, and it is a strong pattern for public APIs.

The line between compatible and breaking changes decides whether a version is needed at all. Backward-compatible changes need no version bump: adding optional fields, adding new endpoints, adding new enum values when clients tolerate unknown values, and relaxing validation. Breaking changes need a version: removing or renaming fields, changing types, making an optional field required, changing semantics, tightening validation and removing enum values, since a client may have stored or still send the old value. In protobuf and gRPC, never reuse or change a field number, and give each new field a new number.

Each strategy buys one property and charges another. Versioning in the URL is the simplest to operate, because you can route, log, cache and deprecate whole versions. You accumulate parallel implementations (v1 through vN), though, and maintenance and test cost grow with each one. Skipping versions and staying strictly add-only keeps you on one code path. It constrains what you can change, and it can leave dead fields in the API forever.

A provider can also check its changes against the clients it knows. Consumer-driven contracts, with Pact as the common tool, let a provider verify that a change has not broken any known consumer. They matter most inside a microservices system, where you control both sides. Whatever strategy you pick, ship a deprecation policy with it: sunset headers, timelines, and metrics on who still uses old versions. Breaking a public API silently is a cardinal sin.

### Deprecating safely: announce, measure, nudge, remove

A team removes `/v1/orders` on the date it announced, and a partner integration that nobody knew about fails in production that night. The removal followed the calendar and ignored the traffic. A disciplined sunset runs in four phases, each named for what it achieves:

1. Announce: mark the field or endpoint deprecated in the docs and send headers that clients can detect programmatically. The `Deprecation` header (RFC 9745, published March 2025) carries the date as a timestamp such as `Deprecation: @1688169599`; earlier drafts of that header used the form `Deprecation: true`. The `Sunset: <HTTP-date>` header (RFC 8594) gives the removal date. Add a `Link` header pointing to the migration guide.
2. Measure: attribute every call to a specific consumer through per-API-key or per-client-id usage metrics, so you know exactly who still depends on the old path. You cannot safely remove what you cannot measure.
3. Nudge: contact the top laggards. Optionally schedule brownouts, brief planned outages of the deprecated path, to surface hidden dependencies.
4. Remove: remove the path only after usage reaches about zero and the sunset date has passed.

```mermaid
flowchart LR
    Announce["Announce: Deprecation + Sunset + Link headers"] --> Measure["Measure: per-API-key usage"]
    Measure --> Nudge["Nudge: contact laggards, brownouts"]
    Nudge --> Remove["Remove: usage about zero and sunset date passed"]
    Nudge -->|"usage still above zero"| Measure
```

The phase that decides removal is Measure, never the calendar alone: remove based on measured usage.

### Catching breaks in CI: consumer-driven contracts and schema registries

Diffing a provider's whole schema flags every removed field, including a field such as `legacy_id` that no consumer reads, and it misses a consumer that depends on a field's meaning. Inside one organization you control both sides, so breakage detection can move earlier, into CI. In a **consumer-driven contract** test, each consumer publishes to a broker the subset of the provider's API it relies on: specific fields, shapes and status codes. The provider's pipeline replays every consumer's contract and fails the build if a change would break any of them. Pact implements this style.

Consumer-driven contract tests are strictly more precise than schema diffing. They ignore fields nobody uses, so a field that no consumer reads can be dropped safely, and they catch semantic expectations that a schema cannot express. A can-I-deploy gate then answers one question: is provider version vX safe to release, given every consumer currently deployed?

Event streams use a different check. A schema registry stores the message schemas (Avro or Protobuf, two binary formats) and enforces a compatibility rule on every new version: BACKWARD (new readers can read old messages), FORWARD (old readers can read new messages) or FULL (both). A registry governs the message schema itself, while a contract test governs a specific consumer's actual usage. Use both: registry compatibility for events, and consumer-driven contracts for request/response APIs. The name stays spelled out because CDC already means change data capture in this domain.

| Technique | What it verifies | Best for |
|---|---|---|
| Schema diff / OpenAPI lint | Structural back-compat of the whole schema | Public REST, coarse gate |
| Consumer-driven contracts (Pact) | Each known consumer's *actual* expectations | Internal svc-to-svc, both sides owned |
| Schema registry (Avro/Proto) | Message back/forward compatibility rules | Kafka/event streams |
| Protobuf field-number discipline | Wire compat of binary messages | gRPC / protobuf everywhere |

A stable contract still has to handle large collections and requests that clients retry.

---

## Pagination, filtering and idempotency keys

*Used to keep large reads fast and to stop retried writes from repeating their effect.*

Large collections need a page scheme that stays fast and stable under concurrent writes, and retried writes need an idempotency key so that a retry cannot repeat the effect.

A feed API serves hundreds of millions of rows while new rows keep arriving. A client asks for `?offset=100&limit=20`, and the database must find and skip 100 rows before it returns 20. Offset paging, with page numbers or `?offset=100&limit=20`, is simple and lets a client jump to page N. It slows down at deep offsets, because the database must scan and skip, and it is inconsistent under inserts and deletes. Rows shift between requests, so a reader sees duplicates or skips rows. Offset paging is fine for small or stable datasets and for admin UIs.

The alternative remembers where the last page ended instead of counting rows. The client passes `?after=<opaque_cursor>&limit=20`, where the cursor encodes the last sorted key seen, for example `(created_at, id)`. The query becomes `WHERE (created_at, id) > (...) ORDER BY ... LIMIT n`, which an index answers directly. That scheme is **cursor pagination**, also called keyset pagination. It costs about O(1) regardless of depth and stays stable under concurrent writes. Cursor pagination is the standard for infinite scroll and large datasets, used by Slack, Stripe, Twitter/X and GraphQL Relay connections. It cannot jump to an arbitrary page, and it needs a stable, unique sort key.

| | Offset/limit | Cursor/keyset |
|---|---|---|
| Deep-page performance | Degrades (skip N rows) | Constant |
| Jump to page N | Yes | No |
| Stable under writes | No (drift) | Yes |
| Implementation | Trivial | Needs sortable unique key |

Filtering and sorting follow the same rule of keeping the database on an index. Expose an explicit whitelist of filter fields. Arbitrary filters can pass user input toward the database, which risks injection, and can trigger unindexed scans. Back every allowed filter and sort combination with an index, or the API invites full-table scans at scale.

### Idempotency keys for retried writes

A client sends `POST /charge`, the network times out, and the client retries. The first request had in fact succeeded, so the customer is charged twice. Networks retry for many reasons, including timeouts and at-least-once delivery. An idempotent write, one with the same effect whether it runs once or several times ([as the queues topic defined it](/study/system-design/message-queues-and-async#idempotency-and-deduplication)), makes a retry harmless. GET, PUT and DELETE are naturally idempotent, and POST is not, so POST is where the problem lives.

The fix lets the server recognize a retry. The client sends an `Idempotency-Key: <uuid>` header. The server stores the key with the result, and on a repeat it returns the stored result instead of executing again. A unique client-chosen token that identifies one logical operation across its retries is an **idempotency key**. Stripe pioneered the header for payments. Keys are scoped per endpoint and account, and stored with the response and a TTL. The first request's effect must commit atomically with the key, in the same transaction. Otherwise a crash halfway through can record the key without the effect, or the effect without the key.

Idempotency keys cost a storage write and a lookup on every write. They also bring a concurrency problem: two concurrent requests with the same key must not both run. A unique constraint or a lock ensures only one wins. The cost is worth paying for money movement, order creation and any consumer of at-least-once messages.

A related claim is easy to overstate. Exactly-once delivery over a network is a myth. What you can build is at-least-once delivery plus idempotent processing, which this domain calls [effectively-once](/study/system-design/message-queues-and-async#how-exactly-once-is-really-achieved).

### Where it breaks: concurrent retries, fingerprints and expiry

The retry from the previous topic is the hard case. The phone's first `POST /charges` with `Idempotency-Key: 7f3a` is still running when its timeout fires, and the retry reaches a second server 200 ms later. No stored result exists yet, because the first transaction has not committed. If the second server only checks "is there a stored result?", it finds none and charges again.

The server closes that gap by claiming the key before doing any work. The state before any row exists is `NEW`, so the lifecycle reads `NEW -> (processing) -> COMPLETED`, and the work runs through four named phases:

1. Claim the key: insert a row for `(account, endpoint, key)` under a unique constraint, in state `processing`, together with a fingerprint of the request. The fingerprint is a hash of the request body, which lets the server detect a reused key with a different body. Exactly one request wins this insert.
2. Run the effect: only the winner performs the charge.
3. Commit the effect and the response in one transaction: the charge, the stored response and the state change to `COMPLETED` commit together.
   - When the effect is an event, the outbox pattern from the queues topic gives the same guarantee. It writes the event or result to an `outbox` table in the same database transaction as the state change.
   - A separate relay polls that table and publishes the row. Both rows commit or neither does, so the effect and its record cannot diverge; the [outbox section of the queues topic](/study/system-design/message-queues-and-async#the-outbox-pattern-and-change-data-capture) covers the relay in depth.
4. Replay or reject: every later request with the same key reads the row and branches on it.
   - A `COMPLETED` row with a matching fingerprint gets the stored response.
   - A `processing` row means the first request is still in flight. The server either waits and then returns the stored result, or returns `409 "request in progress"`. The caller must never re-execute while the first request is `processing`.
   - A row whose fingerprint differs from the new body is a client bug. The server returns `422` instead of serving the old result or running a different operation under a reused key.

```mermaid
stateDiagram-v2
    [*] --> processing: Claim the key
    processing --> processing: Replay or reject, 409 request in progress
    processing --> COMPLETED: Run the effect, then commit the effect and the response
    COMPLETED --> COMPLETED: Replay or reject, stored response or 422
```

The IETF Idempotency-Key header draft (draft-ietf-httpapi-idempotency-key-header-07) recommends exactly this split: `409 Conflict` for a retry while the original is still being processed, and `422` for a reused key with a different payload. The 409 is the one error that needs no correction from the client before it retries.

Three more design points complete the scheme:

- The client generates the key, one per logical operation, typically as a UUIDv4. It reuses that same key across every retry of that operation. The server scopes uniqueness to `(account, endpoint, key)`, so one tenant's key cannot collide with another's.
- Keys carry a TTL (time to live, how long the server keeps them), and a TTL shorter than the client's retry window reopens the double charge. Stripe API v1 removes keys once they are at least 24 hours old, and a key reused after removal starts a new request. A late retry after expiry therefore executes again, so the TTL must exceed the longest realistic retry horizon.
- A handler that calls other services must propagate a derived idempotency key, or use a natural key, an id the operation already has such as an order id, so that a retried outer request does not repeat the inner effects either.

> [!WARNING]
> "We added idempotency keys, so `POST /charges` is idempotent now." The key makes one specific duplicate request safe. It does not make the operation idempotent for different keys. Two `POST /charges` requests with two different keys are two charges, by design, and that is correct.

Paging and idempotency keep one service's API safe. A screen that needs data owned by several services must still decide where the join happens.

---

## API composition versus CQRS read models

*Used to join data held in several private databases, by live fan-out or by a prepared projection, under freshness and latency limits.*

A cross-service screen joins either at read time across live services or at write time into a prepared copy, trading freshness against latency.

The order screen shows an order with its customer, line items, shipment status and reviews, which in a monolith is one SQL `JOIN`. In microservices each piece sits in a different service's private database. There is no shared database to join, and reaching into another service's tables is forbidden, because doing so creates a distributed monolith. The screen has become a cross-service query, and two patterns answer it.

The first pattern joins at read time. A composer, which can be the gateway, a BFF or a dedicated query service, calls each owning service, collects the pieces and joins them in memory for each request. That pattern is **API composition**. Composition is simple, needs no extra storage and always reads fresh data.

Composition has three weaknesses. Latency is the sum or the maximum of the calls. The whole query fails or degrades when any dependency is slow, so you must set per-call timeouts and return partial results. In-memory joins do not scale for large result sets, or for queries that filter or sort across services, because you would fetch huge sets to join a few rows. Composition also puts read load directly on the transactional services.

The second pattern joins at write time. Command Query Responsibility Segregation (CQRS) splits the write side from the read side. The owning services emit events when their state changes. A read-model builder subscribes to those events and maintains a denormalized, pre-joined projection. The projection lives in a store suited to the query, such as Elasticsearch for search or a document store for a dashboard. That projection is a **CQRS read model**, also called a materialized view, and the cross-service query becomes one fast lookup against it.

A read model has its own costs. The projection is eventually consistent, so there is [replication lag](/study/system-design/databases-sql-nosql-sharding-replication#synchronous-versus-asynchronous-replication-and-replication-lag) between a write and the view updating, which leaves a read-your-writes gap the UI must handle. You maintain a second copy of the data plus the projection code. You must also handle rebuilds, which replay events to reconstruct a corrupted or changed view, and out-of-order or duplicate events, which require idempotent, order-tolerant projectors.

> [!INTERVIEW]
> "Is that event sourcing?" No; the two ideas are distinct. CQRS means only that read and write models are separate. You can run CQRS on plain state-stored tables, where the write side updates rows and publishes a change event that builds the read side. Event sourcing is the stronger idea that the append-only log of events is the source of truth: you never store current state directly, and you derive it by replaying events. The two connect at rebuilds. A full projection rebuild needs a complete, replayable event log, which is what event sourcing contributes. So CQRS works without event sourcing, rebuilding from a snapshot or by re-querying sources, while event-sourced systems almost always use CQRS to serve queries. Do not conflate them.

```mermaid
flowchart LR
    subgraph "API composition (read-time join)"
        Q1["query"] --> Composer["composer"]
        Composer -->|"fan-out, sync"| SvcA["svcA"]
        Composer -->|"fan-out, sync"| SvcB["svcB"]
        Composer -->|"fan-out, sync"| SvcC["svcC"]
    end
    subgraph "CQRS read model (write-time join)"
        Events["events"] --> Projector["projector"]
        Projector --> ReadDB[("read DB")]
        Q2["query"] -->|"single lookup"| ReadDB
    end
```

| Dimension | API composition | CQRS read model |
|---|---|---|
| Data freshness | Strong (read-time) | Eventual (lag) |
| Read latency | Sum/max of N calls | Single fast lookup |
| Extra storage | None | A maintained projection |
| Scales to big/filtered joins | Poorly | Well |
| Operational complexity | Low | Higher (events, rebuilds) |
| Coupling to source load | Direct read load | Decoupled (async) |

Composition is the cheap default for low fan-out, low QPS or admin queries, where freshness matters and the join is small. Do not build CQRS until composition hurts. CQRS fits hot, high-QPS read paths, search and dashboards, and queries that filter, sort or aggregate across services, provided the product tolerates eventual consistency. A common combination sends writes through the services as commands while a read-optimized projection serves the heavy query path.

CQRS is often over-applied as a rule to always split reads from writes. CQRS is a targeted answer to one cross-service or read-scaling problem, and it adds eventual consistency and rebuild work that you must be ready to operate.

### What each pattern costs: the latency arithmetic

Suppose the order screen needs four services whose calls take 20, 40, 60 and 80 ms.

- Composed sequentially, one call after another, the screen takes 20 + 40 + 60 + 80 = 200 ms, the sum. Every dependency is on the critical path.
- Composed as a parallel fan-out, firing all four at once and awaiting all of them, the screen waits for the slowest call, about 80 ms, the maximum. Independent calls should therefore always fan out concurrently.
- The tail dominates the fan-out. Say the 80 ms call is a straggler whose [p99 latency](/study/system-design/fundamentals-and-framework#tail-latency-percentiles-and-coordinated-omission) occasionally spikes to 500 ms. The aggregate cannot return until its slowest piece does, so that one dependency drags the whole screen's p99 to about 500 ms while three of the four services stay fast. Cap each call with a per-call timeout, say 150 ms, and return a partial response such as "reviews unavailable" instead of letting one slow backend hold the request.
- Served from a pre-joined read model, the same screen is one key lookup, single-digit milliseconds such as 3-5 ms. The price is eventual consistency, because the projection may lag the write by, say, 200 ms.

Composition gives an 80-200 ms read that is fresh and loads N transactional services. The read model gives a read of about 4 ms that comes from a maintained copy and may be a fraction of a second stale. The table names this freshness-against-latency axis.

Every query, read model and API added here is also something the organization must run, and the running cost is where migrations fail.

---

## The operational tax of microservices

*Used to price tracing, deployment, ownership, testing and governance before deciding to split a system.*

The standing cost of running a fleet of services, more than the code-level design, is where most microservice migrations fail.

At 3 a.m. the checkout p99 jumps from 200 ms to 2 s. In a monolith one stack trace or one profile shows where the time went. Across 40 services the slow hop could be any of them, and no single machine holds the answer. That standing cost of running a fleet of services is the **operational tax**. The code-level talking points, boundaries and API styles, are the easier half of the topic, and experienced engineers are cautious about microservices mainly because of this tax.

The tax has six parts, and each one exists because a single process became many:

- Tracing needs context propagation. Within one process a stack trace tells the whole story. Across services, every hop must propagate a trace or correlation context, using W3C `traceparent`/`tracestate` or OpenTelemetry baggage, including across asynchronous broker boundaries. Without it a request cannot be debugged. Every service must be instrumented, and one service that drops the header creates a blind spot in every trace that passes through it. This infrastructure is a prerequisite for running microservices.
- Observability needs all three signals, aggregated. You need centralized logs correlated by trace id, metrics and traces. The metrics follow the RED method, which tracks Rate, Errors and Duration per service. They also follow Google SRE's four golden signals: latency, traffic, errors and saturation. The golden signals are RED plus saturation, which measures how full a resource is, such as CPU, memory, a thread pool or queue depth. Aggregation matters because "which of the 40 services caused this p99 spike?" cannot be answered from any single machine.
- Deployment multiplies. N services means N pipelines, N sets of build, test and deploy config, and N rollback procedures. You cannot deploy a provider and its consumers atomically, so every change must tolerate a window in which old and new versions run side by side.
- On-call and cognitive load grow with the fleet. Every service needs an owner, a runbook, alerts and someone who understands its failure modes at 3 a.m. The org-wide on-call burden and the effort of knowing what talks to what are often the real limit, ahead of compute cost.
- Local development and testing get harder. You can no longer run "the app" on a laptop, so you need service virtualization or mocks, contract tests and often ephemeral environments. End-to-end tests become flaky and expensive, which pushes teams toward contract testing.
- The platform needs governance. At scale you need a platform team, a service catalog or registry, paved-road templates, and dependency and patch management across the fleet, since a zero-day vulnerability means patching N services. You also need secret and certificate rotation, because mTLS (mutual TLS, where each side proves its identity with a certificate) runs everywhere.

The trace-context headers above (W3C `traceparent`) and the `Sunset` and `Deprecation` headers from the versioning section (RFC 8594 and RFC 9745) are standardized header formats. They exist so that tools from different vendors interoperate, and knowing why they exist matters more than their exact spec text.

The deployment bullet hides a sequence that needs its own name. A provider wants to replace the field `total` with `amount`. Deploying the provider first breaks every consumer still reading `total`, and deploying consumers first breaks them against a provider that has no `amount` yet. The fix spans several deploys. You add the new field or endpoint and deploy it while the old one still works, migrate every consumer to it, then remove the old one in a later deploy. That sequence is **expand-contract**, also called parallel change, and it rolls a breaking change out across services without a lockstep deploy.

> [!KEY-TAKEAWAY]
> A network hop is cheap to write and expensive to operate. The cost of a service boundary is the pipeline, the dashboard, the trace instrumentation, the runbook and the pager that now exist forever, far more than the RPC. That standing tax is why "monolith first" and the modular monolith are sound: they defer the tax until an organization needs, and can staff, the platform that pays it.

Some of that tax is the same networking code repeated in every service, and a service mesh moves it out of the services.

---

## Service mesh and the sidecar pattern

*Used to move shared service networking out of every service's code, when fleet size, language mix, security and observability justify running another system.*

A service mesh moves shared networking logic out of every service's code into a proxy beside each instance, and charges extra hops and another system to operate.

A fleet of 40 services runs in Java, Go and Python. Every one of them needs retries, timeouts, mTLS, load balancing, circuit breaking and telemetry. A library baked into each service must be written three times, once per language, and kept consistent across all three. The mesh puts that logic in a proxy deployed next to each service instance instead. The proxy is a **sidecar proxy**, such as Envoy, and application traffic flows through it.

The fleet of sidecars together with the control plane that configures them, such as Istio or Linkerd, is a **service mesh**.

```mermaid
flowchart LR
    subgraph Pod
        App["App container"] <--> Sidecar["Sidecar proxy (Envoy)"]
    end
    Sidecar -->|"mTLS"| Others["other sidecars"]
    ControlPlane["Control plane (Istio)"] -->|"config/policy/telemetry"| Sidecar
```

The mesh has two halves with different failure behavior, and the split shows up when one half fails. If the component that configures the sidecars goes down, requests keep flowing: each sidecar keeps running on its last pushed configuration. What stops is learning, because sidecars no longer hear about new endpoints or policy changes. The fleet of sidecar proxies that carries every request, doing the mTLS, retries, timeouts and load balancing on the traffic itself, is the **data plane**.

The other half carries no application traffic. It computes configuration and policy and pushes them down to the sidecars, and it is the **control plane**.

Autoscaling creates a second problem the control plane solves. Instances come and go as the fleet scales and fails, so a caller with a hardcoded host list soon sends requests to instances that no longer exist. The caller has fallen for [the fifth fallacy](#the-fallacies-of-distributed-computing), "topology doesn't change". Finding the current healthy instances at request time is **service discovery**. In a mesh, the control plane watches a registry such as Kubernetes endpoints and pushes the current list of healthy instances for each service to every sidecar.

The sidecar then picks an instance from that list for each request, using round-robin or least-request, instead of routing through a central load balancer. That choice is **client-side load balancing**. So "how does service A find a healthy instance of B?" has a three-step answer: the control plane, then the sidecar's endpoint list, then a local load-balancing choice.

The mesh gives four things without changing application code, in every language at once:

- mTLS everywhere, for zero-trust networking.
- Consistent retries, timeouts and circuit breaking.
- Traffic shifting for canary and blue-green releases.
- Uniform metrics and traces for all traffic.

The mesh charges three costs. Each hop now passes through two extra proxies, which adds latency, typically single-digit milliseconds. The exact figure depends on hardware, load and proxy configuration, and Istio's own benchmarks publish it only as charts for one test setup. A sidecar in every pod also adds CPU and memory. The largest cost is operational: a mesh is another distributed system to run, and Istio in particular is known for being complex to operate.

A mesh pays off when you have many services, polyglot stacks and strong security and observability requirements. With a handful of services, or a single language, a shared library is far cheaper, such as gRPC's built-in retries or a resilience library. Newer sidecar-less meshes, built on eBPF (Cilium) or on Istio Ambient mode, aim to cut the sidecar tax.

A mesh can make each call safer, but it does not decide whether the caller should wait for the call at all.

---

## Synchronous vs asynchronous inter-service communication

*Used to decide whether a caller waits or sends a buffered message, and how a failed wait or a cross-service transaction is contained.*

Whether one service waits for another's answer decides coupling, latency and resilience more than almost any other choice, so wait only when the caller cannot continue without the answer.

An order service handles `POST /orders` by calling payment over HTTP, and payment calls inventory. The order cannot return until both have answered, so the user waits for the sum of the hops, and if inventory is down the order fails. In that synchronous style, request/response over REST or gRPC, the caller waits for the callee. In the asynchronous style, the caller publishes an event or message to a broker such as Kafka, SQS or RabbitMQ and moves on without waiting.

A synchronous call has a simple mental model. The result is immediate, the flow is easy to reason about, and error handling is direct. Its price starts with the fact that caller and callee must both be up at the same moment. That dependence on the callee being up right now is **temporal coupling**. Chained synchronous calls (A->B->C->D) multiply latency and compound failure, because if B is down, A fails too.

The compounding has a worse form. Suppose C turns slow rather than down. B's request threads wait on C, then A's threads wait on B, and soon A cannot serve even requests that never touch C. One slow dependency spreading failure up the call chain is a **cascading failure**. Timeouts, retries with backoff and jitter, circuit breakers and bulkheads contain it, and the [resilience patterns below](#resilience-patterns-circuit-breaker-bulkhead-backoff-and-jitter) build each one from its own failure case.

An asynchronous call buys temporal decoupling: the producer does not care whether the consumer is up now, because the broker buffers the message. It also buys load leveling that smooths spikes, better fault isolation, easy fan-out to many consumers, and a path to event-driven designs and CQRS. The price is eventual consistency, because the result is not ready when the producer returns. Debugging is harder, since there is no linear stack trace and distributed tracing becomes necessary. Ordering and duplicate delivery need attention, which means idempotent consumers, and poison messages need dead-letter queues. The [queues topic](/study/system-design/message-queues-and-async#why-asynchronous-messaging-and-when-it-hurts) prices each of these costs.

```mermaid
flowchart LR
    subgraph "SYNC (all must be up; latency adds up)"
        SOrder["Order"] -->|"HTTP"| SPayment["Payment"]
        SPayment -->|"HTTP"| SInventory["Inventory"]
    end
    subgraph "ASYNC (decoupled, eventual)"
        AOrder["Order"] -->|"event"| Broker["broker"]
        Broker --> APayment["Payment"]
        Broker --> AInventory["Inventory"]
    end
```

Uber and DoorDash place an order synchronously, because the user needs an immediate "accepted". They then fan out asynchronously for notifications, receipts, analytics and fulfillment. The rule of thumb follows from that split: use synchronous calls when the caller needs the answer to proceed, and asynchronous messages for work that can happen eventually or must fan out to many consumers.

Synchronous calls fit read paths and commands where the user is blocked on the result, such as checkout returning success, and the call chains should stay shallow. Asynchronous messages fit workflows that span services, notifications, and anything where temporal decoupling and resilience matter more than immediacy. Synchronous calls buy strong consistency, meaning the caller sees the callee's result before it continues, and pay with tight coupling and cascading-failure risk. Asynchronous messages buy availability and decoupling and pay with eventual consistency and the operational work of a broker. A design should state which one each interaction needs, and why.

### Where it breaks: a transaction across three services

"Place an order" spans three services, Order, Inventory and Payment, and each owns its own database. No single ACID transaction can wrap all three. A cross-service workflow therefore becomes a [saga](/study/system-design/databases-sql-nosql-sharding-replication#distributed-transactions-and-two-phase-commit): a sequence of local commits, each paired with a compensating action that undoes its business effect if a later step fails. Trace the happy path, then a failure:

```
Step 1  Order svc:      create order (status=PENDING)     -> local commit OK
Step 2  Inventory svc:  reserve 1 widget (stock 5 -> 4)   -> local commit OK
Step 3  Payment svc:    charge $30                          -> DECLINED  ✗
```

The saga now runs the compensations for the steps that did commit, in reverse order:

```
Comp 2  Inventory svc:  release reservation (stock 4 -> 5) -> committed
Comp 1  Order svc:      mark order CANCELLED (reason=payment_declined)
```

Stock is back to 5, the order is CANCELLED and no money moved. The system is consistent again without any distributed lock. A compensation is a business-level undo that runs as a new action after the original commit, so nothing is rolled back. If payment had succeeded and the next step, shipping, had failed, the saga would compensate by refunding the charge, because a settled charge cannot be un-charged.

Something has to decide which step runs next, and the two answers differ in where the flow is visible. In **orchestration**, a central "order saga" coordinator calls each step and issues the compensations. The flow is easy to see and has one place to reason about, and the orchestrator is one more component you must build and keep available.

In **choreography**, no coordinator exists: each service reacts to the previous service's event (`OrderCreated` -> reserve -> `InventoryReserved` -> charge). Coupling is looser, and the end-to-end flow emerges from the events, which makes it harder to trace.

The alternative to a saga is two-phase commit, which the databases topic introduced. In 2PC a coordinator asks every participant to prepare, in phase 1, and tells them to commit, in phase 2, only if all of them voted yes. Each participant holds locks on its rows during that window. Two problems make 2PC a poor fit for microservices. It locks synchronously across services, because a participant blocks on the coordinator, which lowers throughput and availability. And if the coordinator crashes after prepare but before commit, the participants hold their locks indefinitely, which is the blocking failure. Sagas give up 2PC's atomicity for availability and eventual consistency, which is the microservices default. [The saga topic](/study/system-design/event-driven-cqrs-saga-cdc#saga-pattern-choreography-versus-orchestration) covers retries, timeouts and semantic locks for sagas.

### Resilience patterns (circuit breaker, bulkhead, backoff and jitter)

A downstream that hangs for 2 s takes down every caller that waits on it, so each remote dependency needs its own containment. A house fuse box shows the shape of the goal. A blown appliance should trip its own breaker, which maps to one dependency failing alone, and should not burn down the house, which maps to the whole service failing. The picture stops working at recovery: a house breaker stays off until a person resets it, while a software breaker tests the dependency and closes on its own. Four patterns supply that containment, and each answers a different failure.

A request thread calls a dependency that has hung, and the thread waits with no limit. Enough of those threads and the calling service runs out of threads and dies too, so the failure travels backwards up the call chain. The first defense caps the wait. A **timeout** limits every remote call to a fixed budget, say 200 ms, after which the caller gives up.

A transient failure is worth retrying, but an immediate retry hits a dependency that has not recovered yet. Waiting longer before each attempt, for example 100 ms, then 200 ms, then 400 ms, is **exponential backoff**.

Backoff alone still fails when many callers fail at the same instant. If a dependency blips and 10 000 callers all retry at exactly 100 ms, they arrive as one synchronized wave, a thundering herd or retry storm that knocks the recovering service down again. Adding a random offset to each wait spreads those retries across the window. That random offset is **jitter**. Retries also multiply through each layer of a call chain, which the [queues topic's retry budgets](/study/system-design/message-queues-and-async#retry-amplification-retry-budgets-and-metastable-failures) bound.

Once a dependency has failed most recent calls, every further call is doomed. Each one waits out its full timeout, burns a caller thread, and adds load to a service trying to recover. A circuit breaker, which [the queues topic introduced](/study/system-design/message-queues-and-async#retry-amplification-retry-budgets-and-metastable-failures) as a wrapper that stops calling a downstream once its failures cross a threshold, avoids this with three states:

- CLOSED is normal operation: calls pass through and failures are counted. The breaker moves to OPEN when the failure rate crosses a threshold.
- OPEN means the breaker stops calling the dependency and fails fast, returning an error or a fallback at once instead of waiting on a timeout. It moves to HALF-OPEN when the cooldown ends.
- HALF-OPEN lets one trial request through. The breaker returns to CLOSED if the trial request succeeds, and to OPEN if the trial request fails.

```mermaid
stateDiagram-v2
    [*] --> CLOSED
    CLOSED --> OPEN: the failure rate crosses a threshold
    OPEN --> HALF_OPEN: the cooldown ends
    HALF_OPEN --> CLOSED: the trial request succeeds
    HALF_OPEN --> OPEN: the trial request fails
```

Failing fast is kinder to both sides: the caller keeps its threads, and the dependency gets room to recover.

A breaker still lets a slow dependency fill the shared thread pool before the breaker trips. Partitioning thread pools or connection pools per dependency stops that. The partition is a **bulkhead**, named after a ship's watertight compartments, so one saturated downstream cannot consume every thread. If calls to a flaky `reviews` service get their own pool of, say, 20 threads, the checkout path keeps its own pool and keeps serving even when all 20 are stuck.

A service has a pool of 100 request threads, and each incoming request calls a downstream `reviews` service. Normally `reviews` answers in 20 ms, so each thread is busy 20 ms and the pool handles the load easily. Now `reviews` hangs, and every call waits the full 2 s timeout before failing.

- Without a breaker, at about 200 requests/sec each thread is tied up for 2 s, so the 100-thread pool is fully occupied after about 0.5 s. Thread 101 onward finds no free thread, and every request fails or queues, including requests that never touch `reviews`. One slow dependency has taken the whole service down.
- With a breaker whose threshold is 50% failures over the last 20 calls, the first ~20 calls hit the 2 s timeout and trip the breaker to OPEN. From then on every `reviews` call fails in under 1 ms with a fallback, "reviews unavailable", instead of holding a thread for 2 s. Threads free up at once, the pool stays healthy, and unrelated requests are unaffected. After a 10 s cooldown the breaker goes HALF-OPEN and sends one probe. When `reviews` recovers, the probe succeeds and the breaker closes.
- With a bulkhead as well, the isolation is cleaner still. `reviews` calls were capped at 20 threads all along, so the other 80 threads were never at risk.

A service mesh, described in the previous section, can provide these mitigations without application code. Together they answer the question of how to stop a slow downstream from cascading.

Each of these patterns exists because a remote call can fail in ways a local call cannot, and a 1990s list names those ways.

---

## The fallacies of distributed computing

*Used to name the costs every network boundary adds, and to derive retry, discovery, security, observability and compatibility requirements from them.*

Each of eight false assumptions about the network is a cost that a monolith never paid and that every service boundary does.

A call that took nanoseconds inside one process now crosses a network. It can be dropped, it takes milliseconds, and it can reach an instance that was just replaced. L. Peter Deutsch and colleagues at Sun in the 1990s listed eight false assumptions engineers make when they move from in-process to distributed systems, and microservices confront every one of them. Each line below answers one question: what does in-process code assume that the network breaks, and what does the design need instead?

1. "The network is reliable." Packets drop and connections reset, so design for retries, timeouts and idempotency.
2. "Latency is zero." A remote call is ~10^6x slower than a local call, nanoseconds against milliseconds. Chatty designs with N+1 cross-service calls kill performance.
3. "Bandwidth is infinite." Large payloads and fan-out saturate links, so page and compress.
4. "The network is secure." Assume it is hostile, and use mTLS plus authentication and authorization on every call (zero trust).
5. "Topology doesn't change." Instances come and go through autoscaling and failures, so use service discovery and never hardcode hosts.
6. "There is one administrator." Many teams and clouds share the system with no single point of control, so expect version skew.
7. "Transport cost is zero." Serialization, network hardware and bandwidth all cost money and CPU.
8. "The network is homogeneous." Hardware, protocols and versions are mixed, so interoperate defensively.

Every fallacy is a cost the monolith did not have. Moving a call across the network buys independent deployability and bills you reliability engineering (retries, circuit breakers), latency budget, security work and observability. Proposing a split means agreeing to pay all eight. Together they make up the distributed-systems tax, and the reason "monolith first" is sound advice. The fallacies are the root causes, and [the operational tax of microservices](#the-operational-tax-of-microservices) is the bill: tracing, N pipelines, expand-contract rollouts and on-call.

Knowing the bill makes it possible to say when a system should not pay it at all.

---

## When NOT to use microservices

*Used to refuse a premature split, and to detect boundaries that still force shared data or coordinated releases.*

Microservices answer organizational and scaling problems, so a system without those problems should not adopt them by default.

A team of six engineers, with no CI/CD, no container orchestration, no centralized logging and no distributed tracing, plans to launch 20 microservices. Every one of the 20 needs a pipeline, a dashboard, an owner and a runbook, and the team has none of the platform that makes those cheap. Five conditions each argue against splitting:

- A small team or an early-stage product does not yet know the right boundaries, and the coordination and operations overhead will crush a small team. Segment's return to a monolith is the canonical cautionary tale. Start with a modular monolith.
- A poorly understood domain makes wrong boundaries likely, and fixing a wrong boundary across services costs far more than fixing it inside one codebase.
- A team without operational maturity gets outages it cannot debug. Microservices require CI/CD, containerization and orchestration, centralized logging, distributed tracing, monitoring and on-call discipline.
- Strong cross-entity transactional consistency at the core of the product, as in a tight financial ledger, makes sagas and eventual consistency add unacceptable complexity. In that case a monolith's ACID transactions are a feature.
- Latency-critical tight loops, where in-process call speed matters, cannot afford the network hops a split adds.

Splitting too early or along the wrong lines produces a distributed monolith, and its symptoms are recognizable. The services must be deployed together, they share a database, synchronous call chains run many levels deep, and a change to one service keeps requiring changes to others. Such a system has paid the microservices tax and kept the monolith's coupling.

### Where it breaks: detecting a distributed monolith

A distributed monolith can be measured, and five signals each catch a different form of fake boundary.

- Lockstep deploys show coupling directly. Track how often a change to service A requires a coordinated release of B or C in the same window. Healthy services deploy on independent cadences. If your deploy trains always ship N services together, the boundary is fake. A dependency graph built from trace spans that shows most requests passing through the same 5 services in a fixed chain is another red flag.
- A shared schema, or a foreign key across services, is coupling in the data. Grep for one service reading another's tables, for shared ORM entities, and for a "common" database library that everyone imports. Any foreign key across a service boundary is a distributed monolith in waiting.
- Synchronous call depth shows coupling at runtime. Instrument the p99 call depth per request. Chains deeper than about 3 synchronous hops multiply both latency and failure probability. Availability of a serial synchronous path is the product of its links, as the [fundamentals topic derived](/study/system-design/fundamentals-and-framework#availability-composition-and-dependency-math). If each hop is 99.9% available, a 5-deep chain reaches 0.999^5 ≈ 99.5%, lower than a monolith running as one process at 99.9%. Adding services to the critical path is a reliability tax.
- Change coupling in version control is the strongest empirical detector of a bad cut. Mine the commit history for files or services that repeatedly change together, which is called logical or temporal coupling. Code that changes together belongs inside one boundary, so high cross-service co-change marks a wrong cut.
- A shared release version means the services are one unit. If services must agree on a lockstep "platform version" to stay compatible, with no independent contract evolution, they are one unit wearing many hats.

The usual fix merges over-split services back, as Segment's consolidation did, or groups them into domains behind gateways, as Uber's DOMA did, or breaks the shared data dependency by giving each service its own store and events. Adding more infrastructure on top of the coupling does not fix it.

The mature path runs in a loop. Start with a monolith or a modular monolith. Identify the module that needs independent scaling or deploys. Extract it with the strangler fig, routing new traffic to the new service and migrating incrementally. Repeat only as the organization grows. Decompose because a specific pain demands it, never on principle.

The choices above reduce to a small decision guide.

---

## Trade-offs and when to use what

*Used to look up the condition that flips each earlier choice across architecture, APIs, communication, consistency and networking.*

Every architecture, API style and communication choice trades consistency and simplicity against scalability, independence and availability, and each one flips on a condition you can state.

For the overall architecture, team count and domain knowledge decide:

- 1-2 teams, an unknown domain and a need for speed -> modular monolith.
- Many teams blocking on shared deploys, divergent scaling, or a need for fault isolation -> microservices, extracted incrementally.
- Do not split for resume-driven reasons, because splitting bills you all 8 fallacies.

For the API style, the caller and its network decide:

- Public, cacheable or simple -> REST.
- Diverse clients needing tailored data, where round trips hurt -> GraphQL (govern query cost) or a BFF.
- Internal, high-throughput, low-latency, streaming or polyglot -> gRPC.

For the edge, the number of client types decides:

- Centralize auth, rate limiting and routing -> an API gateway (keep it thin, make it highly available).
- Clients genuinely diverge (mobile vs web vs partner) -> a BFF per client.

For communication between services, whether the caller needs the answer decides:

- The caller needs the answer now -> synchronous calls, with timeouts, retries and circuit breakers, and shallow chains.
- Fan-out, decoupling, spiky load or a cross-service workflow -> asynchronous messages through a broker, with sagas, idempotent consumers and DLQs.

For consistency, the invariant decides:

- ACID across entities is required -> keep them in one service and one database, or one aggregate.
- Eventual consistency is acceptable -> split, and reconcile with events, sagas or CDC.

For the networking layer, fleet size and language mix decide:

- Many polyglot services with strong security and observability needs -> a service mesh (accept its latency and operating cost; consider ambient or eBPF meshes).
- Few services or one language -> a shared library beats a mesh.

None of these choices is free. Name the axis you are optimizing and the price you are paying for it.

---

## Common interview follow-up questions

- "Would you build this as a monolith or microservices, and why?" (Almost always start with: what's the team size, and is the domain understood?)
- "How would you decide service boundaries here?" (Bounded contexts or business capabilities; own your data; minimize cross-service calls.)
- "These two services need to share data. How?" (API call vs event/CDC vs shared DB, and why *not* a shared DB.)
- "How do you handle a cross-service transaction?" (Saga plus compensations; why not 2PC.)
- "REST, GraphQL, or gRPC for this, and why?"
- "How do you version this public API without breaking clients?"
- "How do you make this `POST` safe to retry?" (Idempotency keys.)
- "How do you paginate a billion-row feed?" (Cursor/keyset, not offset.)
- "One downstream service is slow. How do you stop it taking everything down?" (Timeouts, circuit breakers, bulkheads, fallbacks, async.)
- "When would you *not* use microservices?" (The maturity, team and consistency answer above.)
- "What's a distributed monolith and how do you avoid it?"
- "Do you need a service mesh here? What does it cost you?"
- "Recite the fallacies of distributed computing and tie each to a design decision."

---

## References

*Foundational only: sources for the claims, numbers, standards and named patterns above; no later claim rests on this list.*

- Sam Newman, *Building Microservices* (2nd ed., O'Reilly) — decomposition,
  boundaries, communication styles, "monolith first."
- Martin Fowler & James Lewis, "Microservices" and "MonolithFirst",
  martinfowler.com — the canonical definitions and the monolith-first argument.
- Martin Fowler, "Microservice Prerequisites" (martinfowler.com, 2014) — the
  "You must be this tall to use microservices" sign.
- Chris Richardson, *Microservices Patterns* and **microservices.io** — pattern
  catalog (database-per-service, saga, API composition, CQRS, API gateway, BFF,
  idempotent consumer, strangler fig).
- Eric Evans, *Domain-Driven Design*; Vaughn Vernon, *Implementing DDD* —
  bounded contexts, aggregates, context maps.
- Martin Kleppmann, *Designing Data-Intensive Applications* (DDIA) — consistency,
  replication, and the realities behind distributed communication.
- Alex Xu, *System Design Interview* Vol. 1 & 2 and the ByteByteGo blog —
  API gateway, communication styles, real-world case studies.
- L. Peter Deutsch et al., "The Fallacies of Distributed Computing" (Sun
  Microsystems).
- Stripe API docs & engineering blog — idempotency keys and date-based API
  versioning. Stripe API reference, "Idempotent requests"
  (docs.stripe.com/api/idempotent_requests) — keys removed after at least 24
  hours, parameter comparison on reuse.
- IETF, "The Idempotency-Key HTTP Header Field" (draft-ietf-httpapi-idempotency-key-header-07)
  — 409 for a retry while the original is processing, 422 for a reused key with a different payload.
- RFC 9745, "The Deprecation HTTP Response Header Field" (March 2025); RFC 8594,
  "The Sunset HTTP Header Field".
- Uber Engineering, "Domain-Oriented Microservice Architecture (DOMA)."
- Segment blog, "Goodbye Microservices: From 100s of problem children to 1
  superstar" (July 2018) — when to consolidate back to a monolith; Alexandra
  Noonan, "To Microservices and Back Again", QCon London 2020.
- Shopify Engineering, "Deconstructing the Monolith" / modular monolith
  (Componentization) posts.
- Microsoft Azure Architecture Center — Gateway Aggregation, Gateway Offloading,
  BFF, Circuit Breaker, Bulkhead patterns.
- Istio / Linkerd / Envoy docs; Cilium & Istio Ambient (sidecar-less mesh).
  Istio, "Performance and Scalability" — sidecar latency charts for Istio 1.24.
- system-design-primer (GitHub, donnemartin).
- ByteByteGo YouTube (REST vs GraphQL vs gRPC; API gateway); Hussein Nasser
  (backend engineering / protocols); Gaurav Sen (microservices).
