# RDA — Recursive Delegation Architecture

Recursive Delegation Architecture is a concrete set of rules built on the [general model of an architectural layer](00-common-layers.md).

Each layer defines its own responsibility, delegates parts of it through contracts and keeps the guarantees of its public boundary toward the consumer. The same principle applies when designing nested components. Recursion allows further decomposition but does not require creating extra layers with no responsibility of their own.

## Project organization

In this RDA set, code is split into two base layers:

- **CleanCode** — technology-independent scenarios, policies and coordination.
- **Infrastructure** — technology adaptation. The **Entrypoints** sublayer accepts external calls and invokes business operations; **Sources** implements the technology capabilities delegated by clean code.

**UseCase** organizes a business operation. **Storage** provides data access and contractual storage guarantees. The **DTO and factory** sublayers represent and convert data within the responsibility of their parents. Clean storage implementations may be nested in a UseCase or extracted for several consumers; technology implementations belong to Sources.

The list of clean-layer sublayers is open: a person or an agent may extract an additional sublayer on their own under `architecture-clean-code-layer-006` and Common. For example, price calculation or business-policy selection may have a responsibility of their own; there is no mandatory Domain layer.

These roles define responsibilities and do not demand a class per operation. Mandatory placement is defined by the corresponding rules; the [recommended structure and examples](05-directory-structure.md) are collected separately.

## Design through delegation

```text
Layer requirements
  → own and delegated responsibility
  → contracts for actions, data, errors and guarantees
  → composition of the implementation
  → the same decomposition of nested components when needed
```

A contract describes the required behavior and leaves out how the chosen technology works. Changing the internal composition preserves the public guarantees; shared contracts are revisited if the responsibilities of the layers using them diverge.

## RDA documents

Read [Common](00-common-layers.md) first, then the base split and the specializations relevant to your task.

| Document | What it defines |
|---|---|
| [Clean and infrastructure layers](01-clean-code-layers.md) | Base split, distribution of responsibility and source-code dependencies |
| [Infrastructure](01-infrastructure-layer.md) | Split of infrastructure into Entrypoints and Sources |
| [DTOs and factories](01-dto-factory-layer.md) | Representation, creation and conversion of data |
| [UseCase](02-use-case-layer.md) | Business operations, delegation, consequences and diagnostics |
| [Entrypoints](03-entrypoints-layer.md) | HTTP, CLI and Consumer; adaptation of input and results |
| [Sources](03-sources-layer.md) | Implementations of technology capabilities |
| [Storage](04-storage-layer.md) | Storage contracts, composition, guarantees and placement |
| [Structure and examples](05-directory-structure.md) | Recommended directory tree and illustrations of applying the rules |
| [Principles and sources](06-principles-and-sources.md) | How the rules relate to Design by Contract, Ports and Adapters and Dependency Inversion; RDA's own conventions |

The [TypeScript refinements of RDA](ts/rda/00-typescript-refinements.md) apply together with the general documents.
