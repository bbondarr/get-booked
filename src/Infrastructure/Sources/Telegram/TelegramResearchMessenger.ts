import { GrammyError, InputMediaBuilder, Api } from "grammy";
import { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import {
    ResearchMessengerInterface,
    ResearchReply,
} from "../../../CleanCode/UseCases/NotifyResearch/notifyResearch.contracts.js";
import { BrandPhoto } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { callTelegram, toLoggableError } from "./createTelegramApi.js";
import { photoCaption, researchReplyHtml } from "./researchReplyHtml.js";

export class TelegramResearchMessenger implements ResearchMessengerInterface {
    constructor(
        private readonly api: Api,
        private readonly logger: LoggerInterface
    ) {}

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

    /** false when Telegram refuses the photos themselves. @throws on any other failure. */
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
