import { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer, AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "@jest/globals";
import { createTestDatabase, TestDatabase } from "../support/database/createTestDatabase.js";
import { startGoogleStub } from "../support/google/startGoogleStub.js";
import { createTestBroker, TestBroker } from "../support/messaging/createTestBroker.js";
import { AppPart, BinName, runBin, spawnApp, spawnBin } from "../support/process/spawnBin.js";
import { startTelegramStub, TelegramStub } from "../support/telegram/startTelegramStub.js";

let database: TestDatabase;
let broker: TestBroker;
let telegram: TelegramStub;

beforeAll(async () => {
    [database, broker, telegram] = await Promise.all([createTestDatabase(), createTestBroker(), startTelegramStub()]);
});
afterAll(() => Promise.all([database.close(), broker.close(), telegram.close()]));

async function freePort(): Promise<number> {
    const server = createServer().listen(0);
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    server.close();
    await once(server, "close");

    return port;
}

/**
 * Waits until the app has logged all of `expected`, checks its health and whether it answers Google, stops it with SIGTERM
 * and returns its log.
 */
async function checkAndStop(
    app: ChildProcess,
    port: number,
    expected: readonly string[],
    callbackStatus: number
): Promise<string> {
    const closed = once(app, "close");
    let log = "";

    try {
        await new Promise<void>((resolve, reject) => {
            app.stdout?.on("data", (chunk: Buffer) => {
                log += chunk.toString();

                if (expected.every((text) => log.includes(text))) {
                    resolve();
                }
            });
            app.once("close", () => reject(new Error(`The app stopped before it was ready:\n${log}`)));
        });

        const ready = await fetch(`http://127.0.0.1:${port}/readyz`);
        expect(ready.status).toBe(200);
        expect(await ready.json()).toEqual({ status: "ready" });
        expect((await fetch(`http://127.0.0.1:${port}/healthz`)).status).toBe(200);
        // 400: the route exists, but this request has no code from Google.
        expect((await fetch(`http://127.0.0.1:${port}/oauth/google/callback`)).status).toBe(callbackStatus);

        app.kill("SIGTERM");
        expect(await closed).toEqual([0, null]);
    } finally {
        app.kill("SIGKILL");
    }

    return log;
}

test("runs everything in one process by default and stops cleanly on SIGTERM", async () => {
    const port = await freePort();
    const google = await startGoogleStub();
    const app = spawnBin(BinName.Main, [], {
        ...google.env,
        DATABASE_URL: database.url,
        RABBITMQ_URL: broker.url,
        API_PORT: String(port),
        ANTHROPIC_API_KEY: "test-key",
        TELEGRAM_BOT_TOKEN: "123:test-token",
        TELEGRAM_API_URL: telegram.url,
    });
    // The bot connects in the background, so it can be ready after "Started".
    const log = await checkAndStop(
        app,
        port,
        ["HTTP server listening", "Listening for Telegram messages", "Polling Gmail", '"Started"'],
        400
    );

    expect(log.match(/"Consuming"/g)).toHaveLength(4);
    await google.close();
});

test("runs only the parts that are switched on, with health checks", async () => {
    const port = await freePort();
    const google = await startGoogleStub();
    // RabbitMQ is unreachable here, so this also shows that the bot does not need it.
    const app = spawnApp([AppPart.Bot], {
        ...google.env,
        DATABASE_URL: database.url,
        API_PORT: String(port),
        TELEGRAM_BOT_TOKEN: "123:test-token",
        TELEGRAM_API_URL: telegram.url,
    });
    const log = await checkAndStop(app, port, ["Listening for Telegram messages", '"Started"'], 404);

    expect(log).not.toMatch(/Polling Gmail|Consuming/);
    await google.close();
});

test("stops with an error when nothing is switched on", async () => {
    const off = Object.fromEntries(Object.values(AppPart).map((part) => [part, "false"]));
    const { exitCode, logs } = await runBin(BinName.Main, [], { DATABASE_URL: database.url, ...off });

    expect(exitCode).toBe(1);
    expect(logs).toContainEqual(expect.objectContaining({ msg: "Failed to start" }));
});
