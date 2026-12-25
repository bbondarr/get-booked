# RDA TypeScript — Structure and Tooling

Refines the [recommended structure](../../05-directory-structure.md) for TypeScript applications. The tree is illustrative; the cards are normative. Deployment descriptors (Dockerfiles, Kubernetes manifests, serverless templates, CI pipelines) are outside the scope of these rules and may sit anywhere outside `src/`.

## Application layout

```text
<app>/
├── src/
│   ├── CleanCode/
│   │   ├── UseCases/
│   │   │   └── CancelOrder/
│   │   │       ├── Arguments/
│   │   │       │   ├── Dto/CancelOrderByCustomerArgument.ts
│   │   │       │   └── Factory/CancelOrderByCustomerArgumentFactory.ts
│   │   │       ├── Contract/cancel.order.contracts.ts   # interfaces, tokens, exceptions
│   │   │       ├── Storage/                              # clean storage for this UseCase only
│   │   │       └── CancelOrderByCustomerUseCase.ts
│   │   └── Storage/                                      # shared clean repositories
│   └── Infrastructure/
│       ├── Entrypoints/
│       │   ├── Http/CancelOrder/
│       │   │   ├── Arguments/Factory/
│       │   │   ├── Presenter/
│       │   │   └── CancelOrderByCustomerHandler.ts
│       │   ├── Consumer/
│       │   └── Cli/
│       ├── Sources/
│       │   └── Storage/Order/
│       │       ├── Mapper/OrderRowMapper.ts
│       │       └── OrderPostgresStorage.ts
│       └── IoC/                                          # composition root
│           ├── container.ts                              # registrations
│           ├── config.ts                                 # reads and parses configuration
│           └── adapters/                                 # http-server.ts, worker.ts, function-handler.ts, cli.ts
└── tests/{Unit,Functional,Integration}/                  # mirrors src/
```

In a monorepo, shared code lives in workspace packages: independent contracts (CleanCode may import them), protocol contracts such as HTTP response types (Entrypoints only), and infrastructure building blocks (Sources and Entrypoints only).

## Cards

| Field | Value |
|---|---|
| ID | **ts-structure-001** |
| Refines | `architecture-clean-code-layer-000`, `architecture-infrastructure-001` |
| Applies to | Composition root |
| Rule | Objects are wired only in `Infrastructure/IoC/`. The composition root reads configuration, creates technology clients, binds every clean contract to an implementation, registers consumers with their dispatcher and builds the runtime adapters. Each runtime (server, worker, function, CLI) has its own small entry file that calls the composition root and starts its adapter. |
| Problem solved | Keeps implementation choices and environment setup in one place that CleanCode never imports, and lets one codebase run under several runtimes. |
| Comment | Environment-dependent substitutions, such as an in-memory publisher for local development, are decided here and nowhere else. |


| Field | Value |
|---|---|
| ID | **ts-structure-002** |
| Refines | `architecture-clean-code-layer-001` |
| Applies to | Compiler settings |
| Rule | Every project or package extends a shared base `tsconfig` with `strict`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters` and `noUncheckedIndexedAccess`. Packages do not turn individual strict flags off. Decorator flags are enabled only when the chosen DI or validation library needs them. Non-null assertions (`!`) are allowed only where a preceding check guarantees the value. |
| Problem solved | Lets the compiler enforce contracts that would otherwise depend on discipline. |
| Comment | **Reference codebase:** the base config was strict, but individual packages turned off `strictNullChecks` and `strictPropertyInitialization`. |


| Field | Value |
|---|---|
| ID | **ts-structure-003** |
| Refines | `architecture-clean-code-layer-005` |
| Applies to | Enforcing import direction |
| Rule | Enforce the import ban with tooling: lint rules (`import/no-restricted-paths`, `no-restricted-imports`) or a dependency checker (dependency-cruiser) forbid `src/CleanCode/**` from importing `src/Infrastructure/**`, runtime and framework packages, drivers, SDKs and infrastructure workspace packages. The check runs before commit and in CI. |
| Problem solved | Turns the most important architectural rule into a build failure instead of a review comment. |


| Field | Value |
|---|---|
| ID | **ts-structure-004** |
| Refines | `architecture-usecase-logging-001` |
| Applies to | Lint rules that support the architecture |
| Rule | In addition to the recommended ESLint and typescript-eslint sets, enable `@typescript-eslint/no-floating-promises`, `@typescript-eslint/switch-exhaustiveness-check` (or `default-case`), `no-console` and `prefer-const`, and keep `@typescript-eslint/no-explicit-any` at least at warning level in CleanCode. |
| Problem solved | Catches lost promises, unhandled states, stray console output and untyped data at lint time. |


| Field | Value |
|---|---|
| ID | **ts-structure-005** |
| Refines | `architecture-layer-001` |
| Applies to | Tests |
| Rule | `tests/Unit` constructs CleanCode classes with plain `new` and test doubles of their contracts, without a container. `tests/Functional` runs UseCases through the composition root with in-memory implementations. `tests/Integration` runs Entrypoints and Sources against real or emulated infrastructure (test containers, local emulators). Test folders mirror `src/`. |
| Problem solved | Makes each test level check the boundary it is meant for and keeps clean code free of container coupling. |

[TypeScript refinements](00-typescript-refinements.md) · [General structure and examples](../../05-directory-structure.md)
