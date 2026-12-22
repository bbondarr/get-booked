// @ts-check
// Three levels (D32), each runnable alone: `npm run test:unit | test:integration | test:e2e`.
// The project is ESM, so scripts start Jest with --experimental-vm-modules.

/** @type {import("jest").Config} */
export const shared = {
    testEnvironment: "node",
    extensionsToTreatAsEsm: [".ts"],
    // Sources import "./x.js" (nodenext); the file on disk is x.ts.
    moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": ["$1.js", "$1.ts"] },
    // Transpile only (tsconfig `isolatedModules`); types are checked by `npm run typecheck`.
    transform: { "^.+\\.ts$": ["ts-jest", { useESM: true, tsconfig: "<rootDir>/tsconfig.json" }] },
    restoreMocks: true,
};

/** Throwaway Postgres in Docker, started once per run. */
const withDatabase = {
    globalSetup: "<rootDir>/tests/support/database/globalSetup.ts",
    globalTeardown: "<rootDir>/tests/support/database/globalTeardown.ts",
};

/** @type {import("jest").Config} */
export default {
    testTimeout: 60_000,
    projects: [
        { ...shared, displayName: "unit", testMatch: ["<rootDir>/tests/Unit/**/*.test.ts"] },
        {
            ...shared,
            ...withDatabase,
            displayName: "integration",
            testMatch: ["<rootDir>/tests/Integration/**/*.test.ts"],
        },
        { ...shared, ...withDatabase, displayName: "e2e", testMatch: ["<rootDir>/tests/E2E/**/*.test.ts"] },
    ],
    collectCoverageFrom: ["src/**/*.ts", "!src/Infrastructure/Sources/Storage/generated/**"],
};
