import { LoggerInterface } from "../../Shared/Contract/logger.contracts.js";
import {
    CardEventsPublisherInterface,
    CastingMessengerInterface,
    NotificationStoreInterface,
} from "./notifyModel.contracts.js";
import { CastingNotFoundException } from "./notifyModel.exceptions.js";
import { NotifyModelResult } from "./notifyModel.types.js";

/**
 * Sends the casting card to the model's Telegram chat, once per casting (D17).
 * Safe to repeat: a failed send leaves the casting unsent, and a card sent before is only announced again (D44).
 */
export class NotifyModelUseCase {
    constructor(
        private readonly store: NotificationStoreInterface,
        private readonly messenger: CastingMessengerInterface,
        private readonly publisher: CardEventsPublisherInterface,
        private readonly logger: LoggerInterface
    ) {}

    async execute(input: { readonly castingId: string }): Promise<NotifyModelResult> {
        const { castingId } = input;
        const notification = await this.store.findNotification(castingId);

        if (!notification) {
            throw new CastingNotFoundException(castingId);
        }

        const { modelId, chatId, messageId, card } = notification;

        if (messageId !== null) {
            this.logger.info("Casting card already sent", { castingId });
            await this.publisher.cardSent({ castingId });

            return NotifyModelResult.AlreadySent;
        }

        if (chatId === null) {
            this.logger.warning("Casting card not sent: the model has no Telegram chat", { castingId, modelId });

            return NotifyModelResult.NotLinked;
        }

        await this.store.saveMessageId(castingId, await this.messenger.sendCard(chatId, card));
        this.logger.info("Casting card sent", { castingId, modelId });
        await this.publisher.cardSent({ castingId });

        return NotifyModelResult.Sent;
    }
}
