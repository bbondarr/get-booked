import { afterAll, beforeAll, beforeEach, describe, expect, test } from "@jest/globals";
import { PrismaBrandStore } from "../../../../../src/Infrastructure/Sources/Storage/PrismaBrandStore.js";
import { PrismaCastingResearchStore } from "../../../../../src/Infrastructure/Sources/Storage/PrismaCastingResearchStore.js";
import { PrismaCastingStore } from "../../../../../src/Infrastructure/Sources/Storage/PrismaCastingStore.js";
import { PrismaModelRegistrationStore } from "../../../../../src/Infrastructure/Sources/Storage/PrismaModelRegistrationStore.js";
import { PrismaNotificationStore } from "../../../../../src/Infrastructure/Sources/Storage/PrismaNotificationStore.js";
import { brandResearch } from "../../../../support/brandData.js";
import { castingCard } from "../../../../support/castingCard.js";
import { incomingEmail, newCasting } from "../../../../support/castingData.js";
import { createTestDatabase, TestDatabase } from "../../../../support/database/createTestDatabase.js";
import { ResearchOutcome } from "../../../../../src/CleanCode/UseCases/ResearchCasting/researchCasting.contracts.js";

/** Larger than 32 bits, like many real chat ids. */
const CHAT = 7_000_000_001;

let database: TestDatabase;
let modelId: string;

beforeAll(async () => {
    database = await createTestDatabase();
});
beforeEach(async () => {
    await database.clear();
    modelId = (await database.db.fashionModel.create({ data: { name: "Model" } })).id;
});
afterAll(() => database.close());

describe("PrismaModelRegistrationStore", () => {
    test("saves each answer on the model", async () => {
        const store = new PrismaModelRegistrationStore(database.db);
        const agency = (name: string) => ({ name, emailDomain: `${name}.example`, template: "fashion" });
        await database.db.agency.createMany({ data: [agency("Zeta"), agency("Alpha")] });
        const agencies = await store.listAgencies();
        expect(agencies.map(({ name }) => name)).toEqual(["Alpha", "Zeta"]);
        const agencyId = agencies[0]?.id ?? "";

        await expect(store.findSignUp(CHAT)).resolves.toBeNull();
        const id = await store.createModel({ chatId: CHAT, name: "Anna" });
        await expect(store.findSignUp(CHAT)).resolves.toEqual({
            modelId: id,
            agencyId: null,
            gmailAddress: null,
            gmailConnected: false,
        });

        await store.saveAgency(id, agencyId);
        await expect(store.isGmailTaken("anna@gmail.com")).resolves.toBe(false);
        await store.saveGmail(id, "anna@gmail.com");
        await expect(store.isGmailTaken("anna@gmail.com")).resolves.toBe(true);
        await expect(store.findSignUp(CHAT)).resolves.toEqual({
            modelId: id,
            agencyId,
            gmailAddress: "anna@gmail.com",
            gmailConnected: false,
        });
        await expect(store.saveGmail(modelId, "anna@gmail.com")).rejects.toThrow();
    });
});

describe("PrismaNotificationStore", () => {
    test("reads a casting as a card and remembers its message", async () => {
        const agency = await database.db.agency.create({
            data: { name: "A", emailDomain: "a.example", template: "fashion" },
        });
        const [castingId = ""] = await new PrismaCastingStore(database.db).recordEmail(incomingEmail({ modelId }), [
            newCasting({ modelId, agencyId: agency.id }, { askFor: "Giulia" }),
        ]);
        const store = new PrismaNotificationStore(database.db);
        const unsent = { modelId, chatId: null, messageId: null, card: castingCard() };
        await expect(store.findNotification(castingId)).resolves.toEqual(unsent);

        await database.db.fashionModel.update({ where: { id: modelId }, data: { telegramChatId: BigInt(CHAT) } });
        await store.saveMessageId(castingId, 101);
        await expect(store.findNotification(castingId)).resolves.toEqual({ ...unsent, chatId: CHAT, messageId: 101 });
    });

    test.each(["00000000-0000-4000-8000-000000000001", "not-a-uuid"])("finds nothing for %s", async (id) => {
        await expect(new PrismaNotificationStore(database.db).findNotification(id)).resolves.toBeNull();
    });
});

describe("PrismaCastingResearchStore", () => {
    test("follows a casting from new to answered, and forgets the reply when the outcome changes", async () => {
        const agency = await database.db.agency.create({
            data: { name: "A", emailDomain: "a.example", template: "fashion" },
        });
        const [castingId = ""] = await new PrismaCastingStore(database.db).recordEmail(incomingEmail({ modelId }), [
            newCasting({ modelId, agencyId: agency.id }),
        ]);
        const store = new PrismaCastingResearchStore(database.db);
        const { brandId } = await database.db.casting.findUniqueOrThrow({ where: { id: castingId } });
        const none = { chatId: null, cardMessageId: null, replyMessageId: null, outcome: null, research: null };
        await expect(store.findCastingToResearch(castingId)).resolves.toEqual({ brandId, outcome: null });
        await expect(store.findResearchNotification(castingId)).resolves.toEqual({
            ...none,
            brandName: "Rosso Prezioso",
        });

        await database.db.fashionModel.update({ where: { id: modelId }, data: { telegramChatId: BigInt(CHAT) } });
        await new PrismaNotificationStore(database.db).saveMessageId(castingId, 101);
        await new PrismaBrandStore(database.db).saveResearch(brandId, brandResearch(), new Date());
        await store.saveOutcome(castingId, ResearchOutcome.Failed);
        await store.saveReplyMessageId(castingId, 102);
        await store.saveOutcome(castingId, ResearchOutcome.Failed);
        await expect(store.findResearchNotification(castingId)).resolves.toEqual({
            chatId: CHAT,
            cardMessageId: 101,
            replyMessageId: 102,
            outcome: ResearchOutcome.Failed,
            brandName: "Rosso Prezioso",
            research: brandResearch(),
        });

        await store.saveOutcome(castingId, ResearchOutcome.Done);
        await expect(store.findResearchNotification(castingId)).resolves.toMatchObject({
            outcome: ResearchOutcome.Done,
            replyMessageId: null,
        });
    });

    test.each(["00000000-0000-4000-8000-000000000001", "not-a-uuid"])("finds nothing for %s", async (id) => {
        const store = new PrismaCastingResearchStore(database.db);
        await expect(store.findCastingToResearch(id)).resolves.toBeNull();
        await expect(store.findResearchNotification(id)).resolves.toBeNull();
    });
});
