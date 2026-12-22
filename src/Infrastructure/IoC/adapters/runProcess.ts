import { createContainer, type Container, type ProcessName } from "../container.js";

// Shared runtime plumbing for every process (ts-entrypoints-008, D15):
// build the container, start the adapter, stop cleanly on SIGTERM/SIGINT.

export type Stop = () => void | Promise<void>;
export type Start = (container: Container) => Stop | Promise<Stop>;

export function runProcess(processName: ProcessName, start: Start): void {
    const container = createContainer(processName);
    const { logger } = container;
    let stop: Stop | undefined;
    let stopping = false;

    const shutdown = async (signal: string): Promise<void> => {
        if (stopping) {
            return;
        }

        stopping = true;
        logger.info("Shutting down", { signal });

        try {
            await stop?.();
            await container.close();
            logger.info("Stopped");
            process.exitCode = 0;
        } catch (error) {
            logger.critical("Shutdown failed", { error });
            process.exitCode = 1;
        }
    };

    process.once("SIGTERM", () => void shutdown("SIGTERM"));
    process.once("SIGINT", () => void shutdown("SIGINT"));

    Promise.resolve()
        .then(() => start(container))
        .then((stopFn) => {
            stop = stopFn;
            logger.info("Started");
        })
        .catch(async (error: unknown) => {
            logger.critical("Failed to start", { error });
            await container.close().catch(() => undefined);
            process.exit(1);
        });
}
