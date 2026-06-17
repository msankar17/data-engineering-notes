---
sidebar_position: 2
title: Machine Learning Toolkit
---

# Machine Learning Toolkit

A short reference for the Python libraries that underpin most ML work on
AWS, before reaching for a managed service like SageMaker.

## Core Python libraries

- **Pandas** — short for "panel data," built originally for econometrics
  work with multidimensional data. It exposes three core structures:
  `Series` (1-D), `DataFrame` (2-D), and a container that can hold multiple
  DataFrames (conceptually 3-D).
- **NumPy** — "Numerical Python," the foundational library for working with
  multi-dimensional arrays efficiently. Pandas itself is built on top of
  NumPy arrays.
- **Scikit-learn** — the standard general-purpose machine learning library
  in the Python ecosystem, covering classification, regression,
  clustering, and the standard model-evaluation tooling.

## Where this fits on AWS

For ML workloads that outgrow a single machine, the natural next step is
SageMaker for managed training/serving, or Spark's MLlib when the
training data itself is too large to fit comfortably in Pandas — see
[Apache Spark Deep Dive](../compute-processing/spark-deep-dive) for how
Spark's Pandas API and Pandas UDFs bridge the two worlds.
