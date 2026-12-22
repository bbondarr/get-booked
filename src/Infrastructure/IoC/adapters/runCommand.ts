import { isBusinessException } from "../../../CleanCode/Shared/Contract/exceptions.js";
import { createContainer, type Container } from "../container.js";

// One-shot CLI commands (seed, ingest): build the container, run, close, set the exit code.

export function runCommand(name: string, command: (container: Container) => Promise<void>): void {
    const container = createContainer("cli");
    const logger = container.logger.withContext({ command: name });

    command(container)
        .then(() => {
            process.exitCode = 0;
        })
        .catch((error: unknown) => {
            if (isBusinessException(error)) {
                logger.error(error.message, { exception: error.exception });
            } else {
                logger.critical("Command failed", { error });
            }

            process.exitCode = 1;
        })
        .finally(() => container.close().catch(() => undefined));
}
