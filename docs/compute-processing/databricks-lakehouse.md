---
sidebar_position: 4
title: Databricks & the Lakehouse
---

# Databricks & the Lakehouse

## Databricks vs. the AWS-native stack

Ingestion tooling looks broadly similar across both platforms, and in both
cases it's common to land data in the lake first and transform from there.
Glue has connection bookmarks for incremental database loads; plain Spark
on Databricks instead relies on parallelism settings for database
connections rather than a bookmark concept.

For incremental loads specifically: Glue uses Spark bookmarks, while
Databricks uses `COPY INTO` (manual, idempotent batch loads) and **Auto
Loader** (automatic, incremental loads as files arrive). For schema
discovery and registration, Glue relies on the Glue Crawler; Auto Loader
does it inline as part of the streaming job itself. Both support schema
evolution to a point — but registering tables as part of the Spark job
itself (which a transactional lake format makes natural) is generally the
better pattern than a separate crawler step.

On the catalog side, Glue Catalog integrates natively with Glue, EMR,
Redshift, and SageMaker. Unity Catalog plays the equivalent role on
Databricks, and currently goes further on lineage — Databricks tracks
table- and column-level lineage natively, where AWS doesn't have a direct
equivalent yet (Glue DataBrew offers some lineage, but that means
introducing yet another tool). For data quality, Delta Live Tables
*expectations* (or plain `CHECK` constraints on normal tables) are the
Databricks-native answer; the closest AWS equivalent is Glue DataBrew
(visual-only, for analysts) or the newer Glue Data Quality service. The
cross-platform option either way is the open-source **Great Expectations**
library — Python-only, but usable on EMR or Glue just as easily as on
Databricks. Other tools in this space: Deequ, Griffin, and Pandas
Profiling.

## Why a transactional table format matters

A transactional lake format (Delta, Iceberg, or Hudi) adds four things a
plain Parquet-on-S3 lake doesn't have:

- **Updates** — including handling late-arriving data in a streaming
  context, and unifying the streaming and batch write paths.
- **Deletes** — required for GDPR/CCPA compliance. Delta's *deletion
  vectors* make this efficient for incremental updates without rewriting
  whole files (and pair well with Predictive I/O); CCPA-driven deletes
  still need a `VACUUM` to actually reclaim the space.
- **Debugging and time travel** — each version is retained separately
  until explicitly cleaned up, so you can inspect (or roll back to) any
  prior state.
- **Performance** — a separate metadata layer skips far more data than
  plain file listing could: it avoids S3 listing entirely for huge
  partitions, adds extra file-skipping statistics, and supports
  compaction/sorting strategies that skip whole blocks. Delta's *low
  shuffle merge* avoids rewriting an entire file just to apply a small
  change.

