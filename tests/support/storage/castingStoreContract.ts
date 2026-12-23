import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "@jest/globals";
import type {
    CastingMatchKey,
    CastingStoreInterface,
} from "../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.contracts.js";
import type {
    Agency,
    FashionModel,
} from "../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { incomingEmail, newCasting } from "../castingData.js";

export interface CastingStoreHarness {
    readonly store: CastingStoreInterface;
    readonly models: readonly [FashionModel, FashionModel];
    readonly agencies: readonly [Agency, Agency];
}

/** Behaviour every CastingStoreInterface must have. `create` returns an empty store with two models and agencies. */
export function castingStoreContract(create: () => Promise<CastingStoreHarness>): void {
    describe("CastingStoreInterface contract", () => {
        let harness: CastingStoreHarness;
        let store: CastingStoreInterface;
        let owner: { modelId: string; agencyId: string };
        let key: CastingMatchKey;

        beforeEach(async () => {
            harness = await create();
            store = harness.store;
            owner = { modelId: harness.models[0].id, agencyId: harness.agencies[0].id };
            key = {
                ...owner,
                client: "MDP SRL",
                dateFrom: "2026-12-21",
                firstSlotStartsAt: new Date("2026-12-21T13:00:00Z"),
            };
        });

        const storeOne = async (): Promise<string> => {
            const email = incomingEmail({ modelId: owner.modelId });
            const [id] = await store.recordEmail(email, [newCasting(owner)]);

            return id ?? "";
        };

        test("finds a model by id", async () => {
            await expect(store.findModel(owner.modelId)).resolves.toEqual(harness.models[0]);
        });

        test.each([
            ["an unknown id", randomUUID()],
            ["a malformed id", "not-a-uuid"],
        ])("finds no model for %s", async (_name, id) => {
            await expect(store.findModel(id)).resolves.toBeNull();
        });

        test("finds an agency by email domain", async () => {
            const [agency] = harness.agencies;
            await expect(store.findAgencyByEmailDomain(agency.emailDomain)).resolves.toEqual(agency);
            await expect(store.findAgencyByEmailDomain("unknown.example")).resolves.toBeNull();
        });

        test("remembers a stored email and its castings per model", async () => {
            const id = await storeOne();
            await expect(store.findCastingsOfEmail(owner.modelId, "message-1")).resolves.toEqual([id]);
            await expect(store.findCastingsOfEmail(owner.modelId, "message-2")).resolves.toBeNull();
            await expect(store.findCastingsOfEmail(harness.models[1].id, "message-1")).resolves.toBeNull();
        });

        test("matches a stored casting on the whole key, ignoring client case", async () => {
            const id = await storeOne();
            await expect(store.findMatchingCasting(key)).resolves.toBe(id);
            await expect(store.findMatchingCasting({ ...key, client: " mdp srl " })).resolves.toBe(id);
        });

        test("does not match when any part of the key differs", async () => {
            await storeOne();
            const different: Partial<CastingMatchKey>[] = [
                { modelId: harness.models[1].id },
                { agencyId: harness.agencies[1].id },
                { client: "MDP" },
                { dateFrom: "2026-12-22" },
                { firstSlotStartsAt: new Date("2026-12-21T13:15:00Z") },
            ];

            for (const change of different) {
                await expect(store.findMatchingCasting({ ...key, ...change })).resolves.toBeNull();
            }
        });

        test("matches the first slot only, not the second", async () => {
            const second = new Date("2026-12-21T15:00:00Z");
            const casting = newCasting(owner);
            await store.recordEmail(incomingEmail({ modelId: owner.modelId }), [
                { ...casting, slots: [...casting.slots, { slotNo: 2, startsAt: second, endsAt: second }] },
            ]);
            await expect(store.findMatchingCasting({ ...key, firstSlotStartsAt: second })).resolves.toBeNull();
        });

        test("returns casting ids in the order given", async () => {
            const ids = await store.recordEmail(incomingEmail({ modelId: owner.modelId, messageId: "message-2" }), [
                newCasting(owner, { client: "VELA" }),
                newCasting(owner, { client: "ACME" }),
            ]);
            expect(ids).toEqual([
                await store.findMatchingCasting({ ...key, client: "VELA" }),
                await store.findMatchingCasting({ ...key, client: "ACME" }),
            ]);
        });

        test("stores nothing when one casting cannot be stored", async () => {
            await expect(
                store.recordEmail(incomingEmail({ modelId: owner.modelId }), [
                    newCasting(owner),
                    newCasting({ ...owner, agencyId: randomUUID() }),
                ])
            ).rejects.toThrow();
            await expect(store.findMatchingCasting(key)).resolves.toBeNull();
            await expect(store.findCastingsOfEmail(owner.modelId, "message-1")).resolves.toBeNull();
        });

        test("remembers an email without new castings", async () => {
            const email = incomingEmail({ modelId: owner.modelId });
            await expect(store.recordEmail(email, [])).resolves.toEqual([]);
            await expect(store.findCastingsOfEmail(owner.modelId, email.messageId)).resolves.toEqual([]);
        });

        test("rejects the same email twice", async () => {
            await storeOne();
            await expect(storeOne()).rejects.toThrow();
        });
    });
}
