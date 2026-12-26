import { afterAll, beforeAll, beforeEach, describe, expect, jest, test } from "@jest/globals";
import {
    CastingEffect,
    IncomingCastingEmail,
} from "../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { createProcessCastingEmail } from "../../../../src/Infrastructure/IoC/useCases.js";
import { RabbitMqPublisher } from "../../../../src/Infrastructure/Sources/Messaging/RabbitMqPublisher.js";
import { seedAgencies } from "../../../../src/Infrastructure/Sources/Storage/seedAgencies.js";
import { brandMessage } from "../../../support/anthropic/brandMessage.js";
import { mockAnthropic, MockReply } from "../../../support/anthropic/mockAnthropic.js";
import { incomingEmail } from "../../../support/castingData.js";
import { createTestDatabase, TestDatabase } from "../../../support/database/createTestDatabase.js";
import { SilentLogger } from "../../../support/logging/SilentLogger.js";
import { buildPdf } from "../../../support/pdf/buildPdf.js";
import { bookingLines, dayPlanLines } from "../../../support/pdf/fashionLines.js";
import { LogLevel } from "../../../../src/Infrastructure/Sources/Logging/PinoLogger.js";
import { NodeEnv } from "../../../../src/Infrastructure/IoC/config.js";

// The use case as the composition root wires it: real PDF parser, Postgres and Anthropic SDK; only Claude's HTTP is mocked.

let database: TestDatabase;
let modelId: string;

beforeAll(async () => {
    database = await createTestDatabase();
});
beforeEach(async () => {
    await database.clear();
    await seedAgencies(database.db);
    ({ id: modelId } = await database.db.fashionModel.create({ data: { name: "Test Model", telegramChatId: 1n } }));
});
afterAll(() => database.close());

function setUp(reply: () => MockReply = () => ({ body: brandMessage("Rosso Prezioso") })) {
    const { client, requests } = mockAnthropic(reply);
    const castingCreated = jest.fn<RabbitMqPublisher["castingCreated"]>().mockResolvedValue();
    const publisher = { castingCreated } as unknown as RabbitMqPublisher;
    const useCase = createProcessCastingEmail({
        config: {
            NODE_ENV: NodeEnv.Test,
            LOG_LEVEL: LogLevel.Fatal,
            API_PORT: 3000,
            RUN_API: true,
            RUN_BOT: true,
            RUN_POLLER: true,
            RUN_WORKER: true,
            DATABASE_URL: database.url,
            RABBITMQ_URL: "amqp://unused.invalid",
            GMAIL_POLL_INTERVAL_SECONDS: 180,
            RETRY_DELAYS_SECONDS: [1],
            GOOGLE_TOKEN_URL: "http://unused.invalid",
            GMAIL_API_URL: "http://unused.invalid",
            TELEGRAM_API_URL: "http://unused.invalid",
        },
        logger: new SilentLogger(),
        database: () => database.db,
        messageBus: () => {
            throw new Error("Not used: the publisher is a stand-in");
        },
        publisher: () => publisher,
        anthropic: () => client,
        close: () => Promise.resolve(),
    });

    return { useCase, requests };
}

const email = (lines: string[], messageId = "message-1"): IncomingCastingEmail =>
    incomingEmail({ modelId, messageId, pdf: { filename: "casting.pdf", bytes: buildPdf([lines]) } });

describe("ProcessCastingEmail with mocked Claude", () => {
    test("stores the casting from a booking PDF under the brand Claude found", async () => {
        const { useCase, requests } = setUp();

        await expect(useCase.execute(email(bookingLines()))).resolves.toMatchObject([
            { effect: CastingEffect.Created, brand: "Rosso Prezioso" },
        ]);

        expect(requests).toHaveLength(1);
        await expect(
            database.db.casting.findMany({ include: { brand: true, bookingAgent: true, slots: true } })
        ).resolves.toMatchObject([
            {
                client: "MDP SRL",
                brand: { name: "Rosso Prezioso" },
                bookingAgent: { name: "tina" },
                slots: [{ startsAt: new Date("2026-12-21T13:00:00Z") }],
            },
        ]);
    });

    test("stores every casting of a day plan and asks Claude once per casting", async () => {
        const { useCase, requests } = setUp();
        await useCase.execute(email(dayPlanLines()));

        expect(requests).toHaveLength(2);
        const rows = await database.db.casting.findMany({ include: { slots: true }, orderBy: { client: "asc" } });
        expect(rows.map((row) => [row.client, row.bookingAgentId, row.slots.length])).toEqual([
            ["ACME CASTING", null, 1],
            ["VELA", null, 2],
        ]);
    });

    test("a day plan row and a booking PDF for the same casting are one casting", async () => {
        const { useCase, requests } = setUp();
        await useCase.execute(email(dayPlanLines()));
        requests.length = 0;

        const booking = bookingLines({ from: "13/11/2026", times: [["10:30", "12:45"]], client: "Vela" });
        const result = await useCase.execute(email(booking, "message-2"));

        expect(result).toMatchObject([{ effect: CastingEffect.Duplicate }]);
        expect(requests).toHaveLength(0);
        await expect(database.db.casting.count()).resolves.toBe(2);
    });

    test("stores nothing when Claude fails, and succeeds on retry", async () => {
        const failing = setUp(() => ({
            status: 529,
            body: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } },
        }));
        await expect(failing.useCase.execute(email(bookingLines()))).rejects.toThrow("Overloaded");
        await expect(database.db.sourceEmail.count()).resolves.toBe(0);
        await expect(database.db.brand.count()).resolves.toBe(0);

        await setUp().useCase.execute(email(bookingLines()));
        await expect(database.db.casting.count()).resolves.toBe(1);
    });
});
