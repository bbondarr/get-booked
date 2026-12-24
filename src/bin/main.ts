import { startApi } from "../Infrastructure/IoC/adapters/startApi.js";
import { startBot } from "../Infrastructure/IoC/adapters/startBot.js";
import { startPoller } from "../Infrastructure/IoC/adapters/startPoller.js";
import { startWorker } from "../Infrastructure/IoC/adapters/startWorker.js";
import { createContainer } from "../Infrastructure/IoC/container.js";

// The app (D47): one process with one container. RUN_API, RUN_BOT, RUN_POLLER and RUN_WORKER choose
// what it runs; everything is on by default. Stops cleanly on SIGTERM/SIGINT (ts-entrypoints-008, D15).

const container = createContainer();
const { config, logger } = container;
const stops: (() => void | Promise<void>)[] = [];
let stopping = false;

async function start(): Promise<void> {
    if (!(config.RUN_API || config.RUN_BOT || config.RUN_POLLER || config.RUN_WORKER)) {
        throw new Error("Nothing to run: RUN_API, RUN_BOT, RUN_POLLER and RUN_WORKER are all false");
    }

    if (config.RUN_API) {
        stops.push(await startApi(container));
    }

    if (config.RUN_BOT) {
        stops.push(startBot(container, () => void shutdown(1)));
    }

    if (config.RUN_POLLER) {
        stops.push(startPoller(container));
    }

    // Last, because it waits for RabbitMQ. container.close() stops it.
    if (config.RUN_WORKER) {
        await startWorker(container);
    }
}

async function shutdown(exitCode: number): Promise<void> {
    if (stopping) {
        return;
    }

    stopping = true;
    logger.info("Shutting down");

    try {
        await Promise.all(stops.map(async (stop) => stop()));
        await container.close();
        logger.info("Stopped");
    } catch (error) {
        logger.critical("Shutdown failed", { error });
        process.exit(1);
    }

    process.exit(exitCode);
}

process.once("SIGTERM", () => void shutdown(0));
process.once("SIGINT", () => void shutdown(0));

start()
    .then(() => logger.info("Started"))
    .catch((error: unknown) => {
        // Stopping during the start makes the rest of it fail, which is expected.
        if (!stopping) {
            logger.critical("Failed to start", { error });
            void shutdown(1);
        }
    });
