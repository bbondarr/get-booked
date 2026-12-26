import { AdminAlert, AdminAlertsInterface } from "../../../CleanCode/Shared/Contract/adminAlerts.contracts.js";
import { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";

/** Without a bot token: the caller's own log entry is all there is. */
export class NoAdminAlerts implements AdminAlertsInterface {
    constructor(private readonly logger: LoggerInterface) {}

    sendAlert({ step, reference }: AdminAlert): Promise<void> {
        this.logger.warning("Admin alert not sent: no bot token configured", { step, reference });

        return Promise.resolve();
    }
}
