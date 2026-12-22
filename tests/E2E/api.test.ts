import { once } from "node:events";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "@jest/globals";
import { createTestDatabase, type TestDatabase } from "../support/database/createTestDatabase.js";
import { spawnBin } from "../support/process/spawnBin.js";

let database: TestDatabase;

beforeAll(async () => {
    database = await createTestDatabase();
});
afterAll(() => database.close());

async function freePort(): Promise<number> {
    const server = createServer().listen(0);
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    server.close();
    await once(server, "close");

    return port;
}

test("the api process starts, answers its probes and stops cleanly on SIGTERM", async () => {
    const port = await freePort();
    const api = spawnBin("api", [], { DATABASE_URL: database.url, API_PORT: String(port) });
    const closed = once(api, "close");

    try {
        let log = "";
        await new Promise<void>((resolve, reject) => {
            api.stdout?.on("data", (chunk: Buffer) => {
                log += chunk.toString();

                if (log.includes('"Started"')) {
                    resolve();
                }
            });
            api.once("close", () => reject(new Error(`api stopped before it was ready:\n${log}`)));
        });

        const ready = await fetch(`http://127.0.0.1:${port}/readyz`);
        expect(ready.status).toBe(200);
        expect(await ready.json()).toEqual({ status: "ready" });

        api.kill("SIGTERM");
        expect(await closed).toEqual([0, null]);
    } finally {
        api.kill("SIGKILL");
    }
});
