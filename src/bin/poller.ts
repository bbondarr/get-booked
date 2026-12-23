import { runProcess } from "../Infrastructure/IoC/adapters/runProcess.js";
import { ProcessName } from "../Infrastructure/IoC/container.js";

// Process `poller` (D6, D16): checks Gmail on an interval and publishes `email.received`.
// Singleton: exactly one replica (D15).
// TODO(SyncMailbox): call the SyncMailbox use case for every model on each tick.

runProcess(ProcessName.Poller, (container) => {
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
});
