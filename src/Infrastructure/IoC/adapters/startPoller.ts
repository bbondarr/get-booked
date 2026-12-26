import { Container } from "../container.js";
import { createSyncMailbox, googleSettings, telegramSettings } from "../useCases.js";

/**
 * Checks every connected mailbox on an interval (D6). Returns how to stop it.
 * Run it in one replica only (D15).
 */
export function startPoller(container: Container): () => Promise<void> {
    const { logger, config } = container;
    const stopping = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    let running = Promise.resolve();

    if (!googleSettings(container) || !telegramSettings(container)) {
        logger.warning("GOOGLE_CLIENT_ID or TELEGRAM_BOT_TOKEN is not set; poller is idle");
        timer = setInterval(() => undefined, 60_000);

        return () => {
            clearInterval(timer);

            return Promise.resolve();
        };
    }

    const sync = createSyncMailbox(container);

    // The next run is planned after the last one has finished, so runs never overlap.
    const run = async (): Promise<void> => {
        try {
            await sync.execute(stopping.signal);
        } catch (error) {
            logger.error("Checking the mailboxes failed", { error });
        }

        if (!stopping.signal.aborted) {
            timer = setTimeout(start, config.GMAIL_POLL_INTERVAL_SECONDS * 1000);
        }
    };
    const start = (): void => {
        running = run();
    };

    start();
    logger.info("Polling Gmail", { intervalSeconds: config.GMAIL_POLL_INTERVAL_SECONDS });

    return async () => {
        stopping.abort();
        clearTimeout(timer);
        await running; // Lets an email in progress reach the queue before the connections close.
    };
}
