import type Anthropic from "@anthropic-ai/sdk";
import { expect, test } from "@jest/globals";
import { summariseUsage } from "../../../../../src/Infrastructure/Sources/Anthropic/claudeUsage.js";

const message = (usage: object) => ({ usage: usage as Anthropic.Usage });

test("adds up requests and prices long prompts and searches", () => {
    const usage = summariseUsage([
        message({
            input_tokens: 40_000,
            cache_read_input_tokens: 10_000,
            output_tokens: 2_000,
            server_tool_use: { web_search_requests: 3, web_fetch_requests: 1 },
        }),
        message({ input_tokens: 200_000, output_tokens: 0, server_tool_use: null }),
    ]);
    // 50K × $0.10/M + 2K × $0.50/M + 3 × $0.01 = 0.036; 200K × $0.50/M = 0.1
    expect(usage).toEqual({
        requests: 2,
        inputTokens: 250_000,
        outputTokens: 2_000,
        webSearches: 3,
        webFetches: 1,
        estimatedUsd: 0.136,
    });
});
