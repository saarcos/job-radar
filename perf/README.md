# Performance and concurrency tests

[JMeter](https://jmeter.apache.org/) plans that run against the
[testbed](../testbed/compose.yml): the real API and Postgres, with a fake model and
made-up data. They cost nothing and never touch your own Job Radar.

Job Radar is a local app for one person, so these do not simulate crowds. They look
for what goes wrong when two requests meet, which one person can cause: reloading
the page while a resume is being written, or having two tabs open.

## Run them

From the root of the repo:

```bash
docker compose -f testbed/compose.yml up -d --build --wait
docker compose -f testbed/compose.yml run --rm jmeter races
docker compose -f testbed/compose.yml run --rm jmeter list "-Jusers=10" "-Jseconds=60"
docker compose -f testbed/compose.yml down
```

Each one says at the end how many requests failed, and fails if any did. The results
stay in `perf/reports/`, with charts in `perf/reports/<plan>/index.html`. On GitHub, the
workflow **perf** runs both when someone starts it, and keeps the reports.

What they found is in [results.md](results.md).

## Plans

- `races.jmx`: two users send the same request in the same instant. It has to be done
  once, and the other user told so with a 409. Five cases: adapting a resume,
  recording an application, creating a default search profile, storing the first
  resume and starting a sync.
- `list.jmx`: users who ask for the list of postings again and again, to see how long it
  takes and how many requests per second it can answer. Options: `users` (1), `seconds`
  (60), `postings` (1000) and `profile_id` (2, a search of ten words; 1 has none).
  Measure with nothing else running, one load at a time.

## Change them

Open the plan in JMeter's window, with the testbed running. It needs Java 17 or
later:

```bash
jmeter -t perf/plans/races.jmx
```

Right-click a group and press **Start** to run that case alone; **See each answer**
shows what came back. The window is for writing and debugging a plan. To measure,
run it with the command above.
