import { once } from "node:events";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "@jest/globals";
import { PrismaCastingStore } from "../../src/Infrastructure/Sources/Storage/PrismaCastingStore.js";
import { incomingEmail, newCasting } from "../support/castingData.js";
import { createTestDatabase, TestDatabase } from "../support/database/createTestDatabase.js";
import { createTestBroker, TestBroker } from "../support/messaging/createTestBroker.js";
import { AppPart, BinName, runBin, spawnApp } from "../support/process/spawnBin.js";
import { ChatType, startTelegramStub, TelegramStub } from "../support/telegram/startTelegramStub.js";
import { waitFor } from "../support/waitFor.js";

// Sign up through the real bot, and `npm run notify` (M2). Telegram is a local stub.

const CHAT = 7_000_000_001;
/** Of the model that exists before each test. */
const MODEL_CHAT = 7_000_000_002;
const ADMIN_CHAT = "-100200";

let database: TestDatabase;
let broker: TestBroker;
let telegram: TelegramStub;
let modelId: string;
let agencyButton: string;
let env: Record<string, string>;

beforeAll(async () => {
    [database, broker] = await Promise.all([createTestDatabase(), createTestBroker()]);
});
beforeEach(async () => {
    await database.clear();
    telegram = await startTelegramStub();
    env = {
        DATABASE_URL: database.url,
        RABBITMQ_URL: broker.url,
        TELEGRAM_BOT_TOKEN: "123:test-token",
        TELEGRAM_API_URL: telegram.url,
        ADMIN_TELEGRAM_CHAT_ID: ADMIN_CHAT,
        BOT_PASSWORD: "open sesame",
        // The bot needs them for the connect link; nothing here opens it.
        GOOGLE_CLIENT_ID: "test-client",
        GOOGLE_CLIENT_SECRET: "test-secret",
        GOOGLE_REDIRECT_URI: "http://localhost:3000/oauth/google/callback",
        TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    };
    expect((await runBin(BinName.Seed, [], env)).exitCode).toBe(0);
    const { id: agencyId } = await database.db.agency.findFirstOrThrow();
    agencyButton = `agency:${agencyId}`;
    const model = {
        name: "Test Model",
        agencyId,
        gmailAddress: "test.model@gmail.com",
        telegramChatId: BigInt(MODEL_CHAT),
    };
    modelId = (await database.db.fashionModel.create({ data: model })).id;
});
afterEach(() => telegram.close());

afterAll(async () => {
    await Promise.all([database.close(), broker.close()]);
});

/** Runs the bot, lets it answer the messages and button taps one by one, stops it and returns its replies. */
async function talkToBot(
    messages: (Parameters<TelegramStub["receive"]>[0] | Parameters<TelegramStub["press"]>[0])[]
): Promise<unknown[]> {
    const bot = spawnApp([AppPart.Bot], env);
    const closed = once(bot, "close");
    const before = telegram.sent.length;

    try {
        for (const [index, message] of messages.entries()) {
            if ("data" in message) {
                telegram.press(message);
            } else {
                telegram.receive(message);
            }

            await waitFor(() => telegram.sent.length === before + index + 1);
        }

        bot.kill("SIGTERM");
        expect(await closed).toEqual([0, null]);
    } finally {
        bot.kill("SIGKILL");
    }

    return telegram.sent.slice(before).map((message) => message["text"]);
}

