import { Server } from "node:http";
import { AddressInfo } from "node:net";
import { afterEach, expect, test } from "@jest/globals";
import { ConnectMailboxResult } from "../../../../../src/CleanCode/UseCases/ConnectMailbox/ConnectMailboxUseCase.js";
import { createHttpApp } from "../../../../../src/Infrastructure/Entrypoints/Http/createHttpApp.js";
import { createPrismaClient, Database } from "../../../../../src/Infrastructure/Sources/Storage/createPrismaClient.js";
import { createTestDatabase } from "../../../../support/database/createTestDatabase.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";

const cleanups: (() => Promise<unknown>)[] = [];

afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
        await cleanup();
    }
});

type ConnectMailbox = Parameters<typeof createHttpApp>[0]["connectMailbox"];

async function listen(database: Database, connectMailbox: ConnectMailbox = null): Promise<string> {
    cleanups.push(() => database.$disconnect());
    const server = await new Promise<Server>((resolve) => {
        const listening = createHttpApp({ database, connectMailbox, logger: new SilentLogger() }).listen(
            0,
            "127.0.0.1",
            () => resolve(listening)
        );
    });
    cleanups.push(() => new Promise((resolve) => server.close(resolve)));

    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function get(url: string): Promise<{ status: number; body: unknown }> {
    const response = await fetch(url);

    return { status: response.status, body: await response.json() };
}

test("is alive and ready when the database answers", async () => {
    const url = await listen((await createTestDatabase()).db);
    await expect(get(`${url}/healthz`)).resolves.toEqual({ status: 200, body: { status: "ok" } });
    await expect(get(`${url}/readyz`)).resolves.toEqual({ status: 200, body: { status: "ready" } });
});

test("is alive but not ready when the database is unreachable", async () => {
    const url = await listen(createPrismaClient("postgresql://nobody:x@127.0.0.1:1/none"));
    await expect(get(`${url}/healthz`)).resolves.toMatchObject({ status: 200 });
    await expect(get(`${url}/readyz`)).resolves.toEqual({ status: 503, body: { status: "database unavailable" } });
});

/** The Google callback never touches the database itself. */
const noDatabase = () => createPrismaClient("postgresql://nobody:x@127.0.0.1:1/none");

test("passes Google's answer on and shows the result, without caching the page", async () => {
    const inputs: unknown[] = [];
    const url = await listen(noDatabase(), (input) => {
        inputs.push(input);

        return Promise.resolve(input.code ? ConnectMailboxResult.Connected : ConnectMailboxResult.Declined);
    });
    const connected = await fetch(`${url}/oauth/google/callback?state=s&code=c`);
    expect(connected.status).toBe(200);
    expect(connected.headers.get("cache-control")).toBe("no-store");
    await expect(connected.text()).resolves.toContain("Gmail is connected");

    const declined = await fetch(`${url}/oauth/google/callback?state=s&error=access_denied`);
    expect(declined.status).toBe(400);
    expect((await fetch(`${url}/oauth/google/callback?state=a&state=b`)).status).toBe(400);
    expect(inputs).toEqual([
        { state: "s", code: "c" },
        { state: "s", code: null },
        { state: "", code: null },
    ]);
});

test("shows a page without details when connecting fails", async () => {
    const url = await listen(noDatabase(), () => Promise.reject(new Error("secret detail")));
    const response = await fetch(`${url}/oauth/google/callback?state=s&code=c`);
    expect(response.status).toBe(500);
    await expect(response.text()).resolves.not.toContain("secret detail");
});

test("has no Google callback without a Google client", async () => {
    expect((await fetch(`${await listen(noDatabase())}/oauth/google/callback`)).status).toBe(404);
});
