import { z } from "zod";
import { IncomingCastingEmail } from "../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";

// Wire formats of the queue messages (D22, D26), shared by the publisher (Sources) and the consumers (Entrypoints).
// Both sides validate. Messages can wait in a queue across a deploy: only add optional fields.

/** The whole email with its PDF, so that nothing has to be stored before it is processed (D43). */
export const EmailReceivedSchema = z.object({
    modelId: z.string().min(1),
    messageId: z.string().min(1),
    fromAddress: z.string(),
    subject: z.string(),
    body: z.string(),
    receivedAt: z.iso.datetime(),
    pdf: z.object({ filename: z.string(), base64: z.base64() }),
});

/** `casting.created`, `card.sent` and `brand.researched` only say which casting; the rest is in the database. */
export const CastingEventSchema = z.object({ castingId: z.uuid() });

export type EmailReceivedMessage = z.infer<typeof EmailReceivedSchema>;
export type CastingEventMessage = z.infer<typeof CastingEventSchema>;

export function toEmailReceivedMessage(email: IncomingCastingEmail): EmailReceivedMessage {
    return {
        modelId: email.modelId,
        messageId: email.messageId,
        fromAddress: email.fromAddress,
        subject: email.subject,
        body: email.body,
        receivedAt: email.receivedAt.toISOString(),
        pdf: { filename: email.pdf.filename, base64: Buffer.from(email.pdf.bytes).toString("base64") },
    };
}

export function toIncomingCastingEmail(message: EmailReceivedMessage): IncomingCastingEmail {
    return {
        modelId: message.modelId,
        messageId: message.messageId,
        fromAddress: message.fromAddress,
        subject: message.subject,
        body: message.body,
        receivedAt: new Date(message.receivedAt),
        pdf: { filename: message.pdf.filename, bytes: new Uint8Array(Buffer.from(message.pdf.base64, "base64")) },
    };
}
