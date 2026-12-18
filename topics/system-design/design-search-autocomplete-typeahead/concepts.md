# Design Search, Autocomplete and Typeahead Systems

The previous topic ended on a typeahead box with 10M searches a day driving 200M suggestion requests, served from one shared cache per prefix, and asked how to personalize it without keying that cache by user. [Typeahead serving at scale, caching and sharding](#typeahead-serving-at-scale-caching-and-sharding) settles it by deciding where the per-user re-rank runs.

A user types "pizza" into a search box, and the box sends one request per letter. Five letters make five lookups, and a typical 20-character query makes about 20, so before any client-side savings a box that handles 10M searches a day can serve 200M or more suggestion requests a day. Each suggestion list must reach the screen within 100 ms, network included. When the user presses enter, full-text search gets about 500 ms but must rank documents from a large corpus. Both paths answer fast because the system did the expensive work earlier, when it built an index. Which work should a search system do at write time, which at read time, and what does each choice cost?

A search index is a **read-optimized denormalization** of your source-of-truth data: a second copy of that data, rearranged so reads are cheap. You pay at write time to build an inverted index, a trie or a vector index, so that read time is cheap. Precomputing at write time gives fast reads, stale data and expensive rebuilds. Computing at read time gives fresh data and slow, expensive reads. Every section below makes this bet for one part of the system and states what you gain, what you give up, and when to pick the other side.

> [!TIP]
> **Reading map.** About 46 minutes. If you only need typeahead, read [Autocomplete with tries and prefix structures](#autocomplete-with-tries-and-prefix-structures) through [Indexing pipeline and near-real-time updates](#indexing-pipeline-and-near-real-time-updates), then [Failure modes and graceful degradation](#failure-modes-and-graceful-degradation). If you already know Lucene's inverted index and BM25, skip [Inverted index fundamentals](#inverted-index-fundamentals) and the [BM25 worked example](#what-the-numbers-show-bm25-on-two-documents), but keep the funnel at the top of [Ranking and relevance](#ranking-and-relevance), because the failure-modes section refers to its L2 re-rank stage. [Elasticsearch and OpenSearch in practice](#elasticsearch-and-opensearch-in-practice) is reference material for teams running a managed engine.

---

## Problem framing and requirements

*Used to pick autocomplete, full-text, or semantic search, because latency, ranking, and freshness targets fork on that choice.*

A search box can be three different products, and the architecture forks on which one you build. Typing "ca" and seeing "cat", "car" and "cake" is one product. Pressing enter on "cheap flights" and getting ten ranked pages is a second. Asking for pages about warm beach trips, whatever words they use, is a third.

1. Autocomplete, also called typeahead, returns the top-k completions for a *prefix*. Top-k means the k highest-ranked completions, such as the top 5 queries, product names or usernames that start with what the user typed. Autocomplete runs on every keystroke, so latency matters most. It tolerates slightly stale suggestions, and popularity does most of the ranking.
2. Full-text search takes a whole *query* and returns ranked *documents* from a corpus. Relevance matters most here, scored with BM25 or learning to rank (both explained in [Ranking and relevance](#ranking-and-relevance)). It tolerates about 100-500 ms of latency.
3. Semantic or vector search retrieves by *meaning* instead of by keywords, using embeddings and approximate nearest-neighbor (ANN) search (explained in the vector section). It serves RAG, meaning retrieval-augmented generation where a language model answers from retrieved passages, plus recommendations and "find similar."

These answers settle the functional scope. The first is what is being searched: queries, documents or entities. The second is whether results are personalized or global. The third is how fresh results must be: Google Trends needs minutes, a product catalog needs seconds, and archival documents can wait hours. The fourth is whether the system handles many languages and Unicode. The fifth is whether matching starts only at the beginning of a string or also in the middle ("search-as-you-type").

The non-functional targets differ by product, and they drive the design:

| Dimension          | Autocomplete            | Full-text search        |
|--------------------|-------------------------|-------------------------|
| Latency (p99)      | < 100 ms end-to-end     | < 500 ms                |
| Availability       | 99.9%+ (degrade gracefully) | 99.9%+              |
| Freshness          | seconds-minutes OK      | seconds for hot content |
| Read:write ratio   | ~1000:1 (read-heavy)    | ~100:1                  |
| Consistency        | eventual is fine        | eventual is fine        |

Both columns accept eventual consistency, and that sets the CAP posture. Search is almost always AP over CP: during a partition you would rather return slightly stale or slightly incomplete results, fast and available, than block or error to guarantee the freshest and most complete answer. The exception is content that must never appear, such as a legal takedown. The [CAP topic](/study/system-design/cap-theorem-and-consistency#pacelc-theorem) showed that this choice exists only during a partition. The rest of the time, the trade is the one PACELC names, latency against consistency, and search gives up the freshest data for speed.

Those targets turn into hardware only after you count the requests and bytes, which the capacity estimate does next.

---

## Back-of-envelope capacity estimation

*Used to show that keystroke volume forces suggestions into memory, and to size the suggestion store and the full-text index.*

Autocomplete volume grows with keystrokes, and the suggestion store grows with the number of distinct queries kept times the size of each. A Google-scale search box shows both:

- Daily searches: 5B searches a day.
- Autocomplete multiplier: the server answers about 4 keystrokes per search before the user picks a suggestion, because the client debounces, waiting for a pause in typing (see [the serving section](#typeahead-serving-at-scale-caching-and-sharding)). 5B × 4 gives about 20B autocomplete requests a day.
- QPS: 20B / 86,400 s ≈ 230K QPS on average, and peak at about 2x is ~500K QPS.
- Latency budget: 100 ms end to end, minus ~40 ms of network, leaves ~60 ms on the server.

At ~500K QPS with ~60 ms per request, a disk read per keystroke does not fit. The suggestions must live in an in-memory data structure behind heavy caching.

The suggestion store keeps only frequent queries. The query history holds about 10B distinct queries, and the store keeps the top 100M distinct prefixes and queries. Each entry holds the query, about 20 bytes, plus its top 5 suggestions at about 20 bytes each, plus weights, for about 150 bytes an entry. 100M × 150 B ≈ 15 GB, which fits in RAM on a modest fleet. You shard it anyway, for headroom and replication.

The 15 GB estimate is a lower bound. It counts one top-k list per *terminal* query: the trie node where a complete stored query ends.

The trie section below also caches top-k at every *internal* prefix node, such as "c", "ca" and "cat". There are about as many internal nodes as distinct prefixes, and each one carries its own 5-suggestion cache of about 100 B. Empirically, those extra caches multiply the terminal-only size by about 1.5-3×, so budget ~25-45 GB for a trie that precomputes top-k at every node.

Storing top-k only at terminal nodes keeps the store near 15 GB. You pay the difference back in read latency, because every internal miss runs a DFS, a depth-first walk of the subtree. Choosing between 15 GB and 25-45 GB is the precompute-versus-compute bet from the opening again.

The full-text index sizes differently. 1B documents × ~1 KB of text is 1 TB raw. After compression an inverted index is typically 20-50% of the raw text, so ~200-500 GB. With replication factor 2 and overhead, plan ~1-2 TB across the cluster.

So autocomplete means hundreds of thousands of QPS, tens of GB in RAM and sub-100 ms answers. Full-text means an index of hundreds of GB to a TB, sub-500 ms answers, and shards across many nodes.

> [!INTERVIEW]
> How many requests per search does your QPS figure assume, and which client behavior sets that number?

Finding the documents that contain a word, without scanning all 1B of them, needs the inverted index.

---

## Inverted index fundamentals

*Used to find every document containing a term without a scan; later sections rank, shard, and refresh this structure.*

Finding the documents that contain "search" by reading all 1B documents would mean a full scan for every query. A keyword engine instead builds a map, ahead of time, from each term to the documents that contain it. That map is an **inverted index**: a term-to-documents map built at write time, so a lookup reads one list instead of every document. Every keyword engine in this topic runs on one: Lucene, and Elasticsearch, OpenSearch and Solr, which are built on Lucene.

A document reaches the index through an analyzer, the code that turns text into terms. The analyzer runs in steps. The tokenize step splits text into words, lowercase folds case, stop words drops filler such as "the", and stemming cuts "running" to "run". Some analyzers use lemmatization instead of stemming, which maps a word to its dictionary form, and some add synonym expansion. The terms that come out become keys in the inverted index.

```mermaid
flowchart LR
    D["Document"]
    subgraph AN["Analyzer"]
        T1["tokenize"] --> T2["lowercase"] --> T3["stop words"] --> T4["stemming"]
    end
    TM["terms"]
    II["Inverted index"]
    D --> T1
    T4 --> TM --> II
```

Each term's entry in the index is its **postings list**: the sorted document IDs that contain the term, with the term frequency in each document and, optionally, positions (for phrase queries) and offsets (for highlighting). Read the first row below as "search" appearing twice in d1, at positions 0 and 7, once in d5 and four times in d9:

```text
Term        Postings (docID : term-freq : positions)
--------    -----------------------------------------
"search"    -> [ (d1:2:[0,7]), (d5:1:[3]), (d9:4:[...]) ]
"engine"    -> [ (d1:1:[1]), (d3:1:[9]) ]
```

> [!WARNING]
> It is easy to treat the analyzer as an index-time detail. The *same* analyzer must also run at query time, or matches silently fail. If documents were stemmed to "run" and the query "running" is not, the lookup asks for a term the index does not contain and returns nothing, with no error.

The terms themselves sit in the term dictionary, the sorted set of all terms. Lucene often stores that dictionary as an **FST** (finite state transducer), a compact automaton that answers prefix lookups fast.

Lucene writes the index as **segments**: immutable files of postings. New documents create new segments, and Lucene periodically merges small segments into larger ones. Because a segment never changes after it is written, concurrent readers need no locks and crash recovery is cheap.

Postings lists stay small through compression. A list stores the gaps between document IDs instead of the IDs (delta encoding), so 1000, 1003, 1010 becomes 1000, 3, 7. Schemes such as Frame-of-Reference and PForDelta then pack those small gaps into few bits. A postings list of billions of IDs stays small and cache-friendly.

### What the index costs: storage, updates and positions

Against a scan or a B-tree, the inverted index gives O(1)-ish term lookup and fast intersection of postings lists for a multi-term query. You pay write amplification, meaning extra index work for every document written, and index storage of about 20-50% of the corpus. A B-tree on a single column cannot answer ranked, multi-term full-text queries efficiently, so the inverted index wins whenever queries search text rather than look up exact values.

Immutable segments buy lock-free reads, cache-friendliness and simple recovery, and they give up in-place updates. A delete writes a tombstone, a marker that hides the old document, and the space comes back only on merge. Heavy update workloads therefore cause segment churn and merge I/O storms. Pick a Lucene-style engine for read-heavy, append-mostly corpora, and avoid it for high-mutation OLTP-style data, meaning many small transactional updates.

Positions and offsets enable phrase and proximity search plus highlighting, and they inflate the index 2-4x. Store them only if you need phrase queries.

Retrieval now returns every matching document, but users look at only the first few, so the system needs a ranking order.

---

## Ranking and relevance

*Used to order retrieved candidates through a staged funnel, with BM25 as the base score and learning to rank only on the last stage.*

Retrieval finds the candidate matches; ranking decides their order. A query for "laptop" can match millions of documents while the user looks at only the top 10, so ranking quality shapes perceived search quality far more than recall does. Recall here means the share of relevant documents that get found at all.

Modern stacks rank in a funnel, running a more expensive scorer on fewer documents at each stage. Retrieval is cheap and aims for high recall: it cuts millions of documents to thousands with BM25 postings intersection, ANN vector recall and filters. First-pass ranking (L1) uses cheap features to cut thousands to hundreds. Re-ranking (L2) runs an expensive learning-to-rank model to cut hundreds to tens.

```mermaid
flowchart TD
    Q["Query"]
    R["(1) Retrieval / candidate generation — cheap, high recall, ~millions→~1000s; BM25 postings intersection, ANN vector recall, filters"]
    L1["(2) First-pass ranking (L1) — cheap features, ~1000s→~100s"]
    L2["(3) Re-ranking (L2, learning-to-rank) — expensive features/model, ~100s→~10s"]
    T["Top-k results"]
    Q --> R --> L1 --> L2 --> T
```

Raw occurrence counts make a poor base score. A page that repeats "quick" 50 times would beat a relevant page, and a long page would win just by containing more words. The older fix, TF-IDF, scores a term higher the more often it appears in a document (term frequency) and the rarer it is across the corpus (inverse document frequency, IDF). **BM25** is the workhorse lexical scorer and Lucene's default: TF-IDF plus two corrections. Term-frequency saturation, set by the k1 parameter, means the 10th occurrence of a word adds little over the 3rd. Document-length normalization, set by the b parameter (default 0.75), means a term in a short document counts more than the same term in a long one. IDF still down-weights common words and boosts rare ones. Typical defaults are k1 ∈ [1.2, 2.0] and b = 0.75.

### What the numbers show: BM25 on two documents

Score the query "quick fox" against two documents. The corpus has N = 10 documents with average length avgdl = 10 terms, and the parameters are `k1 = 1.2` and `b = 0.75`. The document frequencies are `df("quick") = 1` (rare) and `df("fox") = 3` (common).

The BM25 term score is `IDF · f·(k1+1) / ( f + k1·(1 − b + b·|D|/avgdl) )`, with `IDF = ln( (N − df + 0.5)/(df + 0.5) + 1 )`. Here f is the term's count in the document and |D| is the document's length.

- `IDF("quick") = ln((10−1+0.5)/(1+0.5) + 1) = ln(6.33 + 1) = ln(7.33) ≈ 1.99`
- `IDF("fox")   = ln((10−3+0.5)/(3+0.5) + 1) = ln(2.14 + 1) = ln(3.14) ≈ 1.15`

Doc A is short, `|D| = 5`, with "quick"×2 and "fox"×1. Its length factor is `1 − 0.75 + 0.75·(5/10) = 0.625`, so `k1·factor = 1.2·0.625 = 0.75`.

- quick: `1.99 · [2·2.2 / (2 + 0.75)] = 1.99 · (4.4/2.75) = 1.99 · 1.60 = 3.19`
- fox:   `1.15 · [1·2.2 / (1 + 0.75)] = 1.15 · (2.2/1.75) = 1.15 · 1.26 = 1.44`
- Doc A total ≈ 4.63

Doc B is long, `|D| = 20`, with "quick"×5 and "fox"×1. Its length factor is `1 − 0.75 + 0.75·(20/10) = 1.75`, so `k1·factor = 1.2·1.75 = 2.1`.

- quick: `1.99 · [5·2.2 / (5 + 2.1)] = 1.99 · (11/7.1) = 1.99 · 1.55 = 3.09`
- fox:   `1.15 · [1·2.2 / (1 + 2.1)] = 1.15 · (2.2/3.1) = 1.15 · 0.71 = 0.81`
- Doc B total ≈ 3.90

Doc A wins, 4.63 > 3.90, even though Doc B contains "quick" five times to A's two. The two BM25 corrections account for it. Saturation caps the term-frequency factor at `k1+1 = 2.2` no matter how large `f` grows. Going from 2 to 5 occurrences therefore moved quick's factor from 1.60 to 1.55 instead of raising it in proportion, and the small drop is the length penalty. Length normalization inflated the long document's denominator because its `|D|/avgdl = 2`, so each occurrence in B is worth less than one in the short A.

### Learning to rank and the signals it combines

BM25 sees only the text, and users also care whether a result is popular, recent or close by. **Learning to rank** (LTR) closes that gap. An LTR model learns to order results from many features at once. It is either a GBDT (gradient-boosted decision trees) such as LambdaMART, or a neural ranker. It trains on labeled or click data to optimize ranking metrics directly. Two common metrics are NDCG and MRR, and both reward putting the best results at the top. LTR runs only in the L2 re-rank stage, on the top candidates, because it is expensive per document.

The signals answer one question, what can make one document outrank another, and they fall into three groups:

- The query match: textual match (BM25) and semantic similarity.
- The user and moment: popularity and click-through rate (CTR), recency, geo and personalization signals.
- The operator: business rules such as boosts and pins, and quality or spam signals.

BM25 is exact-keyword, interpretable, cheap and needs no training, but it is blind to synonyms and meaning: it cannot see that "laptop" and "notebook" mean the same thing. Vectors catch meaning but miss exact IDs and SKUs, and they can report similarity that is not there. Best practice in 2024-2025 is hybrid retrieval, covered in [Vector and semantic search as a modern alternative](#vector-and-semantic-search-as-a-modern-alternative).

More ranking stages buy better relevance at the price of latency and complexity. Add an L2 re-ranker only when top-line relevance metrics justify the added p99 latency and serving cost; for small corpora a single BM25 pass is often good enough.

Personalized ranking buys engagement and breaks cacheability, because every user sees different results, and it makes debugging and reproducing a result harder. Trade cache hit ratio for relevance only where it moves the metric.

Ranking assumes the user pressed enter. Before that, every keystroke needs completions for a prefix within milliseconds, which is a different structure.

---

## Autocomplete with tries and prefix structures

*Used to answer a prefix in O(prefix length) from a cached top-k at each trie node, and to price the update that walks the whole path.*

Returning completions for "ca" means finding every stored string that starts with "ca". A **trie** (prefix tree) stores strings one character per edge, so walking down "c" and then "a" lands on the node whose subtree holds every string with that prefix, such as "car" and "cat". Each terminal node, where a stored string ends, stores that string's frequency or weight.

```mermaid
flowchart TD
    root["(root)"]
    c["c"]
    t["t"]
    dots["..."]
    a1["a"]
    e["e"]
    r["r"]
    t2["t"]
    a2["a"]
    car["[car]"]
    cat["[cat]"]
    tea["[tea]"]
    root --> c
    root --> t
    root --> dots
    c --> a1
    t --> e
    a1 --> r
    a1 --> t2
    e --> a2
    r --> car
    t2 --> cat
    a2 --> tea
    note["each terminal node stores frequency/weight"]
```

A naive trie query walks to the prefix node in O(len(prefix)), then runs a DFS over the subtree to collect every completion and sorts them by weight. Under "c" that subtree can hold millions of strings, so the DFS is the bottleneck at scale.

The fix is to precompute and cache top-k at each node. Every trie node stores the top-k completions of its prefix, for example the top 5, sorted by weight. A query then walks to the prefix node in O(len) and returns the cached list, which is O(1) after the walk, with no subtree scan:

```text
node "ca" ─> topk: ["cat"(9000), "car"(6000), "cake"(4000), ...]
node "to" ─> topk: ["today"(...), "tomorrow"(...), ...]
```

A plain trie with an array of 26 or more children per node wastes memory on sparse data, and four alternative structures trade that memory against speed and update cost. A ternary search tree (TST) gives each node three children, left, middle and right, so it uses less memory than a fat trie and reads slightly slower.

A radix tree, also called a Patricia trie, compresses each chain of single-child nodes into one edge. Long shared prefixes then cost one edge instead of one node per character, a big memory win for sparse tries.

The FST from the inverted-index section is what Lucene's completion suggester uses. That FST is a minimized DAG, a directed graph with no cycles, that shares suffixes as well as prefixes. Sharing suffixes makes the FST extremely compact, and the FST is immutable, so it suits read-only prefix maps and is costly to rebuild.

A sorted list with binary search, or prefix hashing, is the simplest option. Every string with a given prefix sits in one contiguous range of a sorted array, so for smaller datasets a binary search finds the range and the scan stays cache-friendly.

### What precomputed top-k costs: one update, many nodes

Caching a 5-item list at every node makes queries O(len) and hits the latency budget, and it inflates memory, because a list sits at every node. It also makes updates expensive: one frequency change can force updates to the top-k lists all the way up the prefix path. Pick precompute for read-heavy autocomplete, which is the default. Pick on-the-fly DFS only for tiny or rarely queried tries.

Follow one update. Suppose "cat" ranked below the top 5 and its frequency jumps 4000 → 9000 because it went viral. The update must walk the *entire prefix path* and re-check the cached top-k at each ancestor: "cat" → "ca" → "c" → (root), which is `len("cat") + 1 = 4` nodes. At each node it merges "cat"'s new weight into that node's current top-k, an O(k) compare-and-insert.

Trace the root's list, `["the"(50000), "and"(30000), "you"(12000), "car"(6000), "can"(5000)]`. With weight 9000, "cat" now beats "car"(6000) and "can"(5000), so the list becomes `["the", "and", "you", "cat"(9000), "car"(6000)]` and "can" is evicted. The cost is O(prefix_length × k) per single-item change. One word's update is cheap, but a busy stream of updates means constant top-k churn on the hot, high-fan-out nodes near the root, because every popular word touches "c" and the root. That contention is why near-real-time incremental top-k is hard, and why many systems prefer a periodic batch rebuild with an atomic swap instead.

The choice among plain trie, TST, radix tree and FST trades memory against build cost and update flexibility. The FST is the smallest and fastest to read but effectively immutable, so changing it means a rebuild. A plain trie is the easiest to mutate incrementally but uses the most memory. Choose an FST for static or periodically rebuilt suggestion sets, and a mutable trie for streaming updates.

A plain trie matches only from the start of a string, so the prefix "york" never reaches "new york". Infix matching ("search-as-you-type") needs **edge n-grams**: every leading slice of each word ("y", "yo", "yor", "york") indexed as its own entry, so "york" matches the second word of "new york". Indexing every suffix also works. Both multiply index size, so add infix matching only if the product needs it.

Every cached list depends on picking the k best of many weighted candidates, and on what "best" means.

---

## Top-k selection and weighting

*Used to pick the k highest candidates cheaply, and to weight them so trends move without discarding stable favorites.*

Top-k is the recurring subproblem of autocomplete and search: of thousands of weighted completions under "c", return the 5 heaviest, efficiently. Three techniques do it:

- Precomputed top-k lists, as in the trie section: O(1) read, O(rebuild) write.
- A min-heap of size k for streaming or on-the-fly selection. The heap keeps the k best candidates seen so far with the smallest on top, and a new candidate replaces the top only if it is heavier. Picking the top-k from n candidates costs O(n log k), without a full sort.
- Threshold and early-termination algorithms such as WAND and Block-Max WAND in Lucene. Each term's postings carry an upper bound on the score they can add, and Block-Max WAND keeps that bound per block of postings. When a document's best possible total cannot beat the current k-th score, the algorithm skips it. That cuts the postings scanned for ranked full-text queries dramatically.

What "top" means depends on the weight. Global popularity counts query frequency over some window, all-time or the trailing 7 or 30 days. An all-time count is stable but stale to trends, while a trailing window catches spikes but is noisier.

**Time-decayed popularity** is a weight that counts each past search by its age: weight = Σ e^(−λ·age), where λ sets how fast old searches fade. A search from today counts near 1 and one from long ago near 0, so fresh signal dominates. It catches trending terms such as "oscars 2026", which spikes and then fades, without a hard cutoff.

A personalized or contextual weight blends the global weight with the user's history, location and language. It breaks global cacheability, which [the serving section](#typeahead-serving-at-scale-caching-and-sharding) deals with.

The weight choice trades stability for trend response. Time-decay is the modern default because it catches trends and old searches clean themselves out, but it needs periodic recomputation and a tuned λ.

Exact counting is expensive at massive scale, so approximate top-k uses sampling or sketches. A **Count-Min Sketch** is a small fixed table of counters that estimates each query's frequency, overcounting when different queries share counters. It saves memory and CPU and can occasionally misorder near-ties. For autocomplete, near-ties rarely matter, so approximate counting with a Count-Min Sketch is a common, defensible choice.

A fixed k at build time is cheap: precomputing the top 5 costs little. If the UI later wants the top 10, you must rebuild, so store a slightly larger k than the UI needs, for headroom.

Precomputed lists answer one keystroke. Serving hundreds of thousands of keystrokes per second within 100 ms is a caching and sharding problem.

---

## Typeahead serving at scale, caching and sharding

*Used to serve about 500K QPS inside 100 ms through debounce, layered caches, and prefix sharding, and to place the per-user re-rank after the shared cache.*

At ~500K QPS with ~60 ms of server time, nothing can be recomputed per keystroke. The serving tier is a fan-out and caching problem: it answers from RAM and caches at every layer, from the browser to the trie shards.

```mermaid
flowchart TD
    Client["Client (debounce + client cache)"]
    CDN["CDN / edge (cache popular prefixes)"]
    GW["API Gateway / LB"]
    SS["Suggestion Service (stateless)"]
    LC["Local in-process cache"]
    DC["Distributed cache (Redis: prefix -> topk JSON)"]
    Trie["Trie shards (in-memory, sharded by prefix)"]
    DA["Data Aggregation"]
    Client --> CDN
    CDN --> GW
    GW --> SS
    SS --> LC
    SS --> DC
    LC -->|miss| Trie
    DC -->|miss| Trie
    DA -->|periodic rebuild| Trie
```

The cheapest savings happen in the client, and they cost nothing server-side. A user typing "car" produces "c", "ca" and "car" in quick succession, and the requests for the first two are mostly wasted. A **debounce** is a short wait, ~50-100 ms of typing pause, before the client fires a request. A throttle, which caps how often requests may fire, is the alternative. Either cuts request volume sharply and avoids racing responses.

The client can also cache responses and prefetch. Once it has suggestions for "ca", it can often filter them locally for "car" without a round trip.

Responses can also arrive out of order. If the slow "ca" response lands after the fresh "car" one, it overwrites the right suggestions with stale ones. Cancelling stale in-flight requests, or discarding any response older than the latest, prevents that.

On the server, a prefix→top-k cache in Redis or Memcached is extremely effective because prefix popularity is Zipfian: a tiny set of prefixes ("a", "am", "ama"...) covers a huge share of traffic. Hit ratios of 90-99% are realistic. Edge or CDN caching of the most popular, non-personalized prefixes puts suggestions physically near users, which removes long-haul round trips and offloads the origin.

### Where it breaks: hot shards under prefix sharding

The trie is sharded by prefix. One scheme routes prefixes starting with a range, such as "a"–"f", to shard 1, and so on. Another hashes the *first N characters*. Either way, every keystroke for a given prefix hits one shard, which gives good locality and cache affinity.

Naive first-letter sharding creates hot shards, because "s", "a" and "t" are far more common than "z" and "q". Viral events add hot keys on top. The fixes are consistent hashing on a longer prefix, splitting hot ranges, and replicating hot shards. Consistent hashing spreads the busy "s" range across shards, but one viral prefix still maps to one shard: as the [caching topic](/study/system-design/caching-and-cdn#hot-keys-and-sharding) showed, hashing never splits one hot key, so that key needs replicas.

Sharding by prefix beats sharding by a hash of the full query on cache and locality, and it risks hot shards. Full-query hashing spreads load evenly, but one prefix's completions may then span many shards, so each keystroke needs a scatter-gather and pays worse latency. Prefix sharding with hot-shard replication is the usual winner.

### Where personalization goes: one shared list and a per-user re-rank

Personalization is where the shared cache gets expensive. Fully per-user precomputed lists do not scale, because the store grows as N_users × N_prefixes. 100M users × 100M prefixes = 10^16 entries, and at even 150 B each that is ~1.5 exabytes, which is infeasible. Keying the Redis cache by user and prefix fails the same way, and it drops the hit ratio, because each user's entries serve only that user.

The fix splits the work by who it depends on. You cache *one global list per prefix*, 100M entries or the ~15 GB from the capacity section. At request time, a thin layer or the client re-ranks only the ~5-10 items that list returns, using the user's personal signals. The expensive global computation stays cacheable, and the personal part costs a few comparisons per request.

> [!KEY-TAKEAWAY]
> Personalized typeahead keeps the shared cache by personalizing *after* it: serve the global top-k for the prefix, then re-rank those few items per user. The price is that the re-rank can reorder only what the global list returned; a personal favorite that is not in it cannot appear.

Caching everything maximizes hit ratio and minimizes cost; personalization improves relevance but busts the cache. The hybrid, a global cache plus a light personal re-rank, is the standard compromise.

A bigger client debounce means fewer requests and lower cost, but suggestions feel laggy. Tune it around ~50-100 ms; that setting is a UX-versus-cost trade-off.

These cached lists go stale as query popularity changes, and rebuilding them is the indexing pipeline's job.

---

## Indexing pipeline and near-real-time updates

*Used to turn query logs and database changes into published indexes by batch rebuild, near-real-time update, or both.*

A spike of searches for "oscars 2026" reaches the suggestion lists only after the write path processes it: a nightly rebuild shows it tomorrow, and a streaming update shows it within seconds. The write path is a separate system from the read path. It aggregates raw signal, such as query logs and document changes, builds the index or trie, and publishes it to the serving tier. How fast this loop runs determines freshness.

On the 200M-DAU timeline, the document-change half of the write path's input already exists: the [message-queue topic](/study/system-design/message-queues-and-async#fan-out-patterns) routed the 8,000 peak posts per second to search through a broker instead of a synchronous call.

The autocomplete data-aggregation pipeline streams query logs through Kafka or Kinesis into an aggregator. The aggregator counts, applies time-decay, and filters spam and PII. Its output, the weighted query set, feeds two paths: a batch builder that produces a new trie or FST, and a stream of incremental top-k updates.

```mermaid
flowchart TD
    QL["Query logs / clickstream"]
    AG["Aggregator (count, time-decay, filter spam/PII)"]
    WQ["Weighted query set"]
    TB["Trie/FST builder"]
    SS["Serving shards"]
    INC["incremental top-k updates"]
    QL -->|"stream: Kafka/Kinesis"| AG
    AG --> WQ
    WQ -->|batch| TB
    TB -->|publish| SS
    WQ -->|stream| INC
```

Those two paths are the two update paradigms. A **batch rebuild** is an offline job, hourly or daily, that recomputes weights, rebuilds the whole trie or FST, and swaps it into the serving tier atomically. In a blue-green swap, the new copy is built beside the live one, and traffic switches to it in one step. Batch rebuilds are simple and consistent, but data is stale between rebuilds and each rebuild is heavy.

A near-real-time (NRT) incremental path streams events and updates counts and top-k lists live. The NRT path is fresh within seconds but complex, because concurrent updates to shared top-k lists, ordering and correctness are all hard, as the trie section's root-node trace showed.

### The Lucene version: translog, refresh, flush and merge

Full-text engines run their own NRT loop. In Elasticsearch, which builds on Lucene, new documents go to an in-memory buffer and to the **translog** (a write-ahead log), which makes them durable before they reach a segment. A refresh, by default every 1 s, turns the buffer into a searchable in-memory segment. That refresh is the "near-real-time" 1-second visibility. A flush fsyncs segments to disk and truncates the translog, and background merges combine small segments into big ones.

The refresh interval is the main freshness-versus-throughput knob. A shorter interval makes new documents visible sooner but creates more tiny segments and more merge pressure. A longer interval gives higher indexing throughput and fewer segments.

### Keeping the index in step with the database: CDC instead of dual writes

Keeping a search index in step with a database looks easy: write to the database, then write to the index. Suppose the application commits an order to MySQL and then crashes before it updates Elasticsearch. The index now lacks a row the database has, and nothing will repair it. Writing to both stores from the application is dual-writing, and it drifts on partial failure.

The modern ingestion pattern streams the database's own change log instead, through [change data capture](/study/system-design/databases-sql-nosql-sharding-replication#change-data-capture-and-keeping-systems-in-sync). For example, Debezium reads the MySQL binlog or Postgres WAL into Kafka, and an indexer consumes that stream into Elasticsearch. The search index becomes an eventually-consistent materialized view of the source of truth: a derived copy that is decoupled from the database and can be rebuilt by replaying the log.

> [!WARNING]
> A dual write looks safe because both calls sit next to each other in the code. They are two separate commits, and any crash, timeout or failed retry between them leaves the index and the database disagreeing. CDC removes the second commit from the application: the indexer follows what the database already committed.

Batch is simple, consistent and easy to reason about, but stale. NRT is fresh, but complex, and it can serve partially updated state. Pick batch for slowly changing corpora, such as a product catalog updated nightly, and NRT for fast-moving content such as news, social and trends. Many systems run both: a batch baseline with an NRT overlay.

Dual-write is simpler to build, but it risks index and database divergence on crashes and couples the two systems. CDC adds moving parts, Kafka and a connector, and it gives durability, replay and decoupling. Prefer CDC at scale, or whenever correctness matters.

The refresh interval and rebuild cadence trade freshness against indexing cost and merge I/O. A standard answer relaxes refresh, for example to 30 s, during bulk backfills and tightens it for live traffic.

An atomic blue-green swap gives a consistent snapshot and easy rollback, but it doubles memory during the swap. An in-place update is memory-lean but can serve inconsistent intermediate state.

Fresh suggestions still miss when the user types "teh", so the next section matches terms that are a few edits away.

---

## Spell correction and fuzzy matching

*Used to recover from typos by finding dictionary terms within a small edit distance, from cheap lookups to phrase-level models.*

Users type "teh" and "recieve" and expect the system to recover, either with "did you mean..." or by just working. Correction finds dictionary terms within a small **edit distance**: the number of single-character edits that turn one string into the other. Levenshtein distance counts insertions, deletions and substitutions. The Damerau-Levenshtein variant also counts a transposition, a swap of two adjacent characters, as one edit.

Concretely, `Levenshtein("teh","the") = 2`: delete the first "e", then insert an "e" after "h", two operations. `Damerau-Levenshtein("teh","the") = 1`: one adjacent swap of "e"↔"h". Transposition is a common typing error, and Damerau-Levenshtein counts it as one edit, so that one-edit view keeps the candidate set small and catches it cheaply.

Comparing a typo against every dictionary word is too slow, so each technique below avoids that scan in its own way. The first four index the dictionary; the last two pick among candidates using context. They run from cheapest to richest.

A **Levenshtein automaton** is a DFA, a state machine that accepts or rejects a string, built to accept every term within edit distance 1 or 2 of the query term. Lucene intersects it with the term dictionary FST, which gives fast fuzzy term lookup without scanning all terms.

A BK-tree is a metric tree that indexes the dictionary by edit distance, so a query for "all words within distance d" runs in sublinear time.

An n-gram index stores the character n-grams of each term, such as its trigrams. A typo shares most trigrams with the intended word, so high overlap marks a candidate. The method tolerates typos well and is language-agnostic.

**SymSpell** is a corrector that precomputes the deletes of every dictionary term into a hash map. Its lookups are extremely fast, orders of magnitude faster than a BK-tree, at the cost of large precomputed storage, and it is the modern default for high-throughput spell correction.

Elasticsearch's **phrase suggester** is a corrector that adds context by using an n-gram language model to pick corrections that fit the whole phrase, from co-occurrence and frequency, rather than the nearest word per token. Phrase-level context is what makes "did you mean" read well.

A noisy channel model scores each candidate as P(correction | typed) ∝ P(typed | correction) · P(correction): how likely this typo is when the user meant that word, times how common that word is. Modern systems train seq2seq or transformer spell correctors on query logs, using the correction the user clicked next as the label.

### How SymSpell finds candidates with deletes only

Index the dictionary word "cat" by generating its distance-1 *deletes* and mapping each back to the original: `{"at" → cat, "ct" → cat, "ca" → cat, "cat" → cat}`. At query time the user types the typo "cot". Generate *its* deletes too: `{"ot", "ct", "co", "cot"}`. Look each one up in the map. "ct" hits the bucket that points to "cat", so "cat" surfaces as a candidate with a single hash probe and no dictionary scan. Verify the real distance once: `cat ↔ cot` = 1 (substitute a→o).

A substitution ("a"→"o") is caught because *both* sides delete the differing letter and meet at the common remainder "ct". So you only ever generate deletes, which is cheap, never the full set of inserts, substitutions and transpositions, which is expensive, and you generate them symmetrically on the dictionary and the query.

### What each corrector costs

Edit distance 2 catches more typos than distance 1, but the candidate set and the false-positive rate explode. Distance 1 with transpositions covers most real typos cheaply. The standard choice allows distance 2 only for longer terms.

SymSpell gives the fastest lookup at the price of a huge precompute and memory. A BK-tree is balanced, with moderate memory. A Levenshtein automaton integrates natively with Lucene's FST. Pick SymSpell for latency-critical correction at scale, and the automaton when you are already on Lucene.

Silent auto-correction is smooth, but it is wrong for names, codes and rare-but-intended terms, such as a real SKU the user typed. Suggesting ("did you mean") is safe but adds a click. The blend auto-corrects on high confidence and shows "showing results for X, search instead for Y."

The term suggester works per token, which is cheap but blind to context. The phrase suggester adds a language model for far better suggestions at higher index and compute cost.

Edit distance repairs spelling but cannot connect "laptop" to "notebook"; matching by meaning needs vector search.

---

## Vector and semantic search as a modern alternative

*Used to retrieve by meaning with embeddings and ANN indexes, and to fuse those hits with BM25 results by rank position through Reciprocal Rank Fusion.*

A query for "notebook" misses a page that says only "laptop", because keyword search matches *strings*. Semantic search matches *meaning*. An **embedding** is a dense vector, for example 768 numbers, that an embedding model computes from text so that items with similar meaning sit near each other in vector space. Retrieval then finds the vectors nearest the query vector. Embedding retrieval is the backbone of modern RAG, recommendations, and search that understands intent.

```mermaid
flowchart LR
    QT["Query text"]
    EM1["embedding model"]
    QV["query vector q (e.g. 768-dim)"]
    CD["Corpus docs"]
    EM2["embedding model"]
    DV["doc vectors (indexed in ANN structure)"]
    RET["Retrieval: find vectors nearest to q by cosine/dot product (top-k)"]
    QT --> EM1 --> QV
    CD --> EM2 --> DV
    QV --> RET
    DV --> RET
```

Exact nearest-neighbor search compares the query with every vector, which is too slow over billions of vectors. **Approximate nearest neighbor (ANN)** search trades a little recall for speed: an index finds most of the true nearest vectors while examining a small fraction of them. Three index families dominate.

HNSW (Hierarchical Navigable Small World) is a layered proximity graph searched by greedy navigation from the top layer down. The [databases topic](/study/system-design/databases-sql-nosql-sharding-replication#vector-databases-and-similarity-search) introduced it. It has excellent recall and latency, uses a lot of memory, and is the de-facto default, used by pgvector, Weaviate, Qdrant, Elasticsearch and Lucene.

HNSW gets its speed from layers, and a skip list explains why. A skip list is a sorted list with extra sparse layers of express links that jump over many elements.

HNSW draws each vector's top layer at random. Each higher layer therefore holds only a small fixed fraction of the nodes in the layer below, so a few layers cover billions of vectors. The sparse top layers play the express role: a handful of nodes with long-range links. A few greedy hops there cover enormous distance and land the search near the right region cheaply.

The search then drops into progressively denser lower layers, the local roads. At each layer it greedily hops to the nearest neighbor, until the bottom layer pins the nearest match. Long jumps first and small steps last turn a linear scan of billions of vectors into roughly logarithmic hops.

The skip-list picture stops working at one point. A skip-list search is exact, but a greedy hop in HNSW can stop at a node that is only close to the true nearest. That possible early stop is why HNSW has a recall setting, efSearch, and a skip list has none.

IVF (inverted file) clusters the vectors and searches only the clusters nearest the query. It uses less memory than HNSW, and its nprobe setting, the number of clusters searched, tunes recall against speed.

PQ (product quantization) compresses vectors to save memory at some recall cost. PQ is often combined with IVF as IVF-PQ for billion-scale search on a budget.

### Hybrid search: fusing BM25 and vectors with RRF

Each retriever has a blind spot the other covers. BM25 finds exact matches such as IDs, rare tokens and names; vectors find synonyms and intent. **Hybrid search** is the 2024-2025 best practice. It runs BM25 (sparse, lexical) and vector (dense, semantic) retrieval in parallel, then fuses the results. Common fusion methods are Reciprocal Rank Fusion (RRF) and a learned weighting, a model-tuned mix of the two scores.

The raw BM25 and cosine scores are on incomparable scales, so RRF fuses the two ranked lists using only *rank position*: `RRF(d) = Σ_i 1/(k + rank_i(d))`. The sum runs over each list `i` the document appears in, and `k ≈ 60` is a smoothing constant that keeps a single #1 finish from dominating.

Fuse three documents with `k = 60`:

| Doc | BM25 rank | Vector rank | RRF score                                   |
|-----|-----------|-------------|---------------------------------------------|
| D1  | 1         | 30          | `1/61 + 1/90 = 0.01639 + 0.01111 = 0.02750` |
| D2  | 3         | 2           | `1/63 + 1/62 = 0.01587 + 0.01613 = 0.03200` |
| D3  | 2         | 50          | `1/62 + 1/110 = 0.01613 + 0.00909 = 0.02522`|

The fused order is D2 (0.03200) > D1 (0.02750) > D3 (0.02522). D1 topped BM25 and D3 was second there, yet D2 wins, because it ranked well in *both* lists (3rd and 2nd) while D1 and D3 sat near the bottom of the vector list. RRF rewards consensus across retrievers over a single spectacular finish, so a document that is both lexically and semantically relevant rises to the top.

Embeddings also change autocomplete. Beyond the prefix trie, they enable suggest-by-intent: typing "cheap flights to warm places" can suggest destinations. Language models power query rewriting and expansion. For literal prefix completion, though, tries and FSTs are still faster and cheaper.

Vectors capture meaning and synonyms and work across modalities, such as text against images. They cost embedding compute and large RAM for the ANN index, they are hard to debug ("why did this match?"), and they miss exact keyword and ID matches. BM25 is cheap, interpretable and exact, but literal. Hybrid beats either alone in most benchmarks; pay the extra complexity only if semantic recall matters.

ANN trades a few points of recall for orders-of-magnitude speedup over exact search, so at scale you always use ANN. Tune efSearch or nprobe for the recall-versus-latency point you need.

HNSW gives the best recall and latency, the highest memory and an expensive incremental build. IVF-PQ uses far less memory with some recall loss, which suits billion-scale or budget-bound search. Pick HNSW for fewer than ~100M vectors and latency-critical search; pick IVF-PQ when memory or cost dominates.

Changing the embedding model means re-embedding the whole corpus, an expensive migration, so version your embeddings. Higher dimensionality is more expressive but uses more memory and slows distance computation; quantization (storing each number at lower precision) and dimensionality reduction (using shorter vectors) trade recall for cost.

Elasticsearch and OpenSearch bundle the inverted index, BM25, suggesters and vector search in one managed engine, so that engine's model and knobs come next.

---

## Elasticsearch and OpenSearch in practice

*Used to map this topic's structures onto Elasticsearch/OpenSearch shards, mappings, suggesters, and pagination, and to size shards.*

Most interview answers land on Elasticsearch or OpenSearch, which run Lucene as a managed, distributed cluster. An Elasticsearch index is split into **shards**: each shard is an independent Lucene index. Shards have replicas for high availability and read scaling. The shard count is fixed at creation, and changing it means creating a new index (by reindexing, or with the split and shrink APIs), so sizing shards is a real design decision.

Documents are JSON, and mappings define each field's analyzer and type. Two field types matter for this topic, alongside `text` and `keyword`. `completion` is the FST-based suggester field, and it is kept in memory (on the heap before Lucene 10.2, off-heap since). `search_as_you_type` builds edge n-gram subfields automatically, for infix typeahead.

The suggesters map onto earlier sections. `completion` gives fast prefix autocomplete through an FST and prefers a single shard. `term` and `phrase` handle spell correction. `context` filters or boosts suggestions by category or geo.

A search is a scatter-gather run by the **coordinating node**, the node that received the request. In the query phase, it scatters the query to all relevant shards. Each shard returns its best hits, and the coordinating node merges them into the global top-k. The fetch phase then retrieves the documents for the final page.

Deep pagination with `from` + `size` is expensive because every shard must return `from + size` hits. A request for `from` = 9,000 and `size` = 10 asks every shard for 9,010 hits. On 20 shards, the coordinator sorts 9,010 × 20 = 180,200 hits to show 10. By default, Elasticsearch rejects any request where `from` + `size` passes 10,000. Use `search_after` instead. It continues from the last sort values of the previous page, so it skips the earlier hits.

Replicas increase read throughput and survive node loss. More shards parallelize work but add coordination overhead and a fixed per-shard cost. Over-sharding is a classic mistake.

Managed Elasticsearch or OpenSearch gives you proven retrieval, ranking, suggesters and high availability out of the box, so you ship fast. A trie service of your own gives lower latency and cost at extreme autocomplete scale, plus full control. Most teams should use Elasticsearch. At hyperscale, LinkedIn's Cleo is a custom in-memory prefix index built from an inverted index, a Bloom filter and a forward index.

The `completion` suggester is the fastest prefix option, memory-resident and biased to a single shard. `search_as_you_type` supports infix and multi-term matching but builds a larger index. A custom trie gives the most control and the lowest latency, but you own it. Match the choice to product needs and scale.

Few large shards mean less overhead, but slower recovery and rebalancing and coarser parallelism. Many small shards mean more parallelism and faster recovery, but more coordination and memory overhead. Aim for ~10-50 GB per shard.

Shards, replicas, rebuilds and consumers all fail at some point, so the next section designs how search degrades when they do.

---

## Failure modes and graceful degradation

*Used to keep search answering through hot keys, stampedes, bad builds, slow re-rankers, and lag by returning a worse result instead of an error.*

At 500K QPS something is always broken. Design so that failures *degrade*, giving worse suggestions, rather than *fall over* with errors and timeouts. For autocomplete in particular, no suggestions is an acceptable degraded state: the user can still type and press enter.

Each common failure is handled by asking what keeps answering, and the answers fall into four groups:

- More copies take the load:
  - A hot shard or hot key, from a viral prefix or a celebrity name: replicate hot shards, add per-key caching at the edge, and split hot key ranges. Consistent hashing avoids a full reshard.
  - Node loss: replicas serve reads, and the coordinator retries on surviving shard copies.
- An earlier answer is served instead:
  - A [cache stampede](/study/system-design/caching-and-cdn#cache-stampede-thundering-herd-and-mitigations) when a popular prefix's entry expires: use request coalescing (single-flight, so one request refills the entry while the others wait), stale-while-revalidate (serve the old entry while one request refreshes it) and jittered TTLs (random expiry offsets so popular entries do not expire together).
  - An index rebuild or publish failure: keep serving the previous good snapshot through the atomic blue-green swap with rollback, and never swap in a partially built index.
- A cheaper answer is served instead:
  - A slow re-ranker or downstream service: enforce per-stage timeouts and return candidates without the L2 re-rank instead of blocking, which degrades relevance gracefully.
  - A query-of-death, a pathological query such as a huge fuzzy distance or thousands of clauses: circuit-break, cap query complexity (maximum clauses, fuzzy distance), and shed load.
- Serving continues while freshness drops:
  - Ingestion lag or backpressure: if Kafka lags, freshness drops but serving is unaffected, because the decoupled write path protects reads. Monitor consumer lag.

Every one of these degradations deliberately trades quality for availability. Under overload, the system returns cached, stale or global (non-personalized) results and drops L2 re-ranking.

> [!KEY-TAKEAWAY]
> For search, a fast decent answer beats a slow perfect one. Name the degraded mode in the design: under overload, return cached, stale or global (non-personalized) results and drop L2 re-ranking.

Each section made one precompute-versus-compute bet, and the closing table puts all of those bets side by side.

---

## Trade-offs and when to use what

*Used to put every earlier precompute-versus-compute bet in one table, with the workload condition that picks each side.*

The table collects each decision from the sections above, with the condition that picks each side:

| Decision                     | Option A                | Option B                  | Pick A when… / Pick B when…                                  |
|------------------------------|-------------------------|---------------------------|--------------------------------------------------------------|
| Autocomplete backing store   | In-memory trie/FST      | Elasticsearch completion  | A: hyperscale QPS, own latency/cost. B: pragmatic, ship fast.|
| Suggestion freshness         | Batch rebuild           | NRT/streaming incremental | A: slow-changing corpus. B: trends/news, freshness critical. |
| Top-k                        | Precompute at nodes     | On-the-fly DFS + heap     | A: read-heavy (default). B: tiny/rare tries, freshness.      |
| Suggestion weight            | All-time popularity     | Time-decayed / windowed   | A: stable head. B: capture trends (modern default).          |
| Sharding                     | By prefix               | By hash of full query     | A: locality/cache (usual). B: even load, no hot ranges.      |
| Ingestion                    | Dual-write              | CDC (log → Kafka → index) | A: simple/small. B: correctness, replay, decoupling.         |
| Retrieval                    | BM25 (lexical)          | Vector/semantic           | A: exact/IDs, cheap. B: meaning/synonyms. Hybrid: usually.   |
| ANN index                    | HNSW                    | IVF-PQ                    | A: <100M vec, latency. B: billions, memory/cost.             |
| Spell correction             | SymSpell                | Levenshtein automaton     | A: latency-critical, RAM ok. B: already on Lucene.           |
| Personalization              | Global cached           | Per-user re-rank          | A: max cache hit. B: relevance. Hybrid: global + light rerank.|
| Consistency posture          | —                       | —                         | Almost always AP: fast/available > freshest/complete.        |

These principles sit under the table:

1. Separate read and write paths, because they have opposite optimization goals.
2. Precompute for reads, and tolerate write cost and staleness, because search is AP.
3. Cache and shard along the access pattern (prefix), then fix the hot spots.
4. Degrade gracefully, trading quality for availability under load.
5. Prefer hybrids over purity: batch with NRT, BM25 with vectors, global with personalized.

Those principles answer the opening question. Precompute wherever reads dominate, and compute at read time only where freshness or personalization is worth the latency it costs.

---

## Common interview follow-up questions

- How would you support multi-word / infix typeahead ("new y" → "new york"),
  not just left-anchored prefixes? (edge n-grams, suffix indexing, cost trade-offs)
- How do you handle trending queries that spike suddenly (e.g. breaking news)?
  (time-decay weighting, NRT overlay on batch baseline, hot-key handling)
- How do you keep the suggestion index fresh within seconds without expensive
  full rebuilds? (streaming incremental updates vs atomic batch swap)
- How do you shard the trie and avoid hot shards? (prefix vs hash, replicate
  hot ranges, consistent hashing)
- How would you add personalization without destroying your cache hit ratio?
  (global cache + thin per-user re-rank)
- How do you spell-correct at 500K QPS? (SymSpell/automaton, distance limits,
  auto-correct vs "did you mean")
- Walk me through what happens on a single keystroke end to end (debounce →
  edge cache → service → cache → shard → response).
- When would you reach for vector/semantic search, and how do you combine it
  with BM25? (hybrid, RRF, blind spots of each)
- How do you keep your search index consistent with the source-of-truth DB?
  (CDC vs dual-write, materialized-view mental model)
- How do you rank results, and where do you insert a learning-to-rank model?
  (retrieval → L1 → L2 funnel, cost per stage)
- How does the system degrade when a shard, the re-ranker, or ingestion fails?
- Estimate the QPS, storage, and memory for autocomplete at N searches/day.
- Why is search typically AP not CP, and when might you need CP-ish
  behavior in search? (e.g. compliance/legal takedowns must not appear)

---

## References

*Foundational only — source list for the claims above; no later section depends on it alone.*

- Alex Xu, *System Design Interview* (Vol. 1), Ch. "Design a Search Autocomplete
  System" — trie, top-k precomputation, data-gathering vs query service, sharding.
- ByteByteGo blog & YouTube — "Design a Search Autocomplete System", "How Search
  Engines Work", inverted index and typeahead videos.
- Elastic docs — Search suggesters (completion / term / phrase / context),
  `search_as_you_type` field, near-real-time search (refresh/flush/translog),
  shards and replicas. https://www.elastic.co/guide/
- Apache Lucene documentation — segments, FST term dictionary, BM25 default
  similarity, Block-Max WAND, Levenshtein automaton for fuzzy queries.
- *Okapi BM25* — Wikipedia (formula, k1 term-frequency saturation, b length
  normalization, comparison to TF-IDF). https://en.wikipedia.org/wiki/Okapi_BM25
- Martin Kleppmann, *Designing Data-Intensive Applications* — indexes,
  materialized views, CDC / log-based derived data, stream processing.
- Debezium documentation — CDC from MySQL binlog / Postgres WAL into Kafka for
  keeping search indexes in sync.
- Pinecone / Weaviate / Qdrant learning centers — vector embeddings, HNSW, IVF,
  product quantization, hybrid search and Reciprocal Rank Fusion.
- HNSW paper — Malkov & Yashunin, "Efficient and robust approximate nearest
  neighbor search using Hierarchical Navigable Small World graphs."
- SymSpell (Wolf Garbe) — symmetric-delete spelling correction algorithm.
- WAND — Broder et al., "Efficient query evaluation using a two-level retrieval
  process" (CIKM 2003); Block-Max WAND — Ding & Suel, "Faster top-k document
  retrieval using block-max indexes" (SIGIR 2011).
- Count-Min Sketch — Cormode & Muthukrishnan, "An improved data stream summary:
  the count-min sketch and its applications" (2005).
- The System Design Primer (GitHub, donnemartin) — search, indexing, caching.
- Engineering blogs: LinkedIn (typeahead / Cleo), Meta (Unicorn social search),
  DoorDash / Uber (search platform), Elastic (relevance & vector search).
- YouTube: Gaurav Sen "Design Search Autocomplete", Hussein Nasser (inverted
  index / Elasticsearch internals), "Jordan has no life" system-design series.
