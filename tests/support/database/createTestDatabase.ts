import { randomUUID } from "node:crypto";
import { createPrismaClient, type Database } from "../../../src/Infrastructure/Sources/Storage/createPrismaClient.js";

export interface TestDatabase {
    readonly url: string;
    readonly db: Database;
    /** Empties every table, for `beforeEach`. */
    clear(): Promise<void>;
    close(): Promise<void>;
}

/** A migrated, empty database of its own for one test file. */
export async function createTestDatabase(): Promise<TestDatabase> {
    const templateUrl = process.env["TEST_POSTGRES_URL"];

    if (!templateUrl) {
        throw new Error("TEST_POSTGRES_URL is not set; run through `npm test` so globalSetup starts Postgres");
    }

    const template = new URL(templateUrl).pathname.slice(1);
    const name = `test_${randomUUID().replaceAll("-", "")}`;

    const admin = createPrismaClient(withDatabase(templateUrl, "postgres"));

    try {
        await admin.$executeRawUnsafe(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
    } finally {
        await admin.$disconnect();
    }

    const url = withDatabase(templateUrl, name);
    const db = createPrismaClient(url);

    return {
        url,
        db,
        async clear() {
            await db.$executeRawUnsafe(`TRUNCATE models, agencies, brands CASCADE`);
        },
        close: () => db.$disconnect(),
    };
}

function withDatabase(url: string, database: string): string {
    const result = new URL(url);
    result.pathname = `/${database}`;

    return result.toString();
}
