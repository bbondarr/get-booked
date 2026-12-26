import { Api, GrammyError, InlineKeyboard, InputMediaBuilder } from "grammy";
import { AdminAlert, AdminAlertsInterface } from "../../../CleanCode/Shared/Contract/adminAlerts.contracts.js";
import { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import { CastingMessengerInterface } from "../../../CleanCode/UseCases/NotifyModel/notifyModel.contracts.js";
import { CastingCard } from "../../../CleanCode/UseCases/NotifyModel/notifyModel.types.js";
import {
    ResearchMessengerInterface,
    ResearchReply,
} from "../../../CleanCode/UseCases/NotifyResearch/notifyResearch.contracts.js";
import { BrandPhoto } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { MailboxMessengerInterface } from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.contracts.js";
import { castingCardHtml } from "./castingCardHtml.js";
import { callTelegram, toLoggableError } from "./createTelegramApi.js";
import { photoCaption, researchReplyHtml } from "./researchReplyHtml.js";

/** Telegram allows 4096 characters per message; database errors can be longer. */
const MAX_ERROR_LENGTH = 1000;

/** Everything the app sends by itself: messages to models and alerts to the admin chat. The bot's answers are in Entrypoints/Bot. */
export class TelegramMessenger
    implements CastingMessengerInterface, ResearchMessengerInterface, MailboxMessengerInterface, AdminAlertsInterface
{
    constructor(
        private readonly api: Api,
        /** null when none is configured; alerts are then only logged. */
        private readonly adminChatId: string | null,
        private readonly logger: LoggerInterface
    ) {}

    async sendCard(chatId: number, card: CastingCard): Promise<number> {
        const message = await callTelegram(() =>
            this.api.sendMessage(chatId, castingCardHtml(card), {
                parse_mode: "HTML",
                // A map preview would be larger than the card itself.
                link_preview_options: { is_disabled: true },
            })
        );

        return message.message_id;
    }

    /**
     * Photos first: they are the part that fails most, and as long as nothing was sent, a retry repeats nothing.
     * They arrive silently, so the model hears one sound.
     */
    async sendResearch({ chatId, cardMessageId, brandName, research }: ResearchReply): Promise<number> {
        // Without the option, Telegram refuses the message when the card was deleted.
        const reply = { reply_parameters: { message_id: cardMessageId, allow_sending_without_reply: true } };
        const photos = await this.sendPhotos(chatId, research?.photos ?? [], reply);

        const message = await callTelegram(() =>
            this.api.sendMessage(chatId, researchReplyHtml(brandName, research && { ...research, photos }), {
                ...reply,
                parse_mode: "HTML",
                link_preview_options: { is_disabled: true },
            })
        );

        return message.message_id;
    }

    async sendReconnectRequest(chatId: number, connectUrl: string): Promise<void> {
        await callTelegram(() =>
            this.api.sendMessage(
                chatId,
                "⚠️ I can't read your Gmail any more, so new castings will not arrive. " +
                    "Please connect it again. Castings sent in the meantime will follow.",
                { reply_markup: new InlineKeyboard().url("Connect Gmail", connectUrl) }
            )
        );
    }

    async sendAlert({ step, reference, error }: AdminAlert): Promise<void> {
        if (this.adminChatId === null) {
            this.logger.warning("Admin alert not sent: no admin chat configured", { step, reference });

            return;
        }

        const reason = (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_LENGTH);

        try {
            await this.api.sendMessage(this.adminChatId, `⚠️ ${step}\n${reason}\n${reference}`, {
                link_preview_options: { is_disabled: true },
            });
        } catch (failure) {
            this.logger.error("Could not send an admin alert", { step, reference, error: toLoggableError(failure) });
        }
    }

    /** Returns the photos that Telegram accepted. */
    private async sendPhotos(
        chatId: number,
        photos: readonly BrandPhoto[],
        reply: ReplyOptions
    ): Promise<readonly BrandPhoto[]> {
        const options = { ...reply, disable_notification: true };

        if (photos.length > 1) {
            const album = photos.map((photo) => InputMediaBuilder.photo(photo.url, { caption: photoCaption(photo) }));

            if (await this.isAccepted(() => this.api.sendMediaGroup(chatId, album, options))) {
                return photos;
            }
        }

        // One photo that Telegram cannot load makes it refuse the whole album.
        const accepted: BrandPhoto[] = [];

        for (const photo of photos) {
            const send = () => this.api.sendPhoto(chatId, photo.url, { ...options, caption: photoCaption(photo) });

            if (await this.isAccepted(send)) {
                accepted.push(photo);
            }
        }

        return accepted;
    }

    // false when Telegram fails to accept the photos (url blocked for tg, site answering too long, etc)
    // throws on any other failure.
    private async isAccepted(send: () => Promise<unknown>): Promise<boolean> {
        try {
            await send();

            return true;
        } catch (error) {
            if (error instanceof GrammyError && error.error_code === 400) {
                this.logger.warning("Telegram refused photos", { error: toLoggableError(error) });

                return false;
            }

            throw toLoggableError(error);
        }
    }
}

interface ReplyOptions {
    readonly reply_parameters: { readonly message_id: number; readonly allow_sending_without_reply: boolean };
}
