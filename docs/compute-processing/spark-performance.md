---
sidebar_position: 3
title: Spark Performance Tuning
---

# Spark Performance Tuning

This page is the practical companion to
[Apache Spark Deep Dive](./spark-deep-dive) — concrete levers for cost,
reliability, and speed, roughly in the order you'd reach for them on a real
job.

## Shaping the input data: the "4 Cs"

- **Columnar.** Store data as Parquet — compressed, columnar, and
  self-describing with an embedded schema, which beats JSON on every axis
  that matters for analytics. Parquet's footer stores block-level metadata,
  so Spark can skip whole row groups without reading them.
- **Compress.** Use a splittable codec — bzip2 (high compression, real CPU
  cost) or LZO. Avoid gzip for anything except cold historical archives,
  since it isn't splittable. Compression cuts network and disk I/O, which
  is usually the expensive resource, but don't reach for the highest
  compression ratio if it means a meaningfully higher CPU bill.
- **Compact.** Target roughly 128MB per file. Too many small files create a
  metadata-listing problem; files that are too large hurt job parallelism.
  S3 returns up to 1,000 objects per `LIST` call (~100ms) and supports
  roughly 3,500 `GET`/`HEAD` calls per second per prefix — in theory around
  3.5 million objects/second across prefixes, though that's rarely
  achievable in practice. With 200 executors, listing a million objects
  takes on the order of 5–7 seconds. Delta's bin-packing compaction is the
  recommended way to stay near the 128MB target over time.
- **Cloud.** Use S3 (or equivalent) over HDFS for the price-performance
  trade-off: HDFS is roughly 6x faster but roughly 10x more expensive than
  S3. Store intermediate results in S3, and lean on disk caching (see
  below) to claw back some of that performance gap.

### Storage-layer optimizations

- **Partitioning** for data that's filtered on a known column, enabling
  both static and dynamic partition pruning.
- **Bucketing** for high-cardinality join columns, to co-locate matching
  rows — powerful, but genuinely complex to maintain over time.
- **Sorting** within files (Z-ordering on Delta) so Spark can skip whole
  files and blocks via static or dynamic file pruning — the latter forms a
  subquery from the small side of a join to filter the large side before it
  is even scanned.
- **Bloom filters** as a space-efficient fallback when sorting isn't a good
  fit, especially valuable for selective equality lookups.
- **Predicate pushdown and partition/file pruning** — read the absolute
  minimum slice of data the query actually needs.

### Tuning the data structures themselves

Prefer integer/long types over generic strings for key columns. On
machines with less than 32GB of RAM, set the JVM flag
`-XX:+UseCompressedOops` so pointers shrink from eight bytes to four.

## Spark engine settings that actually move the needle

1. **Run `ANALYZE TABLE`.** The cost-based optimizer needs table and column
   statistics to make good physical-plan decisions (e.g., whether to
   broadcast a table).
2. **External shuffle service.** Lets executors read shuffle data from
   remote machines even when the producing executor is busy (e.g., in GC) —
   and lets you remove executors without losing their shuffle output. Comes
   with real operational complexity and some read-performance trade-offs.
3. **Prefer the structured APIs.** Spark's internal off-heap data format and
   the optimizations built around it only apply when you stay in
   DataFrame/SQL land.
4. **Memory configuration.** `spark.executor.memory` splits, by default, as
   60% execution memory / 40% storage memory (`spark.memory.fraction =
   0.6`), after a 300MB reserved-memory buffer to guard against OOMs. A job
   dominated by joins, filters, and aggregations wants more execution
   memory; a job that leans on caching wants more storage memory.

   Breaking memory down further:

   | Pool | Purpose |
   |---|---|
   | `spark.driver.memory` | JVM heap for the driver process (default 1GB) |
   | `spark.driver.memoryOverhead` | Non-heap driver memory — native overhead, interned strings (min 384MB) |
   | Execution memory (`spark.memory.fraction`) | Joins, group-bys, aggregations during shuffle |
   | Storage memory (`spark.memory.storageFraction`) | Cached/persisted data |
   | User memory | Data structures your own code allocates |
   | Reserved memory | Spark's own internal bookkeeping |
   | `spark.executor.pyspark.memory` | Heap reserved for the Python worker process |
   | `spark.executor.memoryOverhead` | Non-heap executor memory (default ~10%, min 384MB) |
   | `spark.memory.offHeap.*` | Optional off-heap storage as part of Project Tungsten |

   In PySpark, two processes run per executor — the JVM (joins,
   aggregations, shuffles) and a separate Python process executing your
   code — bridged by Py4J. That's also why Python UDFs cost more: every row
   crosses that bridge.
