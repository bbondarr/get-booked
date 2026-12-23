import { describe, expect, test } from "@jest/globals";
import { AnthropicBrandPhotoLabeller } from "../../../../../src/Infrastructure/Sources/Anthropic/AnthropicBrandPhotoLabeller.js";
import { textMessage } from "../../../../support/anthropic/brandMessage.js";
import { mockAnthropic } from "../../../../support/anthropic/mockAnthropic.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { PhotoKind, PhotoSource } from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";

const candidates = [
    { url: "a", foundOn: PhotoSource.ProductPage, preview: new Uint8Array([1]) },
    { url: "b", foundOn: PhotoSource.CampaignPage, preview: new Uint8Array([2]) },
] as const;

function setUp(message: Record<string, unknown>) {
    const { client, requests } = mockAnthropic(() => ({ body: message }));

    return { labeller: new AnthropicBrandPhotoLabeller(client, new SilentLogger()), requests };
}

describe("AnthropicBrandPhotoLabeller", () => {
    test("sends numbered previews and maps the labels back to addresses", async () => {
        const images = [
            { number: 2, kind: "campaign", person_visible: true },
            { number: 1, kind: "ecomm", person_visible: false },
            { number: 7, kind: "ecomm", person_visible: true },
        ];
        const { labeller, requests } = setUp(textMessage(JSON.stringify({ images })));

        await expect(labeller.label("Vela", candidates)).resolves.toEqual([
            { url: "a", kind: PhotoKind.Ecomm, personVisible: false },
            { url: "b", kind: PhotoKind.Campaign, personVisible: true },
        ]);
        expect(requests[0]?.messages[0]?.content).toMatchObject([
            { type: "text", text: "Image 1 (product page):" },
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AQ==" } },
            { type: "text", text: "Image 2 (campaign page):" },
            { type: "image", source: { data: "Ag==" } },
            { type: "text" },
        ]);
    });

    test("leaves out an image Claude did not label", async () => {
        const images = [{ number: 2, kind: "other", person_visible: false }];
        const { labeller } = setUp(textMessage(JSON.stringify({ images })));
        await expect(labeller.label("Vela", candidates)).resolves.toMatchObject([{ url: "b" }]);
    });

    test("fails on a refusal", async () => {
        const { labeller } = setUp(textMessage("", { stop_reason: "refusal" }));
        await expect(labeller.label("Vela", candidates)).rejects.toThrow("refusal");
    });
});
