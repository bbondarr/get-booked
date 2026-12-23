import {
    castingCardConsumer,
    castingEmailConsumer,
    castingResearchConsumer,
    researchReplyConsumer,
} from "../Infrastructure/Entrypoints/Consumer/consumers.js";
import { runProcess } from "../Infrastructure/IoC/adapters/runProcess.js";
import { subscribe } from "../Infrastructure/IoC/adapters/subscribe.js";
import {
    createNotifyModel,
    createNotifyResearch,
    createProcessCastingEmail,
    createResearchCasting,
    telegramSettings,
} from "../Infrastructure/IoC/useCases.js";
import { ProcessName } from "../Infrastructure/IoC/container.js";

// Process `worker` (D16): consumes the pipeline queues. Scalable.
//   email.received                → ProcessCastingEmail → casting.created
//   casting.created               → NotifyModel         → card.sent
//                                 → ResearchCasting     → brand.researched
//   card.sent + brand.researched  → NotifyResearch
// Failed messages are retried, then dead-lettered with an admin alert (D24).

runProcess(ProcessName.Worker, async (container) => {
    const { logger } = container;
    // Opens the connection now so a broken RabbitMQ setup fails at startup, not on the first message.
    await container.publisher().prepare();

    const processEmail = createProcessCastingEmail(container);
    await subscribe(
        container,
        castingEmailConsumer((email) => processEmail.execute(email))
    );

    await subscribe(container, castingResearchConsumer(createResearchCasting(container)));

    if (telegramSettings(container)) {
        const notifyModel = createNotifyModel(container);
        await subscribe(
            container,
            castingCardConsumer((input) => notifyModel.execute(input))
        );
        const notifyResearch = createNotifyResearch(container);
        await subscribe(
            container,
            researchReplyConsumer((input) => notifyResearch.execute(input))
        );
    } else {
        logger.warning("TELEGRAM_BOT_TOKEN is not set; cards and research replies wait in the queue");
    }

    // Finishing the messages in progress happens in container.close(), through arnavmq.close().
    return () => undefined;
});
