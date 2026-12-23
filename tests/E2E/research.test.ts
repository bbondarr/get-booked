import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "@jest/globals";
import { textMessage } from "../support/anthropic/brandMessage.js";
import { startClaudeStub, ClaudeStub } from "../support/anthropic/startClaudeStub.js";
import { extractedFacts } from "../support/brandData.js";
import { createTestDatabase, TestDatabase } from "../support/database/createTestDatabase.js";
import { BinName, BinResult, runBin } from "../support/process/spawnBin.js";

// `npm run research` as a real process. The brand has no website, so nothing leaves this machine.

let database: TestDatabase;
let claude: ClaudeStub;

const research = (...args: string[]): Promise<BinResult> =>
    runBin(BinName.Research, args, {
        DATABASE_URL: database.url,
        ANTHROPIC_API_KEY: "test-key",
        ANTHROPIC_BASE_URL: claude.url,
    });

beforeAll(async () => {
    database = await createTestDatabase();
});
beforeEach(async () => {
    await database.clear();
    claude = await startClaudeStub({ body: textMessage(JSON.stringify({ ...extractedFacts, website: null })) });
});
afterEach(() => claude.close());
afterAll(() => database.close());

test("researches a new brand, then reuses the result", async () => {
    const first = await research("Vela");
    expect(first.exitCode).toBe(0);
    expect(JSON.parse(first.output[0] ?? "null")).toMatchObject({
        brandName: "Vela",
        fromCache: false,
        research: { facts: { foundedYear: 1998 }, photos: [] },
    });
    expect(claude.requestCount).toBe(2);

    const second = await research("vela");
    expect(JSON.parse(second.output[0] ?? "null")).toMatchObject({ brandName: "Vela", fromCache: true });
    expect(claude.requestCount).toBe(2);
});

test("marks the brand failed when it cannot be identified", async () => {
    claude.reply({ body: textMessage(JSON.stringify({ ...extractedFacts, identified: false })) });
    const run = await research("Nobody");
    expect(run).toMatchObject({ exitCode: 1, output: [] });
    expect(run.logs).toContainEqual(expect.objectContaining({ exception: "BrandNotIdentified" }));
    await expect(database.db.brand.findMany()).resolves.toMatchObject([{ researchStatus: "failed" }]);
});

test("fails without a brand name", async () => {
    await expect(research()).resolves.toMatchObject({ exitCode: 1, output: [] });
});
