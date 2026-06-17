---
sidebar_position: 3
title: Visualization & BI Tools
---

# Visualization & BI Tools

## Open source

- **Apache Superset** — created at Airbnb by Maxime Beauchemin, Apache
  2.0 licensed. The richest chart and visualization library of the
  open-source options, and stronger user/permission management than
  Redash, though it can't join across multiple databases in one chart.
  Built with Python on the backend and React/TypeScript on the front end,
  with a standard pre-commit-hooks-plus-integration-tests workflow.
  [AWS publishes a quickstart](https://aws-quickstart.github.io/quickstart-apache-superset/)
  for deploying it there.
- **Redash** — connects to a broader range of sources (big data, APIs,
  NoSQL), acquired by Databricks in 2020, BSD-2 licensed. Supports
  dashboard sharing, cross-source joins, and alerting; built with Python,
  JavaScript, and TypeScript. Originally built at EverythingMe specifically
  to query and visualize Redshift data — hence the name, *Re:dash* =
  Redshift + Dashboard. Generally reported as more stable in practice than
  Superset.
- **Metabase** — fast and simple to stand up, with built-in scheduled
  delivery of query results to Slack or email via its query API. Built
  with JavaScript/TypeScript and Clojure — worth noting, since Clojure is
  a hosted JVM language (strongly typed, garbage collected, threaded) that
  fewer new developers are picking up, which is something to weigh before
  betting an internal tool on it long-term.
- **Chartbrew** — focused specifically on reporting from API sources, a
  newer entrant (a couple of years old as of this writing). Built with
  JavaScript.
- **Lightdash** — built directly on top of dbt, aimed at analysts as a
  no-code alternative/competitor to Looker. Built with TypeScript and
  Python, MIT licensed.
- **Grafana** — the strongest integrations of any tool here for time
  series, metrics, and APM. Some teams stretch it into general BI work, but
  it's worth evaluating feasibility carefully before going that direction
  rather than assuming it'll generalize.

## Commercial

Tableau, Qlik, and DOMO are the established players. ThoughtSpot occupies
the newer "augmented analytics" space — natural-language and AI-assisted
querying rather than hand-built dashboards.

## Cloud-provider-native

Power BI (Microsoft), Looker (Google), and QuickSight (AWS).

## Core concepts

- **Dashboards and reports** — the standard, curated view.
- **Ad hoc analytics** — exploratory querying outside a fixed dashboard.
- **Embedded analytics** — visualizations surfaced inside another
  application rather than a standalone BI tool.
- **Augmented analytics** — AI-assisted insight generation layered on top
  of the data, rather than requiring a human to build every view by hand.
