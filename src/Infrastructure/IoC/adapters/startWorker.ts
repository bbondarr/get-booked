import {
    castingCardConsumer,
    castingEmailConsumer,
    castingResearchConsumer,
    researchReplyConsumer,
} from "../../Entrypoints/Consumer/consumers.js";
import { Container } from "../container.js";
import {
    createNotifyModel,
    createNotifyResearch,
    createProcessCastingEmail,
    createResearchCasting,
    telegramSettings,
} from "../useCases.js";
import { subscribe } from "./subscribe.js";

// Consumes the pipeline queues:
//   email.received                → ProcessCastingEmail → casting.created
//   casting.created               → NotifyModel         → card.sent
//                                 → ResearchCasting     → brand.researched
//   card.sent + brand.researched  → NotifyResearch
// Failed messages are retried, then dead-lettered with an admin alert (D24).

/** Has nothing to stop: container.close() finishes the messages in progress, through arnavmq.close(). */
export async function startWorker(container: Container): Promise<void> {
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
}
