---
sidebar_position: 1
title: Storage Fundamentals & Choosing a Database
---

# Storage Fundamentals & Choosing a Database

## Picking the right datastore

Four questions narrow the field before anything else:

- What are the **latency requirements**?
- Is the workload **write-heavy or read-heavy**?
- Is access **ad hoc** or against a small set of **predefined patterns**?
- What's the **data volume**, and what does the querying pattern actually
  look like?

## Relational data: modeling it correctly

Common relational engines split into open source (MySQL, PostgreSQL,
MariaDB), enterprise-licensed (SQL Server, Oracle), and managed cloud
PaaS/SaaS (RDS, Aurora, Azure SQL).

**The ER model** is the logical layer: real-world objects and attributes
become tables and relationships, with cardinality (1:1, 1:M) defined
explicitly. It's the model people reason about most naturally.

**The relational model** is derived from the ER model by applying
E. F. Codd's normalization rules. It optimizes for write efficiency at the
cost of read efficiency, since normalized data has to be joined back
together at query time. It also pins down the physical details — table
names, column names, primary/foreign key constraints. NoSQL modeling
generally goes the opposite direction: it optimizes for reads by
deliberately replicating data, and relies on transactional updates to keep
those replicas consistent.

**An ODS (operational data store)** sits in a canonical form between
source systems and a warehouse — combining data from multiple OLTP sources
around a single subject area (e.g., policy data pulled from every
application that touches policies), without retaining the deep history a
warehouse would.

### Normalization, with the "why" behind each level

Codd introduced normalization specifically to eliminate three kinds of
anomaly that show up when unrelated facts are crammed into one table:
**insert anomalies** (you can't add a faculty member who isn't yet teaching
a course, if course and faculty data live in the same row), **update
anomalies** (the same fact repeated in multiple rows can drift out of
sync), and **delete anomalies** (deleting a faculty member's only course
accidentally deletes the faculty member too).

- **1NF** — every column holds a single atomic value, and there are no
  repeating column groups (no `subject1`, `subject2`, ...). Instead, create
  multiple rows.
- **2NF** — every non-key attribute depends on the *entire* primary key,
  not just part of it. This is what creates clean parent/child splits
  (1:1 or 1:M) — e.g., splitting faculty and course details into separate
  tables once you notice course details don't depend on the faculty half
  of a composite key.
- **3NF** — no transitive dependencies on the primary key. Classic example:
  a customer account row storing both `bank_id` and `bank_name`. `bank_id`
  depends on the account; `bank_name` depends on `bank_id`, not on the
  account directly — so it belongs in its own table.
- **4NF** — addresses tables built entirely from key columns. Example:
  `(Company, Product, DeliveryArea)` can end up duplicating rows when the
  same product ships to multiple areas. Splitting into
  `(Company, Product)` and `(Company, DeliveryArea)` removes the
  duplication — *unless* delivery is actually product-specific, in which
  case the original three-way relationship is the correct model after all.

**Dimensional modeling** (the warehouse-native alternative) organizes data
into facts surrounded by dimensions that give the facts meaning. Dimensions
stay deliberately denormalized — this is the **star schema**, and it
optimizes for query simplicity at the cost of some duplication. Splitting
dimensions further into their own sub-dimension tables produces a
**snowflake schema** — added clarity, with a real cost: dimension tables
are usually small, so the storage savings rarely justify the extra joins.

**Slowly changing dimensions (SCDs)** govern how dimension rows evolve:

- **SCD0** — the attribute never changes (SSN, date of birth).
- **SCD1** — overwrite in place; no history retained.
- **SCD2** — insert a new row, close out the old one as inactive.
- **SCD3** — add an "original value" and "current value" column pair;
  retains only the most recent change, not full history.

## Indexing, from the disk up

**Clustered index** — the table's actual rows are physically stored in
index order. Only one is possible per table (storage can only be ordered
one way), writes are expensive (inserting a row can mean rewriting
existing pages), and it needs no extra storage beyond the table itself.

**Non-clustered index** — a separate structure: essentially a sorted list
of pointers into the actual data pages. You can have several, but each one
costs extra storage and an extra hop (index lookup, then a separate read of
the data page).

### Why indexes are shaped the way they are

A spinning disk is organized into tracks (concentric circles) and sectors
(radial divisions); a *block* is one track/sector intersection (often
512 bytes, though this varies by manufacturer), and reads happen a whole
block at a time, with individual bytes addressable by an offset within the
block. RAM, by contrast, is genuinely random-access and addressable byte by
byte — but it's volatile, which is why durable data still has to land on
disk eventually (research into battery-backed NVRAM aims at closing that
gap).

To estimate how many blocks a table needs: take the record size, see how
many records fit per block, and divide the row count by that. A 128-byte
record at 100 records means 4 records per block and 25 blocks total — and
without an index, answering *any* query means scanning every block.

An index stores just the indexed column plus a pointer to the matching
record (its block address) — much smaller than the row itself, since it
omits everything else. This is a **dense index** (one entry per record).
For large tables, even the dense index outgrows a single block, so you add
a **sparse index** on top — one entry per *block* of the index below it,
not per record — repeating that layering until query speed is acceptable.
This nested structure is the conceptual basis for the B-tree: a sparse
index at the root, multiple intermediate index levels, and a dense index
at the leaves. Each layer trades some extra storage and write overhead for
faster lookups.

