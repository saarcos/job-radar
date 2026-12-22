# Results

What the plans found on 2026-12-21, and what changed because of it.

## Conclusion

I measured how long users wait for the list of postings as the number of users and
postings grows. I started with a baseline of a single user, to have something to compare
with, and then ran load, stress and volume tests. Separate concurrency tests sent the
same request twice at once.

Throughput barely changed as more users came in: the app was already saturated with one
user who never stops asking, so more users only meant more latency. The bottleneck was
`fold()`, which removes accents and capitals from each description and checked every
letter to do it. Now it checks each different letter once: with one user, p95 latency
went down 38% and throughput went up 76%.

## Two requests at once (`races.jmx`)

What the second of two identical requests got:

| Request | Before | After |
|---|---|---|
| Adapt a resume | 200, and a second paid call to the model | 409, one call |
| Record an application | 500 | 409 |
| Create a default search profile | 500 | 409 |
| Store the first resume | 500 | 409 |
| Start a sync | 409 | 409 |

Before, 5 of 29 requests failed. After, none did, in three runs in a row.

## The list of postings (`list.jmx`)

`GET /api/jobs?size=2000`, with a search profile of ten words, each user asking again
as soon as they were answered, for 60 seconds. Times in seconds.

| Postings | Users | Median before | after | p95 before | after | Requests/s before | after |
|---|---|---|---|---|---|---|---|
| 1000 | 1 | 0.67 | 0.38 | 0.82 | 0.51 | 1.46 | 2.57 |
| 1000 | 5 | 3.33 | 2.00 | 4.23 | 2.32 | 1.47 | 2.48 |
| 1000 | 10 | 6.42 | 3.93 | 7.00 | 4.54 | 1.53 | 2.49 |
| 1000 | 20 | 12.60 | 8.32 | 16.17 | 11.53 | 1.53 | 2.29 |
| 5000 | 1 | 3.09 | 1.75 | 3.21 | 1.96 | 0.32 | 0.57 |
| 5000 | 5 | 15.16 | 9.19 | 18.09 | 11.54 | 0.32 | 0.54 |

No request failed. The change: `fold()`, which drops the accents of each description
before looking for words, went letter by letter; now it looks at each different letter
once. The list has the same postings in the same order.

## What this does not say

- The computer (i5-11400, Docker Desktop on Windows) also ran JMeter, so the times are
  only good to compare with each other.
- Each load was run once before and once after. With 5000 postings there are 20 to 36
  requests per run: their p95 is close to their worst one.
- The postings are made up, as long as the median of the real ones.
- 5000 postings with 10 and 20 users was not run: each request would take longer than
  a good part of the run.
