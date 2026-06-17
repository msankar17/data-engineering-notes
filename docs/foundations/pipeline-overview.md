---
sidebar_position: 1
title: Data Pipeline Overview
---

# Data Pipeline Overview

A data platform is really a chain of five jobs done well: get the data in,
move and reshape it, store it somewhere queryable, govern who can see what,
and put it in front of people as dashboards or APIs. This page is the map —
every other page in this knowledge base zooms into one stop on this chain.

## 1. Ingestion: getting data in the door

The right ingestion tool depends entirely on where the data is coming from.

**Relational databases.** The best pattern is reading the database's
change-data-capture (CDC) log rather than querying tables directly — it's far
gentler on the source system and lands data in S3 (or wherever) incrementally.
Tools in this space include AWS DMS, Azure DMS, Google DMS, Debezium (streams
changes straight into a Kafka cluster), Oracle GoldenGate, and Qlik Replicate
(formerly Attunity Replicate). If it's a homogeneous migration — same database
engine on both ends — a database-native tool is simpler: Oracle Data Pump,
`pg_dump`/`pg_restore`, and similar.

**Commercial ELT/ingestion platforms.** Fivetran is a strong, if pricier,
option across most common sources. Airbyte, StreamSets, Stitch, Singer,
Panoply, Integrate, Meltano, and Matillion cover similar ground with different
licensing and openness trade-offs.

**API-based ingestion.** AWS Glue's Python shell jobs or a Lambda function are
usually enough for pulling data out of a REST API.

**SaaS-to-warehouse sync.** Amazon AppFlow is purpose-built for moving SaaS
data into S3, and its standout feature is bidirectional sync between source
and destination. Most SaaS ingestion vendors (Fivetran, Airbyte, etc.) also
ship native connectors into Databricks or Snowflake directly. For ad hoc
querying of a SaaS source without copying it anywhere, Athena's federated
query connectors (via Lambda) are worth considering.

**File-based ingestion.** AWS Transfer Family covers FTP/SFTP. DataSync
handles bulk copies between on-prem (NFS, SMB, HDFS) and AWS. Storage Gateway
bridges on-prem applications to cloud storage. For very large one-time loads,
the Snow family of devices is the right tool, and Direct Connect is worth
setting up for the initial bulk transfer.

**Streaming ingestion.** Kafka, Kinesis, and Firehose — covered in depth on
the [Data Ingestion & Streaming](./data-ingestion) page.

## 2. Orchestration

