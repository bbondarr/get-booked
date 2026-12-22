import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "@jest/globals";
import type { BrandStoreInterface } from "../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.contracts.js";
import { brandFacts, brandResearch } from "../brandData.js";

/** Behaviour every BrandStoreInterface must have. `create` returns a store with one new brand called "Vela". */
export function brandStoreContract(create: () => Promise<{ store: BrandStoreInterface; brandId: string }>): void {
    describe("BrandStoreInterface contract", () => {
        const researchedAt = new Date("2026-12-01T10:00:00Z");
        let store: BrandStoreInterface;
        let brandId: string;

        beforeEach(async () => {
            ({ store, brandId } = await create());
        });

        test("finds a brand without research", async () => {
            await expect(store.findBrand(brandId)).resolves.toEqual({
                id: brandId,
                name: "Vela",
                research: null,
                researchedAt: null,
            });
        });

        test.each([randomUUID(), "not-a-uuid"])("finds no brand for %s", async (id) => {
            await expect(store.findBrand(id)).resolves.toBeNull();
        });

        test.each([
            ["complete", brandResearch()],
            ["without followers or photos", { facts: brandFacts({ instagramFollowers: null }), photos: [] }],
            ["with a failed photo step", brandResearch({ photos: null })],
        ])("returns saved research: %s", async (_name, research) => {
            await store.saveResearch(brandId, research, researchedAt);
            await expect(store.findBrand(brandId)).resolves.toMatchObject({ research, researchedAt });
        });

        test("keeps earlier research when a new run starts and fails", async () => {
            await store.saveResearch(brandId, brandResearch(), researchedAt);
            await store.markResearchRunning(brandId);
            await store.markResearchFailed(brandId);
            await expect(store.findBrand(brandId)).resolves.toMatchObject({ research: brandResearch(), researchedAt });
        });

        test("rejects an unknown brand", async () => {
            await expect(store.saveResearch(randomUUID(), brandResearch(), researchedAt)).rejects.toThrow();
        });
    });
}
