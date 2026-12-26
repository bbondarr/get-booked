# Development Plan — MVP

Decisions referenced as D1–D27 are in [DECISIONS.md](DECISIONS.md). Written 2026-12-21.

## Approach

Build **vertical slices**: each milestone ends with something you can run and see working, starting from the parts with the most risk.

1. **Start from a local PDF, not Gmail.** A CLI command ingests a PDF from `samples/`. That exercises the parser, the note LLM and the database long before Google OAuth is in the way.
2. **See results in Telegram early.** Once castings are stored, the next thing is getting the casting card to your phone.
3. **Add the queue once there's something to queue.** The pipeline first runs in-process, then moves onto RabbitMQ without changing the use cases (that's what D26 buys).
4. **Connect Gmail as soon as the pipeline works**, so you start using it on real castings (M4). Real PDFs find parser problems faster than anything else.
5. **Brand research comes after real use starts.** It's the most open-ended part and doesn't block anything else.

```text
M0 Scaffold ✅ → M1 PDF → casting 🟡 → M2 Telegram 🟡 → M3 Queues 🟡 → M4 Gmail 🟡 (real use starts) → M5 Brand research 🟡 → M6 Hardening → MVP done
```

## Working rules

- **One branch per milestone** (`m1-ingest`, …), merged into `main` when its "done when" is met.
- **Commit after each step** in the milestone; `npm run check` must pass before every commit.
- **Update DECISIONS.md** whenever a decision changes or a new one is made during building.
- **Architecture:** new code follows D26. Each use case gets its own folder with a contracts file; technology goes in Sources; wiring only in `IoC/`.
- **Samples:** every odd real PDF goes into `samples/` (git-ignored). Anonymised copies (`*.anon.pdf`) can be committed.
- **Tests (D32):** each milestone adds unit, integration and e2e tests for what it builds; `npm test` must pass before every commit. The manual "done when" check stays.

---

## M0 — Scaffold ✅

Done: project layout, tooling, Postgres/RabbitMQ in compose, Prisma schema + first migration, four process skeletons, one Docker image (D27).

**Left:** first commit.

---

## M1 — PDF → casting in the database

**Goal:** `npm run ingest -- samples/Att_GoSee.pdf --model <id>` stores a correct casting.

**Needs before starting:**
- Anthropic Console account, $5 credit, its own workspace with a spend limit, auto-reload off (D4) → `ANTHROPIC_API_KEY`.
- More samples: ✅ 5 PDFs as of 2026-12-21 (REQUEST, CASTING, day plan). Still missing: a single PDF with Time 2 filled.

**Steps:**
1. **Seed data:** a script that creates the agency (`fashionmodel.it`, template id) (D20). Models come from sign-up (D41).
2. **`BookingPdf` source** (D7, D20): `pdf-parse` + field rules for the agency template → `CastingDraft` (kind, date range, slots, place, client, contact, ask-for, note, booker, model name, build date). Template check: reject PDFs that don't match (D13).
3. **`Anthropic` note interpreter** (D7, D10, D25): Haiku 5.5 with structured output → brand name + confidence, job type, other info, English translation.
4. **Storage** (D23, D26): Prisma implementations for the use case's contracts. Upsert BA by `(agency, name)` and brand by normalized name; insert casting, slots and source email; mappers keep Prisma types inside Sources.
5. **`ProcessCastingEmail` use case:** parse → interpret note → upsert → store. Duplicate check on model + booker + client + date (D11); for now, a match is only logged.
6. **CLI entry** `src/bin/ingest.ts` (ts-entrypoints-009).

**Status (2026-12-21):** built (D28, D29: booking PDFs and day plans; D30: simplified fields, brand = client entity). Verified with `--skip-note` on `Att_GoSee.pdf`: correct rows, no duplicate on re-ingest. **Open:** add `ANTHROPIC_API_KEY` and check the brand resolver (Rosso Prezioso from the note, Liu Jo from CLIENT); go-see handling (TODO).

