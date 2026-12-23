// @ts-check
import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { importX } from "eslint-plugin-import-x";
import prettierRecommended from "eslint-plugin-prettier/recommended";
import globals from "globals";
import { config, configs } from "typescript-eslint";

// Packages that CleanCode must never import (architecture-clean-code-layer-005, ts-usecase-003).
// Technology code lives in src/Infrastructure/Sources; runtime code in Entrypoints and IoC.
const technologyPackages = [
    "express",
    "pino",
    "pino-pretty",
    "arnavmq",
    "amqplib",
    "pg",
    "@prisma/*",
    "prisma",
    "grammy",
    "googleapis",
    "@anthropic-ai/*",
    "pdf-parse",
    "cheerio",
    "sharp",
    "dotenv",
];

const spacedStatements = ["if", "for", "try", "throw", "return"];

export default config(
    { ignores: ["dist/**", "coverage/**", "node_modules/**", "src/Infrastructure/Sources/Storage/generated/**"] },

    js.configs.recommended,
    ...configs.recommendedTypeChecked,
    // Ported from the user's .eslintrc (D31): import checks.
    importX.flatConfigs.recommended,
    importX.flatConfigs.typescript,
    {
        languageOptions: {
            globals: globals.node,
            parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
        },
        settings: {
            "import-x/resolver-next": [createTypeScriptImportResolver({ project: "./tsconfig.json" })],
        },
        rules: {
            // ts-structure-004
            "@typescript-eslint/no-floating-promises": "error",
            "@typescript-eslint/switch-exhaustiveness-check": "error",
            "no-console": "error",
            "prefer-const": "error",
            "@typescript-eslint/no-explicit-any": "warn",
            // Types are imported like everything else (D46): no `import type { X }` and no `import { type X }`.
            "@typescript-eslint/consistent-type-imports": ["error", { prefer: "no-type-imports" }],

            // Ported from the user's .eslintrc (D31). Its filenames rule is left out: it conflicts with
            // "file name equal to the class name" in the architecture rules (ts-dto naming, D26).
            "@typescript-eslint/explicit-module-boundary-types": "off",
            "@typescript-eslint/explicit-function-return-type": "off",
            "@typescript-eslint/naming-convention": [
                "error",
                { selector: "interface", format: ["PascalCase"], custom: { regex: "^I[A-Z]", match: false } },
            ],
            "@typescript-eslint/no-inferrable-types": ["warn", { ignoreParameters: true }],
            "@typescript-eslint/no-unused-vars": [
                "warn",
                { vars: "all", varsIgnorePattern: "^_", args: "after-used", argsIgnorePattern: "^_" },
            ],
        },
    },

    // ts-structure-003: CleanCode never imports Infrastructure, Node built-ins or technology packages.
    {
        files: ["src/CleanCode/**/*.ts"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    patterns: [
                        {
                            group: ["**/Infrastructure/**", "**/bin/**"],
                            message:
                                "CleanCode must not import Infrastructure (architecture-clean-code-layer-005). Declare a contract in CleanCode instead.",
                        },
                        {
                            group: technologyPackages,
                            message:
                                "CleanCode must not depend on frameworks, drivers or SDKs (ts-usecase-003). Put technology code in Infrastructure/Sources.",
                        },
                        {
                            group: ["node:*"],
                            message: "CleanCode must not depend on Node runtime modules (ts-usecase-010).",
                        },
                    ],
                },
            ],
            "@typescript-eslint/no-explicit-any": "error",
        },
    },

    {
        files: ["eslint.config.js", "jest.config.js", "jest.live.config.js", "prisma.config.ts"],
        extends: [configs.disableTypeChecked],
    },

    // Last, so formatting rules from other configs are switched off. Options come from .prettierrc (D31).
    prettierRecommended,

    // After Prettier's config, which switches `curly` off: no brace-less if/else/for/while bodies,
    // e.g. `if (x) return;` (D31). Safe with Prettier in "all" mode.
    { rules: { curly: ["error", "all"] } },

    // A blank line before and after every if, for, try, throw and return (D36). Not needed at the start or end of a block.
    // `npm run lint -- --fix` adds them; Prettier keeps them.
    {
        plugins: { "@stylistic": stylistic },
        rules: {
            "@stylistic/padding-line-between-statements": [
                "error",
                { blankLine: "always", prev: "*", next: spacedStatements },
                { blankLine: "always", prev: spacedStatements, next: "*" },
            ],
        },
    }
);
