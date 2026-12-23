import type { AdminAlertsInterface } from "../../../CleanCode/Shared/Contract/adminAlerts.contracts.js";
import { isBusinessException } from "../../../CleanCode/Shared/Contract/exceptions.js";
import type { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import type {
    CastingOutcome,
    IncomingCastingEmail,
} from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";

// Email → castings → one card per new casting (M2), in-process until the queues connect the two steps (M3).

export interface IngestEmailDependencies {
    processEmail(email: IncomingCastingEmail): Promise<readonly CastingOutcome[]>;
    notify(castingId: string): Promise<unknown>;
    readonly alerts: AdminAlertsInterface;
    readonly logger: LoggerInterface;
}

/** @throws when the email cannot be processed. A card that cannot be sent is logged and alerted: the casting is stored. */
export async function ingestEmail(
    email: IncomingCastingEmail,
    dependencies: IngestEmailDependencies
): Promise<readonly CastingOutcome[]> {
    const { alerts, logger } = dependencies;
    let outcomes: readonly CastingOutcome[];

    try {
        outcomes = await dependencies.processEmail(email);
    } catch (error) {
        const step = isBusinessException(error) ? "PDF rejected" : "Casting failed";
        await alerts.send({ step, reference: `Email ${email.messageId}`, error });

        throw error;
    }

    for (const outcome of outcomes) {
        if (outcome.effect !== "created") {
            continue;
        }

        const { castingId } = outcome;

        try {
            await dependencies.notify(castingId);
        } catch (error) {
            logger.error("Casting card not sent", { castingId, error });
            await alerts.send({ step: "Casting card not sent", reference: `Casting ${castingId}`, error });
        }
    }

    return outcomes;
}
