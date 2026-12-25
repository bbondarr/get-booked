# RDA — TypeScript Refinements

These documents refine [RDA](../../00-recursive-delegation-architecture.md) for TypeScript. They add language conventions on top of the general RDA cards and never relax a general rule. Where a TypeScript card and a general card seem to disagree, the general card wins and the TypeScript card needs fixing.

The cards are independent of runtime, deployment model and framework. They apply equally to a long-running Node.js server, a container, a worker process, a serverless function or a CLI tool, and to any HTTP framework, message broker, database, DI container or validation library. Library names in the cards are examples of one way to satisfy a rule.

## What the cards assume

| Concern | Assumption |
|---|---|
| Language | TypeScript with strict compiler settings, see [ts-structure-002](05-directory-structure.md) |
| Dependency injection | Constructor injection. A DI container (tsyringe, InversifyJS, NestJS, Awilix) or manual wiring in a composition root both work |
| DTO constraints | Either declarative (class-validator decorators, a schema library such as zod or valibot) or hand-written checks in factories |
| Runtime and delivery | Anything. Runtime-specific code lives only in Entrypoints and the composition root |
| Storage and external systems | Anything. Technology code lives only in Sources |

## Card format

TypeScript cards use the usual fields plus **Refines**, which names the general RDA or Common cards being specialized. IDs use the `ts-` prefix: `ts-dto-`, `ts-dto-factory-`, `ts-usecase-`, `ts-entrypoints-`, `ts-storage-`, `ts-structure-`.

Some cards carry a **Reference codebase** comment. These come from the TypeScript codebase the conventions were derived from and show a common way the rule gets broken; they add no requirements.

## Documents

| Document | What it refines |
|---|---|
| [DTOs and factories](01-dto-factory-layer.md) | DTO classes, immutability, constraints, factories, criteria, naming |
| [UseCase](02-use-case-layer.md) | UseCase classes, injection, exceptions, async rules, logging, configuration, shared contracts |
| [Entrypoints](03-entrypoints-layer.md) | HTTP handlers, presenters, error mapping, message consumers, runtime adapters, CLI commands |
| [Storage](04-storage-layer.md) | Clean repositories, Sources storages, record mappers, cursors, in-memory implementations |
| [Structure and tooling](05-directory-structure.md) | Directory tree, composition root, file naming, compiler and lint settings, tests |

## Migrating an existing codebase

Codebases that follow an older or informal layering usually map onto RDA like this:

| Typical existing location | RDA location |
|---|---|
| "Feature", "Service" or "Interactor" classes holding one business operation | `CleanCode/UseCases/<Operation>/` |
| Request/command argument classes used by those operations | `UseCases/<Operation>/Arguments/Dto/` |
| Repository classes in the business layer | Clean storage (`UseCases/<Operation>/Storage/` or `CleanCode/Storage/`), with technology code removed |
| Controllers, route handlers, resolvers | `Infrastructure/Entrypoints/Http/` (or `Graphql/`, `Grpc/`) |
| Queue/event consumers | `Infrastructure/Entrypoints/Consumer/` |
| Function handlers, server bootstrap, worker loops | Runtime adapters in Entrypoints, wired from the composition root |
| Database, cache, SDK and HTTP-client wrappers | `Infrastructure/Sources/` |
| Container setup, environment reading | `Infrastructure/IoC/` (composition root) |

[RDA introduction](../../00-recursive-delegation-architecture.md)
