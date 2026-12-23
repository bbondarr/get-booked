// Records for NotifyModel (D17).

export interface CastingCardSlot {
    readonly startsAt: Date;
    readonly endsAt: Date;
}

/** What the model needs to know to go to a casting. */
export interface CastingCard {
    readonly brandName: string;
    /** `YYYY-MM-DD` */
    readonly dateFrom: string;
    readonly dateTo: string;
    /** Alternatives; the model goes to one of them (D19). */
    readonly slots: readonly CastingCardSlot[];
    /** For showing the slots (D9). */
    readonly timezone: string;
    readonly address: string;
    readonly client: string;
    readonly contact: string | null;
    readonly askFor: string | null;
    readonly note: string | null;
    /** null for day plans, which name no booker (D29). */
    readonly bookerName: string | null;
}

export interface CastingNotification {
    readonly modelId: string;
    /** null when the model has no chat (created before sign-up existed, D40). */
    readonly chatId: number | null;
    /** Set once the card was sent. */
    readonly messageId: number | null;
    readonly card: CastingCard;
}

export enum NotifyModelResult {
    Sent = "sent",
    AlreadySent = "already_sent",
    /** The model has no Telegram chat. */
    NotLinked = "not_linked",
}
