import { runCommand } from "../Infrastructure/IoC/adapters/runCommand.js";
import { AGENCIES, seedAgencies } from "../Infrastructure/Sources/Storage/seedAgencies.js";

// npm run seed
// Creates the agencies (safe to run again). Models are created by signing up in the bot (D41).

runCommand("seed", async (container) => {
    await seedAgencies(container.database());
    container.logger.info("Agencies seeded", { agencies: AGENCIES.map(({ name }) => name) });
});
