import arnavmqFactory from "arnavmq";
import type { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";

// RabbitMQ client (D1). Wire formats and queues are in Infrastructure/Messaging (D22, D26);
// CleanCode only sees business-level publisher contracts.

export type MessageBus = arnavmqFactory.Arnavmq;

/** One message per queue at a time in each worker; more workers give more throughput (D16). */
export const PREFETCH = 1;

interface BusLogEvent {
    readonly message: string;
    readonly error?: Error | null;
    readonly params?: unknown;
}

export function createMessageBus(rabbitmqUrl: string, logger: LoggerInterface): MessageBus {
    // `params` is left out: it can hold the whole message, which is personal data.
    const context = ({ error }: BusLogEvent) => (error ? { error } : {});

    return arnavmqFactory({
        host: rabbitmqUrl,
        prefetch: PREFETCH,
        logger: {
            // Its debug messages contain message contents too.
            debug: () => undefined,
            info: (event: BusLogEvent) => logger.info(event.message, context(event)),
            warn: (event: BusLogEvent) => logger.warning(event.message, context(event)),
            error: (event: BusLogEvent) => logger.error(event.message, context(event)),
        },
    });
}
