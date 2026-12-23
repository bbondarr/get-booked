import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { ingestEmail } from "../Infrastructure/IoC/adapters/ingestEmail.js";
import { runCommand } from "../Infrastructure/IoC/adapters/runCommand.js";
import {
    createAdminAlerts,
    createNotifyModel,
    createProcessCastingEmail,
    telegramSettings,
} from "../Infrastructure/IoC/useCases.js";

// M1 entry point until the Gmail poller exists (M2):
//   npm run ingest -- <file.pdf> --model <model id> [--from <address>] [--message-id <id>] [--skip-llm]
// The PDF stands in for one casting email. Its sha256 is the message id unless --message-id is
// given, so re-ingesting the same file is a no-op (prints `[]`). A different message id
// for the same casting reports it as a duplicate (D11, D29).
// With TELEGRAM_BOT_TOKEN set, each new casting is also sent to the model's chat (M2).

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        model: { type: "string" },
        from: { type: "string", default: "booking@fashionmodel.it" },
        "message-id": { type: "string" },
        "skip-llm": { type: "boolean", default: false },
    },
});

runCommand("ingest", async (container) => {
    const [file] = positionals;

    if (!file) {
        throw new Error(
            "Usage: npm run ingest -- <file.pdf> --model <model id> [--from <address>] [--message-id <id>] [--skip-llm]"
        );
    }

    if (!values.model) {
        throw new Error("--model is required (the bot logs it at sign-up)");
    }

    const bytes = new Uint8Array(await readFile(file));
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    const useCase = createProcessCastingEmail(container, { skipLlm: values["skip-llm"] });
    const notifyModel = telegramSettings(container) && createNotifyModel(container);

    if (!notifyModel) {
        container.logger.warning("TELEGRAM_BOT_TOKEN is not set; castings are stored but not sent");
    }

    const email = {
        modelId: values.model,
        messageId: values["message-id"] ?? `file:${sha256}`,
        fromAddress: values.from,
        subject: `CLI ingest ${basename(file)}`,
        body: "",
        receivedAt: new Date(),
        pdf: { filename: basename(file), bytes },
    };
    const result = await ingestEmail(email, {
        processEmail: (incoming) => useCase.execute(incoming),
        notify: async (castingId) => notifyModel?.execute({ castingId }),
        alerts: createAdminAlerts(container),
        logger: container.logger,
    });

    process.stdout.write(`${JSON.stringify(result)}\n`);
});
