import Anthropic from "@anthropic-ai/sdk";

export interface MockReply {
    readonly status?: number;
    readonly body: unknown;
}

export interface MessagesRequest {
    readonly model: string;
    readonly system: string;
    readonly messages: readonly { readonly role: string; readonly content: string }[];
    readonly output_config: { readonly effort: string; readonly format: { readonly type: string } };
}

/** The real SDK client with its network replaced: `reply` answers each request, `requests` records them. */
export function mockAnthropic(reply: (request: MessagesRequest) => MockReply): {
    client: Anthropic;
    requests: MessagesRequest[];
} {
    const requests: MessagesRequest[] = [];
    const client = new Anthropic({
        apiKey: "test-key",
        baseURL: "http://anthropic.invalid",
        maxRetries: 0,
        fetch: (_url, init) => {
            const request = JSON.parse(init?.body as string) as MessagesRequest;
            requests.push(request);
            const { status = 200, body } = reply(request);

            return Promise.resolve(
                new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
            );
        },
    });

    return { client, requests };
}
