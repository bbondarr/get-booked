import { afterAll, beforeAll, beforeEach, describe, expect, test } from "@jest/globals";
import { PrismaBrandStore } from "../../../../../src/Infrastructure/Sources/Storage/PrismaBrandStore.js";
import { brandFacts, brandResearch } from "../../../../support/brandData.js";
import { createTestDatabase, TestDatabase } from "../../../../support/database/createTestDatabase.js";
import { brandStoreContract } from "../../../../support/storage/brandStoreContract.js";
import { PhotoKind } from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";

let database: TestDatabase;

beforeAll(async () => {
    database = await createTestDatabase();
});
beforeEach(() => database.clear());
afterAll(() => database.close());

async function create() {
    const store = new PrismaBrandStore(database.db);

    return { store, brandId: await store.ensureBrand("Vela") };
}

brandStoreContract(create);

describe("PrismaBrandStore rows", () => {
    const row = () => database.db.brand.findFirstOrThrow();

    test("moves the status along and copies website and handle to their columns", async () => {
        const { store, brandId } = await create();
        await expect(row()).resolves.toMatchObject({ researchStatus: "pending" });
        await store.markResearchRunning(brandId);
        await expect(row()).resolves.toMatchObject({ researchStatus: "running" });
        await store.markResearchFailed(brandId);
        await expect(row()).resolves.toMatchObject({ researchStatus: "failed" });
        await store.saveResearch(brandId, brandResearch(), new Date());
        await expect(row()).resolves.toMatchObject({
            researchStatus: "done",
            website: "https://vela.example/",
            instagramHandle: "vela",
        });
    });

    test("reads research of an unknown shape as none", async () => {
        const { store, brandId } = await create();
        await database.db.brand.update({ where: { id: brandId }, data: { research: { old: true } } });
        await expect(store.findBrand(brandId)).resolves.toMatchObject({ research: null });
    });

    test("keeps own brands and whose photo it is, and reads older research without them", async () => {
        const { store, brandId } = await create();
        const research = brandResearch({
            facts: brandFacts({ ownBrands: [{ name: "Alba", website: null }] }),
            photos: [{ url: "https://alba.example/1.jpg", kind: PhotoKind.Campaign, ownBrand: "Alba" }],
        });
        await store.saveResearch(brandId, research, new Date());
        await expect(store.findBrand(brandId)).resolves.toMatchObject({ research });

        const { ownBrands: _new, ...olderFacts } = { ...brandFacts(), instagramFollowers: null };
        await database.db.brand.update({
            where: { id: brandId },
            data: { research: { facts: { ...olderFacts, castsFor: [] }, photos: [] } },
        });
        await expect(store.findBrand(brandId)).resolves.toMatchObject({ research: { facts: { ownBrands: [] } } });
    });

    test("ensureBrand reuses a brand by normalized name and rejects an empty one", async () => {
        const { store, brandId } = await create();
        await expect(store.ensureBrand(" VELA ")).resolves.toBe(brandId);
        await expect(store.ensureBrand("--")).rejects.toThrow("not a brand name");
        await expect(row()).resolves.toMatchObject({ name: "Vela" });
    });
});
