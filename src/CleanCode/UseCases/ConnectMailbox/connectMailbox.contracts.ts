// Contracts owned by the use case (ts-usecase-002, D26); implemented in Infrastructure/Sources.

import { MailboxPosition } from "../../Shared/Domain/mailboxPosition.js";

export enum ConsentOutcome {
    Granted = "granted",
    /** The answer from Google was used before or is too old. */
    Expired = "expired",
    /** The owner signed in but did not tick the permission to read emails. */
    PermissionMissing = "permission_missing",
}

export type Consent =
    | {
          readonly outcome: ConsentOutcome.Granted;
          /** The account that gave access, as Google spells it. */
          readonly gmailAddress: string;
          readonly refreshToken: string;
          /** The mailbox as it is now. */
          readonly historyId: string;
      }
    | { readonly outcome: ConsentOutcome.Expired | ConsentOutcome.PermissionMissing };

export interface GmailConsentInterface {
    /** The model a connect link was made for; null when the link is forged or too old. */
    readLink(state: string): string | null;
    /** Exchanges the code from Google for lasting access. */
    redeem(code: string): Promise<Consent>;
}

export interface MailboxConnectionStoreInterface {
    /** null when the model does not exist or has not entered an address. `position` is null before the first connection. */
    findOwner(
        modelId: string
    ): Promise<{ readonly gmailAddress: string; readonly position: MailboxPosition | null } | null>;
    connect(
        modelId: string,
        access: { readonly refreshToken: string; readonly position: MailboxPosition }
    ): Promise<void>;
}
