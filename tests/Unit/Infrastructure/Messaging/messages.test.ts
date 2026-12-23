import { expect, test } from "@jest/globals";
import {
    EmailReceivedSchema,
    toEmailReceivedMessage,
    toIncomingCastingEmail,
} from "../../../../src/Infrastructure/Messaging/messages.js";
import { incomingEmail } from "../../../support/castingData.js";

test("an email survives the queue, including a large PDF", () => {
    const bytes = new Uint8Array(3_000_000).map((_, index) => index % 256);
    const email = incomingEmail({ pdf: { filename: "casting.pdf", bytes } });
    const received = EmailReceivedSchema.parse(JSON.parse(JSON.stringify(toEmailReceivedMessage(email))));
    const result = toIncomingCastingEmail(received);

    expect({ ...result, pdf: null }).toEqual({ ...email, pdf: null });
    expect(Buffer.from(result.pdf.bytes).equals(Buffer.from(bytes))).toBe(true);
});
