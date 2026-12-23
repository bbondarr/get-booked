import { LoggerInterface } from "../../Shared/Contract/logger.contracts.js";
import { CastingNotFoundException } from "../NotifyModel/notifyModel.exceptions.js";
import { ResearchBrandUseCase } from "../ResearchBrand/ResearchBrandUseCase.js";
import { BrandNotIdentifiedException } from "../ResearchBrand/researchBrand.exceptions.js";
import {
    CastingResearchStoreInterface,
    ResearchEventsPublisherInterface,
    ResearchOutcome,
} from "./researchCasting.contracts.js";

/**
 * Researches the brand of a new casting and announces the result, good or bad (D17, D44).
 * An unknown brand is a result; any other error is thrown, so that it can be retried.
 * Safe to repeat: a casting that has its research is only announced again.
 */
export class ResearchCastingUseCase {
    constructor(
        private readonly research: ResearchBrandUseCase,
        private readonly store: CastingResearchStoreInterface,
        private readonly publisher: ResearchEventsPublisherInterface,
        private readonly logger: LoggerInterface
    ) {}

    async execute({ castingId }: { readonly castingId: string }): Promise<ResearchOutcome> {
        const casting = await this.store.findCastingToResearch(castingId);

        if (!casting) {
            throw new CastingNotFoundException(castingId);
        }

        const outcome =
            casting.outcome === ResearchOutcome.Done ? ResearchOutcome.Done : await this.researchBrand(casting.brandId);
        await this.finish(castingId, outcome);

        return outcome;
    }

    /** Once retrying has not helped: the model still gets an answer. */
    async giveUp({ castingId }: { readonly castingId: string }): Promise<void> {
        if (await this.store.findCastingToResearch(castingId)) {
            await this.finish(castingId, ResearchOutcome.Failed);
        }
    }

    private async researchBrand(brandId: string): Promise<ResearchOutcome> {
        try {
            await this.research.execute({ brandId });

            return ResearchOutcome.Done;
        } catch (error) {
            if (!(error instanceof BrandNotIdentifiedException)) {
                throw error;
            }

            this.logger.warning("Brand not identified", { brandId, brand: error.brandName });

            return ResearchOutcome.Failed;
        }
    }

    private async finish(castingId: string, outcome: ResearchOutcome): Promise<void> {
        await this.store.saveOutcome(castingId, outcome);
        await this.publisher.brandResearched({ castingId });
    }
}
