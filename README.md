# Job Radar

Local aggregator for remote job postings, with per-posting resume tailoring.
It runs entirely on your machine with Docker Compose: no deployment, no auth.

> Work in progress. The design and the block-by-block plan live in
> [IMPLEMENTATION.md](IMPLEMENTATION.md) (in Spanish).

## Run it

With Docker and Compose v2:

```bash
cp .env.example .env
docker compose up -d
```

Open http://localhost:8000.

## Read more

- [Use it](docs/usage.md): your resume, the postings, LinkedIn and the API.
- [Work on it](docs/development.md): run it without Docker, and the checks.
