import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "@jest/globals";
import { brandMessage } from "../support/anthropic/brandMessage.js";
import { startClaudeStub, type ClaudeStub } from "../support/anthropic/startClaudeStub.js";
import { createTestDatabase, type TestDatabase } from "../support/database/createTestDatabase.js";
import { createTestBroker, type TestBroker } from "../support/messaging/createTestBroker.js";
import { buildPdf } from "../support/pdf/buildPdf.js";
import { bookingLines, dayPlanLines } from "../support/pdf/fashionLines.js";
import { runBin, type BinResult } from "../support/process/spawnBin.js";
import { startWorker, type RunningWorker } from "../support/process/startWorker.js";
import { startHangingServer } from "../support/startHangingServer.js";
import { startTelegramStub, type TelegramStub } from "../support/telegram/startTelegramStub.js";
import { waitFor } from "../support/waitFor.js";

// `npm run ingest` and the worker as real processes, from PDF file to Telegram card, through a real RabbitMQ (M3).
// Claude and Telegram are local stubs.

const CHAT = 7_000_000_001;
const ADMIN_CHAT = "-100200";
const EMAILS = "process-casting-email";
const CARDS = "notify-model";

let database: TestDatabase;
let broker: TestBroker;
let claude: ClaudeStub;
let telegram: TelegramStub;
let folder: string;
let modelId: string;
let env: Record<string, string>;
let workers: RunningWorker[];

beforeAll(async () => {
    [database, broker] = await Promise.all([createTestDatabase(), createTestBroker()]);
    folder = await mkdtemp(join(tmpdir(), "casting-e2e-"));
    await writeFile(join(folder, "booking.pdf"), buildPdf([bookingLines()]));
    await writeFile(join(folder, "day-plan.pdf"), buildPdf([dayPlanLines()]));
    await writeFile(join(folder, "invoice.pdf"), buildPdf([["Invoice 42"]]));
});
beforeEach(async () => {
    workers = [];
    await database.clear();
    await broker.clear();
    claude = await startClaudeStub({ body: brandMessage("Rosso Prezioso") });
    telegram = await startTelegramStub();
    env = {
        DATABASE_URL: database.url,
        RABBITMQ_URL: broker.url,
        RETRY_DELAYS_SECONDS: "1,1,1",
        ANTHROPIC_API_KEY: "test-key",
        ANTHROPIC_BASE_URL: claude.url,
        TELEGRAM_BOT_TOKEN: "123:test-token",
        TELEGRAM_API_URL: telegram.url,
        ADMIN_TELEGRAM_CHAT_ID: ADMIN_CHAT,
    };
    expect((await runBin("seed", [], env)).exitCode).toBe(0);
    const model = { name: "Test Model", telegramChatId: BigInt(CHAT) };
    modelId = (await database.db.fashionModel.create({ data: model })).id;
});
afterEach(async () => {
    await Promise.all(workers.map((worker) => worker.kill()));
    await Promise.all([claude.close(), telegram.close()]);
});
afterAll(async () => {
    await Promise.all([database.close(), broker.close()]);
    await rm(folder, { recursive: true, force: true });
});

const ingest = (file: string, ...args: string[]): Promise<BinResult> =>
    runBin("ingest", [join(folder, file), "--model", modelId, ...args], env);

async function start(overrides: Record<string, string> = {}): Promise<RunningWorker> {
    const worker = await startWorker({ ...env, ...overrides });
    workers.push(worker);

    return worker;
}

const cards = () => telegram.sent.filter((message) => message["chat_id"] === CHAT);
const alerts = () => telegram.sent.filter((message) => message["chat_id"] === ADMIN_CHAT);
const emailsStored = async (count: number) => waitFor(async () => (await database.db.sourceEmail.count()) === count);
const calls = (method: string) => telegram.calls.filter((call) => call.method === method).length;

const CLAUDE_DOWN = {
    status: 401,
    body: { type: "error", error: { type: "authentication_error", message: "invalid key" } },
};

describe("seed", () => {
    test("can run again; creates agencies and no models", async () => {
        await expect(runBin("seed", [], env)).resolves.toMatchObject({ exitCode: 0, output: [] });
        await expect(database.db.agency.count()).resolves.toBe(1);
        await expect(database.db.fashionModel.count()).resolves.toBe(1); // The one from beforeEach.
    });
});

