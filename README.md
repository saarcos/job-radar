# Job Radar

Job Radar gathers remote job postings in one list on your own machine, adapts your
resume to each one, and flags what the model made up.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/ad-still.webp">
  <img src="docs/images/ad.webp" alt="A cheap late-night TV ad for Job Radar: the resume machine for people judged by machines." width="900">
</picture>

*The postings are made up and the model is simulated: a real one takes some 20 seconds.*

## What it does

- **One list.** It reads Get on Board, [Himalayas](https://himalayas.app) and the job pages of
  some 130 companies, joins the postings that are in several, and filters them by words, level, region and language. A Chrome
  extension adds the LinkedIn posting you have open.
- **A summary before you read.** Press a button and a language model says what the work is,
  what it asks for and what could put you off: for free with one that runs on your own
  computer, or for about US$0.01.
- **Your resume, once.** Import a PDF, tell it in your own words or fill it in by hand.
  Every other resume is written from that one.
- **A resume for each posting.** A language model chooses, rewrites and translates what you
  have done: for about US$0.07 with Claude Opus 5.5, or for free with one that runs on
  your own computer. You edit it next to your original and download the PDF.
- **A check on the model.** The numbers and named technologies that your own resume does
  not back are marked, before you send it.
- **What happened next.** Which resume you sent, how long you have waited, and what the
  model has cost.

## Run it

You need Docker with Compose v2.

```bash
git clone https://github.com/saarcos/job-radar.git
cd job-radar
cp .env.example .env
docker compose up -d
```

The first time it builds the image, which takes a few minutes. Then open
http://localhost:8000.

It works without the key of a model, except for what a model writes: adapting a resume,
summarizing a posting, importing a PDF and turning your own words into a resume. For those,
put an Anthropic or OpenAI key in `.env`, or use
[a model on your own computer](docs/usage.md#a-model-on-your-own-computer), which needs none.
[What is sent to them](docs/usage.md#the-key-of-a-model) is in the manual.

## Screenshots

| Postings | The adapted resume |
|---|---|
| ![The list of postings, with one open](docs/images/postings.webp) | ![An adapted resume, with a warning about Kubernetes](docs/images/resume.webp) |

| Applications | Investment |
|---|---|
| ![Seven applications in a folder](docs/images/applications.webp) | ![What the model has cost, by model](docs/images/investment.webp) |

## Design decisions

Each one has a price:

- **It runs on your machine, for one person.** No accounts, no server and nothing to host.
  The price: no phone, and no syncing between computers.
- **Facts first, resumes after.** What you have done is stored once, as data, and each
  resume is a selection of it with its own words. The price: you review it all in six steps
  before the first one.
- **The validator is code, not another model.** It compares numbers, named technologies and
  seniority with your facts, so the same resume always gets the same answer, for free. The
  price: it does not understand the text. "Helped to build" turned into "led" gets through.
- **It warns, and never blocks.** You sign the resume, so you decide. The price: you can
  send one with a mistake it had marked.
- **Sources are read by API or RSS, never scraped, and applying has to be free.** The price:
  fewer sources. We Work Remotely is turned off since it charges to apply, and LinkedIn is
  only the posting you have open, sent by hand.
- **A failed sync closes nothing.** A posting closes when a check that worked no longer
  finds it, and none does if over half of a source disappears at once. The price: a closed
  one can stay in the list a little longer.
- **The resume has one column and one template.** Several applicant tracking systems
  read two columns badly. The price: it will not win a design award.

## How it is built

Python 3.12, FastAPI, SQLAlchemy and Postgres; React and TypeScript; WeasyPrint for the
PDFs.

```mermaid
flowchart TB
    web["Web app<br>React"] --> api
    ext["Chrome extension<br>LinkedIn, one by one"] --> api

    subgraph machine["Docker, on your machine"]
        api["API<br>FastAPI"] --> app["Use cases<br>sync, adapt, apply"]
        app --> db[("Postgres")]
        app --> domain["Domain<br>merge, filter, validate"]
        app --> pdf(["Port: PDF"])
        app --> model(["Port: language model"])
        app --> sources(["Port: job source"])
        pdf --> weasy["WeasyPrint"]
        model --> llm["Adapters<br>Anthropic, OpenAI, Ollama"]
        sources --> boards["Adapters<br>Get on Board, Himalayas,<br>Greenhouse, Ashby"]
    end

    llm --> provider["The provider you choose<br>with your key"]
    llm --> ollama["Ollama<br>on your machine, outside Docker"]
    boards --> feeds["Their public APIs"]
```

The domain is plain Python: it knows nothing about the web, the database or the model. What
may change is behind a port, so another job board or model provider is one more adapter.
Postgres is not: the use cases talk to it directly, because nothing is going to replace it.

Every pull request runs the tests of each part, with pytest and Vitest, and those of the
whole app in a real browser, with [Playwright](e2e/README.md). [JMeter](perf/README.md)
looks for what goes wrong when two requests meet. None of them calls a real model.

## Read more

- [Use it](docs/usage.md): every screen, the LinkedIn extension and the API.
- [Work on it](docs/development.md): run it without Docker, and the checks.
- [The design, block by block](IMPLEMENTATION.md), in Spanish.

## License

[MIT](LICENSE). The fonts of the resume keep their own.
