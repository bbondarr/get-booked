import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "@jest/globals";
import { brandMessage } from "../support/anthropic/brandMessage.js";
import { startClaudeStub, type ClaudeStub } from "../support/anthropic/startClaudeStub.js";
import { createTestDatabase, type TestDatabase } from "../support/database/createTestDatabase.js";
import { buildPdf } from "../support/pdf/buildPdf.js";
import { bookingLines, dayPlanLines } from "../support/pdf/fashionLines.js";
import { runBin, type BinResult } from "../support/process/spawnBin.js";

// `npm run seed` then `npm run ingest`, as real processes, from PDF file to database rows.

let database: TestDatabase;
let claude: ClaudeStub;
let folder: string;
let modelId: string;

const seed = (...args: string[]): Promise<BinResult> => runBin("seed", args, { DATABASE_URL: database.url });

const ingest = (file: string, ...args: string[]): Promise<BinResult> =>
    runBin("ingest", [join(folder, file), "--model", modelId, ...args], {
        DATABASE_URL: database.url,
        ANTHROPIC_API_KEY: "test-key",
        ANTHROPIC_BASE_URL: claude.url,
    });

const resultOf = (run: BinResult): unknown => JSON.parse(run.output[0] ?? "null");

beforeAll(async () => {
    database = await createTestDatabase();
    folder = await mkdtemp(join(tmpdir(), "casting-e2e-"));
    await writeFile(join(folder, "booking.pdf"), buildPdf([bookingLines()]));
    await writeFile(join(folder, "day-plan.pdf"), buildPdf([dayPlanLines()]));
    await writeFile(join(folder, "invoice.pdf"), buildPdf([["Invoice 42"]]));
});

beforeEach(async () => {
    await database.clear();
    claude = await startClaudeStub({ body: brandMessage("Rosso Prezioso") });
    const run = await seed("--model-name", "Test Model");
    expect(run.exitCode).toBe(0);
    modelId = run.output[0] ?? "";
});
afterEach(() => claude.close());

afterAll(async () => {
    await database.close();
    await rm(folder, { recursive: true, force: true });
});

describe("seed", () => {
    test("prints the same model id when run again", async () => {
        const again = await seed("--model-name", "Test Model");
        expect(again).toMatchObject({ exitCode: 0, output: [modelId] });
    });

    test.each([
        ["no model name", []],
        ["an unknown timezone", ["--model-name", "X", "--timezone", "Mars/Olympus"]],
    ])("fails with %s", async (_name, args) => {
        await expect(seed(...args)).resolves.toMatchObject({ exitCode: 1, output: [] });
    });
});

describe("ingest", () => {
    test("stores a booking PDF; the same file again changes nothing", async () => {
        const first = await ingest("booking.pdf");
        expect(first.exitCode).toBe(0);
        expect(resultOf(first)).toMatchObject([{ effect: "created", brand: "Rosso Prezioso" }]);

        const second = await ingest("booking.pdf");
        expect(second.exitCode).toBe(0);
        expect(resultOf(second)).toEqual([]);

        expect(claude.requestCount).toBe(1);
        await expect(database.db.casting.findMany({ include: { brand: true } })).resolves.toMatchObject([
            { modelId, client: "MDP SRL", brand: { name: "Rosso Prezioso" } },
        ]);
    });

    test("a second email with the same day plan creates no new castings", async () => {
        await ingest("day-plan.pdf");
        const again = await ingest("day-plan.pdf", "--message-id", "another-email");

        expect(resultOf(again)).toMatchObject([{ effect: "duplicate" }, { effect: "duplicate" }]);
        await expect(database.db.casting.count()).resolves.toBe(2);
        await expect(database.db.sourceEmail.count()).resolves.toBe(2);
    });

    test("--skip-llm uses the client as brand without calling Claude", async () => {
        const run = await ingest("booking.pdf", "--skip-llm");
        expect(resultOf(run)).toMatchObject([{ brand: "MDP SRL" }]);
        expect(claude.requestCount).toBe(0);
    });

    test.each([
        ["an unknown sender", "booking.pdf", ["--from", "someone@example.com"], "UnknownAgency"],
        ["a PDF that is not a casting", "invoice.pdf", [], "UnrecognisedBookingDocument"],
    ])("rejects %s and stores nothing", async (_name, file, args, exception) => {
        const run = await ingest(file, ...args);
        expect(run).toMatchObject({ exitCode: 1, output: [] });
        expect(run.logs).toContainEqual(expect.objectContaining({ exception }));
        await expect(database.db.sourceEmail.count()).resolves.toBe(0);
    });

    test("stores nothing when Claude rejects the request, and works once it recovers", async () => {
        claude.reply({
            status: 401,
            body: { type: "error", error: { type: "authentication_error", message: "invalid key" } },
        });
        await expect(ingest("booking.pdf")).resolves.toMatchObject({ exitCode: 1, output: [] });
        await expect(database.db.sourceEmail.count()).resolves.toBe(0);

        claude.reply({ body: brandMessage("Rosso Prezioso") });
        await expect(ingest("booking.pdf")).resolves.toMatchObject({ exitCode: 0 });
        await expect(database.db.casting.count()).resolves.toBe(1);
    });
});
