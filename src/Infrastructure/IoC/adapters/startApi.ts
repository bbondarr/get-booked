import { createHttpApp } from "../../Entrypoints/Http/createHttpApp.js";
import { Container } from "../container.js";
import { createConnectMailbox, googleSettings } from "../useCases.js";

/** Health checks, and Google's callback when this process runs Gmail. Returns how to stop them. */
export async function startApi(container: Container): Promise<() => Promise<void>> {
    const runsCallback = container.config.RUN_GMAIL && googleSettings(container);
    const connectMailbox = runsCallback ? createConnectMailbox(container) : null;
    const app = createHttpApp({
        database: container.database(),
        connectMailbox: connectMailbox && ((input) => connectMailbox.execute(input)),
        logger: container.logger,
    });
    const port = container.config.API_PORT;

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
        const listening = app.listen(port, (error?: Error) => (error ? reject(error) : resolve(listening)));
    });
    container.logger.info("HTTP server listening", { port });

    return () =>
        new Promise<void>((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
        });
}
