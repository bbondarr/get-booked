# General Rules for the DTO and Factory Sublayer

The [common rules for architectural layers](00-common-layers.md) apply to this sublayer, including encapsulation, mapping of data and errors, replaceability and revision of shared contracts. These rules refine its narrow responsibility and do not require repeating the common constraints at every place of use.

Possible purposes of the sublayer are shown in the [data and factory examples](05-directory-structure.md#data). A DTO is a representation of contract data; a factory carries the responsibility for creating it. The `Dto/` and `Factory/` directories group the corresponding types and do not by themselves define additional architectural layers.

Language-specific constructor restrictions, interface rules and naming conventions are defined separately. The general rules do not prescribe a particular DTO implementation, a mandatory builder or a way of declaring errors.

| Field | Value |
|---|---|
| ID | **architecture-dto-factory-layer-000** |
| Applies to | Definition and nesting of the DTO and factory sublayer |
| Rule | The DTO and factory sublayer is responsible for representing the data of a given contract, converting it, and creating DTOs with the guarantees of that contract. It may be nested in UseCase, Entrypoints or another architectural layer and is subject to the knowledge area and constraints of the parent layer. |
| Problem solved | Lets one model of working with data be reused in different layers without creating a global layer that knows every representation in the project. |

| Field | Value |
|---|---|
| ID | **architecture-dto-001** |
| Applies to | Responsibility of a DTO |
| Rule | A DTO carries immutable data and provides access to it. A DTO does not validate the values passed to it and does not make business decisions. It may return a subset of the stored data by an explicitly passed condition, without changing the original data and without calling external dependencies. |
| Problem solved | Separates data representation from ensuring its correctness and from executing business operations. |

| Field | Value |
|---|---|
| ID | **architecture-dto-factory-001** |
| Applies to | Creating DTOs in production code |
| Rule | A DTO is created by the corresponding factory. The factory ensures the result conforms to the DTO contract: it checks the necessary data constraints and performs conversions. The factory does not check whether a business operation is allowed; the UseCase organizes that. |
| Problem solved | Fixes a single responsibility for creating a DTO with defined guarantees. |

| Field | Value |
|---|---|
| ID | **architecture-dto-factory-002** |
| Applies to | Input representations and the knowledge area of a factory |
| Rule | A factory accepts data representations that are acceptable in its parent layer. Parsing a technology representation belongs to the factory of the corresponding infrastructure sublayer. To create a DTO of another layer, a factory uses the injected factory of that DTO through its public contract. |
| Problem solved | Keeps protocol types out of the clean layer and prevents duplicated creation of another layer's DTOs. |

| Field | Value |
|---|---|
| ID | **architecture-dto-factory-003** |
| Applies to | Responsibility boundary of a single factory |
| Rule | One factory creates DTOs of one output contract. It may offer several creation methods from different input representations acceptable in its area of responsibility. Each method returns a DTO of that contract or reports an error defined by the factory's contract. |
| Problem solved | Limits a factory's responsibility to one result and makes the outcomes of creation well defined. |

| Field | Value |
|---|---|
| ID | **architecture-dto-factory-004** |
| Applies to | Checks during data conversion |
| Rule | Do not repeat checks of guarantees already provided by the public contract of the source data. Check the additional constraints of the target DTO and the correctness of data produced by the conversion. |
| Problem solved | Removes redundant validation without carrying unconfirmed assumptions into the output contract. |

| Field | Value |
|---|---|
| ID | **architecture-dto-factory-005** |
| Applies to | Composition of factories |
| Rule | If creating a result requires creating a nested DTO, the factory delegates its creation to the injected factory of the corresponding contract. A ready DTO that already conforms to the nested data contract is not created again. Additional constraints on how the parts combine are enforced by the composite factory. |
| Problem solved | Lets data be assembled recursively without duplicating how parts are created and without losing the guarantees of the composite result. |

| Field | Value |
|---|---|
| ID | **architecture-dto-factory-006** |
| Applies to | Mapping without an intermediate DTO |
| Rule | A factory may convert an input representation directly into a DTO of the target contract, delegating its creation to the corresponding factory. An own intermediate DTO is introduced only when its data and guarantees have a purpose of their own per architecture-layer-006. |
| Problem solved | Prevents mechanical multiplication of DTOs while keeping responsibility for converting at the boundary. |

| Field | Value |
|---|---|
| ID | **architecture-dto-factory-007** |
| Applies to | Naming of creation and conversion actions |
| Rule | Factory method names express the purpose of creation or the source of conversion. The output contract is defined by the factory's contract; different creation methods do not imply different output contracts. |
| Problem solved | Lets the conversion performed be understood from the public contract without studying the implementation. |

Errors of internal factories and libraries are handled under the common rule architecture-layer-005. Returned data and errors do not reveal internal composition; whether shared types are acceptable and when they must be split is defined by architecture-layer-006/008.

## Examples

[Purpose of data directories](05-directory-structure.md#data) and [composition of factories at an entry point](05-directory-structure.md#factories).

## Related principles

[Design by Contract](06-principles-and-sources.md#contracts). How the ideas relate and where they stop applying is described separately; requirements are set by the cards of this set.
