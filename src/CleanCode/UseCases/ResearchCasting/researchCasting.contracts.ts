// Contracts owned by the use case (ts-usecase-002, D26); implemented in Infrastructure/Sources.

export enum ResearchOutcome {
    Done = "done",
    Failed = "failed",
}

export interface CastingToResearch {
    readonly brandId: string;
    /** null while the casting has no result yet. */
    readonly outcome: ResearchOutcome | null;
}

export interface CastingResearchStoreInterface {
    findCastingToResearch(castingId: string): Promise<CastingToResearch | null>;
    /** A different outcome than before also forgets the reply, so that the model is told about the new one. */
    saveOutcome(castingId: string, outcome: ResearchOutcome): Promise<void>;
}

export interface ResearchEventsPublisherInterface {
    /** Resolves only once the event cannot get lost any more. */
    brandResearched(casting: { readonly castingId: string }): Promise<void>;
}
