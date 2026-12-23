import { afterEach, beforeEach, describe, expect, test } from "@jest/globals";
import {
    BrandPhoto,
    CompanyKind,
    FollowersSource,
    PhotoKind,
} from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { createTelegramApi } from "../../../../../src/Infrastructure/Sources/Telegram/createTelegramApi.js";
import { researchReplyHtml } from "../../../../../src/Infrastructure/Sources/Telegram/researchReplyHtml.js";
import { TelegramResearchMessenger } from "../../../../../src/Infrastructure/Sources/Telegram/TelegramResearchMessenger.js";
import { brandFacts, brandResearch } from "../../../../support/brandData.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { startTelegramStub, TelegramStub } from "../../../../support/telegram/startTelegramStub.js";

const shop: BrandPhoto = { url: "https://vela.example/shop.jpg", kind: PhotoKind.Ecomm };
const campaign: BrandPhoto = { url: "https://vela.example/summer.jpg", kind: PhotoKind.Campaign };

describe("researchReplyHtml", () => {
    test("shows everything that was found", () => {
        expect(researchReplyHtml("Vela", brandResearch())).toBe(
            [
                "🔎 <b>Vela</b> (VEH-lah)",
                "Since 1998",
                "👗 Linen knitwear",
                "👥 Women who sail",
                '📷 <a href="https://www.instagram.com/vela/">@vela</a> · ≈12K followers (approx.)',
                '🌐 <a href="https://vela.example/">Official site</a>',
            ].join("\n")
        );
    });

    test("leaves out what was not found", () => {
        const facts = brandFacts({
            pronunciation: null,
            foundedYear: null,
            audience: null,
            specialisation: null,
            website: null,
            instagramHandle: null,
            instagramFollowers: null,
        });
        expect(researchReplyHtml("Vela", { facts, photos: [] })).toBe("🔎 <b>Vela</b>\nNo reference photos found.");
    });

    test("shows an agency's clients, a company's brands and an exact follower count", () => {
        const facts = brandFacts({
            companyKind: CompanyKind.CastingAgency,
            castsFor: ["Alpha", "Beta"],
            ownBrands: [{ name: "Gamma", website: null }],
            instagramFollowers: { count: 12_345, source: FollowersSource.Apify, asOf: new Date() },
        });
        const html = researchReplyHtml("Vela", brandResearch({ facts }));
        expect(html).toContain("Casting agency · Since 1998");
        expect(html).toContain("Has cast for: Alpha, Beta");
        expect(html).toContain("Its brands: Gamma");
        expect(html).toContain("· 12,345 followers\n");
    });

    test.each([
        [[shop], "No campaign photos found."],
        [[campaign], "No online shop photos found."],
        [null, "No reference photos found."],
    ])("says which photos are missing (%#)", (photos, line) => {
        expect(researchReplyHtml("Vela", brandResearch({ photos }))).toContain(line);
    });

    test("escapes text and stays within Telegram's limit", () => {
        const long = "<&".repeat(3000);
        const facts = brandFacts({ audience: long, specialisation: long });
        const html = researchReplyHtml("A<B", brandResearch({ facts }));
        expect(html).toContain("<b>A&lt;B</b>");
        // The limit counts the text after Telegram has read the HTML.
        expect(html.replaceAll(/&\w+;/g, "x").replaceAll(/<[^>]*>/g, "").length).toBeLessThan(4096);
    });

    test("says that a brand could not be researched", () => {
        expect(researchReplyHtml("Vela", null)).toBe("🔎 Sorry, I couldn't research <b>Vela</b>.");
    });
});

describe("TelegramResearchMessenger", () => {
    let telegram: TelegramStub;

    beforeEach(async () => {
        telegram = await startTelegramStub();
    });
    afterEach(() => telegram.close());

    const send = (photos: readonly BrandPhoto[]) =>
        new TelegramResearchMessenger(
            createTelegramApi({ token: "123:secret-token", apiUrl: telegram.url }),
            new SilentLogger()
        ).sendResearch({ chatId: 42, cardMessageId: 7, brandName: "Vela", research: brandResearch({ photos }) });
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
            { method: "sendMessage", payload: { ...reply, parse_mode: "HTML" } },
        ]);
    });

    test("sends a single photo on its own, and no photo at all when there is none", async () => {
        await send([shop]);
        await send([]);
        expect(methods()).toEqual(["sendPhoto", "sendMessage", "sendMessage"]);
    });

    test("when Telegram refuses the album, sends the photos one by one and says what is missing", async () => {
        const refused = { code: 400, description: "Bad Request: failed to get HTTP URL content" };
        telegram.fail("sendMediaGroup", refused);
        await send([shop, campaign]);
        expect(methods()).toEqual(["sendMediaGroup", "sendPhoto", "sendPhoto", "sendMessage"]);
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