**Done when:** ingesting each sample PDF gives correct rows (checked in Prisma Studio), the brand for `Att_GoSee.pdf` resolves to Rosso Prezioso, and ingesting the same PDF twice doesn't create a second casting.

---

## M2 — Casting card in Telegram

**Goal:** an ingested casting shows up as a card in the model's Telegram chat.

**Needs before starting:** a bot from @BotFather → `TELEGRAM_BOT_TOKEN`; an admin chat → `ADMIN_TELEGRAM_CHAT_ID`.

**Steps:**
1. **`RegisterModel` use case + bot** (D40–D42): `grammy` long polling in the `bot` process; signing up creates the model and saves its chat id.
2. **`NotifyModel` use case + Telegram sender** (D17): casting card in the agreed format (D19 alternative slots, D25 English), with a map link. Save `telegramMessageId` on the casting.
3. **Admin alerts contract** (D24): `AdminAlertsInterface`, Telegram implementation; for now used for "PDF rejected" and "casting failed".

**Status (2026-12-22):** built (D39; sign-up by password, agency and Gmail address: D40, D41), on branch `m5-brand-research`, tested against a local stand-in for Telegram. **Open:** a live run with a real bot token and phone; the brand research reply is M5 step 5.

**Done when:** you sign up in the bot, ingest a sample, and the card arrives on your phone. A broken PDF sends an alert to the admin chat instead.

---

## M3 — RabbitMQ pipeline

**Goal:** ingestion goes through queues, the way the real poller will use it.

**Steps:**
1. **Message contracts** (D22, D26): zod schemas for `email.received`, `casting.created`, `casting.changed`, `brand.researched` in the infrastructure messaging folder.
2. **Publisher source** behind business-level contracts (e.g. `CastingEventsPublisherInterface`).
3. **Consumers + one dispatcher per queue** in `Entrypoints/Consumer` (ts-entrypoints-005..007): map message → use case argument.
4. **Retries and dead-letter queues** (D24): 3 attempts with increasing delays, then DLQ; anything dead-lettered goes to the admin chat.
5. **Worker wiring:** `worker` consumes `email.received` → ProcessCastingEmail, and `casting.created` → NotifyModel. The CLI now publishes instead of calling the use case.

**Status (2026-12-23):** built (D43), on branch `m3-queues` (started from `m2-tg-bot`). Every point of "done when" is covered by e2e tests with a real RabbitMQ and stand-ins for Claude and Telegram. `casting.changed` was dropped (D29) and `brand.researched` was added with M5 (D44). **Open:** a live run with the real bot and phone.

**Done when:** `ingest` publishes, the worker processes, the card arrives. Stopping the worker mid-run and starting it again loses nothing. A forced failure retries 3 times, lands in the DLQ, and you get an admin alert.

---

## M4 — Gmail (real use starts)

**Goal:** a real casting email arrives in your Telegram within a few minutes, with nothing run by hand.

**Needs before starting:** a Google Cloud project, Gmail API enabled, OAuth consent screen, OAuth client → `GOOGLE_CLIENT_*`. Check Google's current rules for unverified apps (D6). `TOKEN_ENCRYPTION_KEY`.

**Steps:**
1. **OAuth flow** in `api` (D6): connect URL → Google consent (`gmail.readonly`) → callback saves the refresh token, **encrypted** (risks). The bot sends the connect URL as the last step of sign-up; the account must match the Gmail address entered there (D41).
2. **Gmail source:** list messages with `from:@fashionmodel.it has:attachment filename:pdf` via `history.list`, download the PDF attachment.
3. **`SyncMailbox` use case** in `poller` (D6, D13): for each model with a connected mailbox, fetch new messages since `gmailHistoryId`, store the source email, publish `email.received`, advance the cursor.
4. **Token expiry or revocation** (D24): alert the admin and send the model a new connect link.

