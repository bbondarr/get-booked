# RDA — Recommended Directory Structure and Examples

This document illustrates [RDA](00-recursive-delegation-architecture.md) and gathers the examples from the rule files. Mandatory requirements are defined by the rules themselves; the tree below is a recommended organization, with no requirement to create every directory and class. Create a sublayer when it has a responsibility of its own.

## Contents

- [Project structure](#structure)
- [Arguments, results and factories](#data)
- [Composition of factories at an entry point](#factories)
- [Composite store](#storage)
- [TypeScript examples](#typescript)

<a id="structure"></a>

## Project structure

```text
src/
├── CleanCode/
│   ├── UseCases/
│   │   └── GetObject/
│   │       ├── Arguments/
│   │       │   ├── Dto/
│   │       │   └── Factory/
│   │       ├── Result/
│   │       │   ├── Dto/
│   │       │   └── Factory/
│   │       ├── Contract/             # Contracts of delegated capabilities
│   │       ├── Storage/              # Clean implementation for this UseCase
│   │       └── GetObjectUseCase
│   └── Storage/                      # Shared clean storage implementations
└── Infrastructure/
    ├── Entrypoints/
    │   ├── Http/
    │   │   └── GetObject/
    │   │       ├── Arguments/
    │   │       │   └── Factory/       # HTTP request → UseCase argument
    │   │       ├── Presenter/
    │   │       │   ├── Dto/
    │   │       │   └── Factory/
    │   │       └── GetObjectController
    │   ├── Cli/
    │   └── Consumer/
    └── Sources/
        ├── Storage/
        ├── Messaging/
        ├── ExternalApi/
        └── Locking/
```

File names and extensions are determined by the project's language. `Messaging`, `ExternalApi` and `Locking` are examples of possible Sources responsibilities and form no mandatory list. The `Dto` and `Factory` directories group the corresponding types but do not become separate layers just because they exist.

Contracts of delegated capabilities belong to the consuming boundaries and do not depend on the technology implementations in Sources. A nested Storage implementation is moved into the shared clean sublayer when other UseCases or a shared store need it; the contracts themselves stay with their owners.

Basis: [general layer definition](00-common-layers.md), [base split](01-clean-code-layers.md), [Infrastructure](01-infrastructure-layer.md), [Entrypoints](03-entrypoints-layer.md), [Sources](03-sources-layer.md) and [Storage](04-storage-layer.md).

<a id="data"></a>

## Arguments, results and factories

The DTO and factory sublayer may provide a UseCase's input argument, its result or the data of a protocol representation. `Arguments/`, `Result/` and `Presenter/` show the purpose of the data created. Their placement does not require an intermediate DTO at every boundary.

In particular, an HTTP factory may return the UseCase argument DTO directly, using the injected factory of that argument. An own HTTP DTO is needed only when its representation has a purpose of its own. Likewise, a Presenter output DTO is created when a separate representation is needed; CLI and Consumer do not have to copy the shape of the HTTP directories.

Basis: [DTOs and factories](01-dto-factory-layer.md), [adapting input and output data](03-entrypoints-layer.md).

<a id="factories"></a>

## Composition of factories at an entry point

```text
HTTP ArgumentFactory.fromHttpRequest(request)
  → extract HTTP protocol data
  → injected UseCase ArgumentFactory.fromSimpleTypes(...)
  → UseCaseArgumentDto
```

The HTTP factory knows the request format; the UseCase factory knows the business argument contract and how to create its DTO. The HTTP factory's contract returns the UseCase argument DTO. An own HTTP DTO is optional for this adaptation. A builder may be another way of creating under the UseCase factory's contract.

Basis: `architecture-entrypoints-004`, `architecture-dto-factory-002/006` in the [Entrypoints rules](03-entrypoints-layer.md) and the [factory rules](01-dto-factory-layer.md). Builder support is a contract option and carries no mandatory requirement.

<a id="storage"></a>

## Composite store

```text
UseCase
  → composite store contract
      → clean storage coordination implementation
          ├── lock contract
          │   → Redis infrastructure implementation
          ├── file storage contract
          │   → file storage infrastructure implementation
          ├── metadata storage contract
          │   → database infrastructure implementation
          └── factory of the required result
```

The diagram shows the composition of responsibilities; it does not show the direction of imports or mandatory directories. Contracts of required capabilities do not depend on the infrastructure implementations shown. Independent coordination lives in the clean layer; technology operations live in infrastructure.

### Placement of implementations

```text
src/
├── CleanCode/
│   ├── UseCases/
│   │   └── GetObject/
│   │       └── Storage/          # Clean implementation for this UseCase only
│   └── Storage/                  # Clean implementations of contracts of different UseCases
└── Infrastructure/
    └── Sources/
        └── Storage/                  # Implementations that depend on storage technologies
```

This is an example structure, with no requirement to create every directory shown. Placement of converters for records, queries and cursors is defined in the [Storage rules](04-storage-layer.md#converters).

A UseCase may require that no partially published object exists. This is an example of an observable guarantee and does not prescribe a specific transaction technology. The coordinating store defines the guarantees it needs from nested components and checks that they can be provided.

Basis: `architecture-storage-002/005/006/007/008/009` in the [Storage rules](04-storage-layer.md).

<a id="typescript"></a>

## TypeScript examples

### Naming

`CancelOrderByCustomerArgument` and `CancelOrderByCustomerArgumentFactoryInterface` show the role suffix and the interface suffix. The method `fromHttpRequest` shows the source of a conversion. These illustrate the [TypeScript conventions](ts/rda/01-dto-factory-layer.md) and are not mandatory names for other domains.

### Shared contracts

A shared contract package can define the diagnostic logging contract (`LoggerInterface`) and other independent contracts such as queue publishers and search result types. Using a shared contract does not permit passing an HTTP framework's request object into a UseCase or resolving dependencies from the DI container inside it. Having a logger contract does not by itself replace the project's guarantee that a diagnostics failure cannot affect the business result.

The basis is in the [TypeScript UseCase rules](ts/rda/02-use-case-layer.md).
