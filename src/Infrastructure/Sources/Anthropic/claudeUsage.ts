import type Anthropic from "@anthropic-ai/sdk";

// Cost check for brand research (D4, M5): what one step used, for the logs.
// Haiku 5.5 list prices, checked 2026-12-22. An estimate; the Console is the truth.

const LONG_PROMPT_TOKENS = 100_000;
const USD_PER_MTOK = { input: 0.1, output: 0.5 } as const;
/** Prompts over 100K tokens cost five times as much. */
const LONG_PROMPT_FACTOR = 5;
const USD_PER_SEARCH = 0.01;

export interface ClaudeUsage {
    readonly requests: number;
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly webSearches: number;
    readonly webFetches: number;
    readonly estimatedUsd: number;
}

export function summariseUsage(messages: readonly Pick<Anthropic.Message, "usage">[]): ClaudeUsage {
    let inputTokens = 0;
    let outputTokens = 0;
    let webSearches = 0;
    let webFetches = 0;
    let usd = 0;

    for (const { usage } of messages) {
        // Cached tokens are counted at the full input price, so the estimate can be slightly off.
        const input =
            usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
        const searches = usage.server_tool_use?.web_search_requests ?? 0;
        const factor = input > LONG_PROMPT_TOKENS ? LONG_PROMPT_FACTOR : 1;
        inputTokens += input;
        outputTokens += usage.output_tokens;
        webSearches += searches;
        webFetches += usage.server_tool_use?.web_fetch_requests ?? 0;
        usd +=
            (factor * (input * USD_PER_MTOK.input + usage.output_tokens * USD_PER_MTOK.output)) / 1_000_000 +
            searches * USD_PER_SEARCH;
    }

    return {
        requests: messages.length,
        inputTokens,
        outputTokens,
        webSearches,
        webFetches,
        estimatedUsd: Math.round(usd * 10_000) / 10_000,
    };
}
