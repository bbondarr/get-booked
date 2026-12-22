import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "@jest/globals";
import { createHttpApp } from "../../../../../src/Infrastructure/Entrypoints/Http/createHttpApp.js";
import {
    createPrismaClient,
    type Database,
} from "../../../../../src/Infrastructure/Sources/Storage/createPrismaClient.js";
import { createTestDatabase } from "../../../../support/database/createTestDatabase.js";

const cleanups: (() => Promise<unknown>)[] = [];

afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
        await cleanup();
    }
});

async function listen(database: Database): Promise<string> {
    cleanups.push(() => database.$disconnect());
    const server = await new Promise<Server>((resolve) => {
        const listening = createHttpApp({ database }).listen(0, "127.0.0.1", () => resolve(listening));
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
