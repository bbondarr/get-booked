import { runProcess } from '../Infrastructure/IoC/adapters/runProcess.js';

// Process `worker` (D16): consumes the pipeline queues. Scalable.
// TODO: one dispatcher per subscription (ts-entrypoints-006) for
//   email.received → ProcessCastingEmail, casting.created → ResearchBrand,
//   casting.* / brand.researched → NotifyModel; retries + dead-letter queues per D24.

runProcess('worker', async (container) => {
    const bus = container.messageBus();
    // Opens the connection now so a broken RabbitMQ setup fails at startup, not on the first message.
    await bus.connection.getDefaultChannel();
    container.logger.info('Connected to RabbitMQ (no consumers registered yet)');

    // Draining in-flight handlers happens in container.close() via arnavmq.close().
    return () => undefined;
});
