# Get Booked

A small app I'm building for my modelling gf to help her prepare better for her castings.

Reads emails, researches the brand and sends the summary to a messenger of choice. More to come.

Architected and designed by human, built by AI, reviewed and tested by human too.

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
npm run dev             # the whole app: API, bot, poller and worker
```

Castings arrive from Gmail once it is connected (see below). To ingest a booking PDF by hand, use the model id. It is in the bot's log after sign-up (see below):

```bash
npm run dev    # keep it running; without it, emails wait in the queue
npm run ingest -- samples/<file>.pdf --model <model id>
```

`ingest` only puts the PDF in the queue and prints its message id. The worker stores the castings, sends the cards and logs what happened.

The worker asks Claude Haiku who the casting is for (brand from the note, else the CLIENT): set `ANTHROPIC_API_KEY` in `.env` (or sign in with `ant auth login`).

Sign up through Telegram (M2). Create a bot with [@BotFather](https://t.me/BotFather), set `TELEGRAM_BOT_TOKEN` and `BOT_PASSWORD` in `.env`, then:

```bash
npm run dev   # keep it running; one bot per token
```

A new user presses Start and then:

1. sends the password,
2. chooses their agency from the list (`npm run seed` creates it; agencies are defined in `seedAgencies.ts`),
3. sends their Gmail address,
4. opens the link to Google and allows reading emails (only with a Google client, see below).

The bot logs the model's id (`Model registered`), which `ingest` needs. Until Gmail is connected, any message to the bot brings a new link, and another Gmail address replaces the first one.

### Connect Gmail (M4)

Once per installation, in the [Google Cloud console](https://console.cloud.google.com/):

1. Create a project and enable the **Gmail API**.
2. Set up the OAuth consent screen: user type *External*, scope `gmail.readonly`.
3. Publish it (**In production**). In *Testing*, Google ends every connection after 7 days. No verification is needed below 100 users; they see a warning that the app is unverified and continue through *Advanced*.
4. Create an OAuth client of type *Web application* with the redirect URI `http://localhost:3000/oauth/google/callback`.
5. In `.env`, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` and `TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`), then restart the app.

Models that signed up earlier write anything to the bot to get their link. **With a `localhost` redirect URI the link has to be opened on the computer that runs the app** (e.g. in Telegram Desktop), not on a phone.

The poller checks every connected mailbox every `GMAIL_POLL_INTERVAL_SECONDS` for emails with a PDF from an agency's domain. Of other emails it reads only the sender. Only emails that arrive after connecting are processed; after a pause it catches up. When Google withdraws the access (also after a password change), the model gets a new link and the admin chat an alert.

Once a chat is connected, the worker sends each new casting as a card. To send the card of a casting that has none yet: `npm run notify -- <casting id>`.

For failure alerts, send the bot `/chatid` in the admin chat and set the answer as `ADMIN_TELEGRAM_CHAT_ID`.

The worker also researches the brand of each new casting and sends the result as a reply to the card. This costs API credit for each new brand.

Research one brand by hand:

```bash
npm run research -- "<brand name>"   # --fresh ignores stored research
```

It prints facts and up to 4 photos as JSON, stores them, and reuses them for 90 days. A new brand costs API credit; the usage is logged.

- Health: `http://localhost:3000/healthz`, readiness: `http://localhost:3000/readyz`
- RabbitMQ UI: `http://localhost:15672` (user/password from `.env`)

Everything in containers:

```bash
docker compose --profile app up --build --remove-orphans
```

## Parts of the app

`src/bin/main.ts` runs all parts in one process. Each has a variable that switches it off:

| Part | Variable | Role |
|---|---|---|
| API | `RUN_API` | HTTP: health, Google OAuth callback |
| Bot | `RUN_BOT` | Telegram long polling: sign-up |
| Poller | `RUN_POLLER` | Checks the connected mailboxes, publishes `email.received` |
| Worker | `RUN_WORKER` | Extraction, brand research, notifications |

All are on by default. To run without the bot, for example: `RUN_BOT=false npm run dev`.

The bot and the poller must run only once, so run one replica of the whole app. To scale the API or the worker, start more replicas with `RUN_BOT=false` and `RUN_POLLER=false`.

## Queues

| Queue | Message | Handled by |
|---|---|---|
| `process-casting-email` | `email.received` | `ProcessCastingEmail`, which publishes `casting.created` |
| `notify-model` | `casting.created` | `NotifyModel`, which publishes `card.sent` |
| `research-casting` | `casting.created` | `ResearchCasting`, which publishes `brand.researched` |
| `notify-research` | `card.sent`, `brand.researched` | `NotifyResearch`: replies once both have happened |

A failed message is tried again after 1, 5 and 30 minutes (`RETRY_DELAYS_SECONDS`), waiting in `<queue>.retry.<n>s`. After that, or at once when a retry cannot help (e.g. a PDF that is not a casting), it moves to `<queue>.dead` and the admin chat gets an alert. The reason is in the message's `x-error` header.

Nothing empties the dead queues. Once the cause is fixed, run `ingest` (also for research) or `notify` again and delete the dead message in the RabbitMQ UI.

## Layout

```text
src/
  CleanCode/            business operations; never imports Infrastructure (enforced by ESLint)
  Infrastructure/
    Entrypoints/        HTTP, queue consumers, Telegram bot updates
    Sources/            Prisma, RabbitMQ, Gmail, Anthropic, Telegram, logging
    IoC/                config, wiring, runtime adapters
  bin/                  main.ts (the app) and one file per command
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
npm run test:e2e          # the app and the commands as real processes; Claude, Google and Telegram stubbed
npm run test:coverage     # unit + integration
npm run test:live         # TEMPORARY: samples/*.pdf through the real Claude API (costs credit)
```

Integration and e2e tests need Docker running. They start their own Postgres and RabbitMQ and never use `.env`,
the dev database or the real Claude API. To filter: `npm run test:unit -- brandName`.
