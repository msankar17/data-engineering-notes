---
sidebar_position: 2
title: Apache Spark Deep Dive
---

# Apache Spark Deep Dive

## Where Spark came from

Google's GFS, Bigtable, and MapReduce papers inspired Yahoo to build the
Hadoop ecosystem — HDFS, Hadoop Common, YARN, and the MapReduce framework
itself, later donated to the Apache Software Foundation. Cloudera and
Hortonworks built commercial distributions on top (the two companies have
since merged).

MapReduce chains map and reduce phases together, writing intermediate
results to HDFS between each phase — and that disk round-trip is the
bottleneck. Spark keeps intermediate data in memory instead, which is the
core reason it's roughly 100x faster than MapReduce for iterative workloads
(memory throughput is roughly 10 GB/s, SSD around 600 MB/s, spinning disk
around 100 MB/s). Oozie is the MapReduce-era orchestration tool for
sequencing jobs; Spark's own ecosystem replaced most of that need.

Spark Core is roughly 70% Scala, 10% Java, and 10% Python and other
languages by historical lines of code — though Databricks' Photon engine
has since rewritten the hot path in C++. On top of Core sit the higher-level
libraries: Spark SQL (structured, row/column data via DataFrames — initially
backed by the Hive metastore and Hive UI, with JDBC/ODBC connectivity for BI
tools via the Simba driver), Spark Streaming (with Flume and Kafka as the
classic upstream buffers), and MLlib/GraphX for machine learning
(classification, clustering, regression, dimensionality reduction) and graph
processing. Two lesser-known side projects: BlinkDB, an alpha-stage
approximate query engine where you ask for results within a time budget and
get back a confidence interval based on how much data was actually scanned;
and Tachyon, a memory-based distributed storage system for sharing data
across jobs.

Spark can run against several resource managers — standalone, local, YARN,
or Mesos (Greek for "mediator" — Spark itself was originally created by
Matei Zaharia partly to showcase Mesos's capabilities, with the idea that
Spark would become "the Mesos app that proves the platform"). It exposes
APIs in Scala, Python, Java, and R, across three different abstraction
levels: RDD, DataFrame, and Dataset.

When you start a Spark shell (Python or Scala), that shell process *is* the
driver program — it ships code and work out to the worker machines, each
running an executor JVM.

## Spark Core: jobs, stages, and tasks

Every action triggers a job, which decomposes into stages, which decompose
into tasks — one task per core, operating on one partition. Understanding
your hardware (core count, memory per core, network topology, and whether
your data lake is in the same region) matters enormously for performance
because of this.

### Minimizing how much data gets scanned

The general technique is partitioning, bucketing (more complex to maintain,
but valuable for high-cardinality join columns), and — on Delta — Z-ordering.
Note that a Hive partition and a Spark partition are not the same concept.
Spark partition size can be controlled at three different points in a job:

- **Input** — `spark.default.parallelism` and (the recommended lever)
  `spark.sql.files.maxPartitionBytes`. Tighten this if a downstream
  operation will explode the data volume and you want smaller input chunks
  to compensate.
