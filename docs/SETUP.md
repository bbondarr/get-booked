# Setup

How to start Get Booked, connect Telegram and Gmail, and run its commands.

## Start the app

Requires Node 24+ and Docker.

```bash
cp .env.example .env    # then fill it in, see Claude, Telegram and Gmail below
npm install
npm run infra:up        # Postgres + RabbitMQ
npm run db:deploy       # apply migrations
npm run db:generate     # generate the Prisma client
npm run seed            # create the agencies; safe to run again
npm run dev             # the whole app: API, bot, poller and worker
```

Or everything in containers, migrations and agencies included:

```bash
docker compose --profile app up --build --remove-orphans
```

Run only one of the two at a time: they share port 3000 and the bot token.

- Health: `http://localhost:3000/healthz`, readiness: `http://localhost:3000/readyz`
- RabbitMQ UI: `http://localhost:15672` (user/password from `.env`)

The app stops at startup and names what is missing when a required setting is empty. Only `APIFY_TOKEN` and `ADMIN_TELEGRAM_CHAT_ID` are optional.

## Claude

Set `ANTHROPIC_API_KEY` in `.env`. The worker asks Claude who a casting is for and researches each new brand, which costs API credit.

## Telegram

1. Create a bot with [@BotFather](https://t.me/BotFather).
2. Set `TELEGRAM_BOT_TOKEN` and `BOT_PASSWORD` in `.env`.
3. For failure alerts, send the bot `/chatid` in the admin chat and set the answer as `ADMIN_TELEGRAM_CHAT_ID`.

## Gmail

Once per installation, in the [Google Cloud console](https://console.cloud.google.com/):

1. Create a project and enable the **Gmail API**.
2. Set up the OAuth consent screen with the user type *External*.
3. Under **Data Access**, add the scope `https://www.googleapis.com/auth/gmail.readonly`.
4. Under **Branding**, fill in the home page and the link to [PRIVACY.md](../PRIVACY.md). Leave the logo empty.
5. Under **Audience**, publish the app (**In production**). In *Testing*, Google ends every connection after 7 days. "Requires verification" can be ignored below 100 users: they see a warning and continue through *Advanced*.
6. Under **Clients**, create a *Web application* with the redirect URI `http://localhost:3000/oauth/google/callback`.

Then in `.env`:

1. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REDIRECT_URI`.
2. Set `TOKEN_ENCRYPTION_KEY` to the **output** of this command, not to the command itself:

   ```bash
   openssl rand -base64 32
   ```

   Keep the key: with another one, every model has to connect Gmail again.
3. Restart the app.

## Sign up

A new user presses Start in the bot and then:

1. sends the password,
2. chooses their agency from the list (defined in `seedAgencies.ts`),
3. sends their Gmail address,
4. opens the link to Google and allows reading emails.

**With a `localhost` redirect URI, open the link on the computer that runs the app** (e.g. in Telegram Desktop), not on a phone.

Until Gmail is connected, any message to the bot brings a new link, and another Gmail address replaces the first one.

The poller then checks the mailbox every `GMAIL_POLL_INTERVAL_SECONDS`. Only emails that arrive after connecting are processed; after a pause it catches up. When Google withdraws the access (also after a password change), the model gets a new link and the admin chat an alert.

## Commands

The model id is in the bot's log after sign-up (`Model registered`).

```bash
npm run ingest -- samples/<file>.pdf --model <model id>   # process a PDF by hand; the worker must run
npm run notify -- <casting id>                            # send the card of a casting that has none yet
npm run research -- "<brand name>"                        # research one brand; --fresh ignores stored research
```
