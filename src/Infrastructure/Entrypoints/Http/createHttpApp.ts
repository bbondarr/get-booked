import express, { type Express } from 'express';
import type { Database } from '../../Sources/Storage/createPrismaClient.js';

// HTTP entry points (D16): health probes now; Google OAuth callback and the Telegram
// setup link come with their use cases. Probes are infrastructure-only and call no UseCase.

export function createHttpApp(dependencies: { database: Database }): Express {
    const app = express();
    app.disable('x-powered-by');

    // Liveness: the process is up.
    app.get('/healthz', (_request, response) => {
        response.json({ status: 'ok' });
    });

    // Readiness: the database answers (k8s readinessProbe later).
    app.get('/readyz', async (_request, response) => {
        try {
            await dependencies.database.$queryRaw`SELECT 1`;
            response.json({ status: 'ready' });
        } catch {
            response.status(503).json({ status: 'database unavailable' });
        }
    });

    return app;
}
