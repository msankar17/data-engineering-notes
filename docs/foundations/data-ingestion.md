---
sidebar_position: 2
title: Data Ingestion & Streaming
---

# Data Ingestion & Streaming

## Batch ingestion sources

**Relational databases.** The two broad options are CDC-based replication
tools and bulk/incremental extract tools:

- CDC replication: AWS DMS (built on Attunity Replicate's code), Azure DMS,
  Google DMS, Debezium (streams DB changes into Kafka, then aggregates to
  S3), Oracle GoldenGate, Qlik Replicate.
- Extract/load tools: AWS Glue (using partition columns and job bookmarks to
  track what's already been loaded), Fivetran, Airbyte, StreamSets, and the
  Singer ecosystem — Stitch (a Talend company, acquired by Qlik, originally
  built on Singer but no longer actively maintained as open source), Singer
  itself (sponsored by Stitch), and Meltano.
- For very large one-time transfers, AWS Snow devices, with Direct Connect
  for the network path.

**Files.** AWS Storage Gateway, Transfer Family (FTP/SFTP), the Snow family,
and Direct Connect.

**APIs.** AWS Glue, AWS AppFlow, or general-purpose ELT tools like Airbyte,
Meltano, and Fivetran.

## Stream processing fundamentals

Stream processing means running a data-processing engine designed around
the assumption that the input is an infinite, never-ending dataset. Any
stream technology has to make decisions on four axes:

- **Delivery guarantee** — at-least-once, at-most-once, or exactly-once.
- **Fault tolerance** — how the system recovers from a node or process
  failure without losing or duplicating data.
- **State management** — how aggregations that span multiple events are
  kept consistent.
- **Performance**, plus the advanced features that make correctness
  possible at scale: watermarking, event-time processing, and windowing.

There are two fundamentally different execution models:

- **Native (record-at-a-time) streaming** processes every record the
  instant it arrives, using long-running operators (Storm calls them
  *bolts*, others call them *tasks*). Flink, Storm, and Kafka Streams work
  this way — latency is low and state is easy to manage because the process
  never stops running.
- **Micro-batching** collects records over a short window and processes
  them as a small batch. Classic Spark Streaming worked this way: high
  throughput, but higher latency than native streaming.

### How fast does the data need to move?

| Speed | Pattern | Example |
|---|---|---|
| Real time | Sync (API) or async (streams) | A request/response API call |
| Near real time | Queue (one consumer, strict ordering) or Firehose-style fan-out (multiple consumers, ordering within a partition) | Kinesis, SQS |
| Batch | One-time custom code, or a periodic ETL tool | A nightly Glue job |

### Messaging patterns

- **Pub/Sub** — one producer, many consumers.
- **Point-to-point** — a message is routed from one producer to one
  consumer.

Modern streaming platforms support both at once because they're built on a
distributed log: messages are split into *topics*, topics are partitioned
and replicated across the cluster, and any number of consumers can read the
same partition independently. That log is what decouples producers from
consumers — neither has to be online at the same time as the other.

### The five pieces every streaming architecture needs

1. **Source** — devices, applications, mobile apps, clickstreams, IoT
   sensors: anything generating small records continuously.
2. **Ingestion** — the SDK, library, or agent that gets data from the source
   into the platform (think log-collection agents).
3. **Storage** — a distributed, replicated log that's durable, supports
   multiple concurrent readers, and can replay history (topics with
   replicas, or shards).
4. **Process** — the engine that transforms, enriches, and validates the
   stream. Flink in particular adds backpressure handling and event-time
   timestamps on top of the basics.
5. **Destination** — where the processed (or simply ingested) data lands for
   the long term: S3, a database, Elasticsearch, etc.

### Delivery semantics, precisely

- **At-least-once** — the producer gets confirmation as soon as the message
  is *received*. A failure can cause redelivery, so the consumer must
  tolerate duplicates.
- **At-most-once** — confirmation only after the message is fully
  *processed*. The consumer must be idempotent, because a failure before
  confirmation means the message is simply lost, never retried.
- **Exactly-once** — the message is processed exactly once end-to-end.
  Kafka-to-Kafka-Streams pipelines support this natively. For everything
  else, you simulate it with one of:
  - a sub-message ID the consumer uses to skip messages it has already
    processed,
  - state checkpointing (e.g., in DynamoDB) so a restart resumes from the
    last known-good position instead of replaying everything, or
  - naming output files deterministically by message ID (e.g.,
    `file_msg100_1000`) so a re-delivery simply overwrites the same file
    instead of duplicating it.

### Why Kafka, Kinesis, and Event Hubs feel different to operate

Kafka talks TCP, writes to disk, and leans on OS-level page caching and
sequential I/O to keep latency under roughly 70ms. Kinesis is built on
HTTP/HTTPS and HTTP/2 for its pub/sub model. Azure Event Hubs uses AMQP and
HTTPS for producers and HTTPS for consumers — and, notably, only supports
subscribe-mode consumption, which can overwhelm consumer applications that
can't scale elastically.

### Choosing a streaming technology

Work through these in order:

1. **Throughput.** If the volume is genuinely small, you may not need a
   streaming platform at all.
2. **Latency requirements.** This is what separates "streaming," "near
   real time," and "batch with a tighter SLA."
3. **API support.** Structured Streaming exposes Scala, Python, Java, and
   SQL; Flink exposes Scala, Java, and a high-level SQL; Kafka exposes
   Scala, Java, and KSQL.
4. **Ecosystem maturity.** Structured Streaming is strong on batch with
   streaming still maturing; Flink is strong on streaming with limited
   batch support; Kafka is stream-only.
5. **Ordering semantics.** You need both event-time and processing-time
   available if out-of-order messages are a real possibility.
6. **Reliability mechanics.** Checkpointing tracks processing state in a
   database or an in-memory hash map. Structured Streaming uses RocksDB or
   in-memory state; Flink supports RocksDB, in-memory, or filesystem state.

## Stream processing technologies, compared

**Flume** — purpose-built for big-data log ingestion: streaming web server
logs into HBase or HDFS in real time or batch. Supports contextual and
channel-based routing. An *event* is the basic unit (payload + header); an
*agent* is the JVM process that hosts a *source* (collects events — Thrift,
Avro, Twitter sources, etc.), a *channel* (buffers events until the sink
consumes them — file, memory, or JDBC-backed), and a *sink* (writes to HBase
or HDFS). Weak points: duplicate messages, weak ordering guarantees, and
limited scalability for advanced use cases.

**Apache NiFi** — a drag-and-drop web UI for building data flows.

**Storm** — the first genuinely open-source streaming engine. Reliable for
simple event-driven use cases, but offers no state management and none of
the advanced concepts (event-time processing, aggregation, windowing,
sessions, watermarks). Guarantees at-least-once delivery. Processes data
through *bolts* (long-running operators) and *spouts* (sources/sinks).

**Flink** — created at TU Berlin; Ververica (founded by Flink's creators) is
its commercial steward ("flink" means swift/agile in German). Flink is to
Storm what Spark was to Hadoop MapReduce: a true successor. It implements
the Lambda architecture and treats batch as simply a special, bounded case
of streaming. Every operator (map, filter, reduce) is a long-running
process, similar to Storm's bolts, but with the full set of advanced
features — event-time processing, aggregation, windowing, sessions,
watermarks — and exactly-once guarantees. It's also simpler to tune than
Spark Streaming, with fewer knobs to manage. Flink also supports a Kappa
architecture, where one processor handles both batch and stream data.

Flink itself has no storage layer, only processing — it reads from and
writes to HDFS, S3, local filesystems, HBase, MongoDB, RDBMS, Kafka, Flume,
or RabbitMQ. Deployment ranges from a single local JVM to a standalone,
YARN, or Mesos cluster, to any of the major clouds. Its API surface spans
four levels of abstraction: low-level stateful stream processing (via the
`ProcessFunction` on the DataStream API), the DataStream/DataSet APIs for
bounded and unbounded data, the Table API (a declarative DSL over a
relational view of the data), and a full SQL API. Flink ML and Gelly add
machine-learning and graph-processing capabilities respectively. Uber
open-sourced AthenaX, a stream-analytics framework built on top of Flink.

**Spark Streaming** — created at UC Berkeley; Databricks (founded by Spark's
creators) is its commercial steward. It was the first engine to support the
Lambda architecture (batch for correctness, streaming for speed), originally
through micro-batched, stateless RDD processing. Since the 2.0 release,
Structured Streaming has added custom memory management (Project Tungsten),
watermarks, event-time processing, and a continuous-processing mode with
sub-millisecond latency that rivals Flink. The full internals are covered in
[Apache Spark Deep Dive](../compute-processing/spark-deep-dive).

**Kafka Streams** — created at LinkedIn (by Jay Kreps and Neha Narkhade);
Confluent (founded by Kafka's creators) is its commercial steward. It's a
lightweight, open-source Java/Scala library — not a separate cluster — that
reads from a Kafka topic, processes within the same client process, and
writes back to Kafka. Think of it as a thread pool with built-in Kafka
support: well suited to microservices rather than full distributed
clusters. State is backed by RocksDB internally, and exactly-once semantics
are achievable.

Kafka's broader API surface includes the Producer/Consumer APIs for
pub/sub, the Connect API (Source/Sink connectors for low-code integration),
the Streams API described above, KSQL (a SQL layer for stream analytics),
and an Admin API for inspecting topics, brokers, and cluster metadata.

### Kafka concepts worth knowing cold

- **Topics** are partitioned (0 to *M* partitions) so that messages can be
  processed in parallel; messages *within* a partition stay strictly
  ordered.
- **Producers** can fire-and-forget or wait for acknowledgment: `ack0` (no
  acknowledgment), `ack1` (leader acknowledgment only), or `ackN` (leader +
  N replicas).
- **Consumer groups** let multiple consumers split a topic's partitions
  between them without double-processing any message.
- **Offsets** track each consumer's read position within a partition,
  persisted in the internal `__consumer_offsets` topic so a restarted
  consumer resumes correctly.
- **Replication** keeps a passive, in-sync copy of each partition on other
  brokers. The leader serves all reads and writes; if it fails, ZooKeeper
  promotes a replica to leader. With *N*-way replication, the cluster
  tolerates *N*-1 node failures — 3 is the common choice, so one broker can
  go down for maintenance without any loss of availability.
- **Events** are key/value/timestamp triples. If the number of partitions
  doesn't change, the same key always lands on the same partition;
  keyless messages are distributed round-robin.
- **Brokers** are stateless bootstrap servers — connecting to any one node
  gets you metadata about the whole cluster (node list, status, partitions,
  etc.).
- **ZooKeeper** (port 2181) manages cluster membership, node
  discovery/failure notification, and leader election. It runs its own
  separate leader/follower cluster.

**Samza** — built by the same team that built Kafka, originally as a
processing framework for Kafka before that team moved on to build Kafka
Streams at Confluent. It reads from Kafka and writes back to Kafka,
following Kafka's own log philosophy — a scaled-down sibling of Kafka
Streams, but designed to run as a full cluster on YARN rather than embedded
in a microservice. State is backed by RocksDB. Guarantees at-least-once
delivery and lacks Flink/Kafka Streams' advanced features (watermarks,
sessions, triggers).

**Apache Beam** — an open-source, unified API (Python, Java, Go) that
compiles down to Flink, Spark Streaming, Samza, Google Cloud Dataflow, or a
local runner. It grew out of Google's internal Dataflow paper, which Google
donated to open source along with the SDK and a local runner; the community
then added runners for other engines, turning Beam into a single API over
many different streaming backends.

Most of these frameworks also expose SQL-style aggregation operators, and
several support ML operations directly on the stream — Kinesis, for
example, has a built-in Random Cut Forest algorithm for anomaly detection.

### Proprietary streaming services

**Kinesis (Data Streams + Analytics).**

- The 1MB per-record limit can be worked around by splitting a message and
  regrouping it on the consumer side.
- There's no hard limit on shard count, only on per-shard throughput.
- Glue Schema Registry now provides schema enforcement for stream data.
- Exactly-once semantics still have to be enforced in application code
  (e.g., consumer-side dedup using a sub-message ID).
- Data retention can now be configured up to 365 days.
- For **reliability**: dedup logic, deterministic filenames, idempotency
  (often via DynamoDB), rate limiting, and retries.
- For **latency**: auto scaling groups, Lambda, and subscribe mode.
- For **cost**: the standard producer library, batching, and compression.

Google Cloud Dataflow and Azure Event Hub fill the equivalent role on their
respective clouds.

## Try it yourself: running Kafka locally

A minimal local Kafka setup using KRaft (no separate ZooKeeper process)
looks like this:

```bash
# From the Kafka installation directory
KAFKA_CLUSTER_ID="$(bin/kafka-storage.sh random-uuid)"
bin/kafka-storage.sh format -t $KAFKA_CLUSTER_ID -c config/kraft/server.properties
bin/kafka-server-start.sh config/kraft/server.properties

# In a second terminal, from the same directory:
bin/kafka-topics.sh --bootstrap-server=localhost:9092 --list
bin/kafka-topics.sh --create --topic quickstart-events \
  --bootstrap-server localhost:9092 --replication-factor 1 --partitions 2
bin/kafka-topics.sh --describe --topic quickstart-events --bootstrap-server localhost:9092

# Produce and consume interactively
bin/kafka-console-producer.sh --topic quickstart-events --bootstrap-server localhost:9092
bin/kafka-console-consumer.sh --topic quickstart-events --from-beginning --bootstrap-server localhost:9092
```

To try Kafka Connect's file source/sink connectors:

```bash
echo "plugin.path=libs/connect-file-3.8.0.jar" >> config/connect-standalone.properties
echo -e "line one\nline two\nline three" > test.txt
bin/connect-standalone.sh config/connect-standalone.properties \
  config/connect-file-source.properties config/connect-file-sink.properties
```

This streams each line of `test.txt` into the `connect-test` Kafka topic as
a JSON-wrapped payload (e.g., `{"schema":{"type":"string","optional":false},"payload":"Another line2"}`),
and the file sink connector extracts the payload back out to a file. If a
message doesn't match the expected JSON shape, the sink connector breaks
and stops processing further messages — recovering means deleting and
recreating the topic:

```bash
bin/kafka-topics.sh --delete --topic connect-test --bootstrap-server localhost:9092
```
