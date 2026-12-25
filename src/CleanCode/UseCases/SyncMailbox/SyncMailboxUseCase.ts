import { AdminAlertsInterface } from "../../Shared/Contract/adminAlerts.contracts.js";
import { GmailLinksInterface } from "../../Shared/Contract/gmailLinks.contracts.js";
import { LoggerInterface } from "../../Shared/Contract/logger.contracts.js";
import { emailDomain } from "../../Shared/Domain/emailAddress.js";
import {
    ConnectedMailbox,
    EmailEventsPublisherInterface,
    GmailInterface,
    InboxInterface,
    MailboxMessengerInterface,
    MailboxStoreInterface,
} from "./syncMailbox.contracts.js";
import { GmailAccessLostException, PdfTooLargeException } from "./syncMailbox.exceptions.js";

/** In the queue a PDF grows by a third (base64), and RabbitMQ accepts 16 MB per message (D43). */
export const MAX_PDF_BYTES = 10 * 1024 * 1024;
/** The admin hears about a mailbox only after this many failures in a row, because a short outage repairs itself. */
export const FAILURES_BEFORE_ALERT = 3;
/** Margin for differences between Google's clock and ours. */
const SEARCH_OVERLAP_MS = 60 * 60_000;

/**
 * Finds new casting emails in every connected mailbox and announces them (D6, D13).
 * The position moves on only after an email is safely in the queue, so nothing is lost; the last emails can be
 * announced twice, which ProcessCastingEmail recognises.
 * One failing mailbox does not stop the others. Keep one instance per process: it counts failures.
 */
export class SyncMailboxUseCase {
    private readonly failuresInARow = new Map<string, number>();

    constructor(
        private readonly gmail: GmailInterface,
        private readonly store: MailboxStoreInterface,
        private readonly publisher: EmailEventsPublisherInterface,
        private readonly links: GmailLinksInterface,
        private readonly messenger: MailboxMessengerInterface,
        private readonly alerts: AdminAlertsInterface,
        private readonly logger: LoggerInterface
    ) {}

    /** Aborting `signal` stops after the email in progress. */
    async execute(signal: AbortSignal): Promise<void> {
        const domains = await this.store.listAgencyDomains();

        for (const modelId of await this.store.listConnected()) {
            if (signal.aborted) {
                return;
            }

            try {
                await this.syncOne(modelId, domains, signal);
                this.failuresInARow.delete(modelId);
            } catch (error) {
                await this.handleFailure(modelId, error);
            }
        }
    }

    private async syncOne(modelId: string, domains: readonly string[], signal: AbortSignal): Promise<void> {
        const mailbox = await this.store.findMailbox(modelId);

        if (!mailbox) {
            return;
        }

        try {
            const inbox = await this.gmail.openInbox(mailbox.refreshToken);
            await this.readNewEmails(modelId, mailbox, inbox, domains, signal);
        } catch (error) {
            if (!(error instanceof GmailAccessLostException)) {
                throw error;
            }

            await this.handleLostAccess(modelId, mailbox, error);
        }
    }

    private async readNewEmails(
        modelId: string,
        { position }: ConnectedMailbox,
        inbox: InboxInterface,
        domains: readonly string[],
        signal: AbortSignal
    ): Promise<void> {
        const syncedAt = new Date();
        const news = await inbox.changesSince(position.historyId);

        if (!news) {
            await this.searchMissedEmails(modelId, position.syncedAt, inbox, domains, signal);

            return;
        }

        for (const { historyId, messageIds } of news.changes) {
            let announced = false;

            for (const messageId of messageIds) {
                if (signal.aborted) {
                    return;
                }

                announced = (await this.announce(modelId, messageId, inbox, domains)) || announced;
            }

            // So that a failure further on does not repeat this email, and with it a paid brand research.
            if (announced) {
                await this.store.savePosition(modelId, { historyId, syncedAt: position.syncedAt });
            }
        }

        await this.store.savePosition(modelId, { historyId: news.historyId, syncedAt });
    }

    /** Gmail keeps changes for about a week; after a longer break the emails have to be searched. */
    private async searchMissedEmails(
        modelId: string,
        lastSyncedAt: Date,
        inbox: InboxInterface,
        domains: readonly string[],
        signal: AbortSignal
    ): Promise<void> {
        this.logger.warning("Gmail no longer knows the last position, searching instead", { modelId, lastSyncedAt });

        // Before the search, so that an email arriving meanwhile is found next time.
        const position = { syncedAt: new Date(), historyId: await inbox.currentHistoryId() };
        const since = new Date(lastSyncedAt.getTime() - SEARCH_OVERLAP_MS);

        for (const messageId of await inbox.findWithPdf(domains, since)) {
            if (signal.aborted) {
                return;
            }

            await this.announce(modelId, messageId, inbox, domains);
        }

        await this.store.savePosition(modelId, position);
    }

    /** Returns whether it was a casting email. */
    private async announce(
        modelId: string,
        messageId: string,
        inbox: InboxInterface,
        domains: readonly string[]
    ): Promise<boolean> {
        const summary = await inbox.readSummary(messageId);

        if (!summary || summary.isSpamOrTrash || !domains.includes(emailDomain(summary.fromAddress))) {
            return false;
        }

        const email = await inbox.readEmail(messageId);

        if (!email) {
            return false;
        }

        if (email.pdfs.length === 0) {
            this.logger.info("Agency email without a PDF skipped", { modelId, messageId });

            return false;
        }

        for (const [index, pdf] of email.pdfs.entries()) {
            // Each PDF is processed as an email of its own; the first keeps Gmail's id.
            const id = index === 0 ? messageId : `${messageId}#${index + 1}`;

            if (pdf.sizeBytes > MAX_PDF_BYTES) {
                const error = new PdfTooLargeException(pdf.sizeBytes);
                this.logger.error("PDF skipped", { modelId, messageId: id, error });
                await this.alerts.send({ step: "PDF skipped", reference: `Email ${id}`, error });
                continue;
            }

            await this.publisher.emailReceived({
                modelId,
                messageId: id,
                fromAddress: summary.fromAddress,
                subject: email.subject,
                body: email.body,
                receivedAt: email.receivedAt,
                pdf: { filename: pdf.filename, bytes: await pdf.download() },
            });
            this.logger.info("Casting email found", { modelId, messageId: id });
        }

        return true;
    }

    /**
     * The model is told first: if that fails, the mailbox stays connected and the next run tries again.
     * After disconnecting, the bot hands out a new link whenever the model writes to it.
     */
    private async handleLostAccess(modelId: string, mailbox: ConnectedMailbox, error: Error): Promise<void> {
        const { chatId, gmailAddress } = mailbox;

        if (chatId !== null) {
            await this.messenger.sendReconnectRequest(chatId, this.links.connectLink({ modelId, gmailAddress }));
        }

        await this.store.disconnect(modelId);
        this.logger.error("Gmail disconnected", { modelId, modelTold: chatId !== null, error });
        await this.alerts.send({ step: "Gmail disconnected", reference: `Model ${modelId}`, error });
    }

    private async handleFailure(modelId: string, error: unknown): Promise<void> {
        const failures = (this.failuresInARow.get(modelId) ?? 0) + 1;
        this.failuresInARow.set(modelId, failures);
        this.logger.error("Mailbox not checked, will be tried again", { modelId, failures, error });

        if (failures === FAILURES_BEFORE_ALERT) {
            await this.alerts.send({ step: "Mailbox not checked", reference: `Model ${modelId}`, error });
        }
    }
}
