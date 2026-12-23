import { runCommand } from "../Infrastructure/IoC/adapters/runCommand.js";
import { createNotifyModel } from "../Infrastructure/IoC/useCases.js";

// npm run notify -- <casting id>
// Sends a stored casting's card when the worker could not: the model had no chat yet, or every retry failed.

runCommand("notify", async (container) => {
    const castingId = process.argv[2];

    if (!castingId) {
        throw new Error("Usage: npm run notify -- <casting id>");
    }

    process.stdout.write(`${await createNotifyModel(container).execute({ castingId })}\n`);
});
