import type { BrandStoreInterface } from "../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.contracts.js";
import type {
    BrandResearch,
    ResearchedBrand,
} from "../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";

/** Same guarantees as PrismaBrandStore (ts-storage-008); both run brandStoreContract. */
export class InMemoryBrandStore implements BrandStoreInterface {
    readonly statuses: string[] = [];
    private readonly brands: Map<string, ResearchedBrand>;

    constructor(brands: readonly ResearchedBrand[]) {
        this.brands = new Map(brands.map((brand) => [brand.id, brand]));
    }

    findBrand(brandId: string): Promise<ResearchedBrand | null> {
        return Promise.resolve(this.brands.get(brandId) ?? null);
    }

    markResearchRunning(brandId: string): Promise<void> {
        return this.update(brandId, "running", {});
    }

    markResearchFailed(brandId: string): Promise<void> {
        return this.update(brandId, "failed", {});
    }

    saveResearch(brandId: string, research: BrandResearch, researchedAt: Date): Promise<void> {
        return this.update(brandId, "done", { research, researchedAt });
    }

    private update(brandId: string, status: string, change: Partial<ResearchedBrand>): Promise<void> {
        const brand = this.brands.get(brandId);

        if (!brand) {
            return Promise.reject(new Error(`Brand ${brandId} does not exist`));
        }

        this.brands.set(brandId, { ...brand, ...change });
        this.statuses.push(status);

        return Promise.resolve();
    }
}
