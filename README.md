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
npm run seed            # create the agencies; safe to run again
npm run dev:api         # or dev:poller, dev:worker, dev:bot
```

Ingest a booking PDF (until the Gmail poller exists, M4). The model id is in the bot's log after sign-up (see below):

```bash
npm run dev:worker    # keep it running; without it, emails wait in the queue
npm run ingest -- samples/<file>.pdf --model <model id>
```

`ingest` only puts the PDF in the queue and prints its message id. The worker stores the castings, sends the cards and logs what happened.

The worker asks Claude Haiku who the casting is for (brand from the note, else the CLIENT): set `ANTHROPIC_API_KEY` in `.env` (or sign in with `ant auth login`).

Sign up through Telegram (M2). Create a bot with [@BotFather](https://t.me/BotFather), set `TELEGRAM_BOT_TOKEN` and `BOT_PASSWORD` in `.env`, then:

```bash
npm run dev:bot   # keep it running; one bot process per token
```

A new user presses Start and then:

1. sends the password,
2. chooses their agency from the list (`npm run seed` creates it; agencies are defined in `seedAgencies.ts`),
3. sends their Gmail address.

The bot then logs the model's id (`Model registered`), which `ingest` needs until Gmail is connected (M4). The address is only stored for now; reading the mailbox also needs the user's consent at Google, which comes with M4.

Once a chat is connected, the worker sends each new casting as a card. To send the card of a casting that has none yet: `npm run notify -- <casting id>`.

For failure alerts, send the bot `/chatid` in the admin chat and set the answer as `ADMIN_TELEGRAM_CHAT_ID`.

The worker also researches the brand of each new casting and sends the result as a reply to the card. This costs API credit for each new brand.

Research one brand by hand:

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
| `bot` | 1 | Telegram long polling: sign-up |

## Queues (D43)

| Queue | Message | Handled by |
|---|---|---|
| `process-casting-email` | `email.received` | `ProcessCastingEmail`, which publishes `casting.created` |
| `notify-model` | `casting.created` | `NotifyModel`, which publishes `card.sent` |
| `research-casting` | `casting.created` | `ResearchCasting`, which publishes `brand.researched` |
| `notify-research` | `card.sent`, `brand.researched` | `NotifyResearch`: replies once both have happened |

A failed message is tried again after 1, 5 and 30 minutes (`RETRY_DELAYS_SECONDS`), waiting in `<queue>.retry.<n>s`. After that, or at once when a retry cannot help (e.g. a PDF that is not a casting), it moves to `<queue>.dead` and the admin chat gets an alert. The reason is in the message's `x-error` header.

Nothing empties the dead queues. Once the cause is fixed, run `ingest` (also for research) or `notify` again and delete the dead message in the RabbitMQ UI.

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
npm run test:integration  # Postgres and RabbitMQ in throwaway containers, Claude mocked
npm run test:e2e          # commands, api, bot and worker as real processes; Claude and Telegram stubbed
npm run test:coverage     # unit + integration
npm run test:live         # TEMPORARY: samples/*.pdf through the real Claude API (costs credit)
```

Integration and e2e tests need Docker running. They start their own Postgres and RabbitMQ and never use `.env`,
the dev database or the real Claude API (D32). To filter: `npm run test:unit -- brandName`.
