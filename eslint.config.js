// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

// Packages that CleanCode must never import (architecture-clean-code-layer-005, ts-usecase-003).
// Technology code lives in src/Infrastructure/Sources; runtime code in Entrypoints and IoC.
const technologyPackages = [
  'express',
  'pino',
  'pino-pretty',
  'arnavmq',
  'amqplib',
  'pg',
  '@prisma/*',
  'prisma',
  'grammy',
  'googleapis',
  '@anthropic-ai/*',
  'pdf-parse',
  'dotenv',
];

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'src/Infrastructure/Sources/Storage/generated/**'] },

  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // ts-structure-004
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-console': 'error',
      'prefer-const': 'error',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },

  // ts-structure-003: CleanCode never imports Infrastructure, Node built-ins or technology packages.
  {
    files: ['src/CleanCode/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/Infrastructure/**', '**/bin/**'],
              message: 'CleanCode must not import Infrastructure (architecture-clean-code-layer-005). Declare a contract in CleanCode instead.',
            },
            {
              group: technologyPackages,
              message: 'CleanCode must not depend on frameworks, drivers or SDKs (ts-usecase-003). Put technology code in Infrastructure/Sources.',
            },
            {
              group: ['node:*'],
              message: 'CleanCode must not depend on Node runtime modules (ts-usecase-010).',
            },
          ],
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },

  {
    files: ['eslint.config.js', 'prisma.config.ts'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
