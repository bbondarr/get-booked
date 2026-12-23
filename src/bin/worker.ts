import { castingCardConsumer, castingEmailConsumer } from "../Infrastructure/Entrypoints/Consumer/consumers.js";
import { runProcess } from "../Infrastructure/IoC/adapters/runProcess.js";
import { subscribe } from "../Infrastructure/IoC/adapters/subscribe.js";
import { createNotifyModel, createProcessCastingEmail, telegramSettings } from "../Infrastructure/IoC/useCases.js";

// Process `worker` (D16): consumes the pipeline queues. Scalable.
//   email.received → ProcessCastingEmail → casting.created → NotifyModel
// Failed messages are retried, then dead-lettered with an admin alert (D24).

runProcess("worker", async (container) => {
    const { logger } = container;
    // Opens the connection now so a broken RabbitMQ setup fails at startup, not on the first message.
    await container.publisher().prepare();

    const processEmail = createProcessCastingEmail(container);
    await subscribe(
        container,
        castingEmailConsumer((email) => processEmail.execute(email))
    );

    if (telegramSettings(container)) {
        const notifyModel = createNotifyModel(container);
        await subscribe(
            container,
            castingCardConsumer((input) => notifyModel.execute(input))
        );
    } else {
        logger.warning("TELEGRAM_BOT_TOKEN is not set; casting cards wait in the queue");
    }

    // Finishing the messages in progress happens in container.close(), through arnavmq.close().
    return () => undefined;
});
