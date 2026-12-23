// Contracts owned by the use case (ts-usecase-002, D26); implemented in Infrastructure/Sources.

import { CastingCard, CastingNotification } from "./notifyModel.types.js";

export interface NotificationStoreInterface {
    findNotification(castingId: string): Promise<CastingNotification | null>;
    /** Research and change alerts reply to this message (D17). */
    saveMessageId(castingId: string, messageId: number): Promise<void>;
}

export interface CardEventsPublisherInterface {
    /** Resolves only once the event cannot get lost any more. The same card can be announced more than once. */
    cardSent(casting: { readonly castingId: string }): Promise<void>;
}

export interface CastingMessengerInterface {
    /** Returns the id of the sent message. */
    sendCard(chatId: number, card: CastingCard): Promise<number>;
}
