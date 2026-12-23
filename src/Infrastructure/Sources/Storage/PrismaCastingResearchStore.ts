import {
    ResearchNotification,
    ResearchNotificationStoreInterface,
} from "../../../CleanCode/UseCases/NotifyResearch/notifyResearch.contracts.js";
import {
    CastingResearchStoreInterface,
    CastingToResearch,
    ResearchOutcome,
} from "../../../CleanCode/UseCases/ResearchCasting/researchCasting.contracts.js";
import { Database } from "./createPrismaClient.js";
import { ResearchStatus } from "./generated/prisma/client.js";
import { isUuid } from "./isUuid.js";
import { toResearchedBrand } from "./mappers/brandMappers.js";

/** The research of one casting: its result, and the reply that told the model. */
export class PrismaCastingResearchStore implements CastingResearchStoreInterface, ResearchNotificationStoreInterface {
    constructor(private readonly db: Database) {}

    async findCastingToResearch(castingId: string): Promise<CastingToResearch | null> {
        if (!isUuid(castingId)) {
            return null;
        }

        const row = await this.db.casting.findUnique({
            where: { id: castingId },
            select: { brandId: true, researchStatus: true },
        });

        return row ? { brandId: row.brandId, outcome: toOutcome(row.researchStatus) } : null;
    }

    async saveOutcome(castingId: string, outcome: ResearchOutcome): Promise<void> {
        const researchStatus = outcome === ResearchOutcome.Done ? ResearchStatus.done : ResearchStatus.failed;
        // Without a match, the same outcome was saved before and its reply stays valid.
        await this.db.casting.updateMany({
            where: { id: castingId, researchStatus: { not: researchStatus } },
            data: { researchStatus, researchMessageId: null },
        });
    }

    async findResearchNotification(castingId: string): Promise<ResearchNotification | null> {
        if (!isUuid(castingId)) {
            return null;
        }

        const row = await this.db.casting.findUnique({
            where: { id: castingId },
            include: { model: { select: { telegramChatId: true } }, brand: true },
        });

        if (!row) {
            return null;
        }

        return {
            chatId: toNumber(row.model.telegramChatId),
            cardMessageId: toNumber(row.telegramMessageId),
            replyMessageId: toNumber(row.researchMessageId),
            outcome: toOutcome(row.researchStatus),
            brandName: row.brand.name,
            research: toResearchedBrand(row.brand).research,
        };
    }

    async saveReplyMessageId(castingId: string, messageId: number): Promise<void> {
        await this.db.casting.update({ where: { id: castingId }, data: { researchMessageId: BigInt(messageId) } });
    }
}

function toOutcome(status: ResearchStatus): ResearchOutcome | null {
    if (status === ResearchStatus.done) {
        return ResearchOutcome.Done;
    }

    return status === ResearchStatus.failed ? ResearchOutcome.Failed : null;
}

function toNumber(id: bigint | null): number | null {
    return id === null ? null : Number(id);
}
