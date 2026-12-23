import { LoggerInterface } from "../../Shared/Contract/logger.contracts.js";
import { CastingNotFoundException } from "../NotifyModel/notifyModel.exceptions.js";
import {
    NotifyResearchResult,
    ResearchMessengerInterface,
    ResearchNotificationStoreInterface,
} from "./notifyResearch.contracts.js";
import { ResearchOutcome } from "../ResearchCasting/researchCasting.contracts.js";

/**
 * Sends the brand research as a reply to the casting card, once (D17, D44).
 * Runs after the card was sent and after the research has a result, in either order:
 * the first of the two finds the other one missing and does nothing.
 */
export class NotifyResearchUseCase {
    constructor(
        private readonly store: ResearchNotificationStoreInterface,
        private readonly messenger: ResearchMessengerInterface,
        private readonly logger: LoggerInterface
    ) {}

    async execute({ castingId }: { readonly castingId: string }): Promise<NotifyResearchResult> {
        const notification = await this.store.findResearchNotification(castingId);

        if (!notification) {
            throw new CastingNotFoundException(castingId);
        }

        const { chatId, cardMessageId, replyMessageId, outcome, brandName } = notification;

        if (replyMessageId !== null) {
            return NotifyResearchResult.AlreadySent;
        }

        if (chatId === null || cardMessageId === null || outcome === null) {
            this.logger.debug("Research reply not ready", { castingId, cardSent: cardMessageId !== null, outcome });

            return NotifyResearchResult.NotReady;
        }

        const research = outcome === ResearchOutcome.Done ? notification.research : null;
        const messageId = await this.messenger.sendResearch({ chatId, cardMessageId, brandName, research });
        await this.store.saveReplyMessageId(castingId, messageId);
        this.logger.info("Research reply sent", { castingId, outcome });

        return NotifyResearchResult.Sent;
    }
}
