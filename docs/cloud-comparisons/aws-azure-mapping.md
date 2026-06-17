---
sidebar_position: 2
title: AWS to Azure Service Mapping
---

# AWS to Azure Service Mapping

A working reference for translating an AWS-centric mental model onto
Azure's equivalent (and sometimes not-quite-equivalent) services. Microsoft
maintains an
[official mapping doc](https://docs.microsoft.com/en-us/azure/architecture/aws-professional/services#database)
that's worth treating as the primary source — some of the comparisons
below are close but not exact.

## Ingestion

| Azure | Notes |
|---|---|
| Event Hub | Real-time streaming, telemetry-oriented; subscribe/push only |
| Queue | Batch-style ingestion, broadly comparable to SQS |
| DMS | Data movement into the cloud for RDS-style sources |

## Processing

| Azure | AWS equivalent |
|---|---|
| Virtual Machines | EC2 |
| Azure Functions | Lambda |
| SSIS (on-prem) | Classic on-prem ETL — splits into a **Package** (Control Flow + Data Flow, the deployment unit), **Control Flow** (task sequencing), and **Data Flow** (the actual per-task transformation logic) |
| Azure Data Factory | Serverless, distributed, code-free ETL, executing on Spark clusters Azure manages. Built from **Pipelines** (logical activity groupings), **Control Flow** (orchestration, chaining, looping), **Mapping Data Flow** (transformation graphs), **Datasets** (data-store connections), and **Integration Runtimes** (Azure-hosted, self-hosted, or SSIS-compatible) |
| Databricks | Same product, same role as on AWS — distributed Spark clusters, unified data processing |
| HDInsight | Roughly EMR's equivalent (Cloudera-based); no longer heavily promoted, but still useful for specific big-data configurations (e.g., Presto/Hive) |
| Purview | Data governance — **no direct AWS equivalent** |
| (none) | Lake Formation has **no direct Azure equivalent**, including its data-loading blueprints and centralized security/audit model |
| Data Catalog | Comparable to Glue Catalog, with added support for business-facing catalogs |

## Database

| Azure | Tier | AWS equivalent |
|---|---|---|
| Azure SQL Database | DBaaS, up to 100TB, single DB or elastic pools | Aurora |
| SQL Server on Managed Instance | PaaS, up to 8TB, on-prem-compatible | RDS for SQL Server |
| SQL Server on a VM | IaaS, up to 256TB, full OS-level access | — |
| SQL Server Enterprise Edition | On-prem | — |
| SQL Server Edge | IoT-specific | — |
| Azure Database for MySQL/MariaDB/PostgreSQL | Managed open-source DB | RDS |
| Cosmos DB | Multi-model (key/value, graph, document) — native SQL API, plus MongoDB, Gremlin (graph), Cassandra (wide column), and Table (key/value) APIs, each provisioning a container scoped to that data model | — |
| Cassandra Managed Instance | Managed Cassandra | Keyspaces |
| Azure Cache for Redis | In-memory database | ElastiCache for Redis |

**Synapse Analytics** combines a warehouse (with built-in data
integration) and processing into one product — supporting ML, streaming,
and visualization through SynapseSQL, a T-SQL extension with a `PREDICT`
function and native streaming support. Storage and compute are decoupled,
and the cluster can be paused/resumed on demand. Its components: **SQL
pools** (control/data-node architecture, managed storage, up to 60 nodes,
dedicated or serverless, with data distributed across nodes via key, all,
or even distribution — serverless pools can also query the lake directly
via `CETAS` or use Polybase to query across multiple relational sources);
**processing** (SQL and Spark interchangeably, on an Azure-managed Spark
cluster, with the same Pipelines/Data Flow/Trigger concepts as Data
Factory, minus the UI); **Synapse Studio** (the UI); and **Synapse Link**
(connects to operational stores like Cosmos DB for direct querying).

## Storage

| Azure | AWS equivalent |
|---|---|
| Blob (object storage) | S3 |
| Managed Disk (attached storage) | EBS |
| Files (file server) | EFS |
| Data Lake Storage | EMRFS |

## Analytics & visualization

| Azure | Role | AWS equivalent |
|---|---|---|
| SSAS | On-prem multidimensional/tabular analytics (MDX for multidimensional, DAX for tabular) | — |
| Analysis Services | Cloud evolution of SSAS, tabular/semantic models | — |
| Synapse Analytics (serverless) | Batch analytics over the lake | Redshift Spectrum |
| Data Lake Analytics (U-SQL) | Interactive lake querying | Athena |
| Streaming Analytics (SQL-based, window functions) | Streaming analytics | Kinesis Analytics (Flink/Structured Streaming cover the producer/consumer logic) |
| Data Explorer / Kusto (KQL) | Search analytics — conditions like `timestamp > ago(2h)`, `project(c1, c2...)` | Elasticsearch / Splunk |
| Log Analytics (KQL, fed by Monitor + Log Agents) | Service-log querying, more tightly integrated with Monitor than Data Explorer | CloudWatch Logs Insights |
| Polybase | Federated querying across multiple databases | — |

## Visualization

- **SSRS** — on-prem, license-gated, strongest at pixel-perfect reports and
  dashboards; meaningfully more complex to operate than Power BI.
- **Power BI** — strong backend transformation capabilities and good
  self-service analytics support.
  - *Power BI Desktop* — authoring and publishing (publishing itself needs
    a license; the desktop tool is free).
  - *Power BI Service* — hosted, SaaS reporting.
  - *Power BI Mobile* — mobile apps.
  - Data sources span files, databases (DirectQuery for live, no-delay
    access with a 1GB limit and up to 8 refreshes/day), Azure services,
    and external sources like Salesforce or Google Analytics.
  - **DAX** (Data Analysis Expressions) powers calculated columns/tables —
    the same language used in Excel's Power Pivot.
  - Relationships between tables are auto-detected (and editable), map
    visualizations are available directly on the canvas, and dashboards
    can be published to the web for broader sharing.

Tableau is generally considered more stable in practice than Power BI.
