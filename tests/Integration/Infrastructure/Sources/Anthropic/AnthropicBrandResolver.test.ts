import { describe, expect, test } from "@jest/globals";
import { AnthropicBrandResolver } from "../../../../../src/Infrastructure/Sources/Anthropic/AnthropicBrandResolver.js";
import { brandMessage, textMessage } from "../../../../support/anthropic/brandMessage.js";
import { mockAnthropic, type MockReply } from "../../../../support/anthropic/mockAnthropic.js";

// The real SDK against mocked HTTP: checks what we send and how we read answers, not how good the answers are.

const input = { client: "MDP SRL", note: "request rossoprezioso" };

describe("AnthropicBrandResolver", () => {
    test("sends client and note to Haiku and returns the brand", async () => {
        const { client, requests } = mockAnthropic(() => ({ body: brandMessage(" Rosso Prezioso ") }));

        await expect(new AnthropicBrandResolver(client).resolve(input)).resolves.toEqual({
            brandName: "Rosso Prezioso",
        });

        expect(requests).toHaveLength(1);
        expect(requests[0]).toMatchObject({
            model: "claude-haiku-5-5",
            output_config: { effort: "low", format: { type: "json_schema" } },
            messages: [{ role: "user", content: "<client>MDP SRL</client>\n<note>request rossoprezioso</note>" }],
        });
    });

    test("sends an empty note when the PDF has none", async () => {
        const { client, requests } = mockAnthropic(() => ({ body: brandMessage("Vela") }));
        await new AnthropicBrandResolver(client).resolve({ client: "VELA", note: null });
        expect(requests[0]?.messages[0]?.content).toBe("<client>VELA</client>\n<note></note>");
    });

    test.each<[string, MockReply, string | RegExp]>([
        [
            "a refusal",
            { body: textMessage("", { content: [], stop_reason: "refusal", stop_details: { category: "cyber" } }) },
            "refused (cyber)",
        ],
        ["an answer without text", { body: textMessage("", { content: [] }) }, "no parseable output"],
        ["a truncated answer", { body: textMessage('{"brand_na', { stop_reason: "max_tokens" }) }, /parse/i],
        ["an answer of another shape", { body: textMessage('{"brand": "Vela"}') }, /parse/i],
        [
            "an API error",
            { status: 401, body: { type: "error", error: { type: "authentication_error", message: "bad key" } } },
            "bad key",
        ],
    ])("fails on %s", async (_name, reply, message) => {
        const { client } = mockAnthropic(() => reply);
        await expect(new AnthropicBrandResolver(client).resolve(input)).rejects.toThrow(message);
    });
});