AWS supports Iceberg, Delta, and Hudi, with particularly strong Athena
integration for Iceberg. Databricks is Delta-first (other formats are
usable via libraries, but Delta gets first-class support). External
benchmarks generally favor Delta on raw performance — see the Onehouse
(written from the Hudi project's perspective) and Databeans comparisons for
more detail than fits here.

## Ingesting data on Databricks

**Object storage sources:**

1. Small files via the Databricks UI (CSV/TSV, under 10 files and under
   100MB each, per upload) — testing and learning only.
2. `COPY INTO` — idempotent, manual loads from a cloud location:
   ```sql
   COPY INTO user_ping_target FROM ${c.source} FILEFORMAT = JSON
   FORMAT_OPTIONS ("mergeSchema" = "true") COPY_OPTIONS ("mergeSchema" = "true")
   ```
   Useful specifically for re-populating historical data alongside an
   Auto Loader stream.
3. **Auto Loader** — automatically and incrementally loads new files as
   they land, in parallel. Incremental tracking is backed by RocksDB; for
   very high-volume sources, `cloudFiles.maxFileAge` expires old checkpoint
   entries to control both storage cost and Auto Loader startup time.

   *Schema inference:* on first read, Auto Loader samples the first 50GB
   or 1,000 files (whichever comes first) and stores the result under a
   `_schemas` directory. CSV/JSON columns default to `string` unless you
   set `cloudFiles.inferColumnTypes = true`; mismatched types across files
   get upcast (int → float) or, worst case, fall back to string.
   `cloudFiles.schemaHints` lets you override inference for specific
   columns. Initial inference can take a couple of minutes on very large
   source directories, but shouldn't meaningfully slow down steady-state
   stream execution. Schema evolution modes:
   `addNewColumns` (default — new columns added, stream restarts),
   `rescue` (new columns captured separately, stream keeps running),
   `failOnNewColumns`, or `none` (new columns silently ignored).

   *File detection modes:* **directory listing** needs fewer permissions
   but re-lists the directory and diffs against RocksDB each time — not
   performant at high file counts. **File notification mode** (SNS → SQS)
   needs more setup permissions but only processes genuinely new files.

**Relational databases:** standard Spark JDBC, tuned with
`pushDownPredicate`, `fetchsize`, `numPartitions`, `partitionColumn`,
`lowerBound`, and `upperBound` — see
[Spark Performance Tuning](./spark-performance#reading-data) for the
details.

**Streams:** native support for Kinesis and Kafka as sources.

**REST APIs:** distribute the calls across worker nodes rather than making
them all from the driver.

## Streaming on Databricks

Structured Streaming gives end-to-end fault tolerance with exactly-once
guarantees on familiar Spark APIs, computing incrementally and treating
sources as unbounded datasets. Most aggregations and many joins need
watermarks, windows, and a defined output mode to manage state correctly.

**Sources** include Delta tables, Auto Loader (cloud files), and message
buses (Kafka, Kinesis). Reading from Delta specifically lets you use its
transaction log for efficient incremental reads — but if the table's schema
changes mid-stream, the query fails and needs a restart to pick up the new
schema:

```python
raw_df = (spark.readStream.format("cloudFiles")
          .option("cloudFiles.format", "json")
          .option("cloudFiles.schemaLocation", checkpoint_path)
          .load(file_path))

spark.readStream.format("delta").load("/tmp/delta/events")  # all existing + new data
```

`maxFilesPerTrigger`/`maxBytesPerTrigger` bound micro-batch size;
`cloudFiles.maxFileAge` bounds RocksDB metadata growth for high-volume
sources.

**Sinks** include Delta, message buses, and key/value stores, plus
`foreachBatch`/`foreach` for arbitrary destinations. Key settings: output
mode, checkpoint location, and trigger interval. Writing a message-bus
stream straight to cloud storage adds latency — if low-latency streaming
*and* a Delta copy are both required, run them as two separate jobs rather
than one.

`foreachBatch` reuses an existing *batch* writer against each micro-batch's
output — handy since many sinks don't have a native streaming writer yet.
Writing the same output to multiple destinations recomputes it each time
unless you cache it first. `foreach` is the lower-level option when even a
batch writer doesn't exist, implemented via `open()`/`process()`/`close()`.

**Stateful operations** need watermarks to avoid unbounded state growth:

- *Stateful aggregations* — decide when a late record is still allowed to
  update an existing aggregate.
- *Joins* — decide how long to wait for a matching record from the other
  stream before dropping it (recommended for inner joins, mandatory for
  outer joins).
- *Dedup* — `dropDuplicatesWithinWatermark` removes duplicates within the
  watermark window even on fields that otherwise differ.

### What's actually happening under the hood

A streaming query writes a **query progress log** (JSON) after every
micro-batch, surfaced in the Databricks notebook dashboard. It includes the
microbatch ID, the source/sink offset range for that batch (for a Delta
source: the transaction version and file index being read, plus whether
that version is the stream's starting point), row counts, and timing —
input rows/sec vs. processed rows/sec is the single best signal for whether
a stream is keeping up.

The **checkpoint folder** has three subfolders, all JSON: `offset` (one
file per micro-batch, written when the batch *starts* — records the
batch/stream state and exactly where the source has been read to),
`metadata` (the stream ID, constant for the life of the stream), and
`commits` (one file per micro-batch, written only when the batch
*completes* — if `offsets` outnumber `commits`, the most recent batch
failed and will be retried).

### Streaming best practices

1. Enable checkpointing so a failed query resumes where it left off; give
   every query its own checkpoint location; set retries to unlimited and
   leave timeout unset for streaming jobs.
2. Avoid notebook workflows for long-running streaming jobs — they aren't
   supported well in that mode.
3. Name every query (`.queryName(...)`) so it's identifiable in the Spark
   UI, and wire up `StreamingQueryListener`
   (`onQueryStarted`/`onQueryProgress`/`onQueryTerminated`) to push metrics
   to an external alerting system.
4. Run multiple concurrent streaming queries in separate scheduler pools on
   a shared cluster.
5. Bound input rate to avoid spill and cascading micro-batch delays:
   `cloudFiles.maxFilesPerTrigger`/`maxBytesPerTrigger` for files,
   `maxOffsetsPerTrigger` for Kafka, `maxRecordsPerFetch` for Kinesis.
6. Pick a trigger deliberately: time-based
   (`.trigger(processingTime='10 seconds')` — too small an interval just
   wastes cycles polling for data that isn't there yet), incremental batch
   (`Trigger.AvailableNow` — processes everything currently available and
   then stops; better than `Trigger.Once` because it still parallelizes via
   `maxFilesPerTrigger`/`maxBytesPerTrigger`), the 500ms fixed-interval
   default, or continuous processing for sub-millisecond latency.
7. Pair Delta with streaming: it solves the small-file problem via
   coalescing, and discovers new files via the transaction log rather than
   a directory listing.
8. **Asynchronous progress tracking** checkpoints offset/commit logs in
   parallel with actual micro-batch processing rather than blocking on
   them — saves roughly 500–600ms per batch when combined with async log
   purging, at the cost of dropping to at-least-once guarantees. Doesn't
   work with `Trigger.AvailableNow`, and is mostly supported for Kafka
   sinks.
9. **State management.** Large or complex stateful operations risk GC
   pauses and JVM stalls as state grows. RocksDB as the state store backend
   keeps that state off-heap, avoiding JVM memory pressure for large key
   counts.
10. **State rebalancing.** New executors added by auto scaling don't
    automatically pick up stateful tasks — Spark's task scheduler prefers
    executors that already have the relevant state locally, which can
    undermine the point of scaling out.
11. For Kafka, `minPartitions` lets Spark split an oversized Kafka
    partition into smaller Spark partitions (the default mapping is 1:1).

### Kinesis streaming tuning

| Setting | Effect |
|---|---|
| `maxRecordsPerFetch` | Records read per API request to Kinesis |
| `maxFetchRate` | Caps prefetch rate in MB/s (Kinesis limit: 2MB/s per shard; default 1) |
| `minFetchPeriod` | Minimum gap between prefetch attempts (Kinesis allows 5 fetches/sec max; default 400ms, floor 200ms) |
| `maxFetchDuration` | How long to buffer prefetched data before releasing it for processing |
| `fetchBufferSize` | Soft cap on data buffered for the next trigger |
| `shardsPerTask` | Kinesis shards prefetched in parallel per Spark task |
| `shardFetchInterval` | How often to poll for resharding |

Practical guidance: size `shardsPerTask` so cluster cores ≥ shard count /
`shardsPerTask`, for minimum latency at maximum resource use. If you have
more than the default two consumers, lower `maxFetchRate` and raise
`minFetchPeriod` to stay under Kinesis's rate limits. For bigger files,
raise `maxFetchDuration` and `fetchBufferSize` together. For low-latency
alerting, run one consumer per stream, set `maxFetchDuration` to 200ms and
`minFetchPeriod` to 210ms, and size `shardsPerTask` so cores ≥ 2 × shards.
If disk spill shows up alongside a high `fetchBufferSize`, either add
executor memory or lower the buffer. Watch `avgMsBehindLatest`,
`maxMsBehindLatest`, and `minMsBehindLatest` and adjust the cluster
accordingly.

## Delta Lake: unifying batch and streaming

Three architectural patterns, in order of how they evolved:

- **Lambda architecture** — a "hot" streaming path (fast, less focus on
  completeness) runs alongside a "cold" batch path (slower, authoritative).
  The drawback: two separate codebases and resource pools doing
  conceptually the same work.
- **Kappa architecture** — streaming technology handles both batch and
  streaming data, treating everything as an immutable stream. The
  drawback: reprocessing means replaying the entire historical stream,
  which requires the message broker to retain a lot of history and can hurt
  its performance — tolerable only when batch volume is small relative to
  streaming volume.
- **Delta architecture** — unifies both ends of Lambda into one system.
  Unlike Kappa, every record is treated as a *delta* (an insert, update, or
  delete) rather than an append-only event, which is what makes it
  practical to run both a batch query and a continuously updating
  streaming query against the *same* table without conflict.

The same physical table location can be written by both a streaming job and
a batch job simultaneously without conflict. Streaming writes tend to
produce many small files, which get coalesced in the background for read
performance. A batch `UPSERT` against the same table avoids duplicating
records while correctly applying late-arriving updates. A batch query
always sees the latest committed snapshot; a streaming query reads
continuously from the transaction log and sees new data the moment it
lands.

**What Delta solves, concretely:**

- *Object-store listing cost* — `LIST` on S3 is slow at scale (minutes to
  list millions of objects sequentially, even though S3 itself supports up
  to ~3,000 requests/sec per prefix). Delta stores file-level metadata
  (including min/max column values) so it can skip files without ever
  reading their Parquet footers.
- *Eventual consistency* — without transaction logs, a multi-file update
  can leave readers seeing an inconsistent state mid-write, with no clean
  way to roll back a failed write. Delta's transaction log gives every
  reader a consistent snapshot, and optimistic concurrency control lets
  concurrent writers proceed without losing data.
- *Performance* — columnar Parquet plus avoiding large list operations
  keeps frequently accessed data close; the tension is that large files
  read faster but cost more to rewrite when updated frequently (deletion
  vectors help here). Databricks automatically coalesces small streaming
  writes into larger objects over time, and layers a transparent SSD cache
  on top — safe specifically because Delta's underlying objects and logs
  are immutable, so a cached copy is always a valid point-in-time view.
- *Updates* — cloud objects can only be replaced wholesale, never edited
  in place, yet GDPR and ordinary error correction both require updates.
  Delta also versions schema per file as part of its metadata, so older
  files remain readable even after a schema change.
- *Bonus:* the same log-based metadata that solves the above also gives you
  time travel and audit history essentially for free.

## Delta Live Tables (DLT)

DLT is a declarative framework for building pipelines that are reliable,
maintainable, and testable. Three object types: a **streaming table**
(append-only sources), a **materialized view** (implemented as a Delta
table under the hood), and a plain **view** (computed on demand, with
caching, never published to the catalog — useful for enforcing data-quality
constraints or for shared transformation logic feeding several downstream
queries). A single pipeline file is either entirely Python or entirely SQL
— the two can't mix within one file.

**Expectations** are DLT's data-quality mechanism: retain invalid records,
drop them, fail the pipeline outright, or quarantine them — and you can
define multiple expectations per table. Because expectations can reference
the results of aggregate or join queries, they're flexible enough for
genuinely complex checks (e.g., "this derived table must contain every
record from its source table").

## Governance on the Lakehouse

Eight capabilities make up the governance picture:

1. **Cataloging** — a metadata repository (Unity Catalog) that lets anyone
   discover format, structure, location, and usage without already knowing
   where to look.
2. **Discovery** — the Data Explorer UI for browsing schemas, tables, and
   permissions, aimed at accelerating self-service and avoiding duplicate
   copies of the same data.
3. **Data quality** — accuracy, completeness, freshness, and rule
   compliance, enforced via Delta Live Tables expectations.
4. **Lineage** — Unity Catalog tracks lineage at the table, column,
   notebook, dashboard, and job level, across languages.
5. **Classification** — categorizing data by sensitivity, value, and risk.
6. **Security** — access control enforced at the network, storage,
   metadata-catalog, warehouse, BI/AI-tool, and IAM-role layers. Unity
   Catalog governs table/view permissions and file-level cloud storage
   reads; row-level access today is implemented via views, with
   tag-based access control (TBAC), row filtering, and column masking in
   active development.
7. **Auditing** — `system.audit.audit_logs` records who accessed what, so
   you can spot over-entitled users or groups proactively rather than
   reactively.
8. **Sharing and collaboration** — covered below.

**Delta Sharing** is Databricks' open-source, open-protocol data-sharing
layer — securely exchange Delta tables without copying data, audited and
managed through Unity Catalog. **Open sharing** works with any consumer,
Databricks or not, authenticated via SAS tokens:

```python
pip install delta-sharing
import delta_sharing

client = delta_sharing.SharingClient("<profile_path>/config.share")
client.list_all_tables()

# Read a specific historical version (also works for change-data-only reads)
delta_sharing.load_as_spark(
    "<profile_path>#<share_name>.<schema_name>.<table_name>",
    version=<version_as_of>,
)
```

**Databricks-to-Databricks sharing** additionally supports notebook
sharing, for consumers on a different Unity Catalog metastore than yours.
**Data clean rooms** let multiple parties run joint computations on
sensitive data without either party seeing the other's raw data — important
for privacy-preserving collaboration. The **Marketplace** extends Delta
Sharing into commercialized data products, optionally bundled with a
notebook, dashboard, or ML model.

Compare this to AWS's equivalent stack: Lake Formation's mesh-style sharing
(AWS-only) and Privacera (Ranger-based, works across clouds) — Privacera
specifically translates its policies from Ranger's YAML format into Unity
Catalog's JSON format, so the same policy engine can govern both Lake
Formation and Unity Catalog deployments.

**Data management vs. data governance**, precisely: management is the
technical work of moving data through its lifecycle (ingest, integrate,
organize, transform, persist, back up, archive). Governance is the
organizational layer on top — policies, ownership, roles, and enforcement
that keep data aligned with business strategy, compliance requirements, and
quality standards.

## The Well-Architected Lakehouse: seven pillars

This extends AWS's Well-Architected Framework to the Lakehouse, sharing
five of AWS's pillars directly (Operational Excellence, Security,
Reliability, Performance Efficiency, Cost Optimization) and adding
Data Governance and Interoperability/Usability as Lakehouse-specific
concerns.

### Reliability

- ACID guarantees from Delta itself.
- Photon automatically reschedules failed tasks rather than failing the
  whole job — useful for transient issues like a network blip or a
  revoked spot instance.
- Auto Loader and DLT auto-rescue invalid or non-conforming records rather
  than failing outright.
- Use timeouts to stop runaway jobs and retry configs to absorb transient
  failures (network issues, etc.).
- Prefer managed services for the reliability they bring for free —
  serverless compute, model serving, DLT.
- Auto scaling, sized appropriately per workload type (batch, serverless,
  streaming via DLT's own auto scaling, or warehouse scaling).
- Recover via Delta time travel or structured streaming checkpoints.
- Automate infrastructure deployment rather than configuring by hand.
- **Data quality**, specifically: use a medallion architecture (cleansing
  and DQ enforcement live in the silver layer), avoid unnecessary data
  copies (Delta Sharing instead, so copies don't go stale), enforce schema
  validation in the pipeline itself, use `CHECK` constraints and DLT
  expectations, and validate freshness against each source's `load_date`.

### Performance efficiency

- **Scaling** — vertical (bigger instance, requires a restart) vs.
  horizontal (add/remove nodes); remember that a smaller dataset can
  sometimes run *faster* on a single node than on a cluster, since
  parallelism only pays off when tasks are genuinely independent.
- **File sizing** — larger files favor scan/aggregation queries, smaller
  files favor point lookups; compact toward a sensible middle target. Delta
  auto-compacts via `spark.databricks.delta.autoCompact.maxFileSize` after
  writes land, and `delta.autoOptimize.optimizeWrite` proactively writes
  better-sized files in the first place — tunable via `targetFileSize`,
  `tuneFileSizesForRewrites` (smaller target for write-heavy tables), a
  rule of thumb of "10% of table size, up to 1GB," and
  `spark.sql.files.maxRecordsPerFile` for direct record-count control.
- **Clustering** for DML-heavy tables.
- **Parallel processing** — plain Spark for data engineering, Pandas API on
  Spark for data scientists, and ML-specific parallelism (HorovodRunner for
  distributed deep learning, Hyperopt for parallel hyperparameter search).
- **Cluster sizing** — bigger clusters finish faster when the workload
  parallelizes well (not applicable to serverless); match instance type to
  whether the bottleneck is memory, compute, or disk.
- Prefer native Spark operations over Python or Pandas UDFs.
- Use the Photon engine.
- **Caching** — disk caching (an automatically refreshed SSD copy of remote
  data) over classic Spark caching (which can't store arbitrary subquery
  results and risks staleness); a BI workload benefits from pre-warming the
  disk cache (`CACHE SELECT ...`) ahead of time.
- **Join tuning** — range-join optimization and skew handling (skew hints
  plus AQE).
- `ANALYZE TABLE` regularly (run alongside `OPTIMIZE`, daily, on tables
  under 5TB — note it isn't incremental, so it always re-scans).
- **Pre-warming** — use cluster pools for fast startup, and either run a
  warm-up `SELECT` or pre-cache key tables before real traffic arrives,
  since the very first query against a cold cluster is always slower.

### Cost optimization

Job clusters, spot instances, and cluster policies to cap spend; Photon
specifically (costs more per hour but often finishes fast enough to be
net-cheaper); serverless and auto scaling for workload-matched capacity;
auto-termination (with cache warm-up on the next cluster to recover lost
performance); pools for fast, cheap cluster starts; and attribute tags plus
regular cost reporting so spend stays visible.

### Data governance, interoperability, and operational excellence

Governance unifies data management (Unity Catalog), security rules, data
quality, and sharing into one coherent layer rather than four disconnected
ones. Interoperability comes from connecting cleanly to other systems (Auto
Loader, Partner Connect, the Databricks API, Spark connectors) and staying
on open formats (Delta, Delta Sharing, MLflow) — open formats specifically
mean you can move off Delta to plain Parquet later (losing history) without
being fully locked in, and you can move across clouds without a rewrite.
Operational excellence means CI/CD via Git and MLflow, infrastructure as
code via Terraform plus cluster policies, and monitoring via Ganglia,
CloudWatch, or whatever your individual services already emit.

### Security

IAM policies, network security, and catalog-level security working
together — none of them sufficient alone.

## Cluster fundamentals

Use an **all-purpose cluster** for interactive notebook work, and a **job
cluster** (which shuts down automatically after the job finishes) for
scheduled production jobs. **Cluster policies** constrain what
configuration choices are available to users — primarily a cost-control
mechanism (capping DBU-hours), though they can still leave version and node
count configurable. For security-driven configuration control, use a custom
container with a pre-approved, locked-down image, or an init script. Access
mode is either single-user or shared (with data isolation between users on
the same cluster).

## Performance, end to end

- A larger cluster is often the *cheaper* choice, not just the faster one
  — the job finishes sooner and the cluster shuts down sooner. On AWS,
  pairing on-demand core nodes with extra spot task nodes can hit an SLA
  *and* finish early *and* cost less, all at once.
- Photon's C++ rewrite, plus CPU/memory-specific optimizations, speeds up
  joins, aggregations, ETL, and Parquet read/write — but doesn't help UDFs
  or reads from external (e.g., on-prem) sources.
- Lazy evaluation means a DataFrame used multiple times gets recomputed
  each time unless cached. Classic Spark caching is increasingly
  discouraged because it skips other optimizations and risks staleness;
  disk caching (save and reload with disk caching enabled) avoids
  recomputing the same DataFrame chain without that downside.
- **Data pruning** happens at two granularities — per-partition (static
  filter-based pruning, or dynamic join-based pruning) and, on Delta
  specifically, per-file (static file pruning based on min/max stats, or
  dynamic file pruning where a join predicate on a small table filters the
  large table's file list before it's even scanned). Dynamic partition
  pruning works similarly via a broadcast hash join that forms a filtering
  subquery ahead of the large-table scan.
- **Bloom filters** — a per-file index Databricks checks before reading the
  actual data file; skips the read entirely if the filter says the value
  can't be present. Most valuable for equality lookups on already
  Z-ordered, high-cardinality text columns where Z-ordering alone isn't
  fully effective. Nulls are never indexed, so null-related filters always
  require a real read, and Bloom filters don't support nested columns.
- **AQE** re-optimizes using post-shuffle statistics: switching sort-merge
  to broadcast joins, coalescing post-shuffle partitions, splitting skewed
  tasks evenly, and detecting empty relations early.
- **Skew hints** let you encode what you already know about your data
  (which table, column, or specific values are skewed) — useful precisely
  because AQE can only react to skew *after* the shuffle/broadcast phases,
  while a hint acts ahead of time. Manual salting is the alternative when
  hints aren't enough.
- **Predictive I/O** (Photon-only) determines the most efficient access
  pattern per query, skips decoding columns/rows that aren't needed, and
  uses learned probabilities about where matching rows are likely to be to
  avoid scanning cloud storage unnecessarily.
- The **cost-based optimizer** depends on fresh table/column statistics —
  run `ANALYZE TABLE` after writes, and use `EXPLAIN` to see how the plan
  shifts once stats are present. It's the alternative to AQE for situations
  where no runtime statistics are available yet.
- Avoid Python UDFs; prefer the built-in Spark API — even something as
  simple as `count()` benefits, since it can use Parquet metadata directly
  rather than a manual `foreach` loop.

## Delta Lake best practices

1. Z-order high-cardinality columns that show up often in filters or joins,
   and compact regularly with `OPTIMIZE`.
2. Use `OVERWRITE` to fix bad data rather than deleting files by hand; if
   there's no schema change, a plain `DELETE` + insert is enough.
3. Be cautious with Spark caching on Delta tables specifically — concurrent
   writers can update the table underneath a cached copy (Delta's ACID
   guarantees allow this), and data skipping doesn't work against cached
   data at all. Still cache if you've measured a real benefit.
4. Delta removes some classic Spark maintenance burdens outright: no manual
   schema/`ALTER TABLE` bookkeeping, no manual refresh after writes (tied
   to the caching point above), and never hand-edit the underlying files —
   doing so corrupts the Delta metadata.
5. For merges: narrow the search space with a `WHERE` clause when you know
   where updates land (e.g., "only last month"), and combine low-shuffle
   merge with Z-ordering for the best performance.
6. `spark.databricks.delta.stalenessLimit` controls whether a query has to
   wait for the most recent Delta update to land before running — useful
   for cutting latency on historical-analysis queries that don't need
   up-to-the-second freshness.
7. Enable checkpoints (`delta.checkpoint.writeStatsAsJson`,
   `delta.checkpoint.writeStatsAsStruct`) so Delta doesn't have to replay
   the full JSON commit history to compute table state — and so the
   column-level statistics that power data skipping are actually
   available. With both properties false, Delta can't skip data at all.
8. **Optimized writes** replace `coalesce`/`repartition` with Delta's own
   smaller-file write strategy: `delta.optimizedWrites` (target 128MB),
   `spark.sql.files.maxRecordsPerFile`, `delta.tuneFileSizesForRewrites`
   (lower target for write-heavy tables), and `delta.targetFileSize`
   (the general target used by `OPTIMIZE`, Z-order, auto compaction, and
   optimized writes alike).
9. **Deletion vectors** make small updates/deletes fast (a merge-on-read
   equivalent, also useful for soft deletes) — `OPTIMIZE`, auto compaction,
   or `REORG TABLE` apply the change physically later, though not every
   file is a candidate for compaction every time.
10. **Column mapping** makes column renames and drops metadata-only
    operations, avoiding a full rewrite of the underlying data files.

### Common merge patterns

- **SCD Type 1** — `WHEN MATCHED THEN UPDATE`, simple overwrite.
- **SCD Type 2** — generate two source rows per change (one with a null
  merge key, one with the real key); the null-key row inserts as a new
  history record, the real-key row updates the existing one to closed.
- **Deduplication** — match on primary key, insert only on no-match; narrow
  with a `WHERE` clause if you know duplicates only occur within a recent
  window.
- **CDC apply** — match on primary key,
  `WHEN MATCHED AND cdc_column = 'DELETE' THEN DELETE`,
  `WHEN MATCHED AND cdc_column = 'UPDATE' THEN UPDATE`, else `INSERT`.
- **Full sync with source** — `WHEN MATCHED THEN UPDATE`,
  `WHEN NOT MATCHED THEN INSERT`,
  `WHEN NOT MATCHED BY SOURCE THEN DELETE`.
- **Fixing bad data** — `REPLACE WHERE` combined with `OVERWRITE`.

## Unity Catalog, specifically

Before Unity Catalog, assets (SQL endpoints, notebooks, clusters), user
management, the metastore, and ACLs all lived at the individual workspace
level. Unity Catalog pulled user management, the metastore, and ACLs out
into a layer shared across workspaces and accounts:

```sql
GRANT <privilege> ON <asset> TO <user/principal>;
```

(also doable through the UI). It provides unified data discovery across
the metastore from the UI, and end-to-end lineage tracking at the table and
column level across clusters and SQL endpoints — with row filtering and
column masking (TBAC) actively being built out. For enterprise-scale
governance spanning a warehouse and other tools beyond Databricks,
Privacera extends Unity Catalog by converting its own Ranger-format
policies into Unity Catalog's JSON policy format (the same approach it uses
for Lake Formation).
