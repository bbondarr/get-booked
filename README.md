# Get Booked

Reads casting emails from a model's Gmail, stores each casting in Postgres, researches the brand with Claude and sends the model a Telegram message with a casting card, a brand summary and reference photos.

Design, decisions and open questions: [docs/DECISIONS.md](docs/DECISIONS.md). Milestones: [docs/PLAN.md](docs/PLAN.md).
Architecture: RDA, light version (D26), with the rules from the team's architecture docs.

## Run locally

Requires Node 24+ and Docker.

```bash
cp .env.example .env
npm install
npm run infra:up        # Postgres + RabbitMQ
npm run db:deploy       # apply migrations
npm run db:generate     # generate the Prisma client
npm run dev:api         # or dev:poller, dev:worker, dev:bot
```

Ingest a booking PDF (M1, until the Gmail poller exists):

```bash
npm run seed -- --model-name "<model name>"          # prints the model id
npm run ingest -- samples/<file>.pdf --model <model id>
```

`ingest` asks Claude Haiku who the casting is for (brand from the note, else the CLIENT): set `ANTHROPIC_API_KEY` in `.env` (or sign in with `ant auth login`), or pass `--skip-llm` to use the CLIENT as written.

Research a brand (M5, until the worker does it for each new casting):

```bash
npm run research -- "<brand name>"   # --fresh ignores stored research
```

It prints facts and up to 4 photos as JSON, stores them, and reuses them for 90 days. A new brand costs API credit; the usage is logged.

Or send a PDF to the API and get its castings and brand research back (development only, from this machine only; takes about 40 s for a new brand):

```bash
npm run dev:api
curl -H "Content-Type: application/pdf" --data-binary @samples/<file>.pdf localhost:3000/test/research
```

It stores the research, but no casting. Add `?fresh=true` to ignore stored research. A day plan researches every brand in it.

- Health: `http://localhost:3000/healthz`, readiness: `http://localhost:3000/readyz`
- RabbitMQ UI: `http://localhost:15672` (user/password from `.env`)

Everything in containers, one image for all processes:

```bash
docker compose --profile app up --build
```

## Processes (D16)

| Process | Replicas | Role |
|---|---|---|
| `api` | N | HTTP: health, Google OAuth callback |
| `poller` | 1 | Polls Gmail, publishes `email.received` |
| `worker` | N | Extraction, brand research, notifications |
| `bot` | 1 | Telegram long polling (`/start <code>`) |

## Layout (D26)

```text
src/
  CleanCode/            business operations; never imports Infrastructure (enforced by ESLint)
  Infrastructure/
    Entrypoints/        HTTP, queue consumers, Telegram bot updates
    Sources/            Prisma, RabbitMQ, Gmail, Anthropic, Telegram, logging
    IoC/                config, wiring, runtime adapters
  bin/                  one entry file per process
prisma/                 schema and migrations
```

## Checks

```bash
npm run check   # typecheck + lint (includes the CleanCode import ban and Prettier)
npm run format  # apply Prettier to .ts/.js
npm run build
```

## Tests

```bash
npm test                  # everything
npm run test:unit         # no Docker needed
npm run test:integration  # Postgres in a throwaway container, Claude mocked
npm run test:e2e          # seed / ingest / api as real processes, Claude stubbed
npm run test:coverage     # unit + integration
npm run test:live         # TEMPORARY: samples/*.pdf through the real Claude API (costs credit)
```

Integration and e2e tests need Docker running. They start their own Postgres and never use `.env`,
the dev database or the real Claude API (D32). To filter: `npm run test:unit -- brandName`.
