// Contracts owned by the use case (ts-usecase-002, D26); implemented in Infrastructure/Sources.

import { AdminAlertsInterface } from "../../Shared/Contract/adminAlerts.contracts.js";
import { GmailLinksInterface } from "../../Shared/Contract/gmailLinks.contracts.js";
import { MailboxPosition } from "../../Shared/Domain/mailboxPosition.js";
import { IncomingCastingEmail } from "../ProcessCastingEmail/processCastingEmail.types.js";

export interface ConnectedMailbox {
    readonly refreshToken: string;
    readonly position: MailboxPosition;
    readonly gmailAddress: string;
    readonly chatId: number;
}

export interface MailboxStoreInterface {
    /** Domains that casting emails come from (D13). */
    listAgencyDomains(): Promise<readonly string[]>;
    /** Ids of the models with a connected mailbox. */
    listConnected(): Promise<readonly string[]>;
    findMailbox(modelId: string): Promise<ConnectedMailbox | null>;
    savePosition(modelId: string, position: MailboxPosition): Promise<void>;
    /** Forgets the access but not the position, so that a new connection continues there. */
    disconnect(modelId: string): Promise<void>;
}

/** Messages that arrived together. */
export interface MailboxChange {
    readonly historyId: string;
    readonly messageIds: readonly string[];
}

export interface EmailSummary {
    readonly fromAddress: string;
    readonly isSpamOrTrash: boolean;
}

export interface EmailPdf {
    readonly filename: string;
    readonly sizeBytes: number;
    download(): Promise<Uint8Array>;
}

export interface MailboxEmail {
    readonly subject: string;
    readonly body: string;
    readonly receivedAt: Date;
    readonly pdfs: readonly EmailPdf[];
}

export interface InboxInterface {
    /** Number of the latest change. */
    currentHistoryId(): Promise<string>;
    /** Arrived messages, oldest first; null when `historyId` is too old for Gmail to answer. */
    changesSince(
        historyId: string
    ): Promise<{ readonly changes: readonly MailboxChange[]; readonly historyId: string } | null>;
    /** Ids of messages with a PDF from these domains, oldest first. */
    findWithPdf(senderDomains: readonly string[], since: Date): Promise<readonly string[]>;
    /** Sender only, so that private emails are never downloaded. null when the message was deleted. */
    readSummary(messageId: string): Promise<EmailSummary | null>;
    /** null when the message was deleted. */
    readEmail(messageId: string): Promise<MailboxEmail | null>;
}

export interface GmailInterface extends GmailLinksInterface {
    /** @throws GmailAccessLostException */
    openInbox(refreshToken: string): Promise<InboxInterface>;
}

export interface EmailEventsPublisherInterface {
    /** Resolves only once the event cannot get lost any more. The same email can be announced more than once. */
    emailReceived(email: IncomingCastingEmail): Promise<void>;
}

export interface MailboxMessengerInterface extends AdminAlertsInterface {
    sendReconnectRequest(chatId: number, connectUrl: string): Promise<void>;
}