**The lineage of self-balancing trees:**

- **M-way search trees** (the B-tree's precursor) generalize the binary
  search tree (BST). A BST (a "2-way" tree) holds one value and two
  children per node and gets O(log N) search in the typical case — but
  with no balancing rules, naive insertion order can skew the tree toward
  O(N), the same as a linear scan. An M-way tree widens each node to hold
  more values, more children, and (critically) a record pointer alongside
  each value so a search can jump straight to the matching disk block.
- **B-trees** fix the skew problem by requiring every node to have at
  least n/2 children before a new node is created, and every leaf to sit
  at the same depth. Growth happens bottom-up — splitting nodes as values
  are inserted — which is risky enough that databases back it with a
  write-ahead log. (Example, three-way tree: inserting 1, 2, 3 fills one
  node; inserting 4 splits it into a parent holding 3, with 1,2 in the left
  child and 4 in the right.)
- **B+ trees** move record pointers out of intermediate nodes entirely —
  only leaf nodes carry them, with every intermediate value repeated at the
  leaf level, and leaves linked together as a list. That linked-leaf
  structure is exactly what makes range queries fast: find the start, then
  walk the leaf chain. Like B-trees, insertion order can still skew growth
  toward one side, which is why balancing/rotation is still needed.
- **AVL trees** self-balance at the level of individual 3-node rotations:
  whenever a node's left/right height difference (balance factor) falls
  outside {-1, 0, 1}, a rotation at that node restores balance.
- **LSM trees** (log-structured merge trees) take a different approach
  entirely — optimized for write-heavy workloads by buffering writes in
  memory and merging them into sorted files on disk over time, rather than
  updating in place.

## Warehouse architecture: SMP, MPP, and EPP

- **SMP (symmetric multiprocessing)** — multiple processors share one
  machine's storage (classic Oracle deployments). All processors see the
  same data.
- **MPP (massively parallel processing)** — separate nodes, each with its
  own processor *and* its own storage, conceptually similar to Hadoop —
  except Hadoop runs on commodity hardware with MapReduce/Spark, while MPP
  warehouses use specialized hardware and SQL (Hive, on MPP-adjacent
  engines, uses MapReduce or Tez). Because compute and storage are bundled
  per node, growing data volume forces you to add processor capacity too,
  whether you need it or not — and most MPP warehouses (Snowflake among
  them, historically) cap out around 128 nodes, creating a hard wall on
  growth. Vendors: Teradata, Snowflake's legacy architecture, EMC
  Greenplum, Netezza, and Azure SQL DW (now Synapse Analytics, modeled
  after the DATAllegro acquisition).
- **EPP (elastic parallel processing)** — decouples managed storage from
  compute entirely, so each can scale independently and compute can be
  shut off when idle. Cold data sits in object storage; hot data gets
  pulled into faster cluster storage (SSD) on demand. Snowflake uses this
  model; Redshift's RA3 nodes plus AQUA (pushing compute down to the
  storage layer over high-bandwidth networking) achieve a similar effect.

The three major cloud warehouses today are Snowflake, Redshift, and Synapse
Analytics — see [Snowflake Architecture](./snowflake-architecture) for a
full deep dive on one of them.

## NoSQL, briefly

Cassandra is a notable wide-column, distributed, in-memory-first design
worth understanding in depth — including its linked-list-style storage
internals — alongside DynamoDB, since both show up constantly in
key/value and wide-column use cases.

## Local development datastores

**SQLite** — the simplest possible relational engine: it creates a single
database file on the local filesystem, queryable via the SQLite CLI or a
GUI tool like DBeaver. Good for OLTP-style local testing.

**DuckDB** — an in-process, C++ SQL OLAP engine. "In-process" means DuckDB
runs as part of *your* application rather than as a separate
client/server process — the same model SQLite uses, and notably different
from PostgreSQL or MySQL. Best suited to local analytical development and
latency-sensitive edge computing. Creating a database produces a `.duckdb`
file, with a write-ahead log created once the program actually starts
using it.

**RocksDB** — a C++ log-structured key/value storage engine, with
arbitrarily-sized byte-string keys and values. It shows up repeatedly
elsewhere in this knowledge base as the state-store backend underneath
Kafka Streams, Auto Loader's incremental file tracking, and Structured
Streaming's stateful operations.

## What to practice next

- GraphQL (API-style access naming specific fields) vs. PartiQL (Amazon's
  SQL-compatible query language for semi-structured JSON data).
- A database specialty certification, to round out the theory with vendor
  specifics.
- Stand up a Redis cluster and explore its data structures.
- Stand up Neptune (or another graph database) and build something real on
  it.
- Stand up MongoDB and build a small document-modeled project.
- Stand up Cassandra/Keyspaces and get hands-on with wide-column modeling.
- Stand up a Redshift cluster, including its system tables and
  optimization levers, with a real project behind it.
