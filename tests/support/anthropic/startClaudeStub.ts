import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { MockReply } from "./mockAnthropic.js";

export interface ClaudeStub {
    /** Pass as ANTHROPIC_BASE_URL to the process under test. */
    readonly url: string;
    readonly requestCount: number;
    /** Sets the answer to every following request. */
    reply(reply: MockReply): void;
    close(): Promise<void>;
}

/** Local HTTP server in place of api.anthropic.com, for tests that run the app as a separate process. */
export async function startClaudeStub(initial: MockReply): Promise<ClaudeStub> {
    let current = initial;
    let requestCount = 0;
    const server = createServer((request, response) => {
        requestCount += 1;
        request.resume().on("end", () => {
            response.writeHead(current.status ?? 200, { "content-type": "application/json" });
            response.end(JSON.stringify(current.body));
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

    return {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        get requestCount() {
            return requestCount;
        },
        reply(reply) {
            current = reply;
        },
        close: () =>
            new Promise((resolve) => {
                server.close(() => resolve());
                server.closeAllConnections();
            }),
    };
}