Once there's more than one ingestion or transformation step, something needs
to sequence them, retry failures, and expose lineage between runs. The
common choices are Apache Airflow (and AWS's managed flavor, MWAA), Dagster,
Prefect, and AWS Step Functions for event-driven, serverless workflows.

## 3. Processing: shaping the data

Which tool to reach for depends on data volume and whether you're doing
ETL (transform before load) or ELT (load raw, transform in the warehouse):

| Pattern | Smaller volume | Larger volume |
|---|---|---|
| ETL | Lambda, containers, Glue Python shell | Glue Spark, EMR Serverless, EMR, Databricks |
| ELT | dbt + Aurora Postgres | dbt + Snowflake/Redshift, or dbt + Spark (Glue/Databricks/EMR) |
| Streaming | — | Glue streaming, EMR, Databricks, Flink on EMR, Kinesis Analytics |

Outside the AWS/open-source stack, commercial ETL suites like Talend Data
Fabric (and its open-source sibling, Talend Open Studio), Informatica, and
IBM DataStage still show up frequently in enterprise environments.

The deep technical material on Spark itself — internals, performance tuning,
and the Databricks Lakehouse — lives under
[Compute & Processing](../compute-processing/compute-overview).

## 4. Storage

Pick the storage layer based on access pattern, not habit:

- **Object storage (anything):** S3. Layer a transactional table format on
  top — Delta Lake, Iceberg, or Hudi — when you need updates, deletes, and
  ACID guarantees on top of plain files.
- **Relational data:** RDS for lower-stakes workloads, Aurora when you need
  production-grade durability and scale.
- **Analytical warehouse (BI-facing):** Redshift, Snowflake, or BigQuery.
- **Key/value, low-latency lookups:** DynamoDB (key/value and wide column) or
  Keyspaces/Cassandra (wide column — Cassandra's commercial backer is
  DataStax).
- **Graph:** Neo4j or Amazon Neptune.
- **Ledger/audit trail use cases:** Amazon QLDB.
- **Time series:** Timestream, InfluxDB, or Prometheus.
- **Real-time, user-facing analytics:** Apache Pinot (commercial: StarTree),
  Druid (commercial: Imply), or ClickHouse.

See [Storage & Data Modeling](../storage-modeling/storage-fundamentals) for
how to choose between these, and
[Snowflake Architecture](../storage-modeling/snowflake-architecture) for a
deep dive on one specific warehouse.

## 5. Governance

Governance is the layer that makes the rest of the platform trustworthy:

- **Metadata** lives in a catalog — AWS Glue Catalog or Databricks Unity
  Catalog are the two most common.
- **Security** is enforced through Lake Formation or Ranger-based tools like
  Privacera.
- **Discovery and lineage** are handled by open-source tools (DataHub,
  Amundsen), commercial platforms (Collibra, Alation), or cloud-native
  options (AWS DataZone, Snowflake's and Databricks' built-in lineage).
- **Data quality** can be enforced in dbt, Databricks' Delta Live Tables
  expectations, the open-source Great Expectations and SODA libraries, or
  vendor tools like Monte Carlo.
- **Data sharing** is increasingly native to the platform: Lake Formation's
  mesh-style sharing, Databricks' open-source Delta Sharing, or Snowflake's
  marketplace and direct listings.
- **Data virtualization** (Denodo, Starburst/Trino, IBM Cloud Pak for Data,
  TIBCO, SAP HANA) lets you query across multiple sources through a logical
  layer without moving the data first. It's a superset of *data federation*,
  which specifically means querying multiple sources through one SQL engine.
  Virtualization adds a centralized metadata layer and some caching on top,
  at the cost of weaker performance than a real data integration pipeline —
  reach for it only when cross-source, real-time querying is the actual
  requirement.

The full governance and security picture — IAM, encryption, classification,
and the DAMA framework — is covered under
[Governance & Security](../governance-security/security-governance).

## 6. Visualization

The last mile is putting the data in front of someone: Apache Superset,
Looker, Tableau, MicroStrategy, or Power BI are the usual suspects. See
[Visualization & BI](../analytics-ml/visualization-bi) for a fuller
comparison.

## A reference open-source stack

If you wanted to build this entire pipeline purely on open-source tooling,
a representative stack looks like:

- **Ingestion:** Airbyte (uses Debezium internally for CDC), Meltano
  (Python, built on Singer taps), Singer itself, or Debezium directly.
- **Lake storage:** S3 with Iceberg, Delta Lake, or Hudi as the table format.
- **Transformation:** dbt (adds data quality validation, documentation, and
  lineage on top of SQL) running on Spark, or plain Spark on EMR. For small
  jobs, Python on Lambda or — better — a container.
- **Data quality:** Great Expectations.
- **Workflow management:** Airflow, Dagster, Prefect, or Apache NiFi.
- **Visualization:** Apache Superset, Redash, or Metabase.
- **Data virtualization:** Apache Drill, Dremio, Teiid, or Presto.
- **Governance:** Amundsen, LinkedIn DataHub, Apache Atlas, Metacat,
  Elementary, Monosi, or OpenMetadata.

A curated, continuously updated list of these projects lives at
[gunnarmorling/awesome-opensource-data-engineering](https://github.com/gunnarmorling/awesome-opensource-data-engineering).

### Special-purpose stores worth knowing

- **Local development:** SQLite for OLTP-style testing, DuckDB for OLAP.
- **Faster user-facing analytics:** Apache Pinot (commercial: StarTree).
- **Wide column:** Apache Cassandra (commercial: DataStax) or ScyllaDB.
- **Document:** MongoDB.
- **Graph:** Neo4j.
- **Key/value:** RocksDB.
- **In-memory:** Redis.
