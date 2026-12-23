import { normalizeBrandName } from "../../../CleanCode/Shared/Domain/brandName.js";
import { BrandStoreInterface } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.contracts.js";
import { BrandResearch, ResearchedBrand } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { Database } from "./createPrismaClient.js";
import { isUuid } from "./isUuid.js";
import { toResearchedBrand, toResearchJson } from "./mappers/brandMappers.js";
import { ResearchStatus } from "./generated/prisma/client.js";

export class PrismaBrandStore implements BrandStoreInterface {
    constructor(private readonly db: Database) {}

    async findBrand(brandId: string): Promise<ResearchedBrand | null> {
        if (!isUuid(brandId)) {
            return null;
        }

        const row = await this.db.brand.findUnique({ where: { id: brandId } });

        return row ? toResearchedBrand(row) : null;
    }

    async markResearchRunning(brandId: string): Promise<void> {
        await this.db.brand.update({ where: { id: brandId }, data: { researchStatus: ResearchStatus.running } });
    }

    async markResearchFailed(brandId: string): Promise<void> {
        await this.db.brand.update({ where: { id: brandId }, data: { researchStatus: ResearchStatus.failed } });
    }

    async saveResearch(brandId: string, research: BrandResearch, researchedAt: Date): Promise<void> {
        await this.db.brand.update({
            where: { id: brandId },
            data: {
                research: toResearchJson(research),
                website: research.facts.website,
                instagramHandle: research.facts.instagramHandle,
                researchStatus: ResearchStatus.done,
                researchedAt,
            },
        });
    }

    /** For the CLI: the brand with this name, created when new. Returns its id. */
    async ensureBrand(name: string): Promise<string> {
        const normalizedName = normalizeBrandName(name);

        if (!normalizedName) {
            throw new Error(`"${name}" is not a brand name`);
        }

        const { id } = await this.db.brand.upsert({
            where: { normalizedName },
            create: { name: name.trim(), normalizedName },
            update: {},
            select: { id: true },
        });

        return id;
    }
}