describe("bot", () => {
    test("signs up with password, agency and Gmail address", async () => {
        const replies = await talkToBot([
            { chatId: CHAT, text: "/start" },
            { chatId: CHAT, text: "let me in" },
            { chatId: CHAT, text: "open sesame" },
            { chatId: CHAT, data: agencyButton },
            { chatId: CHAT, text: "someone@example.com" },
            { chatId: CHAT, text: "Test.Model@gmail.com" },
            { chatId: CHAT, text: "someone@gmail.com" },
            { chatId: CHAT, text: "/start" },
        ]);

        expect(replies).toEqual([
            expect.stringContaining("send me the password"),
            expect.stringContaining("not right"),
            expect.stringContaining("Which agency"),
            expect.stringContaining("What is your Gmail address"),
            expect.stringContaining("not a Gmail address"),
            expect.stringContaining("already used"),
            expect.stringContaining("connect your Gmail"),
            expect.stringContaining("connect your Gmail"),
        ]);
        expect(telegram.sent[2]).toMatchObject({
            reply_markup: { inline_keyboard: [[{ text: "Fashion", callback_data: agencyButton }]] },
        });
        expect(telegram.calls.filter(({ method }) => method === "answerCallbackQuery")).toHaveLength(1);
        await expect(
            database.db.fashionModel.findUniqueOrThrow({ where: { telegramChatId: BigInt(CHAT) } })
        ).resolves.toMatchObject({
            name: "Someone",
            timezone: "Europe/Rome",
            language: "en",
            agencyId: agencyButton.slice("agency:".length),
            gmailAddress: "someone@gmail.com",
        });
    });

    test("stays idle without a Google client", async () => {
        const bot = spawnApp([AppPart.Bot], { ...env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" });
        const closed = once(bot, "close");
        let log = "";
        bot.stdout?.on("data", (chunk: Buffer) => (log += chunk.toString()));

        try {
            await waitFor(() => log.includes('"Started"'));
            bot.kill("SIGTERM");
            expect(await closed).toEqual([0, null]);
        } finally {
            bot.kill("SIGKILL");
        }

        expect(log).toContain("bot is idle");
        expect(telegram.calls).toEqual([]);
    });

    test("signs nobody up when no password is configured", async () => {
        env = { ...env, BOT_PASSWORD: "" };
        await expect(talkToBot([{ chatId: CHAT, text: "/start" }])).resolves.toEqual([
            expect.stringContaining("closed"),
        ]);
    });

    test("replies to a tap that Telegram no longer lets the bot answer", async () => {
        telegram.fail("answerCallbackQuery", { code: 400, description: "Bad Request: query is too old" });
        await expect(talkToBot([{ chatId: CHAT, data: agencyButton }])).resolves.toEqual([
            expect.stringContaining("send me the password"),
        ]);
    });

    test("ignores Start and a password sent in a group", async () => {
        telegram.receive({ chatId: -5, text: "/start", chatType: ChatType.Group });
        telegram.receive({ chatId: -5, text: "open sesame", chatType: ChatType.Group });
        // Updates are handled in order, so this reply shows that the earlier messages got none.
        const replies = await talkToBot([{ chatId: -5, text: "/chatid", chatType: ChatType.Group }]);

        expect(replies).toEqual(["-5"]);
        await expect(database.db.fashionModel.count()).resolves.toBe(1);
    });

    test("stops with an error when another bot uses the same token", async () => {
        telegram.fail("getUpdates", { code: 409, description: "Conflict: terminated by other getUpdates request" });
        const bot = spawnApp([AppPart.Bot], env);
        expect(await once(bot, "close")).toEqual([1, null]);
    });

    test("stops cleanly while Telegram is unreachable", async () => {
        const bot = spawnApp([AppPart.Bot], { ...env, TELEGRAM_API_URL: "http://127.0.0.1:1" });
        const closed = once(bot, "close");
        let log = "";
        bot.stdout?.on("data", (chunk: Buffer) => (log += chunk.toString()));
        await waitFor(() => log.includes('"Started"'));
        bot.kill("SIGTERM");
        expect(await closed).toEqual([0, null]);
        expect(log).not.toContain("test-token");
    });
});

describe("notify", () => {
    test("sends the card of a stored casting, once", async () => {
        const { id: agencyId } = await database.db.agency.findFirstOrThrow();
        const store = new PrismaCastingStore(database.db);
        const [castingId = ""] = await store.recordEmail(incomingEmail({ modelId }), [
            newCasting({ modelId, agencyId }),
        ]);
        await expect(runBin(BinName.Notify, [castingId], env)).resolves.toMatchObject({ output: ["sent"] });
        await expect(runBin(BinName.Notify, [castingId], env)).resolves.toMatchObject({ output: ["already_sent"] });
        expect(telegram.sent).toMatchObject([
            { chat_id: MODEL_CHAT, text: expect.stringContaining("<b>Rosso Prezioso</b>") },
        ]);
    });
});
