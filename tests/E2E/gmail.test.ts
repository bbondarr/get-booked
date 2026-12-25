import { once } from "node:events";
import { createServer, AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "@jest/globals";
import { textMessage } from "../support/anthropic/brandMessage.js";
import { ClaudeStub, startClaudeStub } from "../support/anthropic/startClaudeStub.js";
import { extractedFacts } from "../support/brandData.js";
import { createTestDatabase, TestDatabase } from "../support/database/createTestDatabase.js";
import { GoogleStub, startGoogleStub } from "../support/google/startGoogleStub.js";
import { createTestBroker, TestBroker } from "../support/messaging/createTestBroker.js";
import { buildPdf } from "../support/pdf/buildPdf.js";
import { bookingLines } from "../support/pdf/fashionLines.js";
import { AppPart, BinName, runBin, spawnApp } from "../support/process/spawnBin.js";
import { startTelegramStub, TelegramStub } from "../support/telegram/startTelegramStub.js";
import { waitFor } from "../support/waitFor.js";

// From sign-up to a card for an email in Gmail, with nothing run by hand (M4). Google, Claude and Telegram are local stubs.

const CHAT = 7_000_000_001;
const ADMIN_CHAT = "-100200";

let database: TestDatabase;
let broker: TestBroker;
let claude: ClaudeStub;
let telegram: TelegramStub;
let google: GoogleStub;
let port: number;
let env: Record<string, string>;

beforeAll(async () => {
    [database, broker] = await Promise.all([createTestDatabase(), createTestBroker()]);
});
beforeEach(async () => {
    const answer = textMessage(JSON.stringify({ brand_name: "Rosso Prezioso", ...extractedFacts, website: null }));
    [claude, telegram, google, port] = await Promise.all([
        startClaudeStub({ body: answer }),
        startTelegramStub(),
        startGoogleStub(),
        freePort(),
    ]);
    env = {
        ...google.env,
        DATABASE_URL: database.url,
        RABBITMQ_URL: broker.url,
        API_PORT: String(port),
        ANTHROPIC_API_KEY: "test-key",
        ANTHROPIC_BASE_URL: claude.url,
        TELEGRAM_BOT_TOKEN: "123:test-token",
        TELEGRAM_API_URL: telegram.url,
        ADMIN_TELEGRAM_CHAT_ID: ADMIN_CHAT,
        BOT_PASSWORD: "open sesame",
    };
    expect((await runBin(BinName.Seed, [], env)).exitCode).toBe(0);
});
afterEach(() => Promise.all([claude.close(), telegram.close(), google.close()]));
afterAll(() => Promise.all([database.close(), broker.close()]));

async function freePort(): Promise<number> {
    const server = createServer().listen(0);
    await once(server, "listening");
    const { port: free } = server.address() as AddressInfo;
    server.close();
    await once(server, "close");

    return free;
}

/** Runs the app with these parts while `work` runs, then stops it. Returns its log. */
async function withApp(parts: readonly AppPart[], work: () => Promise<void>): Promise<string> {
    const app = spawnApp(parts, env);
    const closed = once(app, "close");
    let log = "";
    app.stdout?.on("data", (chunk: Buffer) => (log += chunk.toString()));

    try {
        await waitFor(() => log.includes('"Started"'));
        await work();
        app.kill("SIGTERM");
        expect(await closed).toEqual([0, null]);
    } catch (error) {
        throw new Error(`Failed with this log:\n${log}`, { cause: error });
    } finally {
        app.kill("SIGKILL");
    }

    return log;
}

async function say(text: string): Promise<void> {
    const before = telegram.sent.length;
    telegram.receive({ chatId: CHAT, text });
    await waitFor(() => telegram.sent.length > before);
}

/** The link under the last message, opened: Google sends the owner back with this code. */
async function giveAccess(code = "good-code"): Promise<{ status: number; page: string }> {
    const { reply_markup: markup } = telegram.sent.at(-1) as {
        reply_markup: { inline_keyboard: { url: string }[][] };
    };
    const consent = new URL(markup.inline_keyboard[0]?.[0]?.url ?? "");
    const callback = new URL(`http://127.0.0.1:${port}/oauth/google/callback`);
    callback.searchParams.set("state", consent.searchParams.get("state") ?? "");
    callback.searchParams.set("code", code);
    const response = await fetch(callback);

    return { status: response.status, page: await response.text() };
}

test("connects Gmail once, sends castings that arrive later, and asks again when access is lost", async () => {
    google.deliver({
        from: "tina@fashionmodel.it",
        pdfs: [{ filename: "old.pdf", bytes: buildPdf([bookingLines()]) }],
    });
    const { id: agencyId } = await database.db.agency.findFirstOrThrow();

    let log = await withApp([AppPart.Api, AppPart.Bot], async () => {
        await say("/start");
        await say("open sesame");
        telegram.press({ chatId: CHAT, data: `agency:${agencyId}` });
        await waitFor(() => telegram.sent.length === 3);
        await say("typo@gmail.com");
        await say("Anna@gmail.com");
        expect(telegram.sent.at(-1)).toMatchObject({ text: expect.stringContaining("connect your Gmail") });

        google.address = "someone@gmail.com";
        await expect(giveAccess()).resolves.toMatchObject({ status: 400, page: expect.stringContaining("different") });
        google.address = "anna@gmail.com";
        await expect(giveAccess("used-code")).resolves.toMatchObject({ status: 400 });
        await expect(giveAccess()).resolves.toMatchObject({ status: 200, page: expect.stringContaining("connected") });
        await say("/start");
        expect(telegram.sent.at(-1)).toMatchObject({ text: expect.stringContaining("You're signed up") });
    });

    // The app is off while the email arrives, like a closed laptop (D15).
    google.deliver({ from: "friend@example.com" });
    google.deliver({
        from: "Tina <tina@fashionmodel.it>",
        pdfs: [{ filename: "Att_GoSee.pdf", bytes: buildPdf([bookingLines()]) }],
    });
    const cards = () => telegram.sent.filter(({ text }) => String(text).includes("via tina"));
    const research = () => telegram.sent.filter(({ text }) => String(text).includes("Since 1998"));
    log += await withApp([AppPart.Poller, AppPart.Worker], () => waitFor(() => research().length > 0));

    expect(cards()).toMatchObject([{ chat_id: CHAT }]);
    await expect(database.db.sourceEmail.findMany()).resolves.toMatchObject([
        { gmailMessageId: "message-3", pdfFilename: "Att_GoSee.pdf" },
    ]);

    google.revoked = true;
    log += await withApp([AppPart.Poller], () =>
        waitFor(() => telegram.sent.some(({ chat_id: chat }) => chat === ADMIN_CHAT))
    );
    expect(telegram.sent.slice(-2)).toMatchObject([
        { chat_id: CHAT, text: expect.stringContaining("can't read your Gmail") },
        { chat_id: ADMIN_CHAT, text: expect.stringContaining("Gmail disconnected") },
    ]);

    expect(log).not.toMatch(/test-refresh-token|test-access-token|test-secret|good-code/);
});
