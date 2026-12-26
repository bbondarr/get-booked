# Get Booked — Requirements & Decision Log

Living record of the design interview (`/grill-me`). Started 2026-12-21.
Each decision lists what was chosen, the alternatives considered, and why.

**Status (2026-12-21):** design interview complete — decisions D1–D25 made; calendar, tests, plain-email cancellations deferred (section 7). Nothing implemented yet.

---

## 1. Summary

Read casting emails from a model's Gmail (sent by their booking agent), store each casting in Postgres,
then run a background research agent on the brand and send the model a Telegram message with
a brand summary and a few reference photos.

**MVP ends at:** casting stored → brand researched → Telegram message delivered.

## 2. Requirements

### Functional
- **R1 — Ingestion:** read casting emails from the model's Gmail, limited to known booking agents (BAs).
- **R2 — One PDF = one casting.** Every casting email has a generated PDF attachment (e.g. `Att_GoSee.pdf`); the PDF is the main data source.
- **R3 — Casting record:** date range, one or two time slots, address, client, contact / ask-for, BA (if named), brand (brand or casting agency), model, note as plain text. (Kind, job type and parsed notes dropped in D30.)
- ~~**R4 — Casting kind**~~ — dropped by the user 2026-12-21 (D30): no kind is stored. Go-see handling stays a TODO.
- **R5 — BA and brand** live in their own tables, **upserted** on each new casting.
- **R6 — Model** is a separate entity; every casting belongs to a model.
- **R7 — Research agent** runs in the background after a casting is stored, and collects:
  - brand name pronunciation
  - founding year
  - who the brand caters to
  - Instagram follower count
  - what the brand specialises in
  - ideally 2–4 sample photos (ecomm + campaign) from the brand's site
