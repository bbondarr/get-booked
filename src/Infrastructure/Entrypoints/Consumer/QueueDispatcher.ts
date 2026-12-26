import { z } from "zod";
import { AdminAlertsInterface } from "../../../CleanCode/Shared/Contract/adminAlerts.contracts.js";
import { isBusinessException } from "../../../CleanCode/Shared/Contract/exceptions.js";
import { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import { QueueName } from "../../Messaging/topology.js";

/** Maps the messages of one queue to a use case (ts-entrypoints-005). Knows nothing about retries. */
export interface QueueConsumer<Message> {
    readonly queue: QueueName;
    readonly schema: z.ZodType<Message>;
    handle(message: Message): Promise<unknown>;
    /** Runs before a message is given up, e.g. to tell the model. Can run more than once. */
    onGivenUp?(message: Message): Promise<void>;
    /** What to tell the admin when a message is given up. */
    describeFailure(message: Message, error: unknown): { readonly step: string; readonly reference: string };
}

export interface FailedMessagesInterface {
    retry(queue: QueueName, body: unknown, failedAttempts: number, delaySeconds: number): Promise<void>;
    deadLetter(queue: QueueName, body: unknown, failedAttempts: number, error: unknown): Promise<void>;
}

/**
 * One per queue; owns retries and dead-lettering (D24, ts-entrypoints-006).
 * Resolving acknowledges the message. Rejecting returns it to the queue, which happens only when it could
 * not be moved to the retry or dead queue either.
 */
export class QueueDispatcher<Message> {
    constructor(
        private readonly consumer: QueueConsumer<Message>,
        private readonly failedMessages: FailedMessagesInterface,
        private readonly retryDelaysSeconds: readonly number[],
        private readonly alerts: AdminAlertsInterface,
        private readonly logger: LoggerInterface
    ) {}

    async dispatch(body: unknown, earlierFailures: number): Promise<void> {
        const { queue, schema } = this.consumer;
        const parsed = schema.safeParse(body);

        if (!parsed.success) {
            const failure = { step: "Invalid queue message", reference: `Queue ${queue}` };
            await this.giveUp(body, earlierFailures + 1, parsed.error, failure);

            return;
        }

        try {
            await this.consumer.handle(parsed.data);
        } catch (error) {
            await this.handleFailure(body, parsed.data, earlierFailures, error);
        }
    }

    private async handleFailure(
        body: unknown,
        message: Message,
        earlierFailures: number,
        error: unknown
    ): Promise<void> {
        const { queue } = this.consumer;
        const failedAttempts = earlierFailures + 1;
        const failure = this.consumer.describeFailure(message, error);
        const delaySeconds = this.retryDelaysSeconds[earlierFailures];

        // Business exceptions are permanent: the same message would fail in the same way again.
        if (isBusinessException(error) || delaySeconds === undefined) {
            await this.consumer.onGivenUp?.(message);
            await this.giveUp(body, failedAttempts, error, failure);

            return;
        }

        await this.failedMessages.retry(queue, body, failedAttempts, delaySeconds);
        this.logger.warning("Message failed, will be retried", {
            queue,
            reference: failure.reference,
            failedAttempts,
            delaySeconds,
            error,
        });
    }

    private async giveUp(
        body: unknown,
        failedAttempts: number,
        error: unknown,
        failure: { readonly step: string; readonly reference: string }
    ): Promise<void> {
        const { queue } = this.consumer;
        await this.failedMessages.deadLetter(queue, body, failedAttempts, error);
        this.logger.error("Message moved to the dead-letter queue", { queue, ...failure, failedAttempts, error });
        await this.alerts.sendAlert({ ...failure, error });
    }
}
