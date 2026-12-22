import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

// One throwaway Postgres per run. Migrations go into a template database that every test file copies
// (createTestDatabase), so files can run in parallel. The dev database is never touched.

const projectRoot = fileURLToPath(new URL("../../../", import.meta.url));

declare global {
    var testPostgres: StartedPostgreSqlContainer | undefined;
}

export default async function globalSetup(): Promise<void> {
    const container = await new PostgreSqlContainer("postgres:18").withDatabase("casting_template").start();
    globalThis.testPostgres = container;
    const url = container.getConnectionUri();
    await promisify(execFile)(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
        cwd: projectRoot,
        env: { PATH: process.env["PATH"], HOME: process.env["HOME"], DATABASE_URL: url },
    });
    // Read by createTestDatabase in the test workers.
    process.env["TEST_POSTGRES_URL"] = url;
}
