import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export interface HangingServer {
    readonly url: string;
    requests(): number;
    close(): Promise<void>;
}

/** Accepts requests and never answers. */
export async function startHangingServer(): Promise<HangingServer> {
    let requests = 0;
    const server = createServer(() => {
        requests += 1;
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

    return {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        requests: () => requests,
        close: () =>
            new Promise((resolve) => {
                server.close(() => resolve());
                server.closeAllConnections();
            }),
    };
}
