import { isBusinessException } from "../../../CleanCode/Shared/Contract/exceptions.js";
import { IncomingCastingEmail } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import {
    CastingEventSchema,
    EmailReceivedSchema,
    toIncomingCastingEmail,
    CastingEventMessage,
    EmailReceivedMessage,
} from "../../Messaging/messages.js";
import { QueueName } from "../../Messaging/topology.js";
import { QueueConsumer } from "./QueueDispatcher.js";

/** `email.received` → ProcessCastingEmail. */
export function castingEmailConsumer(
    processEmail: (email: IncomingCastingEmail) => Promise<unknown>
): QueueConsumer<EmailReceivedMessage> {
    return {
        queue: QueueName.ProcessCastingEmail,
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
): QueueConsumer<CastingEventMessage> {
    return {
        queue: QueueName.NotifyModel,
        schema: CastingEventSchema,
        handle: ({ castingId }) => notify({ castingId }),
        describeFailure: ({ castingId }) => ({ step: "Casting card not sent", reference: `Casting ${castingId}` }),
    };
}

/** `casting.created` → ResearchCasting. */
export function castingResearchConsumer(research: {
    execute(input: CastingEventMessage): Promise<unknown>;
    giveUp(input: CastingEventMessage): Promise<void>;
}): QueueConsumer<CastingEventMessage> {
    return {
        queue: QueueName.ResearchCasting,
        schema: CastingEventSchema,
        handle: ({ castingId }) => research.execute({ castingId }),
        onGivenUp: ({ castingId }) => research.giveUp({ castingId }),
        describeFailure: ({ castingId }) => ({ step: "Brand research failed", reference: `Casting ${castingId}` }),
    };
}

/** `card.sent` and `brand.researched` → NotifyResearch. */
export function researchReplyConsumer(
    notify: (input: { readonly castingId: string }) => Promise<unknown>
): QueueConsumer<CastingEventMessage> {
    return {
        queue: QueueName.NotifyResearch,
        schema: CastingEventSchema,
        handle: ({ castingId }) => notify({ castingId }),
        describeFailure: ({ castingId }) => ({ step: "Research reply not sent", reference: `Casting ${castingId}` }),
    };
}
