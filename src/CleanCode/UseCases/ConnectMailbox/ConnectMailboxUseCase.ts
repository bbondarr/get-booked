import { LoggerInterface } from "../../Shared/Contract/logger.contracts.js";
import { isSameGmailAccount } from "../../Shared/Domain/gmailAddress.js";
import { ConsentOutcome, GmailConsentInterface, MailboxConnectionStoreInterface } from "./connectMailbox.contracts.js";

export enum ConnectMailboxResult {
    Connected = "connected",
    LinkExpired = "link_expired",
    /** The owner pressed Cancel at Google. */
    Declined = "declined",
    PermissionMissing = "permission_missing",
    /** Access was given to another account than the address entered in the bot (D41). */
    WrongAccount = "wrong_account",
}

/**
 * The owner comes back from Google's consent page (D6, D48).
 * A first connection starts at the present, so castings from before are not sent. A repeated one continues where
 * reading stopped, so emails that arrived in between are not lost.
 */
export class ConnectMailboxUseCase {
    constructor(
        private readonly gmail: GmailConsentInterface,
        private readonly store: MailboxConnectionStoreInterface,
        private readonly logger: LoggerInterface
    ) {}

    /** `code` is null when Google sent the owner back without giving access. */
    async execute({
        state,
        code,
    }: {
        readonly state: string;
        readonly code: string | null;
    }): Promise<ConnectMailboxResult> {
        const modelId = this.gmail.readLink(state);
        const owner = modelId === null ? null : await this.store.findOwner(modelId);

        if (modelId === null || !owner) {
            return ConnectMailboxResult.LinkExpired;
        }

        if (code === null) {
            this.logger.info("Gmail access declined", { modelId });

            return ConnectMailboxResult.Declined;
        }

        const now = new Date();
        const consent = await this.gmail.redeem(code);

        switch (consent.outcome) {
            case ConsentOutcome.Expired:
                return ConnectMailboxResult.LinkExpired;
            case ConsentOutcome.PermissionMissing:
                this.logger.warning("Signed in at Google without the permission to read emails", { modelId });

                return ConnectMailboxResult.PermissionMissing;
            case ConsentOutcome.Granted:
                break;
        }

        if (!isSameGmailAccount(consent.gmailAddress, owner.gmailAddress)) {
            this.logger.warning("Gmail access given by another account than the model's", { modelId });

            return ConnectMailboxResult.WrongAccount;
        }

        await this.store.connect(modelId, {
            refreshToken: consent.refreshToken,
            position: owner.position ?? { historyId: consent.historyId, syncedAt: now },
        });
        this.logger.info("Gmail connected", { modelId, continued: owner.position !== null });

        return ConnectMailboxResult.Connected;
    }
}
