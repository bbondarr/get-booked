import { QueueDispatcher, type QueueConsumer } from "../../Entrypoints/Consumer/QueueDispatcher.js";
import { queueOptions } from "../../Messaging/topology.js";
import { PREFETCH } from "../../Sources/Messaging/createMessageBus.js";
import { FAILED_ATTEMPTS_HEADER } from "../../Sources/Messaging/RabbitMqPublisher.js";
import type { Container } from "../container.js";
import { createAdminAlerts } from "../useCases.js";

/** Starts consuming a queue. The queues must exist: call `publisher().prepare()` first. */
export async function subscribe<Message>(container: Container, consumer: QueueConsumer<Message>): Promise<void> {
    const { queue } = consumer;
    const dispatcher = new QueueDispatcher(
        consumer,
        container.publisher(),
        container.config.RETRY_DELAYS_SECONDS,
        createAdminAlerts(container),
        container.logger
    );

    const bus = container.messageBus();
    const options = { ...queueOptions(queue), channel: { prefetch: PREFETCH } };
    const subscribed = await bus.subscribe(queue, options, async (body: unknown, properties: MessageProperties) => {
        // No return value: arnavmq would treat it as an answer to the sender.
        await dispatcher.dispatch(body, Number(properties.headers?.[FAILED_ATTEMPTS_HEADER] ?? 0));
    });

    if (!subscribed) {
        throw new Error(`Could not consume from queue ${queue}`);
    }

    container.logger.info("Consuming", { queue });
}

interface MessageProperties {
    readonly headers?: Readonly<Record<string, unknown>> | undefined;
}