- **R8 — Delivery:** send the summary and photos to the model's Telegram chat.
- **R9 — Times are always local** (the model's time zone).

### Non-functional
- **N1 — Single user first, no single-user bottleneck:** start with one model, but nothing in code or schema may block adding a second model (no global per-user config in env vars; everything keyed by `model_id`).
- **N2 — Local-first:** runs locally for the MVP; no public endpoint required.
- **N3 — Low cost:** target a few USD/month at hobby volume.

## 3. Stack

| Layer | Choice |
|---|---|
| Runtime / API | Node.js + Express, TypeScript (D22) |
| Database | PostgreSQL + Prisma (D23) |
| Event delivery | RabbitMQ (local), via `arnavmq` |
| Research agent | Anthropic TypeScript SDK (Messages API) with built-in web search + web fetch, plus custom tools |
| Model (LLM) | Claude Haiku 5.5 to start; switch research to Sonnet 5.5 only if quality is too low |
| Telegram | Bot API (`grammy` or plain HTTP) |
| Gmail | Gmail API, OAuth |
| PDF parsing | `pdf-parse` (text layer) + field rules |

---

## 4. Decisions

### D1 — Event delivery: RabbitMQ via `arnavmq`
- **Chosen:** local RabbitMQ with `arnavmq`.
- **Alternatives:** `pg-boss` (Postgres-backed queue; my original suggestion, rejected by user), Node `EventEmitter` (loses jobs on restart), BullMQ + Redis.
- **Notes:** use a dead-letter queue for repeatedly failing jobs. Check `arnavmq` maintenance status before coding (not verified yet — `npm` wasn't available in the session).

### D2 — No orchestration framework (no LangGraph)
- **Chosen:** plain code. The pipeline is linear with a single agent step; RabbitMQ (retries, DLQ) and Postgres status columns cover state and branching.
- **Revisit when:** human-in-the-loop approvals (e.g. drafting replies to the BA for the model to approve), multiple cooperating agents, or long-running multi-turn flows.

### D3 — Research agent: Anthropic TS SDK + built-in web tools + custom tools (option 1)
- **Chosen:** Messages API with server tools `web_search` and `web_fetch`, plus client tools we write:
  - `extract_images(url)` — cheerio: `og:image`, `<img>`, Shopify `/products.json` when present
  - `instagram_profile(handle)` — stub for MVP
- Output: structured JSON validated with zod. The worker sends images with Telegram `sendMediaGroup` using URLs.
- **Alternatives considered:**

  | Option | Why not (for now) |
  |---|---|
  | Claude Agent SDK | heavier (subprocess, larger context), ~2–4× the tokens; upgrade path if sites need a real browser |
  | Claude Managed Agents | hosted/session-based, against local-first |
  | Vercel AI SDK / Mastra + Tavily | cheapest search (1k free/month), but more wiring for the same result |
  | OpenAI Agents SDK | similar shape and search price; different provider |

### D4 — Cost and billing
- **Estimate per brand research:** ~60k input / 3k output tokens + ~4 searches →
  Haiku 5.5 ≈ $0.05, Sonnet 5.5 ≈ $0.19, Opus 5.5 ≈ $0.34.
  Web search $10 / 1k; web fetch has no extra fee.
- **Monthly (≈30 castings, ≈20 unique brands, cached):** Haiku ≈ $1, Sonnet ≈ $4.
- **Billing:** user is on Claude **Pro**, which has no API credits (only Max/Ultra/Team do). Use a pay-as-you-go Console account: $5 minimum top-up, **auto-reload off**, project in its own workspace with a spend limit.
- **Cache research per brand** (`brands.researched_at`, reuse for N days) — the biggest cost saver.

### D5 — Users: one model to start, built for several
- Every casting, Gmail token, Telegram chat and setting is keyed by `model_id`.

### D6 — Gmail ingestion: Gmail API + polling (option A)
- **Chosen:** OAuth per model (`gmail.readonly`), refresh token stored on the model; poll every 2–5 min using `history.list` and a sender/label query. A few minutes' delay is acceptable.
- **Alternatives:** Gmail push via Pub/Sub (needs a public endpoint; possible later upgrade), IMAP with an app password (stores a password-like secret, poor for several users), forwarding to an inbound-mail service (public endpoint + third party).
- **Risk:** OAuth apps in *Testing* status get refresh tokens that expire after 7 days. Plan: switch the app to *In production* (unverified, small user count) — check Google's current rules first.

### D7 — Casting extraction: deterministic PDF parser + LLM for the note
> **Updated by D30:** the note is stored as plain text only; the LLM only resolves the brand.
- The PDF is generated by the agency's booking software with a fixed template and a text layer.
- **Deterministic parser** (`pdf-parse` + field rules, tested against saved samples) for: date range, Time 1 / Time 2 slots, place, client, contact, ask-for, model name, booker (BA), build date, status flags, casting kind.
- **Haiku 5.5 with structured output** for `Note for Model` (typed by a person, mixed content):
  `{ brand_name, brand_confidence, job_type?, other_info… }`, with client and email body passed in as context.
- **Low brand confidence:** skip research and ask the model in Telegram (e.g. "Couldn't identify the brand. Client: MDP SRL.").
- Store the **raw email** (Gmail message ID + body) **and the PDF** for debugging and re-running extraction.
- **Earlier assumption replaced:** "emails are free text, parse everything with the LLM" → only the note needs the LLM.

### D8 — Casting kind recorded
> **Superseded by D30:** `kind` dropped.
- `casting_kind` enum: only `request` for now. REQUEST and CASTING titles carry the same data and have **no business difference** (user, 2026-12-21), so both are stored as `request`; the title word is only used to recognise the PDF. `go_see` comes back when the go-see TODO is done. History: started as `request | go_see`, briefly `request | casting` (my misreading); migrations `20261221220000_*` and `20261221224500_single_casting_kind`.

### D9 — Time zone
- `models.timezone` (e.g. `Europe/Rome`); PDF times are read in that zone and stored as `timestamptz`.

### D10 — Brand comes from the note, not `CLIENT`
> **Updated by D30:** the note wins when it names a brand; otherwise the CLIENT is the brand. Brand and casting agency are one entity.
- `CLIENT` is the legal company (e.g. `MDP SRL`); the researchable brand is in the free-text note (e.g. `request rossoprezioso` → Rosso Prezioso). The brand row is upserted from the resolved name.

### D11 — Updates, cancellations, duplicates: match and notify, never auto-apply
> **Superseded in part by D29 (2026-12-21):** changes never arrive by email or PDF, so a match is only a duplicate; no change detection; the key no longer includes the booker. **D33:** duplicates are no longer linked either.
- **Chosen:** each new PDF is matched to an existing casting on **model + booker + client + date**.
  - Same data → treated as a duplicate; the source email is linked to the existing casting and nothing else changes.
  - Different times or place, or a newer PDF build date → **notify the model in Telegram** with the difference (e.g. "Rosso Prezioso moved 14:00 → 15:00"). The stored casting and the calendar are **not** changed automatically.
- Extraction returns an `action` (`create|update|cancel`) from day one; only `create` is applied for now, so automatic updates can be turned on later without a migration.
- `castings.status` (`active|cancelled`) exists in the schema.
- **Alternatives:** ignore entirely (duplicates and outdated entries), upsert only (time changes become new castings), LLM-driven auto-apply (risky: wrong guesses silently change the calendar).

### D12 — Telegram linking: deep link with a one-time code
> **Replaced by D40–D42:** a chat is connected by signing up in the bot; there are no links.
- **Chosen:** the app generates `t.me/<bot>?start=<code>` (single use, expires); the bot handles `/start <code>` and saves `chat_id` on the model the code belongs to.
- Bot uses **long polling** (`getUpdates`) locally — no public webhook.
- Possible later: one setup link that connects both Gmail and Telegram.
- **Alternatives:** paste chat ID manually (doesn't work for a second user), link whoever messages first (insecure).

### D13 — What counts as a casting email: PDF template + known BAs (layered)
- **Chosen:** Gmail query `from:@fashionmodel.it has:attachment filename:pdf` (all bookers send from the agency domain `fashionmodel.it`), then a **deterministic template check** on the PDF (title line `REQUEST`/`CASTING`, `BUILD INFORMATION` footer).
  - Passes → casting. The BA is taken from the PDF `Booker` field and upserted; the sender address is saved on that BA.
  - Fails → logged and skipped (no LLM call).
  - PDF matches the template but the sender is unknown or outside the domain → ask the model in Telegram whether to accept it.
- **Alternatives:** sender allowlist only (misses new bookers), template only without a domain filter (downloads every PDF).

### D14 — Instagram followers: approximate from search (MVP)
> **Updated by D35:** Apify is used when `APIFY_TOKEN` is set; search is the fallback.

- **Chosen:** the agent reads the follower count from search results. The `instagram_profile(handle)` tool returns `{ followers, source: "search" | "apify", as_of }`; the Telegram message shows "≈12K (approx.)" when the source is search.
- The tool's interface is fixed so the implementation can be swapped without touching the agent.
- **Alternatives:** Apify scraper (→ TODO), leave out, scrape with a logged-in session (against Instagram's terms; ban risk — rejected).

### D15 — Runtime: laptop for the MVP, Kubernetes later
- **Chosen:** run locally on the laptop for the MVP. Proper deployment comes later, on **Kubernetes** (the user wants to practise k8s with this project).
- **Known limitation:** nothing runs while the laptop sleeps; Gmail `history.list` catches up on wake, so castings arrive late but aren't lost.
- **Design for k8s from day one:** config only via env vars, stateless processes, health endpoints, graceful shutdown (finish or requeue the current RabbitMQ message on SIGTERM).
- **Singletons:** the Gmail poller and the Telegram long-polling bot must run as **one replica** each (two `getUpdates` consumers conflict; two pollers double-process). Workers can scale.
- **Security (when deployed):** encrypt Google refresh tokens in the DB with a key from env/secret; encrypted Postgres backups.
- **Alternatives:** small VPS with docker compose (~€4–6/month), always-on home machine, managed platforms (Railway/Render + CloudAMQP).

### D16 — Process layout: one image, several entrypoints
> **Updated by D47:** one entrypoint and one process; environment variables choose what it runs.

- **Chosen:** one codebase and one Docker image, started with different commands. Each becomes its own compose service now and its own k8s Deployment later.

  | Process | Replicas | Consumes | Publishes |
  |---|---|---|---|
  | `api` (Express: OAuth callbacks, health, admin) | N | — | — |
  | `poller` (Gmail) | **1** | — (timer) | `email.received` |
  | `worker:extract` | N | `email.received` | `casting.created`, `casting.changed` |
  | `worker:research` | N | `casting.created` | `brand.researched` |
  | `worker:notify` | N | `casting.*`, `brand.researched` | — (Telegram sendMessage) |
  | `bot` (Telegram long polling: sign-up, replies) | **1** | — | — |

- One queue per step, so failures and retries are isolated; each queue gets a dead-letter queue.
- **Alternatives:** single process (no separate scaling; whole app forced to 1 replica), separate services/repos (too much overhead).

### D17 — Telegram delivery: two linked messages
- **Chosen:**
  1. **Casting card** sent as soon as extraction finishes (brand, date, slots, address + map link, contact, client, note, booker or "no booker").
  2. **Brand research** (summary + photo album) sent later **as a reply** to the casting card.
- Store `castings.telegram_message_id`; research replies and D11 change alerts reply to it.
- Research failed or brand confidence low → the reply says so. Brand already researched within the cache window → reply arrives within seconds.
- Draft card:
  ```
  📍 REQUEST · Rosso Prezioso
  🗓 Sun 21 Dec · 14:00–14:30
  📌 Piazza Carlo Mirabello 1, Milano (map link)
  👤 Ask for Giulia · Client: MDP SRL
  📝 request rossoprezioso
  via tina
  ```
- **Alternatives:** one combined message after research (delays the important information; needs a timeout), edit the card later (edits don't notify; an album can't be added by editing).

### D18 — Reference photos: candidates by page type + a vision check
> **Updated by D35:** the brand's own Instagram posts fill the gaps.

- **Candidates:**
  - Ecomm: product pages — Shopify `/products.json` when available, otherwise `og:image` / `<img>` on 1–2 product pages.
  - Campaign: campaign / lookbook / editorial / collections / journal pages and the homepage hero (found via the site menu or search).
  - Filter out small images (< ~800 px wide), logos and SVGs.
- **Vision check:** Haiku looks at ~6–10 small versions of the candidates and picks **2 ecomm + 2 campaign with a person in them**, labelling each.
- **Fallback:** fewer than 2 good images → send what's available and say e.g. "no campaign imagery found". **Never** fill in with general image-search results (could be the wrong brand; copyright).
- Selected images are cached with the brand research.
- **Alternatives:** label by page type only (sends product-only shots, common for jewellery brands).

### D19 — Time slots: alternatives, stored in a `casting_slots` table
- **Meaning:** Time 1 and Time 2 are **alternative, equally valid** windows; the model goes to one of them.
- **Chosen:** separate table `casting_slots (casting_id, slot_no, starts_at timestamptz, ends_at timestamptz)`. User was fine with either an array or a table; the table was picked because "upcoming castings" queries, the D11 duplicate matching and future calendar sync all filter on slot times, which is simpler and indexable in a table.
- Casting card shows `🗓 14:00–14:30 or 16:00–16:30`; calendar (when added) gets one event per casting with the alternative in the description.
- Possible later: let the model pick a slot from Telegram (`castings.chosen_slot_no`, nullable).
- **Alternatives:** `tstzrange[]` / jsonb array on `castings` (fewer joins, harder to query and index).

### D20 — One agency, parser kept pluggable
- **Fact:** castings come from **one agency** (one PDF template) for now.
- **Chosen:** one deterministic parser for that template, written as a module behind a shared interface (`parseBooking(pdf) → CastingDraft`), plus an `agencies` table (`id, name, email_domain, template`). A second agency, or a second model with another agency (N1), means adding a module, not rewriting.
- PDFs that don't match the template → logged and skipped (D13).
- **Not now:** LLM fallback for unknown templates (→ TODO, only if a second template appears).

### D21 — Research cache: 90 days
- **Chosen:** reuse a brand's research for **90 days** (`brands.researched_at`); after that the next casting re-runs the agent.
- Before sending cached photos, check each image URL still works (HEAD request); if any are dead, re-run only the photo step (D18).
- **Later:** manual refresh via a bot command (e.g. `/refresh <brand>`), not in the MVP.
- **Why:** facts barely change, followers are approximate anyway, and photos are re-checked. The cache is mainly for speed; cost is negligible (~$0.05/run on Haiku).

### D22 — Language: TypeScript
- **Chosen:** TypeScript; `tsx` in development, `tsc` build for the Docker image.
- One zod schema per queue message (`email.received`, `casting.created`, `casting.changed`, `brand.researched`); publishers and consumers both validate against it. **Location changed by D26:** these wire-format schemas live in a shared infrastructure folder used by the RabbitMQ publisher (Sources) and consumers (Entrypoints), not in clean code.
- **Alternative:** plain JS (+ JSDoc) — no build step, but payload mismatches between processes only show up at runtime.

### D23 — Database layer: Prisma
- **Chosen:** Prisma (schema + generated client + `prisma migrate`).
- **Notes for the schema:**
  - Upserts need unique keys: `brands.normalized_name`, `booking_agents (agency_id, name)`, `source_emails.gmail_message_id`.
  - Slots as `DateTime @db.Timestamptz`; `notes` / `research` as `Json` (jsonb); `casting_kind` and `status` as Prisma enums.
  - Complex queries (e.g. D11 matching) may need `$queryRaw`.
- **k8s:** run `prisma migrate deploy` as a separate Job / init container, never on every pod start.
- **Check before coding:** whether the current Prisma version still ships a query-engine binary (affects Docker image size and base image).
- **Alternatives:** Drizzle (my recommendation: lighter, SQL-like), Kysely + node-pg-migrate, raw `pg`.

### D24 — Failure handling: retries, dead-letter queues, admin chat
- **Temporary errors** (network, 5xx, rate limit, out of API credit): retry with increasing delays, 3 attempts (~1 min, 5 min, 30 min), then the queue's dead-letter queue.
- **Permanent errors** (template mismatch, invalid data): straight to the dead-letter queue.
- **Research failed:** the casting card is already sent (D17); the reply says the brand couldn't be researched.
- **Google token expired/revoked:** polling stops → immediate admin alert + a new setup link for the model.
- **Anything dead-lettered:** alert to a **separate admin Telegram chat** (`ADMIN_TELEGRAM_CHAT_ID`): step, error, casting/email ID. The model's chat never sees technical errors.
- Structured JSON logs with `pino`. Dashboards/metrics later, with k8s.
- Partly makes up for the testing gap: a template change shows up on the first failed PDF.
- **Alternative:** logs only (failures go unnoticed on a laptop app).

### D25 — Language: English
- **Chosen:** all bot output in English (card labels, research summary, alerts). Notes are shown as written, plus an English translation from Haiku when they aren't in English (done in the same D7 note call).
- `models.language` column added now (default `en`); the research prompt takes the language as a parameter. Translated card labels only when a model needs another language.
- **Alternative:** full per-model language from day one.

### D26 — Architecture: RDA (Recursive Delegation Architecture), light version
- **Source:** the user's own architecture rules (`~/Desktop/work stuff/clear architecture mds`): Common + RDA + TypeScript refinements (`ts/rda`). Card IDs are cited below.
- **Layout:**
  ```text
  src/
    CleanCode/UseCases/
      SyncMailbox/          # D6, D13
      ProcessCastingEmail/  # D7, D10, D11
      ResearchBrand/        # D3, D18, D21
      NotifyModel/          # D17
      RegisterModel/        # D40, D41
    Infrastructure/
      Entrypoints/  Consumer/ (RabbitMQ dispatcher)  Http/ (OAuth callback, health)  Bot/ (Telegram updates)
      Sources/      Gmail/  BookingPdf/  Anthropic/  Telegram/  Storage/ (Prisma)  Messaging/ (RabbitMQ)
      IoC/          config, wiring, adapters: startApi, startBot, startPoller, startWorker
  ```
- **Applied strictly:**
  - CleanCode never imports Infrastructure, frameworks, drivers or SDKs; enforced with ESLint `no-restricted-paths` (`architecture-clean-code-layer-005`, `ts-structure-003`).
  - All technology code in Sources behind contracts owned by the use cases (`architecture-sources-000`). LLM parts are contracts too: `BookingNoteInterpreterInterface`, `BrandResearcherInterface`; prompts and tools live in Sources.
  - Composition root in `Infrastructure/IoC/` with **manual wiring, no DI container**; config read only there (`ts-structure-001`, `ts-usecase-009`).
  - RabbitMQ: one dispatcher per subscription owns ack/retry/dead-letter; consumers only map messages to use case arguments (`ts-entrypoints-005..007`).
  - Logger contract in CleanCode, `pino` behind it (`ts-usecase-008`).
  - Business exceptions with literal discriminants (`ts-usecase-004`).
  - Strict `tsconfig` and lint rules (`ts-structure-002`, `ts-structure-004`).
- **Relaxed (using allowances in the rules):**
  - One generic zod-based factory instead of a factory class per DTO (`ts-dto-factory-002`).
  - Records as plain `type`s where no runtime identity is needed (`ts-dto-001` comment).
  - No Presenter layer (no client-facing HTTP API). The Telegram message format lives in the Telegram implementation in Sources.
  - Only sublayers that are actually used get folders.
- **Consequences:**
  - Prisma types never leave `Sources/Storage/`; a mapper per entity converts rows to clean records (`ts-storage-005`).
  - Queue wire-format schemas moved out of clean code (see D22).
  - The D11 matching query (`$queryRaw`) is a named contract method implemented in Sources.
- **Alternatives:** full RDA (too much ceremony for 5 use cases), the Clean Architecture set (no TypeScript refinements), no formal architecture.

### D27 — Toolchain and scaffold (2026-12-21)
- **Machine:** Homebrew, Node 26, **Docker Desktop** (chosen instead of OrbStack; its built-in Kubernetes can be enabled later for D15).
- **Versions pinned:** TypeScript `~6.0.3` (typescript-eslint 8.77 supports `<6.1`; TS 7 is out but not yet supported by the linter); Prisma / `@prisma/client` 7.10.x (npm `latest` is an 8.0 release candidate — not used).
- **Prisma 7 specifics:** `prisma.config.ts` holds the datasource URL; client generated into `src/Infrastructure/Sources/Storage/generated/prisma` (git-ignored, inside Sources per D26); connects through `@prisma/adapter-pg`; `migrate dev` no longer runs `generate` — run `npm run db:generate`.
- **npm 11 install scripts:** blocked by default; approved for `prisma`, `@prisma/engines`, `esbuild` (recorded in `package.json` → `allowScripts`).
- **Runtime deps:** `prisma` and `dotenv` are production dependencies so the single image can run migrations (compose `migrate` service now, k8s Job later).
- **Compose:** `npm run infra:up` starts Postgres 18 + RabbitMQ 4 for local development; `docker compose --profile app up --build` runs migrate and the app (D47) from one image with `NODE_ENV=production`.
- **Samples:** real casting PDFs are git-ignored (personal data); commit only anonymised `*.anon.pdf`.
- **Not done in the scaffold:** use cases, Gmail, Anthropic, Telegram and PDF integrations; their SDKs (`googleapis`, `@anthropic-ai/sdk`, `grammy`, `pdf-parse`) get installed with the code that uses them.

### D28 — M1 implementation choices (2026-12-21)
- **Matching before the LLM:** the use case looks for a matching casting (D11) first and calls the note interpreter only for new castings, so duplicates cost nothing. A match is never changed: the email is stored, nothing else (D29, D33).
- **Result:** one outcome per casting in the PDF, `created` or `duplicate` (D29); an empty list when the same message id was stored before (D33).
- ~~**Brand confidence threshold 0.6**~~ (removed in D30): at or above → `researchStatus = pending`; below, or no brand → `skipped` (D7: ask the model instead, M2).
- **Template id** `fashionmodel-v1` (renamed in D29 to cover every fashionmodel.it format), stored in `agencies.template`; the use case rejects a PDF whose parser template differs from the agency's. Agency is found by the sender's email domain.
- **Parser rejects** anything that is not one page with the FASHION header, a REQUEST/CASTING title, `For <name>`, From/To lines, a Place block before CLIENT, and a BUILD INFORMATION footer with a Booker. `kind` comes from the title (D8).
- **Times:** wall-clock values are converted to instants with `Temporal` (built into Node 26; TS lib `esnext.temporal`) in the model's timezone (D9). Date-only columns store UTC midnight.
- **Note interpreter** (now the brand resolver, D30): `claude-haiku-5-5`, `messages.parse` + `zodOutputFormat`, `effort: low`; refusal or unparseable output → technical error (retried later by the queue, D24). No server-side refusal fallback exists for Haiku.
- **Credentials:** the Anthropic client uses `ANTHROPIC_API_KEY` when set, otherwise the SDK's own lookup (e.g. `ant auth login`). Without either, ingest fails with `CredentialsError` and stores nothing.
- **CLI:** `npm run seed -- --model-name "<name>"` (idempotent, prints the model id; the name is never hard-coded), `npm run ingest -- <pdf> --model <id> [--from] [--message-id] [--skip-note]`. Message id defaults to `file:<sha256>`; `--skip-note` stores without the LLM (research skipped).
- **Logging fix:** pino now serializes `Error` values under the `error` key (they printed as `{}`).
- **Verified (scratch database, then dropped):** sample → `request`, 2026-12-21, slot 14:00–14:30 Rome stored as 13:00–13:30 UTC, booker `tina` upserted, built-at 17/12 14:27; re-ingest → `already_processed`; same PDF with a new message id → `duplicate`, one casting row; unknown sender domain → `UnknownAgency`. Not verified: the LLM call (no key yet), so "brand resolves to Rosso Prezioso" is still open.

### D29 — Day plans are castings too; changes never come by PDF (2026-12-21)
- **User:** every agency PDF is valid and is a casting; the day plan is "a casting in a different PDF format". Time changes do not arrive by email or PDF. REQUEST and CASTING are two PDFs for the exact same data, with no business difference → one kind, `request` (D8); go-see handling is a TODO.
- **One PDF → one or more castings.** The parser family `fashionmodel-v1` detects the format: booking PDF (FASHION header first, BUILD INFORMATION footer, exactly 1 page) or day plan (`<name> DAY PLAN dd/mm/yyyy` first, letterhead last, any number of pages). The use case returns one outcome per casting. Replaces "one PDF = one casting" (D7).
- **Day plan rows:** `REQUEST|CASTING from <date> to <date> - <slots> - for <client> - ask <name>`, then `Place:` (+ extra lines such as the buzzer, joined with ", ") and `Note:` (+ continuation lines). Slots are `HH:MM -> HH:MM`, a second one after `- -` (D19). No booker, contact or build date → `bookingAgentId` null, shown as "no booker" in Telegram (M2).
- **Matching (replaces the D11 key):** same model + agency + client (case-insensitive) + start date + first slot start. No booker, since day plans have none; the first slot start keeps two castings for one client on one day apart.
- **A match is a duplicate, nothing else:** reported as `duplicate`, not linked (D33); no field comparison, no change alert (the two formats write places differently, so comparing them would raise false alarms). `change_detected` removed from `CastingEmailEffect` (migration `20261221223000_drop_change_detected`).
- **All-or-nothing write:** the email and every casting from it are written in one transaction (`recordEmail`), so a failure leaves the email unprocessed and safe to retry.
- **Note interpreter prompt** now says the brand can be in the note (Rosso Prezioso), in CLIENT ("LIU JO (EXELITE S.p.A.)" → Liu Jo), or absent (CLIENT is a casting agency such as "Simo Bart casting"), and must never return a casting agency or production company as the brand. (Replaced in D30: a casting agency is a valid answer.)
- **Verified (scratch database, dropped):** all 5 samples ingest → 6 castings (day plan = 2, one with slots 10:30–12:45 and 14:30–16:45); re-ingesting the day plan and a booking PDF under new message ids → 3 duplicates, no new rows. Not verified: a day plan row matching a booking PDF for the same casting (no overlapping samples), and the LLM call.

### D30 — Fewer casting fields; brand and casting agency are one entity (2026-12-21)
- **User:** drop `kind`; rename `place` → `address`; remove `notes`. Brand and casting agency are "two representations of the same entity", and more often than not the brand is the client.
- **Casting columns now:** model, agency, booker (null for day plans), brand (required), `dateFrom`, `dateTo`, slots, `address`, `client` (as on the PDF, used for matching), `contact`, `askFor`, `note` (plain text as on the PDF), `pdfBuiltAt`, `status`, `researchStatus`, `telegramMessageId`.
- **Removed:** `kind` + enum `CastingKind` (REQUEST and CASTING are the same; the title word only identifies the PDF), `notes` JSON (other info, translation), `jobType` (it is part of the free-text note), `brandConfidence`. `noteRaw` renamed to `note`. Migration `20261221231500_simplify_casting_fields`, with hand-written renames so data is kept.
- **Every casting has a brand.** The `brands` table holds whoever the casting is for: a brand (Rosso Prezioso, Liu Jo) or a casting agency (Simo Bart Casting). The brand resolver (Haiku, D3) gets CLIENT + note and returns one name: the brand named in the note if any, else the CLIENT without legal-entity parts ("LIU JO (EXELITE S.p.A.)" → "Liu Jo"). It runs even when the note is empty, to clean the CLIENT name. A result with no letters or digits falls back to the CLIENT.
- **No confidence gate:** with a CLIENT fallback there is always an entity, so nothing to gate. Research runs for every brand (cached 90 days, D21), casting agencies included.
- **`--skip-llm`** (was `--skip-note`): brand = CLIENT exactly as written, so names keep legal suffixes (`LIU JO (EXELITE S.p.A.)`) and the note's brand is not picked up (`MDP SRL` instead of Rosso Prezioso).
- **Verified (scratch database, dropped):** all 5 samples with `--skip-llm` → 6 castings, 6 brands equal to the CLIENTs; re-ingesting the day plan → 2 duplicates. Not verified: the Haiku brand resolver (no key yet).
- **Leftover:** the `castings` index is still on (model, booker, client, dateFrom) from D11; matching no longer uses the booker. Fixed in D33.

### D31 — Lint and format rules from the user's `.eslintrc`, ported to flat config (2026-12-21)
- **Why ported:** ESLint 10 reads only `eslint.config.js`; `.eslintrc` is ignored silently. Its rules now live in `eslint.config.js`; `.eslintrc` was deleted.
- **Added:** Prettier via `eslint-plugin-prettier/recommended` (last in the config, so it also switches off clashing format rules), options from `.prettierrc`: double quotes, semicolons, 4-space indent, width 120, `es5` trailing commas, LF. `eslint-plugin-import-x` (recommended + typescript) with `eslint-import-resolver-typescript` instead of `eslint-plugin-import`. Rules: interface names PascalCase without an `I` prefix; `no-inferrable-types` (warn, parameters ignored); `no-unused-vars` (warn, `_` prefix ignored); explicit return / boundary types off.
- **Added on request — `curly: ["error", "all"]`:** no brace-less `if` / `else` / `for` / `while` bodies (`if (x) return;` → braces). Placed after the Prettier config, because `eslint-config-prettier` switches `curly` off; `"all"` mode does not clash with Prettier. Ternaries are still allowed. 30 places were fixed with `eslint --fix`.
- **Left out:** `filenames/match-regex` (kebab-case file names). It conflicts with the architecture rule "file name equal to the class name" (ts-dto naming, D26), and `eslint-plugin-filenames` is unmaintained with no ESLint 9+ support. `semi` (Prettier enforces it). `env.commonjs` (the project is ESM).
- **Scope:** Prettier formats `.ts`/`.js` only (`npm run format`, `npm run format:check`; `.prettierignore` skips generated code, migrations, dist). YAML/JSON keep 2-space indent; `package.json` is written by npm with 2 spaces anyway.
- **Applied:** the whole codebase was reformatted once (single → double quotes, trailing commas). `npm run check`, build and ingest of all samples pass after it.

### D32 — Jest test suite: unit, integration, e2e (2026-12-22)
- **Chosen by the user:** Jest (the earlier proposal said vitest), three levels, Claude always mocked. Closes the "no test strategy" gap for what is built so far.
- **Unit** (`tests/Unit`): domain rules, PDF field rules on text, the use case with plain `new` and test doubles. No Docker.
- **Integration** (`tests/Integration`): Sources, HTTP entry point and the wired use case against real Postgres and real PDF bytes. The real Anthropic SDK runs with its HTTP replaced, so request shape and answer handling are covered.
- **E2E** (`tests/E2E`): `seed`, `ingest` and `api` as separate processes; a local HTTP server stands in for Claude (`ANTHROPIC_BASE_URL`).
- **Repeatable:** Testcontainers starts one throwaway Postgres per run; each test file gets its own database, copied from a migrated template. Processes under test run outside the project folder with an explicit environment, so `.env` (real key, dev database) is never read.
- **Fixtures:** PDFs are generated from invented data with the line layout of the real samples; real PDFs hold personal data and stay out. A template change by the agency is therefore *not* caught by tests, only by the admin alert (D24).
- **Rules followed:** folders mirror `src/` (ts-structure-005); the in-memory store and `PrismaCastingStore` pass the same contract suite (ts-storage-008). `tests/Functional` is not used.
- **Technical:** ts-jest in ESM mode (transpile only; `npm run typecheck` covers tests), Jest started with `--experimental-vm-modules`.
- **Not covered:** the quality of Haiku's answers (needs a key), and `poller`, which has no behaviour yet (`worker` is covered since M3).
- **Bugs found while writing the tests, fixed with regression tests:** (1) a PDF listing the same casting twice created two castings; now the repeat is reported as `duplicate` of the first (same match key as D29). (2) Impossible dates (`31/02/2026`) failed with a plain `RangeError`; now From and To dates are rejected as `UnrecognisedBookingDocument`.

### D33 — No `type`, `action` or `casting_source_emails` (2026-12-22)
- **Why:** changes never arrive by PDF (D29), so a second email with a known casting has no business effect. Linking it to the casting recorded something nothing reads.
- **Dropped:** the `casting_source_emails` table with its `effect` column; `CastingWrite.type` (`create` / `link`): the store now only receives new castings; the result's `action`.
- **Instead:** `castings.sourceEmailId` points to the email that created the casting. The use case returns one outcome per casting in the PDF, and an empty list for an email that was already processed (a PDF without castings is an error, so empty is unambiguous).
- **Kept:** duplicate matching itself (D29): the same casting can arrive in two emails (booking PDF, then a day plan listing it; or a resend), and must not produce a second Telegram card. `effect: created | duplicate` stays on each outcome so callers notify only about new ones. Every email is still stored, also when it brings nothing new: that is what stops reprocessing.
- **Lost:** looking up every email that mentioned a casting; can be rebuilt from the stored PDFs.
- **Assumption:** that day plans repeat castings already sent separately. Not seen in the samples (none overlap).
- **Same migration** (`20261222100000_drop_casting_source_emails`): replaces the stale booker index on `castings` with `(modelId, agencyId, dateFrom)`.

### D34 — M5 implementation choices (2026-12-22)
- **Started before M2–M4.** The research needs only the database and Claude. The Telegram reply (M2) and the queue consumer (M3) are not built; `npm run research -- "<brand>"` stands in for both.
- **Two Claude calls instead of one:** Haiku 5.5 searches and writes notes (max 4 searches, 4 fetches of 8K tokens), then a second call without tools turns the notes into JSON. Web search always adds citations, and the docs confirm JSON output together with them only for models after 5.5.
- **No client tools (changes D3, D14, D18).** `extract_images` and `instagram_profile` are not tools the agent calls. Code reads the brand's site and Haiku only labels the images, so the photo step can run again alone (D21) without paying for research. Followers are a field of the research answer with `source: "search"`; Apify can fill the same field later.
- **Photos:** Shopify `/products.json` (first, middle and last image per product), else 2 product pages; campaign pages, then the homepage, then collection pages. At least 800 px wide, at most 5 MB (Telegram's limit for photos by URL). Up to 8 candidates per kind (D18 said 6–10 in all; previews are 512 px, so they cost little). The use case takes the first 2 of each kind with a person visible.
- **`photos: null` vs `[]`:** null = the photo step failed, so it runs again at the next casting; empty = the site has nothing usable. A failed photo step never loses the facts.
- **Unknown brand** (`BrandNotIdentified`): status `failed`, no cache, so the next casting tries again.
- **Requests to brand sites** go only to public addresses on default ports, checked again after every redirect, because the addresses come from the web. The address is checked before the request, not pinned to it.
- **English only for now:** research is cached per brand, not per model, so D25's language parameter needs a decision when a second language appears.
- **Usage is logged per run** with an estimated cost (Haiku list prices + $0.01 per search).
- **New dependencies:** `cheerio` (HTML), `sharp` (image size and previews).
- **Checked against real sites without Claude (2026-12-22):** Liu Jo, Allbirds and PDPaola gave candidates; Marni answers 403 to anything but a browser, so such brands get facts without photos. Sites that add images with JavaScript have the same limit.
- **Known gap:** two castings for one new brand at the same moment research it twice (a few cents). Closed by D44 as long as one worker runs.

### D35 — Instagram through Apify, agency clients, concrete audience (2026-12-22)
- **Why:** the first live run left Furla without photos (its site answers 403 to us) and without a follower count (search did not show one). The user called both blockers.
- **Instagram via Apify** (`apify/instagram-profile-scraper`, about $0.0026 per profile on the free plan, capped at $0.02 per run): one call gives the exact follower count and the latest posts. Optional: without `APIFY_TOKEN`, followers come from search and photos from the site only.
- **Photos:** the site first. With fewer than 2 + 2 photos, the brand's own posts go through the same size and vision checks. Post addresses expire; the existing check before reuse (D21) then replaces them.
- **Checked live (2026-12-22):** Furla got its exact followers and 2 campaign photos from posts (no shop shots), a casting agency without site images got 2, about 35 s per brand in all. The image links carried an expiry about 4 days ahead, so photos from posts are usually fetched again at the next casting.
- **Alternative:** Meta's Business Discovery API is official and also returns followers and media, but needs a Meta app and a professional Instagram account. Not chosen for now.
- **Casting agencies:** the research says whether the company is a `brand` or a `casting_agency`, and lists up to 6 of the biggest brands an agency has cast for, only when a source names them.
- **Who it caters to** is concluded from products, prices and descriptions (gender, age, style, price level), because sources rarely state it. For an agency: the kind of clients.
- **Not campaign photos:** "about" pages, founder portraits, press photos of guests at events.
- **Links:** the result carries links to the Instagram profile and the official site, built from the stored handle and website, so stored research needs no new run.
- **Searches:** up to 6 (was 4). `npm run research -- "<brand>" --fresh` ignores stored research.

### D36 — Blank line around `if`, `for`, `try`, `throw`, `return` (2026-12-22)
- **Rule (user):** a blank line before and after each of these statements, except at the start or end of a block. `for` includes `for…of` and `for…in`; `while` and `switch` are not covered.
- **Enforced** with `@stylistic/padding-line-between-statements` (new dev dependency; ESLint's built-in copy is deprecated). `npm run lint -- --fix` adds missing lines.

### D37 — Manual test endpoint `POST /test/research` (2026-12-22)
> **Removed (2026-12-24, user):** the worker connects the two since M3 (D44). Use `ingest` for a PDF, or `research` for one brand.

- **What:** takes a booking PDF or day plan as the body; returns its castings and the research of each brand. It stands in for M3, where the worker will connect the two.
- **Limits:** exists only with `NODE_ENV=development` and answers only to this machine, because it has no login and new brands cost credit.
- **Stores** brands and their research, but no casting or email, so the same PDF can be sent again. `?fresh=true` ignores stored research.

### D38 — Parent companies: list their own brands and use their photos (2026-12-22)
- **Why:** Trucco Tessile got no photos. Its site only has images below 800 px (portraits, vintage ads, small banners); the campaigns are on the sites of its brands Alpina, Boglietti, Julipet and Happy People.
- **Chosen (user):** the research lists up to 6 brands a company owns and sells under, with their sites. When the company's own site gives fewer than 2 + 2 photos, those sites fill the gaps, spread over the brands; Instagram comes last. Such a photo carries `ownBrand`, so the message can say whose it is.
- **Not lowered:** the 800 px minimum. It would have let in only small banners with logos.
- Research stored before this has no `ownBrands` and stays valid; `--fresh` adds them.

### D39 — M2 implementation choices (2026-12-22)
> The points about links and codes no longer apply (D42).
- **Links** are valid for 24 hours and work once. A new link replaces the model's earlier chat. A chat belongs to one model only. Codes are accepted in private chats only (sign-up too): in a group, every member would see the castings.
- **Same message twice:** a used code sent again from the chat it linked answers "connected", because Telegram can deliver an update twice.
- **Card:** as in D17 without "REQUEST" (no kind since D30). The contact is shown only when it differs from "Ask for" and CLIENT; start = end is shown as one time. No translation of notes (D30 stores them as plain text).
- **One card per casting:** `telegramMessageId` marks it sent. If the process dies between sending and saving, a retry sends a second card; accepted.
- **Until M3** (now replaced by D43), `ingest` sends the cards in-process. A card that fails is logged and alerted, and the casting stays stored; `npm run notify -- <casting id>` sends it later. Castings from before the chat was linked are not sent automatically.
- **Admin alerts:** "PDF rejected", "Casting failed", "Casting card not sent". Without a token or admin chat they are only logged. `/chatid` tells the id of a chat.
- **Secrets:** grammY errors contain the bot token (request address) and message text, so only their message is logged.
- **`TELEGRAM_API_URL`** exists for the tests (and self-hosted Bot API servers).

### D40 — Sign-up by a shared password (2026-12-22)
- **Chosen (user):** the bot asks for a password on Start; whoever sends the right one becomes a model. The password is `BOT_PASSWORD`, shared personally with users. Without it, sign-up is closed.
- The model's name comes from the Telegram account; timezone and language are the defaults (`Europe/Rome`, `en`).
- **Guessing:** after 5 wrong passwords a chat waits 60 minutes. Counted in memory, since there is one bot process.
- **Changing the password** affects only new sign-ups; connected chats stay connected.
- **D12 links** stayed at first; removed in D42.
- **Alternatives:** approval by the admin for each sign-up (more control, more work), personal invite links only.

### D41 — Sign-up steps: password, agency, Gmail address (2026-12-22)
- **Chosen (user):** after the password the bot asks for the agency, from a list of buttons, and then for the Gmail address. Agencies are seeded beforehand; models are no longer seeded and come only from sign-up. `npm run seed` has no options any more (replaces the `seed` part of D28); Docker Compose runs it after the migrations.
- **Progress is stored on the model:** the right password creates it, and `models.agencyId` / `models.gmailAddress` stay null until entered. What is missing tells the next step, so a restart loses nothing. The agency can be corrected until the Gmail address is accepted.
- **Gmail address:** `gmail.com` or `googlemail.com` only, which catches typing mistakes. Company addresses on Google Workspace are refused for now. One address belongs to one model.
- **Typing an address proves nothing and gives no access.** The mailbox can only be read after the owner's consent at Google (D6, M4). M4 must check that the account that consents is this address.
- **Existing models** without an agency or address are asked for them the next time they open the bot.
- The agency of a casting still comes from the sender's email domain (D13), not from the model.

### D42 — No Telegram links (2026-12-22)
- **Chosen (user):** removed `CreateTelegramLink`, `LinkTelegramChat`, `npm run link-telegram` and the `telegram_link_codes` table. Signing up creates the model and connects its chat, so links had almost no use left.
- **Consequence:** a model that changes Telegram account is moved by hand, by setting `models.telegramChatId` (`/chatid` in the new chat tells the value). Signing up again would create a second model, and its Gmail address would be refused as taken.

### D43 — M3 implementation choices (2026-12-23)
- **Queues:** one topic exchange, `get-booked.events`, and one queue per step: `process-casting-email` and `notify-model`. Brand research (M5) adds its own queue for `casting.created` without touching the others.
- **Only two messages at first** (D44 adds two): `email.received` and `casting.created`. `casting.changed` is dropped, since changes never arrive by PDF (D29); `brand.researched` comes with M5.
- **`email.received` carries the whole email with its PDF** (base64), so nothing has to be stored before processing. M4 step 3 can publish without storing the email first. RabbitMQ 4 accepts up to 16 MB per message; the samples are far below that.
- **Retries:** a failed message waits in a queue per delay (`<queue>.retry.60s`), and RabbitMQ moves it back when the time is up. The delay is in the name because RabbitMQ refuses to change it on an existing queue. After `RETRY_DELAYS_SECONDS` is changed, old retry queues can be deleted once empty.
- **Permanent errors** are the business exceptions and messages that cannot be read; everything else is retried. A model that blocked the bot is therefore retried too, then dead-lettered.
- **Nothing gets lost:** a message is acknowledged only after its work is done, and published messages are confirmed by RabbitMQ (arnavmq's `publish` does not wait for that, so `RabbitMqPublisher` uses its own channel). Castings are stored before `casting.created` is published; if the worker dies in between, the repeated email finds its stored castings and announces them again. `NotifyModel` skips cards already sent.
- **Known gap:** a message that is not valid JSON goes to the dead queue without an admin alert (only a log entry), because arnavmq rejects it before our code sees it. Our own publisher never sends one.
- **One message per queue at a time** in each worker. More workers can process two emails about the same casting at the same moment and store it twice; run one worker until that matters.
- **No bot token:** the worker leaves `notify-model` alone, so cards wait and are sent once a token is set.
- **`ingest --skip-llm` is gone** and nothing replaces it: the worker always needs Claude.
- **Logs:** arnavmq's messages are logged without their details, which contain the whole email.

### D44 — Research in the pipeline and its reply (2026-12-23)
- **Flow:** `casting.created` → `ResearchCasting` → `brand.researched`. The reply (`NotifyResearch`) needs both the card and the research, and cached research can be faster than the card. So `NotifyModel` publishes `card.sent`, and the reply listens to both events: the first one finds the other part missing and does nothing. No waiting, no retries.
- **Events carry only the casting id;** the state is on the casting: `researchStatus` is the outcome (`done` or `failed`), and the new column `researchMessageId` is the reply. A repeated event therefore sends nothing twice.
- **An unknown brand is a result:** the model is told, the admin is not. Other errors are retried (D24); after the last retry the model is told and the admin gets an alert. With the default delays that is about 36 minutes after the card.
- **When research works after all** (`ingest` again), the outcome changes, the old reply is forgotten and the model gets the result.
- **Photos before the summary**, silently. They fail most often, and while nothing was sent a retry repeats nothing. If Telegram refuses the album (one bad photo is enough), the photos go one by one and the summary says which kind is missing. If the summary itself fails after the photos, a retry sends the photos again; accepted.
- **Research cannot be switched off.** Nothing writes the database status `skipped` any more; an old casting that has it counts as not researched.
- **Double research** of one new brand (D34) cannot happen with one worker, which handles one casting at a time.
- **A use case may call another use case directly.** `ResearchCasting` takes `ResearchBrandUseCase` itself, with no interface in between. Interfaces are for what Infrastructure implements.
- **Shutdown:** Compose gives the worker 2 minutes to finish, because repeating a research costs credit.

### D45 — Enums instead of string unions (2026-12-23)
- A fixed set of strings is a TypeScript `enum`, not a union such as `"sent" | "failed"`. The values are the strings used before, so stored research, queue names and command output did not change.
- Tests keep plain strings for data from outside (Claude's answers, database values, command output, queue names in e2e), so that a changed enum value fails a test.

### D46 — No `import type` (2026-12-23)
- Types are imported like everything else: `import { X }`, never `import type { X }` or `import { type X }`. ESLint reports both, and `npm run lint -- --fix` corrects them.
- `verbatimModuleSyntax` is off in `tsconfig.json`, because it demands the `type` keyword. TypeScript, tsx and Jest leave out imports that are only used as types, so nothing extra is loaded at runtime.

### D47 — One process, parts chosen by environment variables (2026-12-24)
- **Chosen (user):** `src/bin/main.ts` replaces the entry files `api`, `bot`, `poller` and `worker`. It builds one container and starts what `RUN_API`, `RUN_BOT`, `RUN_POLLER` and `RUN_WORKER` allow; all are on by default. Replaces the process layout of D16.
- **Compose** has one `app` service, `npm run dev` and `npm start` run everything. The commands (`seed`, `ingest`, `notify`, `research`) stay separate files.
- **One replica** while the bot and the poller are on (D15). Splitting later (k8s) needs only different variables per Deployment, no code.
- **Consequence:** the parts fail together. A wrong bot token, or a second bot with the same one, stops the whole app with an error, after the messages in progress are finished. A restart also restarts everything.
- **Logs** no longer have a `process` field.

### D48 — M4 implementation choices (2026-12-24)
- **Google's rules (checked 2026-12-24, closes the open point of D6):** refresh tokens expire after 7 days only while the app is in *Testing*. *In production* but unverified is allowed below 100 users, who see a warning screen. A token also ends when the owner withdraws it, changes the password, or does not use it for 6 months. Google's *Personal mode* has no warning, but works only for the account that created the project, so it does not fit several models (N1).
- **No `googleapis` package:** plain `fetch` with zod, because only a few addresses are needed.
- **Connect link:** the bot sends Google's consent address itself, as the last step of sign-up. Its `state` holds the model id and is encrypted, so it cannot be made up; it is valid for 24 hours. Nothing is stored for it.
- **The account must match** the address from sign-up (D41); dots and `googlemail.com` do not count as a difference. Until Gmail is connected, sending the bot another address replaces the first one.
- **The permission is checked** after the consent, because Google lets the owner leave it unticked.
- **First connection starts at the present:** castings from before are not sent. Connecting again continues at the old position, so nothing is missed in between.
- **Privacy:** Gmail's history lists every new message. For each one only the sender is requested; the rest is read only for agency domains (D13). Spam and trash are skipped, so a casting that Gmail puts into spam is missed.
- **Position:** `gmailHistoryId`, moved after each casting email is in the queue. Gmail keeps the history for about a week; after a longer break the new column `gmailSyncedAt` tells from when to search instead.
- **Several PDFs in one email** become one `email.received` each; the ids of the later ones end in `#2`, `#3`. A PDF over 10 MB does not fit into a queue message: it is skipped and the admin gets an alert.
- **Lost access:** the model gets a new link, then the mailbox is disconnected and the admin gets an alert. If the message to the model fails, everything is tried again at the next check. Other failures are repeated at every check, and the admin gets one alert after 3 in a row.
- **Encryption:** AES-256-GCM, tied to the model id. A wrong `TOKEN_ENCRYPTION_KEY` is an error, not lost access, so that a mistake in the environment does not disconnect everybody. After a lost key, set `models.googleRefreshTokenEnc` to null; the bot then hands out new links.
- **Without a Google client** sign-up ends with the address and the poller is idle. The poller also needs the bot token, to reach the model when access is lost.
- **On a laptop** the redirect address is `localhost`, so the link has to be opened on that computer.
- **Every model has a Telegram chat** (2026-12-26): `models.telegramChatId` is required, because models come only from sign-up (D41). The handling for models without a chat, and `not_linked`, are gone.
- **Not built:** asking the model about a casting PDF from an unknown sender (D13) stays in M6.

---

## 5. Sample PDF — field map (`Att_GoSee.pdf`)

| PDF field | Sample value | Maps to |
|---|---|---|
| Header | `FASHION`, Via G.Silva 40, Milano | model's agency |
| Title line | `REQUEST Agenzie e Modelle/i tina` | `casting_kind` = request; booker |
| `For` | `ALBINA S.` | model (check against the inbox owner) |
| Date From / To | 21/12/2026 → 21/12/2026 | date range (can be multi-day) |
| Time 1 From / To | 14:00–14:30 | slot 1 |
| Time 2 | empty | optional slot 2 |
| Place | `PIAZZA CARLO MIRABELLO 1` | address (no city; Milan implied) |
| CLIENT | `MDP SRL` | client company (not the brand) |
| Contact / Ask For | `GIULIA` | contact |
| Note for Model | `request rossoprezioso` | LLM → brand, job type, other info |
| `UNCHECKED` / `UNLOCKED` | — | booking status flags (meaning unknown) — **skipped for now** |
| Build information | Date 17/12/2026 14:27, Booker `tina`, Group | created/edited timestamp; BA |

## 6. Data model sketch (not final)

- `models` — id, name, timezone, language (default `en`), telegram_chat_id, agency_id, gmail_address (D41), google_refresh_token (encrypted), gmail_history_id, gmail_synced_at (D48)
- `agencies` — id, name, email_domain (e.g. `fashionmodel.it`), template
- `booking_agents` — id, agency_id, name, email(s); upsert
- `brands` — id, name, normalized_name, website, instagram_handle, research jsonb, researched_at; upsert
- `castings` — id, model_id, booking_agent_id, brand_id?, kind (`request|casting`), job_type?, date_from, date_to, place, client, contact, ask_for, note_raw, notes jsonb, status flags, pdf_build_at, status (`active|cancelled`), research_status
- `casting_slots` — casting_id, slot_no, starts_at, ends_at
- `source_emails` — gmail_message_id (unique), model_id, body, pdf blob/path, received_at; `castings.source_email_id` points to the one that created the casting (D33)

---

## 7. Open questions & TODO

- **TODO — Calendar (deferred by user).** Options on the table:
  A) Google Calendar API, adding the `calendar.events` scope to the Gmail sign-in (recommended: same token, events can be updated or deleted);
  B) `.ics` subscription feed (needs a public URL; slow Google refresh);
  C) `.ics` file sent in Telegram (manual, can't update).
  Slots are alternatives (D19) → one event per casting, alternative time in the description.
- **Known gap — plain-email cancellations and updates (accepted for now).** The poller only reads emails with a PDF (D13). A cancellation or change sent as a plain email ("Rosso Prezioso cancelled", "moved to 15:00") is **not detected**; the model must handle it manually. Possible fix later: a Haiku classifier for `@fashionmodel.it` emails without a PDF → `{ action: cancel|update|other, refers_to }` → Telegram alert replying to the matching casting card (alert only, per D11).
- **Tests:** built, see D32. Still open: a manual live check of the brand resolver (uses API credit), a live smoke check of the research agent on 3–5 known brands (structure only), Gmail / Telegram behind interfaces and faked.
- **Known gap — brand duplicates (accepted for now, 2026-12-21).** Brands are upserted on an exact normalized name (lowercase, letters and digits only). Variants that normalize differently become separate brands: "Rosso Prezioso" vs "Rosso Prezioso Milano", typos ("rossoprezioco"), abbreviations, a parent brand vs a line. The first spelling seen stays the display name. Research then runs, and is cached, per duplicate.
- **TODO — brand de-duplication.** Before creating a brand, look for similar existing ones (DB checks: e.g. `pg_trgm` similarity on `normalizedName`, an alias table, matching website / Instagram handle once research has them), then decide same-or-new (possibly an LLM step). User's idea: this may need a multi-step flow and LangGraph. Note: D2 says no LangGraph; a lookup plus one confirming LLM call may be enough, so re-evaluate D2 when this is built. Merging must re-point `castings.brandId` and keep one research result.
- **`UNCHECKED` / `UNLOCKED` — skipped for now.** Not parsed, not shown, not a D11 change trigger. The raw PDF is stored (D7), so they can be backfilled if they turn out to matter.
- **Samples checked 2026-12-21** (`Att_Casting.pdf`, `Att_GoSee (2).pdf`, `Att_GoSee (3).pdf`, `DayPlan.pdf`; all git-ignored). Findings:
  - `CASTING` is a second title for the same thing → parser accepts it, stored as `request` (D8).
  - The brand can be in the note (Rosso Prezioso), in CLIENT (`LIU JO (EXELITE S.p.A.)`), or nowhere (CLIENT `Simo Bart casting` is a casting agency). The note interpreter must read CLIENT + Contact + note together; the current prompt ("don't guess the brand from CLIENT") is wrong for Liu Jo.
  - Contact is free text: a person, a handle (`Stella@Simobart`), or the client name repeated.
  - Start = end (`16:00`–`16:00`) means an arrival time, not a slot; currently stored as a zero-length slot.
  - Time 2 is never filled in single-booking PDFs; the day plan shows two slots (`10:30 -> 12:45 - - 14:30 -> 16:45`).
  - Notes can span many lines (lists); continuation handling works.
- **`DayPlan.pdf`:** decided and built, see D29.
- **TODO — go-see.** All PDFs seen so far are requests in the user's terms (REQUEST and CASTING titles). Handle go-sees once one arrives: its title, its fields, and whether it is a separate `kind`.
- **More samples:** collect several PDFs (different bookers, notes, two-slot cases) into a `samples/` folder for parser tests.
- **TODO — Kubernetes deployment** (after the MVP): manifests or Helm for app processes, Postgres, RabbitMQ; secrets; singleton poller/bot; see D15.
- **TODO — LLM fallback for unknown PDF templates**, only when a second agency/template appears (D20). Fields extracted this way are marked "unverified" on the card.
- **Verified 2026-12-21:** Haiku 5.5 supports the web search tool (docs list `claude-haiku-5-5`); `arnavmq` 0.18.1 is maintained (bringg, updated Oct 2026); Prisma 7 uses the query compiler — no query-engine binary at runtime (D23).
- **Verified 2026-12-24:** Google's current rules for unverified apps with `gmail.readonly` (D6), see D48.

## 8. Risks

- Instagram blocks logged-out scraping; follower counts may be stale or unavailable.
- Brand sites may need JavaScript to render images → upgrade path: Claude Agent SDK + Playwright.
- Google OAuth 7-day token expiry while the app is in Testing → publish it (D48).
- Wrong brand resolution → wrong research sent to the model (mitigated by confidence threshold).
- Booking-software template changes break the deterministic parser → mitigated by the admin alert on the first failed PDF (D24); tests use generated PDFs, so they do not catch it (D32); later: LLM fallback.
- Laptop runtime (D15): nothing runs while it sleeps → castings arrive late (not lost).
- Stored Google refresh tokens can read the model's whole inbox → encrypt at rest, even locally.
- Cancellations/updates sent as plain emails are missed (known gap, see section 7) → the model keeps stale castings.
- Pay-as-you-go credit runs out → API errors; the worker must treat it as retryable, not crash.
