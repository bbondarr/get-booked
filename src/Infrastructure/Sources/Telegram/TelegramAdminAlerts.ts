import type { Api } from "grammy";
import type { AdminAlert, AdminAlertsInterface } from "../../../CleanCode/Shared/Contract/adminAlerts.contracts.js";
import type { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import { toLoggableError } from "./createTelegramApi.js";

/** Telegram allows 4096 characters per message; database errors can be longer. */
const MAX_ERROR_LENGTH = 1000;

/** Alerts to a separate admin chat (D24). */
export class TelegramAdminAlerts implements AdminAlertsInterface {
    constructor(
        private readonly api: Api,
        private readonly chatId: string,
        private readonly logger: LoggerInterface
    ) {}

    async send({ step, reference, error }: AdminAlert): Promise<void> {
        const reason = error instanceof Error ? error.message : String(error);

        try {
            await this.api.sendMessage(this.chatId, `⚠️ ${step}\n${reason.slice(0, MAX_ERROR_LENGTH)}\n${reference}`, {
                link_preview_options: { is_disabled: true },
            });
        } catch (failure) {
            this.logger.error("Could not send an admin alert", { step, reference, error: toLoggableError(failure) });
        }
    }
}

/** Without a bot or an admin chat: the caller's own log entry is all there is. */
export class NoAdminAlerts implements AdminAlertsInterface {
    constructor(private readonly logger: LoggerInterface) {}

    send({ step, reference }: AdminAlert): Promise<void> {
        this.logger.warning("Admin alert not sent: no bot token or admin chat configured", { step, reference });

        return Promise.resolve();
    }
}
