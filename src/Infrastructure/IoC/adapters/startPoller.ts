import { Container } from "../container.js";

/**
 * Checks Gmail on an interval and publishes `email.received` (D6). Returns how to stop it.
 * Run it in one replica only (D15).
 * TODO(SyncMailbox): call the SyncMailbox use case for every model on each tick.
 */
export function startPoller(container: Container): () => void {
    const { logger, config } = container;
    const intervalMs = config.GMAIL_POLL_INTERVAL_SECONDS * 1000;
    let running = false;

    const tick = (): void => {
        if (running) {
            return;
        } // never overlap ticks once the tick becomes async

        running = true;

        try {
            logger.debug("Poll tick (Gmail not connected yet)");
        } finally {
            running = false;
        }
    };

    const timer = setInterval(tick, intervalMs);
    tick();
    logger.info("Polling Gmail", { intervalSeconds: config.GMAIL_POLL_INTERVAL_SECONDS });

    return () => clearInterval(timer);
}
