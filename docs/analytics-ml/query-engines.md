---
sidebar_position: 1
title: Query Engines & Analytics Patterns
---

# Query Engines & Analytics Patterns

Analytics workloads split into five broad categories, each with its own
natural set of tools:

| Category | Example tools |
|---|---|
| Batch analytics | Redshift Spectrum |
| Interactive analytics | Athena (serverless), Presto, Hive (on an EMR cluster) |
| Streaming analytics | Kinesis Analytics |
| Operational analytics | Elasticsearch + Kibana (+ Logstash), Splunk |
| Predictive analytics | SageMaker |

## Amazon Athena, in depth

Athena targets interactive analysis against S3/Glue-cataloged data (its
default source) or custom sources via federated query connectors. It's
built on Trino/PrestoDB underneath. For the cases where plain SQL isn't
expressive enough, **Athena for Spark** adds Python/Spark support for
faster, richer analysis — though it's not a substitute for EMR, since the
Spark cluster behind it belongs to Athena, not to your account.

### When to reach for which AWS analytics engine

- **EMR** — when you need direct control over the cluster itself, or need
  other EMR-ecosystem services alongside Spark.
- **Glue** — when you don't want to manage a cluster at all and want
  Glue-specific conveniences (DynamicFrame and friends) for Spark jobs.
- **EMR Serverless** — open-source Spark without cluster management, where
  you specify capacity needs but not cluster-level controls, and submit
  jobs directly.
- **Athena for Spark** — interactive analysis with no cluster setup at
  all, on a cluster Athena itself owns; you can still choose the
  Spark/EMR version. Two cases where this shines: querying a transactional
  lake format directly (with some feature gaps — e.g., limited time-travel
  support), or analysis that genuinely needs more than SQL (importing
  Seaborn to visualize results, say) without the overhead of spinning up a
  SageMaker notebook just for that.

### Running Athena reliably at production scale

Capacity provisioning, done deliberately, cuts query wait time and gives
you a lever on cost. Sizing it requires three inputs:

1. **Rough capacity math.** Each DPU is 8 vCPU + 16GB memory; roughly 40
   DPU supports about 10 concurrent "normal" queries. Reserving that for
   an 8-hour peak window runs about $2,880/month. As a planning baseline,
   assume each DDL statement uses ~4 DPU, and DML uses anywhere from 4 to
   128 DPU depending on query complexity, data format, and compression.
2. **CloudWatch metrics** on actual Athena usage, to validate the estimate
   against reality.
3. **Cost-allocation tags** on workgroups, so usage and cost reporting can
   be attributed per team.

Automate around that baseline: cancel reserved capacity once peak hours
end (falling back to standard serverless capacity off-peak), and watch
CloudWatch queue-time metrics to scale DPU up or down dynamically as
demand shifts.

**Workgroups** isolate workloads between teams, cap usage/cost per group,
and scope permissions.

### Connecting to Athena

- S3 data via the Glue Catalog.
- On-prem Hadoop via the Hive metastore.
- BI tools via JDBC/ODBC.
- Custom sources via prebuilt or custom **federated query connectors**.
  When a query targets a connected source, Athena calls the connector to
  identify the relevant table slices, manage parallelism, and push down
  filter predicates — and the connector can grant or restrict access per
  user. Connectors exchange data using Apache Arrow, which is why they can
  be written in C, C++, Java, Python, or Rust interchangeably. Some sources
  also support **passthrough queries**, which bypass Athena's SQL dialect
  entirely and run native syntax on the source:
  ```sql
  SELECT * FROM TABLE (postgresql.system.query('select * from customer limit 10'))
  ```

For reading varied file types through a federated source, Athena pulls
SerDe information from the Glue Catalog table definition.

### Schema and partition drift

A table and its partitions must share the same data *format*, but their
*schemas* can legitimately diverge over time, for several reasons: a new
partition inherits whatever the table's schema was at creation time, not
retroactively; a table-level schema change doesn't automatically propagate
down to existing partitions; the Glue Crawler can discover partitions with
genuinely different schemas as part of normal crawling; and partitions
added directly via the AWS API skip schema reconciliation entirely. Schema
is tracked at both the table and partition level — adding a column updates
the table schema without touching existing partitions; deleting a column
behaves the same way. Errors only surface when a partition's schema
becomes outright incompatible with the table's.

**Athena Workflow** integration with Step Functions builds repeatable,
reusable analysis pipelines — reading multiple tables with error handling,
checking for the latest available data before proceeding, and so on.

### Watching performance

CloudWatch exposes the metrics that matter most:

- **QueryQueueTime** — time spent waiting in queue.
- **EngineExecutionTime** — actual execution time (includes query
  planning as a subset).
- **ServiceProcessingTime** — time spent writing results back to S3.
- **ProcessedBytes** — how much data the query actually scanned.

S3 Express One Zone is worth evaluating for latency-sensitive workloads
sitting underneath Athena.

## Real-time, user-facing analytics

A different category of analytics engine targets a much harder requirement:
serving live queries directly to end users — not just analysts — at
millions of queries per second, with millisecond-scale latency.

**Apache Pinot** (commercial: StarTree) is a real-time distributed OLAP
store purpose-built for this. It was originally built at LinkedIn to power
features like "Who Viewed Your Profile" and company analytics, and Uber
Eats' Restaurant Manager is another well-known example. Pinot achieves its
latency by storing data columnar with additional indexes specifically for
fast filtering, aggregation, and group-by. Its storage model layers four
concepts: a **segment** (a chunk of data, distributable across nodes), a
**table** (a logical grouping with a schema — multiple tables can share one
schema), a **tenant** (a logical namespace of tables, isolated from other
tenants, that controls which nodes a table's segments can live on — this
is what avoids needing a separate deployment per tenant), and a **cluster**
(a group of tenants and nodes).

**Druid** (commercial: Imply) targets similar ground with a different
internal architecture — both are worth comparing directly against
ClickHouse and Pinot when this kind of workload is actually on the table.
