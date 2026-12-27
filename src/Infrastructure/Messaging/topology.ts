// Exchange and queues (D16, D24, D43). An event goes to the exchange, which copies it to the queue of every step
// that wants it, so a new step only adds a queue here.
//
//   <queue>             waiting to be processed
//   <queue>.retry.<n>s  failed, waiting n seconds; RabbitMQ then moves the message back to <queue>
//   <queue>.dead        given up; kept until a person looks at it

export const EVENTS_EXCHANGE = "get-booked.events";

export enum QueueName {
    ProcessCastingEmail = "process-casting-email",
    NotifyModel = "notify-model",
    ResearchCasting = "research-casting",
    NotifyResearch = "notify-research",
}

export enum EventName {
    EmailReceived = "email.received",
    CastingCreated = "casting.created",
    CardSent = "card.sent",
    BrandResearched = "brand.researched",
}

const QUEUE_EVENTS: Readonly<Record<QueueName, readonly EventName[]>> = {
    [QueueName.ProcessCastingEmail]: [EventName.EmailReceived],
    [QueueName.NotifyModel]: [EventName.CastingCreated],
    [QueueName.ResearchCasting]: [EventName.CastingCreated],
    /** Two events: the reply needs both the card and the research, and either can come first (D44). */
    [QueueName.NotifyResearch]: [EventName.CardSent, EventName.BrandResearched],
};

export const deadQueue = (queue: QueueName): string => `${queue}.dead`;

/** The delay is part of the name because RabbitMQ refuses to change it on an existing queue. */
export const retryQueue = (queue: QueueName, delaySeconds: number): string => `${queue}.retry.${delaySeconds}s`;

/**
 * Must be the same wherever the queue is declared; RabbitMQ refuses to change it on an existing queue.
 * A message that is rejected unread also ends up in the dead queue.
 * Single active consumer: only one worker at a time gets messages, another takes over when it stops. These steps check
 * whether something was done before doing it, so two at once would do it twice. Research is slow and runs in parallel.
 */
export const queueOptions = (queue: QueueName) => ({
    durable: true,
    deadLetterExchange: "",
    deadLetterRoutingKey: deadQueue(queue),
    arguments: { "x-single-active-consumer": queue !== QueueName.ResearchCasting },
});

/** The part of an AMQP channel that this file needs. */
interface TopologyChannel {
    assertExchange(name: string, type: "topic", options: { durable: boolean }): PromiseLike<unknown>;
    assertQueue(
        name: string,
        options: {
            durable: boolean;
            messageTtl?: number;
            deadLetterExchange?: string;
            deadLetterRoutingKey?: string;
            arguments?: Readonly<Record<string, unknown>>;
        }
    ): PromiseLike<unknown>;
    bindQueue(queue: string, exchange: string, routingKey: string): PromiseLike<unknown>;
}

/** Safe to repeat. Publishers run it too: a message sent before its queue exists would be lost. */
export async function declareTopology(channel: TopologyChannel, retryDelaysSeconds: readonly number[]): Promise<void> {
    await channel.assertExchange(EVENTS_EXCHANGE, "topic", { durable: true });

    for (const name of Object.values(QueueName)) {
        await channel.assertQueue(deadQueue(name), { durable: true });
        await channel.assertQueue(name, queueOptions(name));

        for (const delay of retryDelaysSeconds) {
            await channel.assertQueue(retryQueue(name, delay), {
                durable: true,
                messageTtl: delay * 1000,
                deadLetterExchange: "",
                deadLetterRoutingKey: name,
            });
        }

        for (const event of QUEUE_EVENTS[name]) {
            await channel.bindQueue(name, EVENTS_EXCHANGE, event);
        }
    }
}
