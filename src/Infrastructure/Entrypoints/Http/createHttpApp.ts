import express, { Express } from "express";
import { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import { Database } from "../../Sources/Storage/createPrismaClient.js";
import { gmailCallback } from "./gmailCallback.js";

// HTTP entry points (D16): health probes, which call no use case, and Google's OAuth callback.

export function createHttpApp(dependencies: {
    readonly database: Database;
    /** null without a Google client, or when another process runs Gmail. */
    readonly connectMailbox: Parameters<typeof gmailCallback>[0] | null;
    readonly logger: LoggerInterface;
}): Express {
    const app = express();
    app.disable("x-powered-by");

    // Liveness: the process is up.
    app.get("/healthz", (_request, response) => {
        response.json({ status: "ok" });
    });

    // Readiness: the database answers (k8s readinessProbe later).
    app.get("/readyz", async (_request, response) => {
        try {
            await dependencies.database.$queryRaw`SELECT 1`;
            response.json({ status: "ready" });
        } catch {
            response.status(503).json({ status: "database unavailable" });
        }
    });

    if (dependencies.connectMailbox) {
        app.get("/oauth/google/callback", gmailCallback(dependencies.connectMailbox, dependencies.logger));
    }

    return app;
}
