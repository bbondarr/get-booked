# RDA TypeScript — Storage

Refines the [Storage rules](../../04-storage-layer.md) for TypeScript. The rules apply to any storage technology: relational databases, document and key-value stores, search engines, object storage, caches. The general rules still apply in full.

## Contracts

| Field | Value |
|---|---|
| ID | **ts-storage-001** |
| Refines | `architecture-storage-001`, `architecture-storage-003` |
| Applies to | Storage contracts owned by a UseCase |
| Rule | A storage contract is an interface in the UseCase's contracts file, in business terms: `getOrder(orderId)`, `updateOrder(record)`, `findUnpaidOrdersByCustomer(customerId)`. Search methods take criteria DTOs per [ts-dto-005](01-dto-factory-layer.md) and return shared result types, for example `SearchResult<T>`, `CursorPage<T>` with an opaque cursor, or `CountedSearchResult<T>`. |
| Problem solved | Lets the UseCase state what it needs without knowing tables, keys, indexes or query languages. |


| Field | Value |
|---|---|
| ID | **ts-storage-002** |
| Refines | `architecture-clean-code-layer-005`, `architecture-storage-000`, `architecture-storage-008` |
| Applies to | Clean storage implementations (repositories) |
| Rule | A clean storage implementation (`<Entity>Repository`) may combine several storage contracts, page through cursors and assemble records. It depends only on clean contracts. It never imports drivers, ORMs, SDK types, database row types or classes from `Infrastructure/`, and never builds technology expressions such as SQL, query-builder calls, conditional-write expressions or search-engine queries. A technology condition becomes a named operation in the contract that Sources implements. |
| Problem solved | Keeps the clean storage implementation independent of the storage technology. |
| Comment | **Reference codebase:** a clean repository imported the database storage class and its row type and built a conditional-write expression in the database's syntax. Replace that with a contract method such as `assignPublicIdIfMissing(record)` and implement the condition in Sources. |

```ts
export interface OrderStorageInterface {
    updateOrder(record: OrderRecord): Promise<void>;
    /** Fails with PublicOrderIdAlreadyAssignedException if the order already has a public id. */
    assignPublicIdIfMissing(record: OrderRecord): Promise<void>;
}
```


| Field | Value |
|---|---|
| ID | **ts-storage-003** |
| Refines | `architecture-storage-005`, `architecture-storage-006` |
| Applies to | Documenting guarantees |
| Rule | Guarantees a contract method promises (atomicity, conditional write, read consistency, behavior on a missing record) are written in its TSDoc together with the exceptions it raises. An implementation that cannot keep a documented guarantee does not implement that contract. |
| Problem solved | TypeScript signatures cannot express behavioral guarantees, so they have to be written next to the signature where implementers and reviewers see them. |

## Sources implementations

| Field | Value |
|---|---|
| ID | **ts-storage-004** |
| Refines | `architecture-storage-008`, `architecture-sources-000` |
| Applies to | Technology storage implementations |
| Rule | A technology storage (`<Entity><Technology>Storage`, for example `OrderPostgresStorage`) lives in `Infrastructure/Sources/Storage/<Entity>/` and implements the clean contract. It may build on a generic base class, an ORM or a query builder, configured with a record mapper and with connection details injected from the composition root. Criteria are turned into queries in one place that selects by the criteria discriminant. |
| Problem solved | Concentrates technology knowledge in one place and lets several technologies implement the same contract side by side. |


| Field | Value |
|---|---|
| ID | **ts-storage-005** |
| Refines | `architecture-storage-000`, `architecture-dto-factory-002` |
| Applies to | Record mappers |
| Rule | Converting between the clean record and the technology's representation (row, document, item, ORM entity, cache entry) is done by a mapper in the Sources storage folder. Technology representations, ORM entities and physical key formats never leave that folder. |
| Problem solved | Keeps physical schemas, ORM decorators and key layouts out of CleanCode. |
| Comment | ORM entity classes are technology representations, not clean records, even when their fields match. |


| Field | Value |
|---|---|
| ID | **ts-storage-006** |
| Refines | `architecture-storage-000`, `architecture-layer-005` |
| Applies to | Storage errors |
| Rule | A Sources storage converts driver and SDK errors into contract exceptions: a missing record → a not-found exception, a unique-key or conditional-write failure → the contract's conflict exception, a connection failure → an "unavailable" exception if the contract defines one. Driver errors never reach CleanCode. |
| Problem solved | Lets UseCases handle storage outcomes without knowing which technology raised them. |


| Field | Value |
|---|---|
| ID | **ts-storage-007** |
| Refines | `architecture-storage-000` |
| Applies to | Cursors |
| Rule | A pagination cursor is an opaque string to everything outside the Sources storage. The storage encodes and decodes the technology's native position (offset, keyset values, continuation token), for example as base64 JSON. CleanCode only passes cursors back and checks whether one is present. |
| Problem solved | Lets the storage or its pagination strategy change without breaking callers that hold cursors. |

## Substitutes for tests

| Field | Value |
|---|---|
| ID | **ts-storage-008** |
| Refines | `architecture-layer-007`, `architecture-storage-004` |
| Applies to | In-memory implementations |
| Rule | In-memory storages used in tests implement the same clean contract and keep its documented guarantees: they raise the same exceptions, honor conditional operations and follow the same cursor semantics. A shared contract test suite runs against both the in-memory and every real implementation. |
| Problem solved | Keeps tests that pass on the in-memory storage meaningful for the real one. |

[TypeScript refinements](00-typescript-refinements.md) · [General Storage rules](../../04-storage-layer.md)
