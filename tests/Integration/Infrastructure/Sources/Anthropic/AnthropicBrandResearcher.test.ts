import { describe, expect, test } from "@jest/globals";
import { BrandFacts, CompanyKind } from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { AnthropicBrandResearcher } from "../../../../../src/Infrastructure/Sources/Anthropic/AnthropicBrandResearcher.js";
import { brandFacts, extractedFacts } from "../../../../support/brandData.js";
import { textMessage } from "../../../../support/anthropic/brandMessage.js";
import { mockAnthropic, MockReply } from "../../../../support/anthropic/mockAnthropic.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";

// The real SDK against mocked HTTP, like AnthropicBrandResolver.test.ts.

const NOW = new Date("2026-12-01T10:00:00Z");
const notes = textMessage("Vela, founded 1998");
const facts = (overrides: object = {}) => textMessage(JSON.stringify({ ...extractedFacts, ...overrides }));

function setUp(...replies: (Record<string, unknown> | MockReply)[]) {
    let next = 0;
    const { client, requests } = mockAnthropic(() => {
        const reply = replies[next++] ?? { status: 500, body: {} };

        return "body" in reply ? (reply as MockReply) : { body: reply };
    });

    return { researcher: new AnthropicBrandResearcher(client, new SilentLogger(), () => NOW), requests };
}

describe("AnthropicBrandResearcher", () => {
    test("searches the web, then extracts the facts without tools", async () => {
        const { researcher, requests } = setUp(notes, facts());

        await expect(researcher.research("Vela")).resolves.toEqual(brandFacts());

        expect(requests).toHaveLength(2);
        expect(requests[0]).toMatchObject({
            model: "claude-haiku-5-5",
            tools: [
                { name: "web_search", max_uses: 6 },
                { name: "web_fetch", max_uses: 4 },
            ],
            messages: [{ role: "user", content: "<brand>Vela</brand>" }],
        });
        expect(requests[0]?.system).toContain("The current date is 2026-12-01.");
        expect(requests[0]?.output_config).not.toHaveProperty("format");
        expect(requests[1]).not.toHaveProperty("tools");
        expect(requests[1]?.messages[0]?.content).toContain("Vela, founded 1998");
    });

    test("continues a paused turn and keeps the text from before the pause", async () => {
        const paused = textMessage("Founded 1998.", { stop_reason: "pause_turn" });
        const { researcher, requests } = setUp(paused, textMessage("Sells linen."), facts());

        await researcher.research("Vela");

        expect(requests[1]?.messages).toEqual([
            { role: "user", content: "<brand>Vela</brand>" },
            { role: "assistant", content: paused["content"] },
        ]);
        expect(requests[2]?.messages[0]?.content).toContain("Founded 1998.\nSells linen.");
    });

    test("gives up on a turn that never stops pausing", async () => {
        const paused = textMessage("", { stop_reason: "pause_turn" });
        const { researcher, requests } = setUp(...Array.from({ length: 10 }, () => paused));
        await expect(researcher.research("Vela")).rejects.toThrow("did not finish");
        expect(requests).toHaveLength(6);
    });

    test("returns null when the company is unknown", async () => {
        const { researcher } = setUp(notes, facts({ identified: false }));
        await expect(researcher.research("Vela")).resolves.toBeNull();
    });

    test.each<[object, Partial<BrandFacts>]>([
        [{ website: "vela.example/it" }, { website: "https://vela.example/it" }],
        [{ website: "javascript:alert(1)" }, { website: null }],
        [{ website: "not found" }, { website: null }],
        [{ instagram_handle: "https://www.instagram.com/Vela.Official/" }, { instagramHandle: "vela.official" }],
        [{ instagram_handle: "no handle" }, { instagramHandle: null }],
        [{ founded_year: 2090 }, { foundedYear: null }],
        [{ instagram_followers: 0 }, { instagramFollowers: null }],
        [{ audience: "  " }, { audience: null }],
        [{ casts_for: ["Gucci"] }, { castsFor: [] }],
        [
            {
                own_brands: [
                    { name: " Alba ", website: "alba.example" },
                    { name: "", website: null },
                    { name: "Brina", website: "not found" },
                ],
            },
            {
                ownBrands: [
                    { name: "Alba", website: "https://alba.example/" },
                    { name: "Brina", website: null },
                ],
            },
        ],
        [
            { company_kind: "casting_agency", casts_for: ["A", " B ", "", "A", "C", "D", "E", "F", "G"] },
            { companyKind: CompanyKind.CastingAgency, castsFor: ["A", "B", "C", "D", "E", "F"] },
        ],
    ])("cleans %j", async (answer, expected) => {
        const { researcher } = setUp(notes, facts(answer));
        await expect(researcher.research("Vela")).resolves.toEqual(brandFacts(expected));
    });

    test.each<[string, Record<string, unknown>[], string | RegExp]>([
        [
            "a refusal",
            [textMessage("", { stop_reason: "refusal", stop_details: { category: "bio" } })],
            "refused (bio)",
        ],
        ["truncated research", [textMessage("Vela", { stop_reason: "max_tokens" })], "max_tokens"],
        ["empty research", [textMessage("")], "no text"],
        ["truncated facts", [notes, textMessage('{"ident', { stop_reason: "max_tokens" })], "max_tokens"],
        ["facts of another shape", [notes, textMessage("{}")], /identified/],
    ])("fails on %s", async (_name, replies, message) => {
        await expect(setUp(...replies).researcher.research("Vela")).rejects.toThrow(message);
    });
});
