# Casting Assistant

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
npm run check   # typecheck + lint (includes the CleanCode import ban)
npm run build
```
