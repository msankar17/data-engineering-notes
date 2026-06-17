---
sidebar_position: 1
title: Security & Data Governance
---

# Security & Data Governance

## Identity and access management

**Authentication.** Rely on a centralized identity provider rather than
managing users platform-by-platform — it's what makes offboarding (someone
leaving the org) tractable instead of a manual hunt across systems. Use an
external identity provider (e.g., Azure AD) or AWS SSO to manage users,
groups, and credentials centrally, federating in via SAML 2.0 assertions
and STS to assume a role rather than issuing long-lived credentials
directly. Layer on MFA, store secrets like database passwords in a secrets
manager rather than in config or code, rotate credentials on a schedule,
and separate workloads/projects into different accounts rather than
co-mingling them.

**Authorization.** Define service control policies, grant least privilege
by default, and use attribute-based access control (e.g., tags) for
fine-grained rules like "only buckets this user created."

## Detection

CloudTrail, AWS Config (auto-flags non-compliant resources), VPC Flow Logs
(for network-traffic analysis), CloudWatch (general insight), and
configuring S3 log buckets as WORM (write-once, read-many) so audit trails
can't be tampered with after the fact.

## Infrastructure protection

**Network.** Split VPCs into public (client-facing) and private (database
and other sensitive workloads) subnets, with Transit Gateway connecting
multiple VPCs. Control traffic at every layer: route tables (managed by
the router, pointed at an internet gateway only if outbound access is
actually needed), NACLs (stateless, one per subnet, numbered rules applied
in priority order, affecting every instance in the subnet) with NAT
gateways for outbound address translation, and security groups (stateful,
per-instance, port-level).

**Compute.** Scan application code for vulnerabilities (Amazon CodeGuru),
and prefer managed services, since routine security patching becomes the
provider's problem rather than yours.

## Data protection

Classify data explicitly (public, internal, confidential, PII), and tag
both S3 buckets and individual columns to make that classification
visible and enforceable. Define a lifecycle policy (e.g., move to Standard-IA
after 30 days based on access patterns). Amazon Macie automatically
identifies sensitive data that should be masked.

**At rest:** KMS encryption; tokenization (replacing sensitive data with a
token that isn't mathematically derived from the original — a
cryptographic digest does *not* count as a token); masking (redacting data
to the point it's no longer sensitive — PCI-DSS, for instance, allows
storing just the last four digits of a credit card). HSMs provide
asymmetric cryptography and FIPS 140-certified secure hardware where that
level of assurance is required.

## Incident response

A simple, repeatable cycle: **plan → prepare → simulate → iterate and
educate**.

## Security, layer by layer

- **Authn/authz** — IAM roles for jobs (never long-lived IAM users with
  static passwords); SSO-based login; service control policies (SCPs) to
  cap what an entire account can do; IAM permission boundaries so a
  developer can create roles for their own work without accidentally
  granting themselves broader access than intended; and user-based
  policies built on least privilege, tightened further with IAM conditions
  where needed.
- **Network** — tightly scoped port-level policies, with security groups
  and NACLs configured deliberately rather than left at defaults.
- **Data lake access control** — resource-based bucket policies (network
  origin restrictions, folder-level scoping, IP allow-lists, tag-based
  access across folders for different users), S3 access points, Object
  Lambda access points (e.g., a Lambda in front of object retrieval for
  PII redaction), S3 logging, S3 inventory for analysis, and Lake
  Formation for centralized lake-level permissions.
- **Data protection** — encryption, tokenization/masking, and database-
  level security controls.
- **Monitoring and response** — AWS Config, Trusted Advisor, Macie, IAM
  Access Analyzer, CloudTrail, and (on Snowflake) its own built-in
  automatic security controls.

## Data quality tooling

- **Monte Carlo** — data observability and reliability, aimed at
  minimizing "data downtime."
- **Great Expectations** — open-source, Python-based validation,
  documentation, and profiling.
- **SODA** — open-source CLI that turns user-defined checks into SQL
  queries run against database tables, surfacing invalid, missing, or
  unexpected data.
- **DataFold** — data-quality assurance via diffs, profiling, and anomaly
  detection layered into existing CI/CD.
- **Anomalo** — validates and documents warehouse data without requiring
  custom code.

## Data governance, framework-first

The [DAMA Body of Knowledge](https://www.dama.org/cpages/body-of-knowledge)
(from the Data Management community) organizes the discipline into 11
knowledge areas:

1. Data governance
2. Data architecture
3. Data modeling and design
4. Data storage and operations
5. Data security
6. Data integration and interoperability
7. Document and content management
8. Reference and master data management
9. Data warehousing and business intelligence
10. Metadata management
11. Data quality

It's worth treating this as a checklist when evaluating whether a
platform's governance story is actually complete, rather than just
"has a catalog."

### DataOps

CI/CD for data pipelines borrows directly from software engineering
practice — Jenkins and GitLab CI/CD are the common choices for automating
testing and deployment of pipeline code itself, not just the data flowing
through it.

## Data virtualization vs. data federation

These two terms get used almost interchangeably, but they aren't quite the
same thing. **Federation** specifically means querying across multiple
data sources through a federation engine — usually SQL — without
necessarily adding anything else on top. **Virtualization** is the
broader concept: a logical layer over multiple sources with centralized
metadata and some caching/performance optimization built in. Performance
under virtualization is rarely as good as a real data-integration
pipeline, since the data still lives in multiple places at query time — so
it's the right tool specifically for use cases that genuinely need
real-time, cross-source querying, not as a general substitute for moving
data into one place. Tools in this space: Denodo, IBM Cloud Pak for Data,
TIBCO, Starburst (Trino-based query federation), SAP HANA, Informatica
Data Virtualization, and Oracle Data Service Integrator.

Platform-specific governance and security details — Unity Catalog and
Delta Sharing on Databricks, and Snowflake's tagging/masking/row-policy
stack — are covered in
[Databricks & Lakehouse](../compute-processing/databricks-lakehouse) and
[Snowflake Architecture](../storage-modeling/snowflake-architecture)
respectively, since they're meaningfully different in mechanics even
though the underlying goals are the same.
