---
sidebar_position: 1
title: Compute & Orchestration Landscape
---

# Compute & Orchestration Landscape

A quick map of "what runs the code" before going deep on any one engine:

| Category | Tools |
|---|---|
| Plain compute | EC2 |
| Serverless compute | Lambda |
| Distributed processing | EMR, Databricks |
| Serverless distributed processing | Glue, Azure Data Factory |
| Workflow orchestration | Step Functions, Apache Airflow |
| Containers | Docker (packaging), Kubernetes/EKS/EMR-on-EKS/ECS/Docker Swarm/Red Hat OpenShift (orchestration) |
| Self-service data prep | Glue DataBrew, Alteryx, Paxata |
| Infrastructure as code | CloudFormation, Terraform, Pulumi, CDK |

## How a Lambda invocation actually works

1. Something triggers it — direct invocation, or an API Gateway call.
2. The triggering AWS service hands the event to Lambda. Built-in AWS
   triggers use a predefined event schema; custom triggers carry whatever
   shape you define.
3. The Lambda service deserializes that event into an object appropriate for
   the configured runtime (any supported language, or a custom runtime).
4. The runtime passes both the event object and a context object into your
   handler function, which then executes.

## EMR and Databricks

EMR is AWS's managed Hadoop/Spark cluster service. Databricks — founded by
the creators of Spark — built the **Lakehouse** concept on top of it: take
the best properties of a data warehouse and a data lake and combine them
into a single system.

A warehouse traditionally gives you ACID transactions, row/transaction-level
update and delete (important for PII and correctness), schema enforcement
and evolution (for integrity and governance), and tight BI tool integration.
A data lake gives you open file formats, storage decoupled from compute,
support for many file formats, end-to-end streaming, and a single home for
both BI and AI workloads. The Lakehouse pattern tries to keep both sets of
properties at once — the deep mechanics of how Databricks implements this
are in [Databricks & Lakehouse](./databricks-lakehouse).

Inside Databricks, the **control plane** hosts a workspace of notebooks,
libraries, and experiments organized into folders. A notebook attaches to a
cluster to execute. Work gets submitted either interactively through
notebooks (which also provide built-in visualization) or as scheduled,
pre-configured jobs against a cluster.

## Transforming with dbt

dbt (originally built by Fishtown Analytics, now dbt Labs) is the standard
way to do the "T" in ELT with plain SQL, layering in testing, documentation,
and lineage almost for free. A dbt project's anatomy:

- **`dbt_project.yml`** — declares which connection profile the project
  uses.
- **`profiles.yml`** — holds the actual connection details for each
  *target* (e.g., dev vs. prod), pointing at the warehouse that will
  materialize the SQL in `models/`.
- **`models/`** — one file per model. Each model is either a final,
  analytics-ready dataset or an intermediate step toward one.
- **Sources** — referenced from a model via the `{{ source() }}` macro
  rather than a hardcoded table name, which is what lets dbt build an
  accurate lineage graph back to raw data.

dbt pairs naturally with Aurora Postgres for smaller ELT workloads, and with
Snowflake, Redshift, or Spark (via Glue, Databricks, or EMR) for larger
ones — see the [pipeline overview](../foundations/pipeline-overview) for
where dbt fits relative to other ETL/ELT choices.

## What to practice next

- Containerize a sample project with Docker and run it on Kubernetes.
- Build a real pipeline in Apache Airflow.
- Get hands-on with Apache Hudi to round out the table-format picture
  alongside Delta and Iceberg.
- Provision infrastructure with Terraform end to end.
- Set up a CI/CD pipeline with Jenkins to see how it interacts with the
  rest of this stack.
