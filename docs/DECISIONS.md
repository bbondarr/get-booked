# Casting Assistant — Requirements & Decision Log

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
- **R3 — Casting record:** date range, one or two time slots, place/address, client, contact / ask-for, casting kind, job type (optional), BA, brand, model, notes.
- **R4 — Casting kind:** record `request` vs `go_see` (two distinct types of casting).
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
- The PDF is generated by the agency's booking software with a fixed template and a text layer.
- **Deterministic parser** (`pdf-parse` + field rules, tested against saved samples) for: date range, Time 1 / Time 2 slots, place, client, contact, ask-for, model name, booker (BA), build date, status flags, casting kind.
- **Haiku 5.5 with structured output** for `Note for Model` (typed by a person, mixed content):
  `{ brand_name, brand_confidence, job_type?, other_info… }`, with client and email body passed in as context.
- **Low brand confidence:** skip research and ask the model in Telegram (e.g. "Couldn't identify the brand. Client: MDP SRL.").
- Store the **raw email** (Gmail message ID + body) **and the PDF** for debugging and re-running extraction.
- **Earlier assumption replaced:** "emails are free text, parse everything with the LLM" → only the note needs the LLM.

### D8 — Casting kind recorded
- `casting_kind` enum: `request | go_see`, read from the PDF header line (e.g. `REQUEST Agenzie e Modelle/i tina`). The filename is **not** reliable (the sample is named `Att_GoSee` but says REQUEST).

### D9 — Time zone
- `models.timezone` (e.g. `Europe/Rome`); PDF times are read in that zone and stored as `timestamptz`.

### D10 — Brand comes from the note, not `CLIENT`
- `CLIENT` is the legal company (e.g. `MDP SRL`); the researchable brand is in the free-text note (e.g. `request rossoprezioso` → Rosso Prezioso). The brand row is upserted from the resolved name.

### D11 — Updates, cancellations, duplicates: match and notify, never auto-apply
- **Chosen:** each new PDF is matched to an existing casting on **model + booker + client + date**.
  - Same data → treated as a duplicate; the source email is linked to the existing casting and nothing else changes.
  - Different times or place, or a newer PDF build date → **notify the model in Telegram** with the difference (e.g. "Rosso Prezioso moved 14:00 → 15:00"). The stored casting and the calendar are **not** changed automatically.
- Extraction returns an `action` (`create|update|cancel`) from day one; only `create` is applied for now, so automatic updates can be turned on later without a migration.
- `castings.status` (`active|cancelled`) exists in the schema.
- **Alternatives:** ignore entirely (duplicates and outdated entries), upsert only (time changes become new castings), LLM-driven auto-apply (risky: wrong guesses silently change the calendar).

