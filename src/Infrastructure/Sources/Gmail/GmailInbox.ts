import { z } from "zod";
import {
    EmailSummary,
    InboxInterface,
    MailboxChange,
    MailboxEmail,
} from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.contracts.js";
import { decode, FullMessageSchema, header, pdfParts, textBody } from "./gmailMessage.js";
import { GoogleApiError, googleRequest } from "./googleRequest.js";

const ProfileSchema = z.object({ emailAddress: z.string(), historyId: z.string() });
// Gmail leaves out empty lists.
const HistorySchema = z.object({
    history: z
        .array(
            z.object({
                id: z.string(),
                messagesAdded: z.array(z.object({ message: z.object({ id: z.string() }) })).default([]),
            })
        )
        .default([]),
    historyId: z.string(),
    nextPageToken: z.string().optional(),
});
const MessageListSchema = z.object({
    messages: z.array(z.object({ id: z.string() })).default([]),
    nextPageToken: z.string().optional(),
});
const SummarySchema = z.object({
    labelIds: z.array(z.string()).default([]),
    payload: z.object({ headers: z.array(z.object({ name: z.string(), value: z.string() })).default([]) }),
});
const AttachmentSchema = z.object({ data: z.string() });

/** One mailbox, for as long as its access token is valid (about an hour). */
export class GmailInbox implements InboxInterface {
    constructor(
        private readonly apiUrl: string,
        private readonly accessToken: string
    ) {}

    async profile(): Promise<{ gmailAddress: string; historyId: string }> {
        const { emailAddress, historyId } = await this.get("profile", {}, ProfileSchema);

        return { gmailAddress: emailAddress, historyId };
    }

    async currentHistoryId(): Promise<string> {
        return (await this.profile()).historyId;
    }

    async changesSince(startHistoryId: string): Promise<{ changes: MailboxChange[]; historyId: string } | null> {
        const changes: MailboxChange[] = [];
        let pageToken: string | undefined;

        for (;;) {
            const page = await orNullIfMissing(
                this.get(
                    "history",
                    {
                        startHistoryId,
                        historyTypes: "messageAdded",
                        maxResults: "500",
                        ...(pageToken && { pageToken }),
                    },
                    HistorySchema
                )
            );

            if (!page) {
                return null;
            }

            for (const { id, messagesAdded } of page.history) {
                changes.push({ historyId: id, messageIds: messagesAdded.map(({ message }) => message.id) });
            }

            pageToken = page.nextPageToken;

            if (!pageToken) {
                return { changes, historyId: page.historyId };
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
            const page = await this.get(
                "messages",
                { q, maxResults: "500", ...(pageToken && { pageToken }) },
                MessageListSchema
            );
            ids.push(...page.messages.map(({ id }) => id));
            pageToken = page.nextPageToken;
        } while (pageToken);

        return ids.reverse(); // Gmail lists the newest first.
    }

    async readSummary(messageId: string): Promise<EmailSummary | null> {
        const message = await orNullIfMissing(
            this.get(`messages/${messageId}`, { format: "metadata", metadataHeaders: "From" }, SummarySchema)
        );

        return (
            message && {
                fromAddress: header(message.payload.headers, "From"),
                isSpamOrTrash: message.labelIds.some((label) => label === "SPAM" || label === "TRASH"),
            }
        );
    }

    async readEmail(messageId: string): Promise<MailboxEmail | null> {
        const message = await orNullIfMissing(this.get(`messages/${messageId}`, { format: "full" }, FullMessageSchema));

        return (
            message && {
                subject: header(message.payload.headers, "Subject"),
                body: textBody(message.payload),
                receivedAt: new Date(Number(message.internalDate)),
                pdfs: pdfParts(message.payload).map(({ filename, body }) => ({
                    filename,
                    sizeBytes: body.size,
                    download: async () =>
                        decode(
                            body.attachmentId
                                ? await this.readAttachment(messageId, body.attachmentId)
                                : (body.data ?? "")
                        ),
                })),
            }
        );
    }

    private async readAttachment(messageId: string, attachmentId: string): Promise<string> {
        return (await this.get(`messages/${messageId}/attachments/${attachmentId}`, {}, AttachmentSchema)).data;
    }

    private get<T>(path: string, query: Readonly<Record<string, string>>, schema: z.ZodType<T>): Promise<T> {
        const url = new URL(`/gmail/v1/users/me/${path}`, this.apiUrl);
        url.search = new URLSearchParams(query).toString();

        return googleRequest(url, { headers: { authorization: `Bearer ${this.accessToken}` } }, schema);
    }
}

async function orNullIfMissing<T>(request: Promise<T>): Promise<T | null> {
    try {
        return await request;
    } catch (error) {
        if (error instanceof GoogleApiError && error.status === 404) {
            return null;
        }

        throw error;
    }
}
