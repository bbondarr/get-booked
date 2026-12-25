# RDA — Related Principles and Primary Sources

This document explains the conceptual kinship of the RDA rules with well-known approaches. It does not claim that each rule was historically borrowed and does not adopt other rule sets wholesale. The normative cards remain those of Common and of the chosen RDA profile.

<a id="contracts"></a>

## Design by Contract — Bertrand Meyer

[Design by Contract Introduction, Eiffel Software](https://www.eiffel.com/values/design-by-contract/introduction/) describes preconditions, postconditions and invariants that let required behavior be discussed separately from implementation.

In RDA this helps to understand `architecture-layer-001` from [Common](00-common-layers.md), `architecture-usecase-005/008` from [UseCase](02-use-case-layer.md) and `architecture-storage-005/006` from [Storage](04-storage-layer.md): a contract includes calling conditions and observable guarantees in addition to signatures and DTOs.

RDA does not require Eiffel or executable assertions. The text of a contract does not by itself prove that the guarantees hold; matching checks of the implementation are required. The factory rule `architecture-dto-factory-004` applies trust to guarantees already provided inside an agreed boundary and does not universally cancel the checking of external data.

<a id="substitution"></a>

## Replacing an implementation while keeping the contract

The "Contracts and inheritance" section of the same [introduction to Design by Contract](https://www.eiffel.com/values/design-by-contract/introduction/) explains that redefinition may weaken preconditions and strengthen postconditions, keeping the obligations toward the existing client.

A related check applies in `architecture-layer-007` ([Common](00-common-layers.md)) and `architecture-storage-004` ([Storage](04-storage-layer.md)): matching methods are not enough if the new implementation requires extra conditions or gives weaker guarantees. Applying this to injected components is RDA's interpretation; class inheritance is not required for it.

<a id="ports-adapters"></a>

## Ports and Adapters — Alistair Cockburn

In [Hexagonal Architecture, 2005](https://alistair.cockburn.us/hexagonal-architecture) the application interacts with the outside world through ports and technology adapters, staying independent of input and storage devices.

`architecture-clean-code-layer-004/005` ([base split](01-clean-code-layers.md)), [Entrypoints](03-entrypoints-layer.md) and [Sources](03-sources-layer.md) are consistent with this. The names of these sublayers and the recursive detailing of responsibility are RDA's organization and carry no claim to be Cockburn's terms or directory tree.

<a id="dependency-inversion"></a>

## Dependency Inversion — Robert Martin

[A Little Architecture, 2016](https://blog.cleancoder.com/uncle-bob/2016/01/04/ALittleArchitecture.html) distinguishes the runtime call direction from the source-code dependency direction: a business rule calls a capability without importing a concrete database implementation; the required interface belongs to the business-rule side.

This helps to read `architecture-clean-code-layer-005` ([base split](01-clean-code-layers.md)) and `architecture-storage-001/004` ([Storage](04-storage-layer.md)). A shared implementation of several contracts does not make its concrete class a dependency of the UseCase. The physical placement of files does not by itself determine the direction of imports.

<a id="rda-decisions"></a>

## RDA profile's own conventions

The recursive layer unit, the CleanCode/Infrastructure split, the names Entrypoints/Sources/Storage, the placement rules for clean composite stores, mandatory DTO factories and their output contracts, and the policy for diagnostic-logging failures are concrete decisions of this set. The references above explain related ideas and do not attribute the whole RDA profile to their authors.

Composition of UseCases and partial-execution guarantees are refined in `architecture-usecase-003/008`; coordination of heterogeneous stores in `architecture-storage-005..007`. Design by Contract helps formulate obligations but does not automatically provide a transaction, compensation or recovery from failure.

[Introduction to RDA](00-recursive-delegation-architecture.md).