describe("ingest", () => {
    test("publishes the email; the worker stores the casting and sends its card once", async () => {
        const worker = await start();
        const run = await ingest("booking.pdf");
        expect(run).toMatchObject({ exitCode: 0, output: [expect.stringMatching(/^file:[0-9a-f]{64}$/)] });
        await waitFor(() => cards().length === 1);
        expect(cards()[0]).toMatchObject({ text: expect.stringContaining("<b>Rosso Prezioso</b>") });
        await waitFor(async () => (await database.db.casting.findFirst())?.telegramMessageId === 101n);

        await ingest("booking.pdf");
        await waitFor(() => worker.log().includes("Casting card already sent"));
        expect(cards()).toHaveLength(1);
        expect(claude.requestCount).toBe(1);
        await expect(database.db.casting.findMany({ include: { brand: true } })).resolves.toMatchObject([
            { modelId, client: "MDP SRL", brand: { name: "Rosso Prezioso" } },
        ]);
        await expect(worker.stop()).resolves.toBe(0);
    });

    test("a second email with the same day plan creates no new castings", async () => {
        await start();
        await ingest("day-plan.pdf");
        await ingest("day-plan.pdf", "--message-id", "another-email");
        await emailsStored(2);
        await expect(database.db.casting.count()).resolves.toBe(2);
        await waitFor(() => cards().length === 2);
    });

    test("SKIP_LLM uses the client as brand without calling Claude", async () => {
        await start({ SKIP_LLM: "true" });
        await ingest("booking.pdf");
        await waitFor(() => cards().length === 1);
        expect(cards()[0]).toMatchObject({ text: expect.stringContaining("<b>MDP SRL</b>") });
        expect(claude.requestCount).toBe(0);
    });

    test("fails when RabbitMQ is unreachable", async () => {
        env = { ...env, RABBITMQ_URL: "amqp://127.0.0.1:1" };
        await expect(ingest("booking.pdf")).resolves.toMatchObject({ exitCode: 1, output: [] });
    });

    test.each([
        ["an unknown sender", "booking.pdf", ["--from", "someone@example.com"], "No agency"],
        ["a PDF that is not a casting", "invoice.pdf", [], "does not match"],
    ])("rejects %s without retrying, and alerts the admin", async (_name, file, args, reason) => {
        await start();
        await ingest(file, ...args);
        await waitFor(() => alerts().length === 1);
        expect(alerts()[0]).toMatchObject({ text: expect.stringMatching(new RegExp(`PDF rejected[^]*${reason}`)) });
        await expect(broker.peek(`${EMAILS}.dead`)).resolves.toMatchObject([
            { properties: { headers: { "x-failed-attempts": 1, "x-error": expect.stringContaining(reason) } } },
        ]);
        await expect(database.db.sourceEmail.count()).resolves.toBe(0);
    });
});

describe("failures", () => {
    test("retries a temporary error until it works", async () => {
        const worker = await start();
        claude.reply(CLAUDE_DOWN);
        await ingest("booking.pdf");
        await waitFor(() => worker.log().includes("will be retried"));
        await expect(database.db.sourceEmail.count()).resolves.toBe(0);

        claude.reply({ body: brandMessage("Rosso Prezioso") });
        await waitFor(() => cards().length === 1);
        expect(alerts()).toEqual([]);
        await expect(broker.peek(`${EMAILS}.dead`)).resolves.toEqual([]);
    });

    test("after 3 retries, moves the message to the dead-letter queue and alerts the admin once", async () => {
        claude.reply(CLAUDE_DOWN);
        await start();
        await ingest("booking.pdf");
        await waitFor(() => alerts().length > 0);
        expect(claude.requestCount).toBe(4);
        expect(alerts()).toMatchObject([{ text: expect.stringContaining("Casting failed") }]);
        await expect(broker.peek(`${EMAILS}.dead`)).resolves.toMatchObject([
            { properties: { headers: { "x-failed-attempts": 4 } } },
        ]);
    });

    test("a card that cannot be sent is retried on its own; the casting stays stored", async () => {
        telegram.fail("sendMessage", { code: 500, description: "Internal Server Error" });
        const worker = await start();
        await ingest("booking.pdf");
        await waitFor(async () => (await broker.peek(`${CARDS}.dead`)).length === 1);
        expect(calls("sendMessage")).toBeGreaterThanOrEqual(4);
        expect(claude.requestCount).toBe(1);
        expect(worker.log()).not.toContain("test-token");
        await expect(database.db.casting.count()).resolves.toBe(1);
    });

    test("a message that is not even JSON goes to the dead-letter queue", async () => {
        await start();
        await broker.put(CARDS, "{broken");
        await waitFor(async () => (await broker.peek(`${CARDS}.dead`)).length === 1);
    });
});

describe("restarts", () => {
    test("keeps an email that is published while no worker has ever run", async () => {
        await ingest("booking.pdf");
        await expect(broker.peek(EMAILS)).resolves.toHaveLength(1);
        await start();
        await waitFor(() => cards().length === 1);
    });

    test("a worker killed in the middle of an email loses nothing", async () => {
        // Claude answers so slowly that the kill lands while the email is being processed.
        const hanging = await startHangingServer();
        const first = await start({ ANTHROPIC_BASE_URL: hanging.url });
        await ingest("booking.pdf");
        await waitFor(() => hanging.requests() > 0);
        await first.kill();
        await hanging.close();
        await expect(database.db.casting.count()).resolves.toBe(0);

        await start();
        await waitFor(() => cards().length === 1);
        await expect(database.db.casting.count()).resolves.toBe(1);
    });

    test("cards wait while Telegram is not configured, and are sent later", async () => {
        const first = await start({ TELEGRAM_BOT_TOKEN: "" });
        await ingest("booking.pdf");
        await waitFor(async () => (await broker.peek(CARDS)).length === 1);
        await expect(first.stop()).resolves.toBe(0);

        await start();
        await waitFor(() => cards().length === 1);
    });

    test("the worker carries on after losing its connection to RabbitMQ", async () => {
        const worker = await start();
        // The management API lists a new connection only after a moment.
        await waitFor(async () => (await broker.dropConnections()) > 0);
        await ingest("booking.pdf");
        await waitFor(() => cards().length === 1);
        await expect(worker.stop()).resolves.toBe(0);
    });
});
