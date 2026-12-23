import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, test } from "@jest/globals";
import { createTelegramApi } from "../../../../../src/Infrastructure/Sources/Telegram/createTelegramApi.js";
import { TelegramAdminAlerts } from "../../../../../src/Infrastructure/Sources/Telegram/TelegramAdminAlerts.js";
import { TelegramCastingMessenger } from "../../../../../src/Infrastructure/Sources/Telegram/TelegramCastingMessenger.js";
import { castingCard } from "../../../../support/castingCard.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { startTelegramStub, type TelegramStub } from "../../../../support/telegram/startTelegramStub.js";

const TOKEN = "123:secret-token";

let telegram: TelegramStub;

beforeEach(async () => {
    telegram = await startTelegramStub();
});
afterEach(() => telegram.close());

const api = (apiUrl = telegram.url) => createTelegramApi({ token: TOKEN, apiUrl });

describe("TelegramCastingMessenger", () => {
    test("sends the card as HTML without a preview and returns the message id", async () => {
        await expect(new TelegramCastingMessenger(api()).sendCard(42, castingCard())).resolves.toBe(101);
        expect(telegram.sent).toMatchObject([
            { chat_id: 42, parse_mode: "HTML", link_preview_options: { is_disabled: true } },
        ]);
    });

    test("fails without exposing the message when Telegram refuses it", async () => {
        telegram.fail("sendMessage", { code: 403, description: "Forbidden: bot was blocked by the user" });
        const error: unknown = await new TelegramCastingMessenger(api())
            .sendCard(42, castingCard())
            .catch((e: unknown) => e);
        expect(error).toMatchObject({ message: expect.stringContaining("bot was blocked") });
        expect(inspect(error, { depth: 9 })).not.toContain("Rosso Prezioso");
    });

    test("fails without exposing the token when Telegram cannot be reached", async () => {
        const offline = new TelegramCastingMessenger(api("http://127.0.0.1:1"));
        const error: unknown = await offline.sendCard(42, castingCard()).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(Error);
        expect(inspect(error, { depth: 9, showHidden: true })).not.toContain("secret-token");
    });
});

describe("TelegramAdminAlerts", () => {
    test("says what failed, why and where", async () => {
        const alerts = new TelegramAdminAlerts(api(), "-100", new SilentLogger());
        await alerts.send({ step: "PDF rejected", reference: "Email m1", error: new Error("no template") });
        expect(telegram.sent).toMatchObject([{ chat_id: "-100", text: "⚠️ PDF rejected\nno template\nEmail m1" }]);
    });

    test("never throws", async () => {
        telegram.fail("sendMessage", { code: 400, description: "Bad Request: chat not found" });
        const alerts = new TelegramAdminAlerts(api(), "-100", new SilentLogger());
        await expect(alerts.send({ step: "s", reference: "r", error: "e" })).resolves.toBeUndefined();
    });
});
