// Contracts owned by the use case (ts-usecase-002, D26); implemented in Infrastructure/Sources.

import { BrandResearch } from "../ResearchBrand/researchBrand.types.js";
import { ResearchOutcome } from "../ResearchCasting/researchCasting.contracts.js";

export interface ResearchNotification {
    readonly chatId: number | null;
    /** The casting card; null until it was sent. */
    readonly cardMessageId: number | null;
    /** The research reply; null until it was sent. */
    readonly replyMessageId: number | null;
    /** null until the research has a result. */
    readonly outcome: ResearchOutcome | null;
    readonly brandName: string;
    readonly research: BrandResearch | null;
}

export interface ResearchNotificationStoreInterface {
    findResearchNotification(castingId: string): Promise<ResearchNotification | null>;
    saveReplyMessageId(castingId: string, messageId: number): Promise<void>;
}

export interface ResearchReply {
    readonly chatId: number;
    readonly cardMessageId: number;
    readonly brandName: string;
    /** null = the brand could not be researched. */
    readonly research: BrandResearch | null;
}

export interface ResearchMessengerInterface {
    /** Replies to the casting card. Returns the id of the summary message. */
    sendResearch(reply: ResearchReply): Promise<number>;
}

export enum NotifyResearchResult {
    Sent = "sent",
    AlreadySent = "already_sent",
    /** The card or the research is still missing. */
    NotReady = "not_ready",
}
