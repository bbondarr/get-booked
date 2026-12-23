import { runCommand } from "../Infrastructure/IoC/adapters/runCommand.js";
import { createNotifyModel } from "../Infrastructure/IoC/useCases.js";

// npm run notify -- <casting id>
// Sends a stored casting's card when `ingest` could not, e.g. because the model had no chat yet.
// Until the worker retries this by itself (M3).

runCommand("notify", async (container) => {
    const castingId = process.argv[2];

    if (!castingId) {
        throw new Error("Usage: npm run notify -- <casting id>");
    }

    process.stdout.write(`${await createNotifyModel(container).execute({ castingId })}\n`);
});
