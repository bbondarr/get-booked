import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, test } from "@jest/globals";
import { BrandPhoto, PhotoKind } from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { createTelegramApi } from "../../../../../src/Infrastructure/Sources/Telegram/createTelegramApi.js";
import { TelegramMessenger } from "../../../../../src/Infrastructure/Sources/Telegram/TelegramMessenger.js";
import { brandResearch } from "../../../../support/brandData.js";
import { castingCard } from "../../../../support/castingCard.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { startTelegramStub, TelegramStub } from "../../../../support/telegram/startTelegramStub.js";

const TOKEN = "123:secret-token";

let telegram: TelegramStub;

beforeEach(async () => {
    telegram = await startTelegramStub();
});
afterEach(() => telegram.close());

const messenger = ({
    apiUrl = telegram.url,
    adminChatId = "-100",
}: { apiUrl?: string; adminChatId?: string | null } = {}) =>
    new TelegramMessenger(createTelegramApi({ token: TOKEN, apiUrl }), adminChatId, new SilentLogger());

describe("sendCard", () => {
    test("sends the card as HTML without a preview and returns the message id", async () => {
        await expect(messenger().sendCard(42, castingCard())).resolves.toBe(101);
        expect(telegram.sent).toMatchObject([
            { chat_id: 42, parse_mode: "HTML", link_preview_options: { is_disabled: true } },
        ]);
    });

    test("fails without exposing the message when Telegram refuses it", async () => {
        telegram.fail("sendMessage", { code: 403, description: "Forbidden: bot was blocked by the user" });
        const error: unknown = await messenger()
            .sendCard(42, castingCard())
            .catch((e: unknown) => e);
        expect(error).toMatchObject({ message: expect.stringContaining("bot was blocked") });
        expect(inspect(error, { depth: 9 })).not.toContain("Rosso Prezioso");
    });

    test("fails without exposing the token when Telegram cannot be reached", async () => {
        const offline = messenger({ apiUrl: "http://127.0.0.1:1" });
        const error: unknown = await offline.sendCard(42, castingCard()).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(Error);
        expect(inspect(error, { depth: 9, showHidden: true })).not.toContain("secret-token");
    });
});

describe("sendAlert", () => {
    test("says what failed, why and where", async () => {
        await messenger().sendAlert({ step: "PDF rejected", reference: "Email m1", error: new Error("no template") });
        expect(telegram.sent).toMatchObject([{ chat_id: "-100", text: "⚠️ PDF rejected\nno template\nEmail m1" }]);
    });

    test("never throws", async () => {
        telegram.fail("sendMessage", { code: 400, description: "Bad Request: chat not found" });
        await expect(messenger().sendAlert({ step: "s", reference: "r", error: "e" })).resolves.toBeUndefined();
    });

    test("only logs without an admin chat", async () => {
        await messenger({ adminChatId: null }).sendAlert({ step: "s", reference: "r", error: "e" });
        expect(telegram.calls).toEqual([]);
    });
});

describe("sendReconnectRequest", () => {
    test("sends the model a button that opens the link", async () => {
        await messenger().sendReconnectRequest(42, "https://accounts.example/link");
        expect(telegram.sent).toMatchObject([
            {
                chat_id: 42,
                text: expect.stringContaining("can't read your Gmail"),
                reply_markup: { inline_keyboard: [[{ text: "Connect Gmail", url: "https://accounts.example/link" }]] },
            },
        ]);
    });
});

describe("sendResearch", () => {
    const shop: BrandPhoto = { url: "https://vela.example/shop.jpg", kind: PhotoKind.Ecomm };
    const campaign: BrandPhoto = { url: "https://vela.example/summer.jpg", kind: PhotoKind.Campaign };
    const send = (photos: readonly BrandPhoto[]) =>
        messenger().sendResearch({
            chatId: 42,
            cardMessageId: 7,
            brandName: "Vela",
            research: brandResearch({ photos }),
        });
    const methods = () => telegram.calls.map(({ method }) => method);
    const reply = { chat_id: 42, reply_parameters: { message_id: 7, allow_sending_without_reply: true } };

    test("sends the album silently, then the summary, both as replies to the card", async () => {
        await expect(send([shop, { ...campaign, ownBrand: "Alpina" }])).resolves.toBe(101);
        expect(telegram.calls).toMatchObject([
            {
                method: "sendMediaGroup",
                payload: {
                    ...reply,
                    disable_notification: true,
                    media: [
                        { type: "photo", media: shop.url, caption: "Online shop" },
                        { type: "photo", media: campaign.url, caption: "Alpina · Campaign" },
                    ],
                },
            },
            {
                method: "sendRichMessage",
                payload: { ...reply, rich_message: { html: expect.stringContaining("Vela") } },
            },
        ]);
    });

    test("sends a single photo on its own, and no photo at all when there is none", async () => {
        await send([shop]);
        await send([]);
        expect(methods()).toEqual(["sendPhoto", "sendRichMessage", "sendRichMessage"]);
    });

    test("when Telegram refuses the album, sends the photos one by one and says what is missing", async () => {
        const refused = { code: 400, description: "Bad Request: failed to get HTTP URL content" };
        telegram.fail("sendMediaGroup", refused);
        await send([shop, campaign]);
        expect(methods()).toEqual(["sendMediaGroup", "sendPhoto", "sendPhoto", "sendRichMessage"]);
        expect(telegram.sent[0]?.["text"]).not.toContain("found");

        telegram.fail("sendPhoto", refused);
        await send([shop, campaign]);
        expect(telegram.sent[1]?.["text"]).toContain("No reference photos found.");
    });

    test("sends nothing on a temporary error, so that a retry repeats nothing", async () => {
        telegram.fail("sendMediaGroup", { code: 500, description: "Internal Server Error" });
        await expect(send([shop, campaign])).rejects.toThrow("Internal Server Error");
        expect(telegram.sent).toEqual([]);
    });
});
