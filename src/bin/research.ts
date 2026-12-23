import { parseArgs } from "node:util";
import { runCommand } from "../Infrastructure/IoC/adapters/runCommand.js";
import { createResearchBrand } from "../Infrastructure/IoC/useCases.js";
import { PrismaBrandStore } from "../Infrastructure/Sources/Storage/PrismaBrandStore.js";

// M5 entry point for one brand by hand; the worker researches new castings itself (D44):
//   npm run research -- "<brand name>" [--fresh]
// Creates the brand when it is new, then prints the research. Within 90 days it is reused (D21),
// unless --fresh is given.
// Costs API credit for each new brand; the usage is logged.

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { fresh: { type: "boolean", default: false } },
});

runCommand("research", async (container) => {
    const name = positionals.join(" ").trim();

    if (!name) {
        throw new Error('Usage: npm run research -- "<brand name>" [--fresh]');
    }

    const brandId = await new PrismaBrandStore(container.database()).ensureBrand(name);
    const result = await createResearchBrand(container).execute({ brandId, fresh: values.fresh });
    process.stdout.write(`${JSON.stringify(result)}\n`);
});
