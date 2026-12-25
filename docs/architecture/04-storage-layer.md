# Storage Layer Rules — Data Storage and Access

This file defines storage contracts, composition of stores, execution guarantees and placement of implementations. The [common rules for architectural layers](00-common-layers.md) apply. Requirements come from the needs of the [UseCase](02-use-case-layer.md), and creation and conversion of data from the [DTO and factory rules](01-dto-factory-layer.md).

Storage is an area of responsibility; it implies neither a mandatory universal repository nor a single directory for all implementations. Independent coordination may live in the [clean layer](01-clean-code-layers.md), while technology implementations belong to [Sources](03-sources-layer.md). The set of sublayers follows from the required contracts: it may include data assembly, conversion of records and criteria, cursor handling and consistency enforcement.

## Contracts and decomposition

| Field | Value |
|---|---|
| ID | **architecture-storage-000** |
| Applies to | Definition of the Storage layer's responsibility |
| Rule | The Storage layer provides data-access operations in the terms of the consuming layer's contract and provides the required storage guarantees. The physical representation of data, the organization of keys and indexes, and the ways queries are built and executed are hidden inside its implementation. |
| Problem solved | Lets business scenarios work with the data they need without knowing the complexity of its physical storage, and lets storage change independently of them while the contractual guarantees hold. |

| Field | Value |
|---|---|
| ID | **architecture-storage-001** |
| Applies to | Designing a store injected into a UseCase |
| Rule | The UseCase defines the store contract in terms of the operations and data structures it needs. A result may combine data from several entities or sources. The composition of physical stores must not force the UseCase to make separate CRUD calls and merge their results. |
| Problem solved | Prevents moving the organization of storage and the assembly of required data into the business scenario. |

| Field | Value |
|---|---|
| ID | **architecture-storage-002** |
| Applies to | Decomposing a store implementation |
| Rule | A store may implement its contract through a composition of nested stores and data-conversion components. Choosing sources, the order of calls and merging results, as needed to fulfil its contract, belong to its own responsibility. The internal composition is hidden from the consumer under the common layer rules. |
| Problem solved | Lets complex storage be decomposed without complicating the UseCase or revealing physical data sources. |

| Field | Value |
|---|---|
| ID | **architecture-storage-003** |
| Applies to | Choosing the operations of a public storage contract |
| Rule | Prefer simple contracts for create, read, update, delete and search by criteria, including only the capabilities the consumer needs. The criteria DTO contract is defined by the needs of the UseCase and contains no query language, physical keys, table names or indexes. If a required operation cannot be expressed through such actions without losing meaning or guarantees, describe it as a separate method. |
| Problem solved | Keeps contracts simple without imposing a universal CRUD and without moving technology details into the UseCase. |

| Field | Value |
|---|---|
| ID | **architecture-storage-004** |
| Applies to | Shared implementation of storage contracts of different UseCases |
| Rule | A store with a shared area of responsibility may implement several contracts defined by different UseCases. Each UseCase depends only on the contract it needs. The implementation provides the behavior and guarantees of each contract independently of the other interfaces it implements. During refactoring, implementations of contracts may be split or regrouped while keeping their public guarantees and the independence of consumers. |
| Problem solved | Lets a storage implementation be reused without merging the contracts of different consumers and without fixing one internal composition forever. |
| Comment | Interface segregation (ISP), behavioral substitution (LSP) and dependency inversion (DIP) apply. Using the same storage technology does not by itself mean a shared area of responsibility. |

## Guarantees and coordination

| Field | Value |
|---|---|
| ID | **architecture-storage-005** |
| Applies to | Designing contracts of a composite store |
| Rule | A store contract defines the guarantees the consumer needs regarding the result, consistency, atomicity and concurrent execution, without assuming a single technology or physical storage location. Defining the contract does not require choosing in advance the mechanism that implements these guarantees. |
| Problem solved | Lets storage requirements be delegated without prematurely choosing a shared SQL database, a transaction mechanism or another technology solution. |

| Field | Value |
|---|---|
| ID | **architecture-storage-006** |
| Applies to | Coordination in a composite store |
| Rule | A composite store is responsible for the coordination of nested components needed to fulfil its public contract. This responsibility includes the required concurrency control, committing changes and handling partial execution: rollback, compensation or another outcome defined by the contract. |
| Problem solved | Prevents moving storage coordination into the UseCase and losing guarantees when data is spread across several components. |
| Comment | Compensation is not equivalent to an atomic rollback. The chosen mechanism must provide exactly the guarantees promised by the contract. |

| Field | Value |
|---|---|
| ID | **architecture-storage-007** |
| Applies to | Delegating consistency and concurrency mechanisms |
| Rule | A composite store may delegate locks, transactional actions and other necessary capabilities to injected components. Their contracts must provide guarantees sufficient to fulfil the composite store's contract. The specific technologies implementing these components are hidden behind their boundaries. |
| Problem solved | Allows heterogeneous stores to work consistently without the coordinating logic depending on Redis, SQL, the file system or a specific SDK. |

## Placement of implementations

| Field | Value |
|---|---|
| ID | **architecture-storage-008** |
| Applies to | Placement of a store implementation |
| Rule | A store implementation may be placed in the clean layer if its code and contracts do not depend on specific storage technologies, physical data schemas or SDKs. It receives the technology capabilities it needs through injected contracts. An implementation that contains such dependencies is placed in the infrastructure layer as a sublayer of Sources. |
| Problem solved | Separates independent storage and coordination logic from the technology mechanisms that execute it. |
| Comment | Re-check the placement conditions whenever things change. Extract a newly appeared technology dependency into an infrastructure component, or move the affected implementation into the infrastructure layer. The previous placement is no reason to keep a violation. |

| Field | Value |
|---|---|
| ID | **architecture-storage-009** |
| Applies to | Placement of stores that meet the clean-layer requirements |
| Rule | If an implementation placed inside one UseCase becomes needed by other UseCases or by a shared store, move it out of the original UseCase into a shared storage sublayer or merge it with the corresponding shared implementation. Using another UseCase's internal implementation in place of such extraction is not allowed. |
| Problem solved | Keeps a specialized implementation next to its consumer and prevents a shared implementation from belonging to one of the scenarios that use it. |
| Comment | Re-determine placement when the implemented contracts are extended or split. Moving an implementation does not require moving the contracts owned by the UseCase. |

<a id="converters"></a>

Converters of records, queries and cursors are placed inside the boundary that owns knowledge of the corresponding representation. Their extraction and composition follow the common layer and factory rules.

## Designing guarantees

Having a lock does not mean several writes are atomic, and having a `rollback()` method does not guarantee recovery from every failure.

1. The UseCase sets the observable guarantee.
2. The composite store defines the guarantees it needs from nested components.
3. When choosing implementations, check that these requirements are met. If a mechanism does not fulfil the contract, revisit the decision; never weaken the guarantee silently.

Recursive delegation extends to actions, data and execution guarantees. Assembling data for a scenario belongs to the store; a business decision over the retrieved data remains the responsibility of the corresponding business component.

## Examples

[Composition and placement of stores](05-directory-structure.md#storage), [overall recommended project structure](05-directory-structure.md#structure).

## Related principles

[Design by Contract](06-principles-and-sources.md#contracts), [replacing an implementation while keeping the contract](06-principles-and-sources.md#substitution) and [Dependency Inversion](06-principles-and-sources.md#dependency-inversion). How the ideas relate and where they stop applying is described separately; requirements are set by the cards of this set.
