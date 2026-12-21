import arnavmqFactory from 'arnavmq';

// RabbitMQ client (D1). Queue wire formats will live in Infrastructure/Messaging contracts (D22, D26);
// CleanCode only sees business-level publisher contracts.

export type MessageBus = arnavmqFactory.Arnavmq;

export function createMessageBus(rabbitmqUrl: string): MessageBus {
    return arnavmqFactory({ host: rabbitmqUrl });
}
