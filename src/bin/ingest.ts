import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { runCommand } from "../Infrastructure/IoC/adapters/runCommand.js";

// Stands in for the Gmail poller until M4:
//   npm run ingest -- <file.pdf> --model <model id> [--from <address>] [--message-id <id>]
// Publishes the PDF as one casting email (`email.received`) and prints its message id; the worker does the rest,
// and reports failures to the admin chat.
// The message id is the file's sha256 unless --message-id is given, so ingesting the same file again stores nothing.
// A different message id for the same casting makes the worker report a duplicate (D11, D29).

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        model: { type: "string" },
        from: { type: "string", default: "booking@fashionmodel.it" },
        "message-id": { type: "string" },
    },
});

runCommand("ingest", async (container) => {
    const [file] = positionals;

    if (!file) {
        throw new Error(
            "Usage: npm run ingest -- <file.pdf> --model <model id> [--from <address>] [--message-id <id>]"
        );
    }

    if (!values.model) {
        throw new Error("--model is required (the bot logs it at sign-up)");
    }

    const bytes = new Uint8Array(await readFile(file));
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const messageId = values["message-id"] ?? `file:${sha256}`;

    await container.publisher().emailReceived({
        modelId: values.model,
        messageId,
        fromAddress: values.from,
        subject: `CLI ingest ${basename(file)}`,
        body: "",
        receivedAt: new Date(),
        pdf: { filename: basename(file), bytes },
    });

    process.stdout.write(`${messageId}\n`);
});
