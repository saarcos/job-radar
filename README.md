# Job Radar

Local aggregator for remote job postings, with per-posting resume tailoring.
It runs entirely on your machine with Docker Compose: no deployment, no auth.

> Work in progress. The design and the block-by-block plan live in
> [IMPLEMENTATION.md](IMPLEMENTATION.md) (in Spanish).

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/ad-still.webp">
  <img src="docs/images/ad.webp" alt="A cheap late-night TV ad for Job Radar: the resume machine for people judged by machines." width="900">
</picture>

The postings are made up and the model is simulated: a real one takes some 20 seconds.

## Run it

With Docker and Compose v2:

```bash
cp .env.example .env
docker compose up -d
```

Open http://localhost:8000.

## Screenshots

| | |
|---|---|
| ![The list of postings, with one open](docs/images/postings.webp)<br>**Postings**: one list, and how much of each one is on your resume. | ![An adapted resume, with a warning about Kubernetes](docs/images/resume.webp)<br>**The adapted resume**: what the model made up is marked. |
| ![Seven applications in a folder](docs/images/applications.webp)<br>**Applications**: what you sent, and how long you have waited. | ![What the model has cost, by model](docs/images/investment.webp)<br>**Investment**: what the model has cost. |

## Read more

- [Use it](docs/usage.md): your resume, the postings, LinkedIn and the API.
- [Work on it](docs/development.md): run it without Docker, and the checks.
