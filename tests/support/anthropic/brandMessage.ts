/** Body of a `POST /v1/messages` response in which Claude answers the brand schema. */
export function brandMessage(brandName: string): Record<string, unknown> {
    return textMessage(JSON.stringify({ brand_name: brandName }));
}

export function textMessage(text: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id: "msg_test",
        type: "message",
        role: "assistant",
        model: "claude-haiku-5-5",
        content: [{ type: "text", text }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
        ...overrides,
    };
}
