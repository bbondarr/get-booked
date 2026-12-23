// Exchange and queues (D16, D24, D43). An event goes to the exchange, which copies it to the queue of every step
// that wants it, so a new step (e.g. brand research) only adds a queue here.
//
//   <queue>             waiting to be processed
//   <queue>.retry.<n>s  failed, waiting n seconds; RabbitMQ then moves the message back to <queue>
//   <queue>.dead        given up; kept until a person looks at it

export const EVENTS_EXCHANGE = "get-booked.events";

export const QUEUES = {
    processCastingEmail: { name: "process-casting-email", event: "email.received" },
    notifyModel: { name: "notify-model", event: "casting.created" },
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES]["name"];
export type EventName = (typeof QUEUES)[keyof typeof QUEUES]["event"];

export const deadQueue = (queue: QueueName): string => `${queue}.dead`;

/** The delay is part of the name because RabbitMQ refuses to change it on an existing queue. */
export const retryQueue = (queue: QueueName, delaySeconds: number): string => `${queue}.retry.${delaySeconds}s`;

/** Must be the same wherever the queue is declared. A message that is rejected unread also ends up in the dead queue. */
export const queueOptions = (queue: QueueName) => ({
    durable: true,
    deadLetterExchange: "",
    deadLetterRoutingKey: deadQueue(queue),
});

/** The part of an AMQP channel that this file needs. */
interface TopologyChannel {
    assertExchange(name: string, type: "topic", options: { durable: boolean }): PromiseLike<unknown>;
    assertQueue(
        name: string,
        options: { durable: boolean; messageTtl?: number; deadLetterExchange?: string; deadLetterRoutingKey?: string }
    ): PromiseLike<unknown>;
    bindQueue(queue: string, exchange: string, routingKey: string): PromiseLike<unknown>;
}

/** Safe to repeat. Publishers run it too: a message sent before its queue exists would be lost. */
export async function declareTopology(channel: TopologyChannel, retryDelaysSeconds: readonly number[]): Promise<void> {
    await channel.assertExchange(EVENTS_EXCHANGE, "topic", { durable: true });

    for (const { name, event } of Object.values(QUEUES)) {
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

        await channel.bindQueue(name, EVENTS_EXCHANGE, event);
    }
}
