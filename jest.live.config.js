// @ts-check
// TEMPORARY: calls the real Claude API (costs credit). Separate config, so `npm test` never runs it.
// To remove: this file, tests/Live, the `test:live` script and samples/expected.json.
import { shared } from "./jest.config.js";

/** @type {import("jest").Config} */
export default { ...shared, testMatch: ["<rootDir>/tests/Live/**/*.test.ts"], testTimeout: 60_000 };