- **Shuffle** — `spark.sql.shuffle.partitions` (default 200). Size this to
  your core count so all cores get work. A rough way to calculate the right
  number: take input size divided by your target output-file size — e.g., a
  1000MB input that should produce roughly 100MB output files implies at
  least 10 shuffle partitions. To get the *write* size for that calculation,
  look at the stage immediately before the shuffle (the read side of a
  failed shuffle stage won't show you the write size on the DAG). Disk
  spilling here is the single costliest failure mode to watch for.
- **Output** — `coalesce`/`repartition`, or Delta's own write-side
  controls. It's usually better to write with all cores active and run
  compaction afterward (Delta's `OPTIMIZE`) than to under-parallelize the
  write. `maxRecordsPerFile` is a useful fallback when you're not sure of
  the right byte-based target.

**Balance.** Data skew leaves some partitions much larger than others —
look for the "straggler task" that takes far longer than its peers to spot
it.

**Persistence.** Caching is just persistence to memory and/or disk — only
worth it when the same DataFrame gets reused multiple times.

**Join strategy.** Sort-merge (both sides large), broadcast (one side
small), skew-aware joins, and range joins each suit a different shape of
data — covered in depth in
[Spark Performance Tuning](./spark-performance).

## RDDs: the foundation everything else sits on

An RDD (resilient distributed dataset) is a collection of elements
partitioned across the cluster that can be operated on in parallel. Nearly
everything else in Spark compiles down to RDD operations underneath. Every
RDD carries:

- **Dependencies** — which RDDs (and operations) were needed to produce it.
- **Partitions** — how the data is split, including which machine and block
  each piece lives on.
- **A compute function** — given a partition descriptor (file name, index),
  how to actually produce that data.

Data lives in partitions — typically somewhere between 1,000 and 10,000 of
them in practice — and each partition gets one thread of computation
(a task, running inside an executor JVM). The data itself can be anything:
text, images, log lines.

```python
# Two ways to create an RDD
rdd1 = sc.parallelize(["a", "b", "c"])      # whole dataset must fit in the driver JVM — testing only
rdd2 = sc.textFile("path/to/file")           # one partition per file block (128MB by default on HDFS)

# Example transformation + action
total_chars = rdd2.map(lambda s: len(s)).reduce(lambda a, b: a + b)
```

**Actions** (`collect`, `count`, `collectAsMap`, `sample`, `reduce`, `take`)
trigger execution. Prefer `take`, `count`, and `reduce` — they return a
bounded amount of data to the driver — over `collect` or `sample`, which can
pull an unbounded amount of data into a JVM that's usually much smaller than
the cluster. Operations like `sort`, `reduceByKey`, `groupByKey`, `join`,
and anything that calls `repartition` trigger a *wide* transformation
(a shuffle).

A **transformation** (e.g., `rdd3 = rdd2.filter(...)`) just builds a new RDD
description — nothing executes yet, thanks to lazy evaluation. Only an
action (`save`, `collect`, `count`, ...) walks the resulting DAG and
actually runs the computation. `collect` pulls everything to the driver JVM
— save to HDFS or take a sample instead for exploration on large data. If
an RDD is reused, caching it pays off; if the source is bigger than memory,
Spark spills to disk automatically. Once the program ends, unused RDDs are
simply garbage collected.

### Why move past RDDs at all?

RDDs are opaque — calling an RDD operation just gives you back an iterator,
with no visibility into data types or columns, so the optimizer has very
little to work with. (One subtlety: a `groupBy` on a DataFrame triggers a
real shuffle because the default partition count starts at zero, whereas an
RDD-level groupBy can sometimes shuffle within the same partition since it
doesn't force a repartition.)

Spark's structured APIs apply a schema on top of RDDs specifically to
*limit* what you can express — filters, joins, and the like — and that
restriction is what lets the optimizer do its job. If a structured API truly
can't express what you need, dropping back to RDDs is still there as an
escape hatch.

### Structured API error-checking, by API

| API | Syntax errors caught | Logical (analysis) errors caught |
|---|---|---|
| SQL | Runtime | Runtime |
| DataFrame | Compile time | Runtime |
| Dataset | Compile time | Compile time |

**Passing functions to the cluster.** Spark's API relies heavily on shipping
functions from the driver out to the cluster. The three recommended ways:
lambda expressions for simple, single-expression logic; local `def`s inside
the calling function for longer logic; or top-level functions in a module.
(You *can* pass a bound method on a class instance, but that drags the
entire containing object along for serialization.)

**Shared variables.** Broadcast variables cache an immutable value in
memory on every node; accumulators are write-only variables for counters
and sums. The *closure* — every variable and method the executor needs to
run your function — gets serialized and shipped to each executor. Mutating
a plain variable inside a closure is unreliable: locally it might behave as
expected (same JVM), but in cluster mode each executor gets its own
serialized copy, so the driver's copy can remain unchanged even though
every executor "updated" its own.

### Datasets

Datasets are JVM-only (Scala and Java) — you define a case class or
JavaBean, and Spark converts each `Row` into your domain object on the fly.
That conversion costs some performance, but buys you compile-time type
safety: an invalid operation on your type (subtracting two strings, say)
fails at compile time rather than blowing up at runtime. Python's dynamic
typing means Datasets don't really apply there.

## How Spark turns a query into bytecode: Catalyst and Tungsten

`df.explain(True)` prints the entire plan Spark builds for your query.
Catalyst takes that query through four phases:

1. **Analysis.** Build an abstract syntax tree from the SQL or DataFrame
   query (initially unresolved), then resolve every column and table name
   against the internal catalog to get a resolved logical plan.
2. **Logical optimization.** Apply rule-based rewrites — constant folding,
   predicate pushdown, column-projection pruning, boolean-expression
   simplification — to turn the resolved plan into an optimized logical
   plan. A logical plan describes *what* computation to do (scan, filter,
   join, project, aggregate) without saying *how*.
3. **Physical planning.** Generate several candidate physical plans, then
   use the cost-based optimizer (fed by table/column statistics) to assign
   a cost to each and pick the cheapest. A physical plan pins down *how* —
   e.g., `ParquetScan`, `SortMergeJoin`, `Filter`, `Project`,
   `HashAggregate`.
4. **Code generation.** Compile the chosen physical plan into actual Java
   bytecode via the Tungsten engine.

Code generation is the part most worth understanding. The old Volcano
iterator model has every operator (filter, project, scan) implement an
iterator that pulls one record from the previous operator and hands one to
the next. It's simple and composable, but costly: too many virtual function
calls, intermediate results bouncing through L1/L2 cache, and no way for the
compiler to exploit modern CPU features like SIMD or prefetching.

**Whole-stage code generation** treats Spark itself as a compiler: it fuses
operators together into a single hand-optimized function per stage, keeping
intermediate values in CPU registers instead of memory and eliminating the
virtual-call overhead entirely. Vectorized reads compound the benefit —
compilers can auto-unroll simple loops and emit SIMD instructions when the
code is shaped like a tight loop rather than a deeply nested call graph.
Tungsten also introduced its own binary in-memory format (`UnsafeRow`/the
Tungsten Binary Format) so data moving between JVMs skips expensive
object serialization entirely. Open-source Spark ships the Tungsten engine;
Databricks' Photon engine goes a step further, rewriting the execution
engine itself in C++.

Because of lineage and DataFrame immutability, Spark can replay a failed
computation from any point in its recorded lineage — that's where fault
tolerance comes from. If shuffle files from an earlier stage are still
present on an executor, Spark can skip recomputing those steps entirely
(though shuffle files are temporary and not guaranteed to survive — caching
or checkpointing is the durable version of the same idea). Databricks
specifically recommends disk caching (copying remote data onto executor SSD)
over classic Spark caching, because disk caching survives data updates that
classic caching would silently miss.

### Why always specify a schema

- Spark doesn't have to infer types, which can otherwise require a second
  pass over a large file just to guess at structure.
- You skip the extra job Spark would otherwise run purely to sample the
  file for schema inference.
- Mismatches between your data and your expectations surface immediately
  instead of silently downstream.

## Spark SQL

Spark SQL traces back to Shark, an earlier project built on the Hive
codebase that became one of the first interactive SQL engines on Hadoop.
Two equivalent ways to run SQL today:

```python
df.createOrReplaceTempView("tableA")
spark.sql("SELECT count(*) FROM tableA").show()

# or, staying in the DataFrame API:
df.selectExpr("count(*)").show()
```

A Python UDF registered in your program is callable from SQL as well.

## Pandas, on Spark

**Pandas UDFs** move data via Apache Arrow rather than Python pickling, so
there's no per-row serialization tax — once data is in Arrow format, it's
already native to the Python process. Instead of operating row by row, the
function receives a Pandas Series or DataFrame and operates on the whole
batch at once (vectorized execution).

**Pandas API on Spark** (the project formerly known as Koalas) gives you a
distributed DataFrame with Pandas-shaped syntax:

| | Storage | API |
|---|---|---|
| Spark DataFrame | Distributed | Spark DataFrame API |
| Pandas DataFrame | Single node | Pandas API |
| Pandas API on Spark | Distributed | Pandas API |

```python
import pyspark.pandas as ps
ps_df = ps.DataFrame(range(10))
```

Conversions between the three:

| From \ To | Spark DF | Pandas DF | Pandas-on-Spark DF |
|---|---|---|---|
| Spark DF | — | `spark.createDataFrame(pandasDF)` | `ps_df.to_spark()` |
| Pandas DF | `df.toPandas()` | — | `ps_df = ps.from_pandas(pd_df)` |
| Pandas-on-Spark DF | `sdf.pandas_api()` | `pd_df = ps_df.to_pandas()` | — |

Converting *to* a plain Pandas DataFrame collects everything onto the
driver node — a real out-of-memory risk on large data. Set
`spark.sql.execution.arrow.enabled = true` to get the performance benefit.

**Pandas UDFs vs. the Pandas Function API:** use a Pandas UDF when the
transformation is column- or column-group-scoped; use the Pandas Function
API (grouped map, map, or cogroup map) when the operation needs the whole
DataFrame and the output row count won't match the input row count.

**Spark Connect** decouples the client from the cluster: a thin client
sends unresolved logical plans over gRPC (via Protobuf) to a remote Spark
server, so notebooks, IDEs, and any modern application can talk to a
cluster without being co-located with the driver. Benefits: it sidesteps
driver-side out-of-memory issues in multi-tenant settings (results stream to
the client instead of accumulating in the driver), the same client code can
target different remote servers (test vs. prod), and client and server
dependency versions no longer have to match exactly. Limitations as of this
writing: no RDD support, partial support for `pandas-on-Spark` functions,
and no Spark Streaming.

You can also connect a BI tool directly to Spark SQL through its Thrift
JDBC/ODBC server, the same way you'd connect to Hive via Beeline.

## Installing and developing against Spark

- **Local install** — best for learning; driver and worker run on the same
  machine.
- **`pip install pyspark`** — installs just the PySpark library, for
  learning only.
- **Docker container** — the preferred way to learn, since switching
  versions is trivial, and `docker compose` can simulate multiple
  driver/worker pods.
- **Kubernetes** — lets you reuse the same Helm charts and reliability
  guarantees your platform team already runs, and is a reasonable way to
  involve a DevOps team in the loop.

For day-to-day coding: the PySpark REPL for quick learning and command-line
job submission; Jupyter notebooks for interactive development, especially
when a step (like reading a large file) is expensive and you don't want to
re-run it repeatedly; and a full IDE for debugging existing applications,
with breakpoints and dependency-aware code navigation.

For AWS Glue specifically, local development options are: the Glue library
directly (only if you need to modify the wrapper functions around the
actual Glue jar — rarely worth it), a Docker container (best for *saving
cost* — code runs locally, possibly across multiple containers/pods, though
performance testing is only approximate), or interactive sessions (closest
to the real thing — code actually executes on a standby cluster that scales
down when idle, which makes it the most realistic environment for
performance testing before you check code in).

## Spark Streaming: from DStreams to Structured Streaming

Spark Streaming shipped in 2013, aiming for functional, concise streaming
computation with state management (windows, watermarks), fault tolerance, a
single engine for batch and streaming, and exactly-once delivery guarantees.

**DStreams**, the original API, divides the stream into RDDs and processes
each chunk as it arrives. Its pain points: it processes by *arrival* time at
Spark rather than true event time; its API required separate code paths for
streaming vs. batch; and end-to-end delivery guarantees were hard to
achieve.

**Structured Streaming**, built on Spark SQL and the DataFrame/Dataset APIs,
fixes this by modeling a stream as a table that's continuously appended to.
It runs on a micro-batch engine by default — small batch jobs that achieve
end-to-end latencies as low as 100ms with exactly-once guarantees — and,
since Spark 2.3, an optional **Continuous Processing** mode that pushes
latency down to roughly 1ms at the cost of weaker, at-least-once
guarantees.

### Making a streaming query production-safe

- **Recovering from failure:** enable checkpointing. The checkpoint
  location preserves everything that identifies a query's progress, and
  every query needs its own distinct location. End-to-end exactly-once
  semantics rest on three things working together: every source exposes an
  offset concept (Kafka offsets, Kinesis sequence numbers); the engine
  records the offset range processed in each trigger via checkpoints and a
  write-ahead log; and the sink is idempotent, so reprocessing the same
  offset range twice doesn't double-write.
- **Data quality:** by default, Structured Streaming requires you to
  specify a schema explicitly for file-based sources rather than letting
  Spark infer it — inference on a streaming source is both slower and less
  safe than on a static file.

The deeper production playbook — trigger intervals, watermarking for joins
and dedup, Kinesis/Kafka tuning knobs, and the Delta-specific streaming
internals — is covered in [Spark Performance Tuning](./spark-performance)
and [Databricks & Lakehouse](./databricks-lakehouse).