**Status (2026-12-24):** built (D48), on branch `m4-gmail`, tested against a local stand-in for Google. Google's rules are checked: the app must be *In production*, verification is not needed below 100 users. **Open:** the Google Cloud project and client ([SETUP.md](SETUP.md), "Gmail"), then a live run with a real mailbox.

**Done when:** you connect your Gmail once, a booker's casting email arrives, and the card reaches Telegram on its own. Closing the laptop and reopening it catches up on missed emails (D15). **From here, use it daily** and collect every odd PDF into `samples/`.

---

## M5 — Brand research

**Goal:** after the casting card, a reply arrives with the brand summary and 2–4 photos.

**Steps:**
1. **`BrandResearcherInterface` + Anthropic implementation** (D3): Haiku 5.5 with web search and web fetch (both verified to support Haiku 5.5) and a `max_uses` cap. Output validated with zod: pronunciation, founding year, audience, specialisation, website, Instagram handle.
2. **`instagram_profile` tool** (D14): follower count from search, marked approximate.
3. **`extract_images` tool + vision pick** (D18): candidates from Shopify `/products.json` / `og:image` / `<img>`, filter by size, Haiku picks 2 ecomm + 2 campaign shots with people in them.
4. **`ResearchBrand` use case** (D21): reuse research less than 90 days old; check cached image URLs before sending; skip when brand confidence is low (D7).
5. **Research reply** (D17): summary + `sendMediaGroup`, replying to the casting card; "couldn't research this brand" when it fails.
6. **Cost check:** log tokens and searches per run, compare with the D4 estimate (~$0.05 on Haiku).

**Status (2026-12-22):** started before M2–M4, on branch `m5-brand-research`; choices in D34 and D35. Built: steps 1, 3, 4 and the usage logging of step 6, runnable with `npm run research -- "<brand>"`. Step 2 is covered by the research call, no separate tool (D34). **2026-12-23, on branch `m3-queues`:** the worker starts the research from `casting.created`, and the reply (step 5) is built (D44). **Open:** a live run with real castings: answer and photo quality, whether Telegram can load the photos, real cost.

**Done when:** a new casting gets a useful research reply for 4 of 5 brands you know, a repeat brand replies within seconds from the cache, and the Console shows costs close to the estimate.

---

## M6 — Hardening, then MVP done

**Goal:** a week of daily use without needing to touch anything.

**Steps:**
1. **Change alerts** (D11): a re-sent PDF with different times or place, or a newer build date → "⚠️ changed" reply to the original card. Nothing is changed automatically.
2. **Unknown sender check** (D13): a PDF that matches the template but comes from outside the domain → ask the model in Telegram whether to accept it.
3. **Failure handling sweep** (D24): every failure path ends in a retry, a DLQ entry or an admin alert; nothing fails silently.
4. **Production compose run:** the full stack in containers (`--profile app`) for daily use.
5. **Fill in DECISIONS.md:** what changed while building, risks that came true, updated cost numbers.

**Done when:** a week of real castings with all cards correct (or caught by alerts), no manual fixes in the database, and monthly cost on track (~$1–4).

---

## After the MVP (TODOs from DECISIONS.md)

| Item | Why it waits |
|---|---|
| Kubernetes deployment (D15) | Practice goal; needs a stable app first. Docker Desktop's built-in k8s works locally |
| Google Calendar events | Deferred by you |
| Plain-email cancellations (classifier) | Accepted gap |
| LLM fallback for other PDF templates (D20) | Only one agency so far |
| Telegram slot picking, `/refresh <brand>` (D19, D21) | Nice to have |

## Accounts and keys by milestone

| Milestone | Needed |
|---|---|
| M1 | Anthropic API key, $5 credit, spend limit |
| M2 | Telegram bot token, admin chat id |
| M4 | Google Cloud project + OAuth client, token encryption key |
| M5 | Apify token (optional; exact followers and Instagram photos, D35) |
