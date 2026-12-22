import { parseArgs } from "node:util";
import { isValidTimezone } from "../CleanCode/Shared/Domain/localTime.js";
import { runCommand } from "../Infrastructure/IoC/adapters/runCommand.js";
import { seedReferenceData } from "../Infrastructure/Sources/Storage/seedReferenceData.js";

// npm run seed -- --model-name "<name>" [--timezone Europe/Rome] [--language en]
// Creates the agency and the model (idempotent) and prints the model id for `ingest`.

const { values } = parseArgs({
    options: {
        "model-name": { type: "string" },
        timezone: { type: "string", default: "Europe/Rome" },
        language: { type: "string", default: "en" },
    },
});

runCommand("seed", async (container) => {
    const modelName = values["model-name"]?.trim();

    if (!modelName) {
        throw new Error("--model-name is required");
    }

    if (!isValidTimezone(values.timezone)) {
        throw new Error(`Unknown timezone "${values.timezone}"`);
    }

    const result = await seedReferenceData(container.database(), {
        modelName,
        timezone: values.timezone,
        language: values.language,
    });
    container.logger.info(result.modelCreated ? "Model created" : "Model already existed", { ...result });
    process.stdout.write(`${result.modelId}\n`);
});
