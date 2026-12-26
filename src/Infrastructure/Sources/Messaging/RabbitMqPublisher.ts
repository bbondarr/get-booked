import { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import { CardEventsPublisherInterface } from "../../../CleanCode/UseCases/NotifyModel/notifyModel.contracts.js";
import { CastingEventsPublisherInterface } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.contracts.js";
import { IncomingCastingEmail } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { ResearchEventsPublisherInterface } from "../../../CleanCode/UseCases/ResearchCasting/researchCasting.contracts.js";
import { EmailEventsPublisherInterface } from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.contracts.js";
import {
    CastingEventSchema,
    EmailReceivedSchema,
    toEmailReceivedMessage,
    CastingEventMessage,
} from "../../Messaging/messages.js";
import {
    deadQueue,
    declareTopology,
    EventName,
    EVENTS_EXCHANGE,
    QueueName,
    retryQueue,
} from "../../Messaging/topology.js";
import { MessageBus } from "./createMessageBus.js";

type Connection = Awaited<ReturnType<MessageBus["connection"]["getConnection"]>>;
type ConfirmChannel = Awaited<ReturnType<Connection["createConfirmChannel"]>>;

/** Header with the number of failed attempts so far. */
export const FAILED_ATTEMPTS_HEADER = "x-failed-attempts";
/** Header on dead messages: why they were given up. */
export const ERROR_HEADER = "x-error";

const MAX_ERROR_LENGTH = 1000;

/**
 * Every method resolves only once RabbitMQ has confirmed the message. arnavmq's own `publish` does not wait for that,
 * so a message could be lost while its sender believes it was sent.
 */
export class RabbitMqPublisher
    implements
        EmailEventsPublisherInterface,
        CastingEventsPublisherInterface,
        CardEventsPublisherInterface,
        ResearchEventsPublisherInterface
{
    private channel: Promise<ConfirmChannel> | undefined;

    constructor(
        private readonly bus: MessageBus,
        private readonly retryDelaysSeconds: readonly number[],
        private readonly logger: LoggerInterface
    ) {}

    /** Connects and declares the queues, so that a broken setup shows at startup. */
    async prepare(): Promise<void> {
        await this.openChannel();
    }

    async emailReceived(email: IncomingCastingEmail): Promise<void> {
        await this.publishEvent(EventName.EmailReceived, EmailReceivedSchema.parse(toEmailReceivedMessage(email)));
    }

    async castingCreated(casting: CastingEventMessage): Promise<void> {
        await this.publishEvent(EventName.CastingCreated, CastingEventSchema.parse(casting));
    }

    async cardSent(casting: CastingEventMessage): Promise<void> {
        await this.publishEvent(EventName.CardSent, CastingEventSchema.parse(casting));
    }

    async brandResearched(casting: CastingEventMessage): Promise<void> {
        await this.publishEvent(EventName.BrandResearched, CastingEventSchema.parse(casting));
    }

    /** Puts a failed message back into its queue after a delay. */
    async retry(queue: QueueName, body: unknown, failedAttempts: number, delaySeconds: number): Promise<void> {
        await this.send("", retryQueue(queue, delaySeconds), body, { [FAILED_ATTEMPTS_HEADER]: failedAttempts });
    }

    async deadLetter(queue: QueueName, body: unknown, failedAttempts: number, error: unknown): Promise<void> {
        const reason = error instanceof Error ? error.message : String(error);

        await this.send("", deadQueue(queue), body, {
            [FAILED_ATTEMPTS_HEADER]: failedAttempts,
            [ERROR_HEADER]: reason.slice(0, MAX_ERROR_LENGTH),
        });
    }

    private publishEvent(event: EventName, body: unknown): Promise<void> {
        return this.send(EVENTS_EXCHANGE, event, body, {});
    }

    private async send(
        exchange: string,
        routingKey: string,
        body: unknown,
        headers: Readonly<Record<string, unknown>>
    ): Promise<void> {
        const channel = await this.openChannel();
        const content = Buffer.from(JSON.stringify(body));
        const options = { persistent: true, contentType: "application/json", headers };

        await new Promise<void>((resolve, reject) => {
            channel.publish(exchange, routingKey, content, options, (error: unknown) => {
                if (error) {
                    reject(error instanceof Error ? error : new Error("RabbitMQ did not accept the message"));
                } else {
                    resolve();
                }
            });
        });
    }

    private openChannel(): Promise<ConfirmChannel> {
        if (!this.channel) {
            const opening = this.createChannel(() => {
                // Closed by RabbitMQ or a lost connection: the next message opens a new one.
                if (this.channel === opening) {
                    this.channel = undefined;
                }
            });
            this.channel = opening;
        }

        return this.channel;
    }

    private async createChannel(onClosed: () => void): Promise<ConfirmChannel> {
        try {
            const connection = await this.bus.connection.getConnection();
            const channel = await connection.createConfirmChannel();
            channel.on("error", (error: unknown) => this.logger.error("RabbitMQ channel failed", { error }));
            channel.on("close", onClosed);
            await declareTopology(channel, this.retryDelaysSeconds);

            return channel;
        } catch (error) {
            onClosed();

            throw error;
        }
    }
}
