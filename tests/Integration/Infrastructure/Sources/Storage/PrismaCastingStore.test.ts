import { afterAll, beforeAll, beforeEach, describe, expect, test } from "@jest/globals";
import { PrismaCastingStore } from "../../../../../src/Infrastructure/Sources/Storage/PrismaCastingStore.js";
import { toAgency, toFashionModel } from "../../../../../src/Infrastructure/Sources/Storage/mappers/castingMappers.js";
import { incomingEmail, newCasting } from "../../../../support/castingData.js";
import { createTestDatabase, TestDatabase } from "../../../../support/database/createTestDatabase.js";
import { castingStoreContract } from "../../../../support/storage/castingStoreContract.js";

let database: TestDatabase;

beforeAll(async () => {
    database = await createTestDatabase();
});
beforeEach(() => database.clear());
afterAll(() => database.close());

async function createOwners() {
    const { db } = database;
    const models = [
        toFashionModel(await db.fashionModel.create({ data: { name: "Model 1", telegramChatId: 1n } })),
        toFashionModel(await db.fashionModel.create({ data: { name: "Model 2", telegramChatId: 2n } })),
    ] as const;
    const agencies = [
        toAgency(await db.agency.create({ data: { name: "A1", emailDomain: "a1.example", template: "fashion" } })),
        toAgency(await db.agency.create({ data: { name: "A2", emailDomain: "a2.example", template: "fashion" } })),
    ] as const;

    return { store: new PrismaCastingStore(db), models, agencies };
}

castingStoreContract(createOwners);

describe("PrismaCastingStore rows", () => {
    test("writes the email, casting and slots", async () => {
        const { store, models, agencies } = await createOwners();
        const owner = { modelId: models[0].id, agencyId: agencies[0].id };
        const email = incomingEmail({ modelId: owner.modelId });

        const [id = ""] = await store.recordEmail(email, [newCasting(owner)]);

        const row = await database.db.casting.findUniqueOrThrow({
            where: { id },
            include: { slots: true, brand: true, bookingAgent: true, sourceEmail: true },
        });
        expect(row).toMatchObject({
            dateFrom: new Date("2026-12-21T00:00:00Z"),
            address: "Piazza Prova 1",
            client: "MDP SRL",
            note: "request rossoprezioso",
            pdfBuiltAt: new Date("2026-12-17T13:27:00Z"),
            status: "active",
            brand: { name: "Rosso Prezioso", researchStatus: "pending" },
            bookingAgent: { name: "tina" },
            slots: [
                { slotNo: 1, startsAt: new Date("2026-12-21T13:00:00Z"), endsAt: new Date("2026-12-21T13:30:00Z") },
            ],
            sourceEmail: { gmailMessageId: "message-1", pdfFilename: "casting.pdf" },
        });
        expect([...(row.sourceEmail.pdf ?? [])]).toEqual([1, 2, 3]);
    });

    test("reuses brand and booker, keeping the first spelling of the brand", async () => {
        const { store, models, agencies } = await createOwners();
        const owner = { modelId: models[0].id, agencyId: agencies[0].id };
        await store.recordEmail(incomingEmail({ modelId: owner.modelId }), [
            newCasting(owner),
            newCasting(owner, {
                client: "OTHER",
                brand: { name: "ROSSOPREZIOSO", normalizedName: "rossoprezioso" },
            }),
        ]);
        await expect(database.db.brand.findMany()).resolves.toMatchObject([{ name: "Rosso Prezioso" }]);
        await expect(database.db.bookingAgent.count()).resolves.toBe(1);
    });

    test("deleting a model deletes its emails and castings", async () => {
        const { store, models, agencies } = await createOwners();
        const owner = { modelId: models[0].id, agencyId: agencies[0].id };
        await store.recordEmail(incomingEmail({ modelId: owner.modelId }), [newCasting(owner)]);

        await database.db.fashionModel.delete({ where: { id: owner.modelId } });

        await expect(database.db.casting.count()).resolves.toBe(0);
        await expect(database.db.sourceEmail.count()).resolves.toBe(0);
    });

    test("a cancelled casting is not matched", async () => {
        const { store, models, agencies } = await createOwners();
        const owner = { modelId: models[0].id, agencyId: agencies[0].id };
        const casting = newCasting(owner);
        await store.recordEmail(incomingEmail({ modelId: owner.modelId }), [casting]);
        await database.db.casting.updateMany({ data: { status: "cancelled" } });

        await expect(
            store.findMatchingCasting({
                ...owner,
                client: casting.client,
                dateFrom: casting.dateFrom,
                firstSlotStartsAt: new Date("2026-12-21T13:00:00Z"),
            })
        ).resolves.toBeNull();
    });
});
