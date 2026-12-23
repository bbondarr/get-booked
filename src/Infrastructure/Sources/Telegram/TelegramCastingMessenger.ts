import type { Api } from "grammy";
import type { CastingMessengerInterface } from "../../../CleanCode/UseCases/NotifyModel/notifyModel.contracts.js";
import type { CastingCard } from "../../../CleanCode/UseCases/NotifyModel/notifyModel.types.js";
import { castingCardHtml } from "./castingCardHtml.js";
import { callTelegram } from "./createTelegramApi.js";

export class TelegramCastingMessenger implements CastingMessengerInterface {
    constructor(private readonly api: Api) {}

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
}
