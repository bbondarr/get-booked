import { describe, expect, test } from "@jest/globals";
import {
    BrandPhoto,
    CompanyKind,
    FollowersSource,
    PhotoKind,
} from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { researchReplyHtml } from "../../../../../src/Infrastructure/Sources/Telegram/researchReplyHtml.js";
import { brandFacts, brandResearch } from "../../../../support/brandData.js";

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
