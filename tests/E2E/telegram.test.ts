import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "@jest/globals";
import { createTestDatabase, type TestDatabase } from "../support/database/createTestDatabase.js";
import { buildPdf } from "../support/pdf/buildPdf.js";
import { bookingLines } from "../support/pdf/fashionLines.js";
import { runBin, spawnBin } from "../support/process/spawnBin.js";
import { startTelegramStub, type TelegramStub } from "../support/telegram/startTelegramStub.js";

// Sign up through the real `bot` process, then ingest a PDF and get its card (M2). Telegram is a local stub.

const CHAT = 7_000_000_001;
const ADMIN_CHAT = "-100200";

let database: TestDatabase;
let telegram: TelegramStub;
let folder: string;
let modelId: string;
let agencyButton: string;
let env: Record<string, string>;

beforeAll(async () => {
    database = await createTestDatabase();
    folder = await mkdtemp(join(tmpdir(), "telegram-e2e-"));
    await writeFile(join(folder, "booking.pdf"), buildPdf([bookingLines()]));
    await writeFile(join(folder, "invoice.pdf"), buildPdf([["Invoice 42"]]));
});
beforeEach(async () => {
    await database.clear();
    telegram = await startTelegramStub();
    env = {
        DATABASE_URL: database.url,
        TELEGRAM_BOT_TOKEN: "123:test-token",
        TELEGRAM_API_URL: telegram.url,
        ADMIN_TELEGRAM_CHAT_ID: ADMIN_CHAT,
        BOT_PASSWORD: "open sesame",
    };
    expect((await runBin("seed", [], env)).exitCode).toBe(0);
    const { id: agencyId } = await database.db.agency.findFirstOrThrow();
    agencyButton = `agency:${agencyId}`;
    const model = { name: "Test Model", agencyId, gmailAddress: "test.model@gmail.com" };
    modelId = (await database.db.fashionModel.create({ data: model })).id;
});
afterEach(() => telegram.close());

afterAll(async () => {
    await database.close();
    await rm(folder, { recursive: true, force: true });
});

const ingest = (file: string) => runBin("ingest", [join(folder, file), "--model", modelId, "--skip-llm"], env);

async function waitFor(condition: () => boolean): Promise<void> {
    const deadline = Date.now() + 20_000;

    while (!condition()) {
        if (Date.now() > deadline) {
            throw new Error("Timed out");
        }

        await new Promise((resolve) => setTimeout(resolve, 20));
    }
}

/** Runs the bot, lets it answer the messages and button taps one by one, stops it and returns its replies. */
async function talkToBot(
    messages: (Parameters<TelegramStub["receive"]>[0] | Parameters<TelegramStub["press"]>[0])[]
): Promise<unknown[]> {
    const bot = spawnBin("bot", [], env);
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
            expect.stringContaining("You're signed up"),
            expect.stringContaining("You're signed up"),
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
        telegram.receive({ chatId: -5, text: "/start", chatType: "group" });
        telegram.receive({ chatId: -5, text: "open sesame", chatType: "group" });
        // Updates are handled in order, so this reply shows that the earlier messages got none.
        const replies = await talkToBot([{ chatId: -5, text: "/chatid", chatType: "group" }]);

        expect(replies).toEqual(["-5"]);
        await expect(database.db.fashionModel.count({ where: { telegramChatId: null } })).resolves.toBe(1);
    });

    test("stops with an error when another bot uses the same token", async () => {
        telegram.fail("getUpdates", { code: 409, description: "Conflict: terminated by other getUpdates request" });
        const bot = spawnBin("bot", [], env);
        expect(await once(bot, "close")).toEqual([1, null]);
    });

    test("stops cleanly while Telegram is unreachable", async () => {
        const bot = spawnBin("bot", [], { ...env, TELEGRAM_API_URL: "http://127.0.0.1:1" });
        const closed = once(bot, "close");
        let log = "";
        bot.stdout?.on("data", (chunk: Buffer) => (log += chunk.toString()));
        await waitFor(() => log.includes('"Started"'));
        bot.kill("SIGTERM");
        expect(await closed).toEqual([0, null]);
        expect(log).not.toContain("test-token");
    });
});

describe("ingest", () => {
    test("sends the card once; notify sends a card that came before the model had a chat", async () => {
        const run = await ingest("booking.pdf");
        expect(run.exitCode).toBe(0);
        expect(telegram.sent).toEqual([]);
        const [{ castingId }] = JSON.parse(run.output[0] ?? "") as [{ castingId: string }];

        await database.db.fashionModel.update({ where: { id: modelId }, data: { telegramChatId: BigInt(CHAT) } });
        await expect(runBin("notify", [castingId], env)).resolves.toMatchObject({ output: ["sent"] });
        await expect(runBin("notify", [castingId], env)).resolves.toMatchObject({ output: ["already_sent"] });
        expect(telegram.sent).toMatchObject([{ chat_id: CHAT, text: expect.stringContaining("<b>MDP SRL</b>") }]);
    });

    test("sends the card of a new casting to the model's chat", async () => {
        await database.db.fashionModel.update({ where: { id: modelId }, data: { telegramChatId: BigInt(CHAT) } });
        await expect(ingest("booking.pdf")).resolves.toMatchObject({ exitCode: 0 });
        expect(telegram.sent).toMatchObject([{ chat_id: CHAT }]);
        await expect(database.db.casting.findFirstOrThrow()).resolves.toMatchObject({ telegramMessageId: 101n });
    });

    test("alerts the admin chat about a PDF that is not a casting", async () => {
        await expect(ingest("invoice.pdf")).resolves.toMatchObject({ exitCode: 1 });
        expect(telegram.sent).toMatchObject([{ chat_id: ADMIN_CHAT, text: expect.stringContaining("PDF rejected") }]);
    });
});
