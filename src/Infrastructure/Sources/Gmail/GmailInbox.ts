import { gmail_v1 } from "@googleapis/gmail";
import {
    EmailSummary,
    InboxInterface,
    MailboxChange,
    MailboxEmail,
} from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.contracts.js";
import { decode, header, pdfParts, textBody } from "./gmailMessage.js";
import { askGoogle, GoogleApiError } from "./googleApiError.js";

/** The mailbox that the client has access to. */
const userId = "me";
const maxResults = 500;

// The `!` below: Google's types mark every field as optional, also those that always come.

/** One mailbox. The client renews its access token by itself. */
export class GmailInbox implements InboxInterface {
    constructor(private readonly gmail: gmail_v1.Gmail) {}

    async profile(): Promise<{ gmailAddress: string; historyId: string }> {
        const { data } = await askGoogle(this.gmail.users.getProfile({ userId }));

        return {
            gmailAddress: data.emailAddress!,
            historyId: data.historyId!,
        };
    }

    async currentHistoryId(): Promise<string> {
        return (await this.profile()).historyId;
    }

    async changesSince(startHistoryId: string): Promise<{ changes: MailboxChange[]; historyId: string } | null> {
        const changes: MailboxChange[] = [];
        let pageToken: string | undefined;

        for (;;) {
            const page = await orNullIfMissing(
                this.gmail.users.history.list({
                    userId,
                    startHistoryId,
                    historyTypes: ["messageAdded"],
                    maxResults,
                    ...(pageToken && { pageToken }),
                })
            );

            if (!page) {
                return null;
            }

            // Gmail leaves out empty lists.
            for (const { id, messagesAdded } of page.history ?? []) {
                changes.push({
                    historyId: id!,
                    messageIds: (messagesAdded ?? []).map(({ message }) => message!.id!),
                });
            }

            pageToken = page.nextPageToken ?? undefined;

            if (!pageToken) {
                return { changes, historyId: page.historyId! };
            }
        }
    }

    async findWithPdf(senderDomains: readonly string[], since: Date): Promise<string[]> {
        if (senderDomains.length === 0) {
            return [];
        }

        const senders = senderDomains.map((domain) => `@${domain}`).join(" OR ");
        // Seconds, because Gmail reads a date as midnight in California.
        const after = Math.floor(since.getTime() / 1000);
        const q = `from:(${senders}) has:attachment filename:pdf after:${after}`;
        const ids: string[] = [];
        let pageToken: string | undefined;

        do {
            const { data } = await askGoogle(
                this.gmail.users.messages.list({ userId, q, maxResults, ...(pageToken && { pageToken }) })
            );
            ids.push(...(data.messages ?? []).map(({ id }) => id!));
            pageToken = data.nextPageToken ?? undefined;
        } while (pageToken);

        return ids.reverse(); // Gmail lists the newest first.
    }

    async readSummary(id: string): Promise<EmailSummary | null> {
        const message = await orNullIfMissing(
            this.gmail.users.messages.get({ userId, id, format: "metadata", metadataHeaders: ["From"] })
        );

        return (
            message && {
                fromAddress: header(message.payload, "From"),
                isSpamOrTrash: (message.labelIds ?? []).some((label) => label === "SPAM" || label === "TRASH"),
            }
        );
    }

    async readEmail(id: string): Promise<MailboxEmail | null> {
        const message = await orNullIfMissing(this.gmail.users.messages.get({ userId, id, format: "full" }));

        if (!message) {
            return null;
        }

        const payload = message.payload!;

        return {
            subject: header(payload, "Subject"),
            body: textBody(payload),
            receivedAt: new Date(Number(message.internalDate!)),
            pdfs: pdfParts(payload).map(({ filename, body }) => ({
                filename: filename ?? "",
                sizeBytes: body?.size ?? 0,
                download: async () =>
                    decode(body?.attachmentId ? await this.readAttachment(id, body.attachmentId) : (body?.data ?? "")),
            })),
        };
    }

    private async readAttachment(messageId: string, id: string): Promise<string> {
        const { data } = await askGoogle(this.gmail.users.messages.attachments.get({ userId, messageId, id }));

        return data.data ?? ""; // Empty for an empty file.
    }
}

async function orNullIfMissing<T>(request: Promise<{ data: T }>): Promise<T | null> {
    try {
        return (await askGoogle(request)).data;
    } catch (error) {
        if (error instanceof GoogleApiError && error.status === 404) {
            return null;
        }

        throw error;
    }
}
