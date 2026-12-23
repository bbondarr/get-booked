import { createHttpApp } from "../Infrastructure/Entrypoints/Http/createHttpApp.js";
import { testResearchRoute } from "../Infrastructure/Entrypoints/Http/testResearchRoute.js";
import { runProcess } from "../Infrastructure/IoC/adapters/runProcess.js";
import { createResearchPdf } from "../Infrastructure/IoC/useCases.js";
import { NodeEnv } from "../Infrastructure/IoC/config.js";
import { ProcessName } from "../Infrastructure/IoC/container.js";

// Process `api` (D16): HTTP endpoints. Scalable.

runProcess(ProcessName.Api, async (container) => {
    const app = createHttpApp({ database: container.database() });

    if (container.config.NODE_ENV === NodeEnv.Development) {
        app.use(testResearchRoute(createResearchPdf(container)));
    }

    const port = container.config.API_PORT;

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
        const listening = app.listen(port, (error?: Error) => (error ? reject(error) : resolve(listening)));
    });
    container.logger.info("HTTP server listening", { port });

    return () =>
        new Promise<void>((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
        });
});
