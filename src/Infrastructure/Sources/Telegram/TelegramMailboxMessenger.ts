import { Api, InlineKeyboard } from "grammy";
import { MailboxMessengerInterface } from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.contracts.js";
import { callTelegram } from "./createTelegramApi.js";

export class TelegramMailboxMessenger implements MailboxMessengerInterface {
    constructor(private readonly api: Api) {}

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
}