5. **Adaptive Query Execution (AQE).** Converts sort-merge joins to
   broadcast joins after seeing real shuffle statistics, coalesces shuffle
   partitions dynamically, splits (and replicates, if needed) skewed tasks
   into evenly sized ones, and detects/propagates empty relations early.
   Note that AQE only optimizes for skew *after* the shuffle and broadcast
   phases — if you already know where the skew is, a manual skew hint can
   beat it.
6. **Photon (Databricks).** A from-scratch C++ rewrite of the execution
   engine — see [Databricks & Lakehouse](./databricks-lakehouse) for the
   full picture.
7. **Predictive I/O (Databricks/Photon-only).** Uses learned access-pattern
   heuristics to read only the data a query is actually likely to need.
8. **Task-to-core ratio.** Spark runs one task per partition; aim for 2–4
   partitions per CPU core in the cluster.

## Processing best practices

1. **Always specify a schema explicitly.** Two-pass inference on CSV/JSON is
   slow, and `mergeSchema` is powerful but costly — it scans every file's
   schema rather than trusting a summary file.
2. **Default to Python; drop to Scala/Pandas UDFs only where it matters.**
   Python's portability is worth the small overhead in most cases. Never
   mix Python with raw RDDs — the serialization cost is severe. Use Pandas
   UDFs or Pandas Function API (see [Apache Spark Deep
   Dive](./spark-deep-dive#pandas-on-spark)) instead of row-at-a-time
   Python UDFs, and enable Arrow serialization.
3. **Kryo over Java serialization** for custom classes — more compact and
   faster, though it requires registering classes and doesn't support every
   type. (Tungsten uses its own off-heap serialization internally, which is
   faster still, but Kryo is the right default for anything that crosses
   the JVM boundary in your own code.)
4. **Scheduling.** Use the fair scheduler in any multi-tenant cluster mixing
   big and small jobs, and enable dynamic allocation for ad hoc/spiky
   workloads.
5. **Increase parallelism deliberately** via
   `spark.default.parallelism`/`spark.sql.files.maxPartitionBytes` rather
   than leaving the defaults in place for large inputs.

### Joins

- Partition both sides on the same join key ahead of time to avoid a
  shuffle entirely.
- Favor fewer, larger executors — more data co-located per executor means
  fewer cross-executor shuffles.
- For two genuinely huge tables, consider splitting one into smaller
  segments (e.g., joining one year at a time) to make a broadcast join
  viable — a real but situational win; use with caution.
- Use explicit broadcast hints, or tune the auto-broadcast threshold
  (default 10MB) — remember the broadcast side is collected to the driver
  first, so don't broadcast something that could blow up driver memory.
- Select only the columns you need and filter as early as possible to
  shrink what actually gets shuffled.
- Handle skew with skew hints (Databricks), AQE (automatic, but only after
  the shuffle phase), manual salting, or careful null handling — a column
  with too many nulls is itself a skew source. Custom RDD-level
  partitioning is an option of last resort: powerful, but complex enough to
  use only when nothing else works.
- For range-join conditions specifically, range-join optimization (hints +
  bins that bucket the range column into equal-sized groups before
  joining) can help.

### Cluster-level tuning

- Slightly overload executor cores — 2–3 tasks per core keeps cores busy
  without starving any one task.
- Cache/persist data that's reused repeatedly, but disk caching is the
  generally preferred mechanism on Databricks (skips recomputation of
  earlier DataFrame steps without the staleness risk of classic Spark
  caching). When you do cache: memory-deserialized is fastest and the
  default; memory-serialized trades CPU for space when using a fast
  serializer; avoid spilling cached data to disk unless the data is
  genuinely expensive to regenerate; use replicated storage when fault
  tolerance for the cache itself matters.
- Use larger instances for executors — fewer, bigger machines often finish
  faster *and* cost less because the cluster shuts down sooner. For
  SLA-sensitive jobs, run core nodes on-demand and add spot task nodes to
  speed things up without risking the SLA.
- Use cluster pools to cut cold-start time on job-cluster workloads.

## Cost optimization (EMR-flavored, but broadly applicable)

1. **Auto scaling.** EMR managed scaling reacts to cluster metrics and is a
   good default; build custom auto-scaling only if you need control beyond
   YARN-based applications (e.g., scaling for Presto specifically).
2. **S3/Blob storage over HDFS for persistence.** Roughly 5–10x cheaper,
   elastic (pay only for what you use, no pre-sizing for storage), more
   reliable (S3's SLA vs. data loss on HDFS cluster teardown) — at the cost
   of HDFS being roughly 6x faster due to data locality. Store data as
   Parquet/ORC (5x smaller than JSON), compress with a splittable codec
   (avoid GZIP — a large GZIP file forces single-threaded reads and can
   cause executor OOMs), and compact to ~128MB files.
3. **Partition/bucket by access pattern** so Spark can skip files outright
   rather than scanning and filtering them.
4. **Pick the right instance, not just a cheaper one.** A higher-capacity
   instance that finishes the job faster can easily be the *cheaper* choice
   once you account for cluster runtime. Use compute-optimized instances
   for UDF-heavy work, memory-optimized for caching/BI/large
   joins-and-unions/heavy-GC workloads, general-purpose for the master node,
   GPU instances for ML, and dense-SSD instances (e.g., I3en/D3en) for
   HDFS- or shuffle-heavy jobs that need high random I/O. AWS recommends
   Graviton-based instances for better Spark price-performance.
5. **Spot instances** for cost-insensitive or non-critical workloads (e.g.,
   testing); on-demand for mission-critical jobs; a mix — on-demand core
   nodes plus spot task nodes — for long-running shared clusters or
   SLA-sensitive jobs where extra spot capacity just speeds completion.
6. **Right-size executor memory math.** With 50MB of node memory, setting
   `spark.executor.memory=10MB` and a 10% YARN overhead allows only 4 cores
   (4 × (10 + 1)). Dropping to `9MB` with the same 10% overhead allows 5
   cores (5 × (9 + 0.9)). Monitor actual utilization to catch
   over-provisioned memory or compute, especially for periodic or spiky
   shared-cluster jobs that rely on auto scaling.

## Security checklist

1. Encrypt data at rest and in transit — S3 encryption, LUKS-encrypted EBS
   volumes for HDFS.
2. Restrict cluster access with security-group IP allow-lists; submit jobs
   through Step Functions or Airflow rather than granting elevated
   Hadoop-user access directly.
3. Run the cluster in a private subnet, reachable over VPN or Direct
   Connect, using VPC endpoints for AWS service access; route any external
   library fetches through an S3 bucket plus a tightly scoped Lambda.
4. Use per-cluster IAM roles for fine-grained access control — EMR supports
   job-level controls, and EMR on EKS supports pod-level controls.
5. Stay on a current EMR/Spark release to avoid known vulnerabilities.
6. Monitor user activity via CloudTrail.

## AWS Glue worker types

| Worker type | Memory | vCPUs | EBS storage | Executors | DPU | Concurrent tasks |
|---|---|---|---|---|---|---|
| Standard | 16GB | 4 | 50GB | 2 | 1 | 8 |
| G.1X | 16GB | 4 | 64GB | 1 | 1 | 8 |
| G.2X | 32GB | 8 | 128GB | 1 | 2 | 16 |

Choose **G.2X** for memory-hungry jobs or workloads that need disk space for
large shuffle spill (e.g., ML-style workloads). Choose **G.1X** for plain
ETL on large data that mainly wants a high degree of parallelism.

Glue supports horizontal scaling with file splitting for CSV, JSON,
Parquet, and ORC, and with splittable block-compression formats like bzip2
(not gzip — for gzip, pre-split input files into medium-sized chunks
yourself). For the classic small-file problem, Glue's **file grouping**
(`groupFiles`/`groupSize`) avoids launching one Spark task per tiny file,
which both speeds up the job and reduces the risk of an OOM on the driver.

## Working with messy real-world data

**Booleans, numbers, strings.** Mostly straightforward, but string columns
that need parsing (e.g., via regex) deserve schema validation up front.

**Dates.** `TimestampType` only supports second-level precision — anything
needing millisecond/microsecond precision has to be worked around by
treating values as longs. Use `to_date`/`to_timestamp` for non-standard
formats, the built-in `datediff`/`dateadd`/`datesub`/`monthsbetween`
functions, and set `spark.conf.sessionLocalTimeZone` explicitly for correct
parsing. An unparseable date becomes `null` rather than an error — don't
rely on implicit type casting across timezones or formats; parse
explicitly instead.

**Nulls.** Always represent missing data as `null` rather than empty
strings — Spark can optimize around nulls in ways it can't around sentinel
values. Declaring a column `NOT NULL` in a schema is a hint to the
optimizer, not an enforced constraint — Spark will still let nulls in, and
debugging the resulting "impossible" output later is no fun. The `.na`
subpackage covers the basics: `coalesce`/`ifnull`/`nullIf`/`nvl`/`nvl2` to
fill nulls inline, `df.na.drop("any"|"all")` to drop rows, `df.na.fill(...)`
to fill specific columns with specific defaults, and `df.na.replace(...)`
for general value substitution. Use `asc_nulls_first`,
`desc_nulls_first`, `asc_nulls_last`, or `desc_nulls_last` to control where
nulls land when sorting.

**Complex types.** Structs behave like a nested DataFrame
(`df.select(col("complex").getField("Description"))`); arrays support
`array_contains`, `size`, and `explode` (the inverse of `collect_list`);
maps behave like a dictionary, queryable via `selectExpr("col['key']")` and
splittable into key/value columns via `explode`. Higher-order functions —
`transform`, `filter`, `exists` — let you operate on array elements without
writing a UDF, which is both simpler and faster. For nested updates,
explode-then-`collect_list` is the simplest approach (though it risks
driver memory on huge data); a UDF works but pays a serialization tax;
built-in higher-order functions are usually the best of both. For JSON
specifically, `from_json`/`to_json` convert to/from structured types, and
`get_json_object`/`json_tuple` pull individual values out of a raw JSON
string.

**UDFs.** A UDF registered in one language is usable from any other
language via SQL, but the registration step always ships the function to
every executor. Scala/Java UDFs run inside the JVM with no extra
serialization cost (though still without Spark's own built-in
optimizations). Python UDFs are the expensive case: the function and data
serialize out of the JVM, a separate Python process executes row by row,
results serialize back — and because Spark can't manage memory once data
enters the Python process, a resource-constrained worker can fail outright.
Pandas UDFs sidestep all of this via Arrow and vectorized execution.

## Aggregation and grouping

- `df.count()` is an eager action; the `count()` *function* (from
  `pyspark.sql.functions`) is a lazy column expression. `count(*)` includes
  nulls; `count(colname)` excludes them. `countDistinct` is exact;
  `approx_count_distinct(col, confidence)` trades exactness for not having
  to scan the full dataset.
- `collect_set`/`collect_list` aggregate values into a deduplicated set or
  a full list, respectively.
- `groupBy` returns a new, reduced DataFrame keyed by the grouping column —
  use it when you want the aggregated view. Use a **window function**
  instead when you need to keep every original row but still see an
  aggregate value computed across a group (e.g., "flag the
  highest-priced row per product for further processing"). Each window
  partition has to fit on a single executor, so keep window definitions
  bounded.
- `GROUPING SETS` (SQL only; `rollup`/`cube` in the DataFrame API) compute
  multiple levels of aggregation in a single query — think of a pivot table
  with subtotals baked in. `rollup("Date", "Country")` gives you the grand
  total, a per-date total, and a per-country-per-date subtotal in one pass.
  `cube` goes further, adding every cross-combination of the grouping
  columns (e.g., totals by country *across all dates* as well). The
  `grouping_id` column tells you which aggregation level a given output row
  represents. `PIVOT` turns row values into columns outright.

## Joins, precisely

- **Left semi join** — rows from the left side whose key exists in the
  right side (no columns from the right side in the output).
- **Left anti-semi join** — the set-difference of left minus right.
- Any boolean expression is a valid join condition, including functions
  like `array_contains`.
- Disambiguate same-named join columns by renaming, selecting one side
  explicitly, or dropping the duplicate post-join.
- **Shuffle (sort-merge) join** — both sides are large; every node talks to
  every other node to redistribute matching keys. Expensive, and especially
  so on poorly partitioned data.
- **Broadcast join** — one side is small enough to replicate to every
  worker. You can force this with a broadcast hint, but broadcasting
  something too large can crash the driver, since the data is collected
  there first.
- **Small-small** — usually best left to Spark's own judgment; force a
  broadcast only if you observe Spark choosing badly.
- Pre-partitioning data consistently before a join can let Spark skip the
  shuffle even when one was "planned," because matching data already lives
  on the same machine.

## Reading data

```python
spark.read.format("...").option("key", "value").schema(...).load()
```

`format` defaults to Parquet if omitted. The difference between Parquet and
ORC is mostly which engine they were tuned for — Parquet for Spark, ORC for
Hive. Plain text files load one record per line, leaving you to parse it.
Not every compression scheme is splittable, so choice of codec interacts
directly with read parallelism — Parquet with gzip is a reasonable general
default. `maxRecordsPerFile` controls output file sizes directly by record
count rather than bytes.

For JDBC sources, you need the driver JAR on the Spark classpath (e.g.,
`--driver-class-path postgresql-9.4.1207.jar --jars postgresql-9.4.1207.jar`).
`partitionColumn`, `lowerBound`, `upperBound`, and `numPartitions` together
control how a table gets split across parallel readers —
`lowerBound`/`upperBound` only set the partition *stride*, not a row
filter, so every row in the table is still read and assigned to some
partition. `numPartitions` also caps concurrent JDBC connections; exceeding
it on a write causes an implicit `coalesce`. `fetchsize` (read) and batch
size (write, default 1000) directly affect JDBC round-trip performance —
Oracle's default fetch size of 10 rows, for example, is brutal without
tuning. A filter on the DataFrame gets pushed down into the database
automatically (visible in the explain plan as `PushedFilters`), and you can
pass an entire query to Spark instead of a table name if you want the
database to do more of the work upfront.

## Low-level APIs: RDDs and shared variables

Reach for the low-level APIs only when: you need functionality the
higher-level APIs don't expose (e.g., precise control over physical data
placement), you're maintaining legacy RDD code, or you need custom shared-
variable behavior. `spark.sparkContext` is the entry point. Every RDD
carries five properties: a list of partitions, a function to compute each
split, a list of dependencies on other RDDs, an optional partitioner for
key-value RDDs, and an optional list of preferred locations per split
(e.g., HDFS block locations).

Custom partitioning exists specifically to even out data distribution and
work around skew. Spark ships a `HashPartitioner` (discrete values) and a
`RangePartitioner` (continuous values) out of the box; AQE can also help
with skew, but a custom partitioner gives you direct control when neither
is enough.

Broadcast variables avoid re-serializing a large, immutable value (a lookup
table, a small ML model) once per task — without one, referencing that
value inside a closure means Spark re-ships and re-deserializes it on every
single task, and again on every job that reuses it.

## General tuning notes

- DataFrame/SQL/Dataset code all compiles down to RDDs eventually, and
  Spark's optimizer writes better RDD code than a human will, with far less
  effort — restrict hand-written RDD code to the bare minimum, and prefer
  Scala/Java over Python for any RDD code you do write, since Python RDD
  code pays a heavy serialization tax that also hurts stability at scale.
- `spark.dynamicAllocation.enabled = true` lets an application give
  resources back to the cluster when idle and reclaim them later — useful
  for multi-tenant and streaming workloads. `spark.scheduler.mode = FAIR`
  alongside `max-executor-cores` helps multiple users share a cluster
  fairly.
- Favor structured, binary, splittable formats for data at rest. An
  unsplittable format (a malformed JSON blob, a ZIP/TAR archive) forces a
  single core to read the entire file regardless of how many cores are
  available.
- Partition for query patterns, but watch for over-partitioning — too fine
  a granularity creates a large-file-listing overhead of its own. Bucket
  high-cardinality join columns specifically to avoid a pre-join shuffle.
- Target a file size of "a few tens of megabytes" at minimum, controlled
  via `maxRecordsPerFile` if needed.
- Data locality (preferring nodes that already hold the relevant block) is
  mostly moot on cloud object storage — the elasticity and cost benefits of
  S3 outweigh the locality hit in nearly every case.
- Collecting table- and column-level statistics (named tables only, not ad
  hoc DataFrames/RDDs) feeds the cost-based optimizer for joins,
  aggregations, and filters.
- For very large skewed keys, `countByKeyApprox` on the large RDD can
  identify the worst offenders; filter the small RDD down to just those
  keys, collect them locally into a hash map, and broadcast that map
  manually for a targeted join.
- The biggest lever for network I/O is simply fewer, larger workers — less
  data has to move between machines, even though disk I/O stays the same.
- Aim for 2–3 tasks per core when a stage processes a meaningful amount of
  data (`spark.default.parallelism`, `spark.sql.shuffle.partitions`), and
  push filters as early in the job as possible.
- `coalesce` (no shuffle, merges same-node partitions) is usually the first
  thing to try for reducing partition count; `repartition` (shuffles) is
  worth the cost before a join or a `cache` call, or when you specifically
  need *more* partitions.
- Prefer the structured APIs over UDFs to reduce GC and memory pressure —
  UDFs force data to materialize as JVM objects, sometimes multiple times
  per record.
- If a large value is reused across many UDF calls, broadcast it once
  rather than re-shipping it with every job.

### Streaming-specific production notes

- Spark added Structured Streaming in 2016 specifically because DStreams'
  low-level Java/Python object model left little room for higher-level
  optimization.
- Typical use cases: notifications/alerting, real-time dashboards,
  incremental ETL, and real-time decisioning.
- **Declarative vs. record-at-a-time.** Structured Streaming's declarative
  API keeps your code focused on *what* to compute, not how to manage the
  stream of records.
- **Event time vs. processing time.** Event time uses a timestamp embedded
  in the record at the source; processing time uses arrival time at the
  application. Purely local, single-datacenter event generation can often
  get away without sophisticated event-time handling — anything spanning
  multiple sources or regions generally can't.
- **Continuous vs. micro-batch.** By default, Structured Streaming starts
  looking for new data the moment it finishes the previous batch, which
  gives the lowest latency the micro-batch model can offer.
- **Output modes:** append (new rows only), update (changed rows
  in place), or complete (rewrite the entire output each time).
- Watermarks bound how long the engine has to remember old state, and also
  control when a windowed result is finally emitted. `dropDuplicatesWithinWatermark`
  deduplicates a stream on any chosen field, even across fields that
  otherwise differ.
- `activityQuery.awaitTermination()` blocks the driver process so it
  doesn't exit while the query is still active.
- Most ordinary `select`/`filter`/transform operations work identically on
  streaming and batch DataFrames — check the docs for the specific
  exceptions.

### Tuning Spark configuration

Configuration can be set three ways — editing the template config files
under `$SPARK_HOME`, passing `--conf` on `spark-submit`, or calling
`spark.conf.set(...)` inside the application — and they combine with a
strict priority order: in-application settings beat command-line flags,
which beat config files.

When scaling for large workloads, three components matter: the driver, the
executors, and the shuffle service running on each executor. Enable dynamic
allocation for streaming and multi-tenant workloads so resources scale with
actual demand, and revisit the executor-memory split (60% execution / 40%
storage by default) based on whether the job leans on shuffles or on
caching.
