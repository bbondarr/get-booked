import { afterAll, beforeAll, beforeEach, expect, test } from "@jest/globals";
import { SecretBox } from "../../../../../src/Infrastructure/Sources/Crypto/SecretBox.js";
import { PrismaMailboxStore } from "../../../../../src/Infrastructure/Sources/Storage/PrismaMailboxStore.js";
import { PrismaModelRegistrationStore } from "../../../../../src/Infrastructure/Sources/Storage/PrismaModelRegistrationStore.js";
import { createTestDatabase, TestDatabase } from "../../../../support/database/createTestDatabase.js";

const CHAT = 7_000_000_001;
const position = { historyId: "123", syncedAt: new Date("2026-12-24T10:00:00Z") };
const later = { historyId: "456", syncedAt: new Date("2026-12-24T11:00:00Z") };

let database: TestDatabase;
let store: PrismaMailboxStore;
let modelId: string;

beforeAll(async () => {
    database = await createTestDatabase();
    store = new PrismaMailboxStore(database.db, new SecretBox(Buffer.alloc(32, 1)));
});
beforeEach(async () => {
    await database.clear();
    const data = { name: "Anna", gmailAddress: "anna@gmail.com", telegramChatId: BigInt(CHAT) };
    modelId = (await database.db.fashionModel.create({ data })).id;
});
afterAll(() => database.close());

test("follows a mailbox from connected to disconnected and keeps its position", async () => {
    await expect(store.findOwner(modelId)).resolves.toEqual({ gmailAddress: "anna@gmail.com", position: null });
    await expect(store.listConnected()).resolves.toEqual([]);
    await expect(store.findMailbox(modelId)).resolves.toBeNull();

    await store.connect(modelId, { refreshToken: "secret-token", position });
    await expect(store.listConnected()).resolves.toEqual([modelId]);
    const mailbox = { refreshToken: "secret-token", gmailAddress: "anna@gmail.com", chatId: CHAT };
    await expect(store.findMailbox(modelId)).resolves.toEqual({ ...mailbox, position });

    await store.savePosition(modelId, later);
    await expect(store.findMailbox(modelId)).resolves.toEqual({ ...mailbox, position: later });

    await store.disconnect(modelId);
    await expect(store.listConnected()).resolves.toEqual([]);
    await expect(store.findOwner(modelId)).resolves.toMatchObject({ position: later });
});

test("stores the token encrypted, readable only for its own model and with the same key", async () => {
    await store.connect(modelId, { refreshToken: "secret-token", position });
    const { googleRefreshTokenEnc } = await database.db.fashionModel.findUniqueOrThrow({ where: { id: modelId } });
    expect(googleRefreshTokenEnc).not.toContain("secret-token");

    const otherKey = new PrismaMailboxStore(database.db, new SecretBox(Buffer.alloc(32, 2)));
    await expect(otherKey.findMailbox(modelId)).rejects.toThrow("TOKEN_ENCRYPTION_KEY");

    const other = await database.db.fashionModel.create({
        data: {
            name: "Other",
            telegramChatId: 1n,
            gmailAddress: "other@gmail.com",
            googleRefreshTokenEnc,
            gmailHistoryId: "1",
            gmailSyncedAt: new Date(),
        },
    });
    await expect(store.findMailbox(other.id)).rejects.toThrow("cannot be decrypted");
});

test("sign-up sees the connection, and another address starts from the beginning", async () => {
    const signUps = new PrismaModelRegistrationStore(database.db);
    await expect(signUps.findSignUp(CHAT)).resolves.toMatchObject({ gmailConnected: false });
    await store.connect(modelId, { refreshToken: "secret-token", position });
    await expect(signUps.findSignUp(CHAT)).resolves.toMatchObject({ gmailConnected: true });

    await signUps.saveGmail(modelId, "anna2@gmail.com");
    await expect(store.findOwner(modelId)).resolves.toEqual({ gmailAddress: "anna2@gmail.com", position: null });
});

test("lists the agencies' domains", async () => {
    const agency = (name: string) => ({ name, emailDomain: `${name}.example`, template: "fashion" });
    await database.db.agency.createMany({ data: [agency("b"), agency("a")] });
    await expect(store.listAgencyDomains()).resolves.toEqual(["a.example", "b.example"]);
});

test.each(["00000000-0000-4000-8000-000000000001", "not-a-uuid"])("finds no owner for %s", async (id) => {
    await expect(store.findOwner(id)).resolves.toBeNull();
});
