import { isBusinessException } from "../../../CleanCode/Shared/Contract/exceptions.js";
import type { IncomingCastingEmail } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import {
    CastingCreatedSchema,
    EmailReceivedSchema,
    toIncomingCastingEmail,
    type CastingCreatedMessage,
    type EmailReceivedMessage,
} from "../../Messaging/messages.js";
import { QUEUES } from "../../Messaging/topology.js";
import type { QueueConsumer } from "./QueueDispatcher.js";

/** `email.received` → ProcessCastingEmail. */
export function castingEmailConsumer(
    processEmail: (email: IncomingCastingEmail) => Promise<unknown>
): QueueConsumer<EmailReceivedMessage> {
    return {
        queue: QUEUES.processCastingEmail.name,
        schema: EmailReceivedSchema,
        handle: (message) => processEmail(toIncomingCastingEmail(message)),
        describeFailure: ({ messageId }, error) => ({
            step: isBusinessException(error) ? "PDF rejected" : "Casting failed",
            reference: `Email ${messageId}`,
        }),
    };
}

/** `casting.created` → NotifyModel. */
export function castingCardConsumer(
    notify: (input: { readonly castingId: string }) => Promise<unknown>
): QueueConsumer<CastingCreatedMessage> {
    return {
        queue: QUEUES.notifyModel.name,
        schema: CastingCreatedSchema,
        handle: ({ castingId }) => notify({ castingId }),
        describeFailure: ({ castingId }) => ({ step: "Casting card not sent", reference: `Casting ${castingId}` }),
    };
}