### D12 — Telegram linking: deep link with a one-time code
- **Chosen:** the app generates `t.me/<bot>?start=<code>` (single use, expires); the bot handles `/start <code>` and saves `chat_id` on the model the code belongs to.
- Bot uses **long polling** (`getUpdates`) locally — no public webhook.
- Possible later: one setup link that connects both Gmail and Telegram.
- **Alternatives:** paste chat ID manually (doesn't work for a second user), link whoever messages first (insecure).

### D13 — What counts as a casting email: PDF template + known BAs (layered)
- **Chosen:** Gmail query `from:@fashionmodel.it has:attachment filename:pdf` (all bookers send from the agency domain `fashionmodel.it`), then a **deterministic template check** on the PDF (title line `REQUEST`/`GO SEE`, `BUILD INFORMATION` footer).
  - Passes → casting. The BA is taken from the PDF `Booker` field and upserted; the sender address is saved on that BA.
  - Fails → logged and skipped (no LLM call).
  - PDF matches the template but the sender is unknown or outside the domain → ask the model in Telegram whether to accept it.
- **Alternatives:** sender allowlist only (misses new bookers), template only without a domain filter (downloads every PDF).

### D14 — Instagram followers: approximate from search (MVP)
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
- **Chosen:** one codebase and one Docker image, started with different commands. Each becomes its own compose service now and its own k8s Deployment later.

  | Process | Replicas | Consumes | Publishes |
  |---|---|---|---|
  | `api` (Express: OAuth callbacks, health, admin) | N | — | — |
  | `poller` (Gmail) | **1** | — (timer) | `email.received` |
  | `worker:extract` | N | `email.received` | `casting.created`, `casting.changed` |
  | `worker:research` | N | `casting.created` | `brand.researched` |
  | `worker:notify` | N | `casting.*`, `brand.researched` | — (Telegram sendMessage) |
  | `bot` (Telegram long polling: `/start <code>`, replies) | **1** | — | — |

- One queue per step, so failures and retries are isolated; each queue gets a dead-letter queue.
- **Alternatives:** single process (no separate scaling; whole app forced to 1 replica), separate services/repos (too much overhead).

### D17 — Telegram delivery: two linked messages
- **Chosen:**
  1. **Casting card** sent as soon as extraction finishes (kind, brand, date, slots, place + map link, contact, client, notes, booker).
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
      LinkTelegramChat/     # D12
    Infrastructure/
      Entrypoints/  Consumer/ (RabbitMQ dispatcher)  Http/ (OAuth callback, health)  Bot/ (Telegram updates)
      Sources/      Gmail/  BookingPdf/  Anthropic/  Telegram/  Storage/ (Prisma)  Messaging/ (RabbitMQ)
      IoC/          config, wiring, adapters: api, poller, worker, bot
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
- **Compose:** `npm run infra:up` starts Postgres 18 + RabbitMQ 4 for local development; `docker compose --profile app up --build` runs migrate + api + poller + worker + bot from one image with `NODE_ENV=production`.
- **Samples:** real casting PDFs are git-ignored (personal data); commit only anonymised `*.anon.pdf`.
- **Not done in the scaffold:** use cases, Gmail, Anthropic, Telegram and PDF integrations; their SDKs (`googleapis`, `@anthropic-ai/sdk`, `grammy`, `pdf-parse`) get installed with the code that uses them.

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

- `models` — id, name, timezone, language (default `en`), telegram_chat_id, google_refresh_token (encrypted), gmail_history_id
- `agencies` — id, name, email_domain (e.g. `fashionmodel.it`), template
- `booking_agents` — id, agency_id, name, email(s); upsert
- `brands` — id, name, normalized_name, website, instagram_handle, research jsonb, researched_at; upsert
- `castings` — id, model_id, booking_agent_id, brand_id?, kind (`request|go_see`), job_type?, date_from, date_to, place, client, contact, ask_for, note_raw, notes jsonb, status flags, pdf_build_at, status (`active|cancelled`), research_status
- `casting_slots` — casting_id, slot_no, starts_at, ends_at
- `source_emails` — gmail_message_id (unique), model_id, body, pdf blob/path, received_at; linked to the castings it created or changed

---

## 7. Open questions & TODO

- **TODO — Calendar (deferred by user).** Options on the table:
  A) Google Calendar API, adding the `calendar.events` scope to the Gmail sign-in (recommended: same token, events can be updated or deleted);
  B) `.ics` subscription feed (needs a public URL; slow Google refresh);
  C) `.ics` file sent in Telegram (manual, can't update).
  Slots are alternatives (D19) → one event per casting, alternative time in the description.
- **Known gap — plain-email cancellations and updates (accepted for now).** The poller only reads emails with a PDF (D13). A cancellation or change sent as a plain email ("Rosso Prezioso cancelled", "moved to 15:00") is **not detected**; the model must handle it manually. Possible fix later: a Haiku classifier for `@fashionmodel.it` emails without a PDF → `{ action: cancel|update|other, refers_to }` → Telegram alert replying to the matching casting card (alert only, per D11).
- **Known gap — no test strategy (accepted for now).** Proposed plan, kept for later:

  | Part | Proposed test |
  |---|---|
  | PDF parser | saved sample PDFs in `samples/` + expected JSON, `vitest` unit tests (highest priority) |
  | Note extraction (Haiku) | recorded responses for unit tests + manual live check `npm run eval:notes` |
  | Research agent | manual live smoke check on 3–5 known brands, checking structure only |
  | Queues + DB | Testcontainers (Postgres + RabbitMQ): fake `email.received` → casting row + `casting.created` |
  | Gmail / Telegram | behind interfaces, faked in tests |

  CI would run only deterministic + Testcontainers tests; live LLM checks are manual (they use API credit).
- **`UNCHECKED` / `UNLOCKED` — skipped for now.** Not parsed, not shown, not a D11 change trigger. The raw PDF is stored (D7), so they can be backfilled if they turn out to matter.
- **Go-see sample:** need a go-see PDF to confirm its header and fields.
- **More samples:** collect several PDFs (different bookers, notes, two-slot cases) into a `samples/` folder for parser tests.
- **TODO — Kubernetes deployment** (after the MVP): manifests or Helm for app processes, Postgres, RabbitMQ; secrets; singleton poller/bot; see D15.
- **TODO — Exact Instagram followers via Apify** (≈ $0.002/profile): implement `instagram_profile` with Apify's official Instagram Profile Scraper; set `source: "apify"`. See D14.
- **TODO — LLM fallback for unknown PDF templates**, only when a second agency/template appears (D20). Fields extracted this way are marked "unverified" on the card.
- **Verified 2026-12-21:** Haiku 5.5 supports the web search tool (docs list `claude-haiku-5-5`); `arnavmq` 0.18.1 is maintained (bringg, updated Oct 2026); Prisma 7 uses the query compiler — no query-engine binary at runtime (D23).
- **Still to verify:** Google's current rules for unverified apps with `gmail.readonly` (D6), when connecting Gmail.

## 8. Risks

- Instagram blocks logged-out scraping; follower counts may be stale or unavailable.
- Brand sites may need JavaScript to render images → upgrade path: Claude Agent SDK + Playwright.
- Google OAuth 7-day token expiry while the app is in Testing.
- Wrong brand resolution → wrong research sent to the model (mitigated by confidence threshold).
- Booking-software template changes break the deterministic parser → no parser tests yet (known gap); mitigated by the admin alert on the first failed PDF (D24); later: tests against samples, LLM fallback.
- Laptop runtime (D15): nothing runs while it sleeps → castings arrive late (not lost).
- Stored Google refresh tokens can read the model's whole inbox → encrypt at rest, even locally.
- Cancellations/updates sent as plain emails are missed (known gap, see section 7) → the model keeps stale castings.
- Pay-as-you-go credit runs out → API errors; the worker must treat it as retryable, not crash.
