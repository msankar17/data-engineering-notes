---
sidebar_position: 2
title: File Formats & Compression
---

# File Formats & Compression

## Three flavors of data

- **Unstructured** — text, images, video. Usually needs an AI service
  layered on top before it's queryable.
- **Semi-structured** — XML, JSON, delimited CSV.
- **Structured** — rows from a database, or binary formats designed for
  analytics (Parquet, ORC, Avro).

Data exchange formats evolved from XML toward JSON as the web's de facto
standard — JSON still supports hierarchical data, and reads more easily
than XML, but pays a real space cost: every record repeats its key names
alongside the value.

## Row vs. columnar vs. hybrid

**Row-oriented** files store each record's fields together, sequentially.
That's efficient to write, but expensive to read for analytics, since
answering "give me one column across a million rows" still means reading
every row in full.

**Columnar** files group all values for a given column together. This is
excellent for analytics and compresses well, but the layout cuts against
both extremes of writing: you generally need the whole dataset before you
can lay it out columnarly, and inserting a single new row into an existing
columnar file means rewriting it.

**Hybrid** formats — Parquet among them — get the best of both by grouping
a *batch* of rows into a columnar block, then storing many such blocks
sequentially.

## Parquet internals

Parquet originated at Twitter and Cloudera. Rows are grouped into **row
groups** (128MB by default), and the file layout nests four levels deep:

```
Parquet file
├── Row group 1 ... Row group N
│   └── Column chunk 1 ... Column chunk N
│       └── Page 1 ... Page N
│           └── Page metadata, repetition level, definition level, encoded values
└── Footer (per-row-group and per-column metadata)
```

Repetition and definition levels are what let Parquet represent nested
schemas in a flat, columnar layout (see Google's original Dremel paper for
the full mechanics).

**Encoding schemes** within a page:

- **Plain** — no encoding at all.
- **RLE + dictionary + bit-packing**, combined: the *dictionary* maps
  common values to small integers (a big win for low-cardinality columns);
  *run-length encoding* stores a value once alongside a repeat count
  (a big win for sorted data); *bit-packing* stores values in the minimum
  number of bits needed when the value range is small.

### Tuning knobs

| Setting | Effect |
|---|---|
| `parquet.dictionary.page.size` | Increase if a column has many unique values, to keep dictionary encoding viable |
| `parquet.block.size` | Decrease to control how large the dictionary itself gets |
| `parquet-tools` | CLI utility for inspecting a Parquet file's internal structure |
| `spark.sql.parquet.compression.codec` | Compresses entire pages (snappy, gzip, ...) — trades disk I/O for decompression compute |
| `spark.sql.parquet.filterPushDown` | Predicate pushdown — reads the footer to skip whole row groups (mostly on by default; needs reasonably sorted data to pay off) |
| `parquet.filter.dictionary.enabled` | Skips a row group outright if an equality filter's value isn't in that group's dictionary |

**Partitioning strategy** matters as much as the encoding: hash
partitioning, range partitioning (sort-and-store), round-robin, and custom
partitioners all suit different access patterns — and partitioning by the
wrong column can produce either far too many tiny partitions or far too
few huge ones. Bucketing produces a fixed number of files via a hash key,
which is powerful for join performance but genuinely complex to maintain.

**File size** is its own lever: too many small files create
metadata-listing overhead; very large files grow the footer and slow down
the read needed just to plan the query. Somewhere in the 64–128MB range is
the usual sweet spot. A transactional format like Delta adds yet another
layer of file-skipping on top of Parquet's own footer metadata.

## Compression codecs, compared

| Codec | Speed | Compression ratio | Splittable | Best for |
|---|---|---|---|---|
| Snappy | Fastest | Moderate | No | Hot, frequently accessed data — pair with a splittable container format (Parquet, ORC, Avro) |
| GZIP | Slow | ~2.5x better than Snappy | No | Cold, infrequently accessed data — same splittability caveat applies |
| LZO | Fast | Moderate | Yes | Splittable container needed but format itself (JSON, XML) isn't splittable |
| Bzip2 | Slowest | Best | Yes | Long-term archival only |

A few rules of thumb that cut across the table: compression always costs
more to *write* than storing uncompressed, but usually reads *faster*
overall because there's less I/O — the catch is making sure the decompression
compute cost doesn't eat that gain. GZIP compresses roughly 30% better than
Snappy but costs roughly 2x the CPU to read. Snappy tends to outperform LZO
in practice, but it's worth benchmarking your own data rather than trusting
that blindly. And critically: if your downstream engine needs to split a
compressed file across multiple tasks, GZIP is disqualified outright —
Bzip2, LZO, and Snappy are all splittable, GZIP is not.
