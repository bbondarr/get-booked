# UseCase Layer Rules — Business Operations

This file defines how business operations are identified, the own and delegated responsibility of a UseCase, composition of sub-operations and execution guarantees. The [common rules for architectural layers](00-common-layers.md) apply and, when the project uses the corresponding split, the [clean code rules](01-clean-code-layers.md).

The incoming call is adapted by [Entrypoints](03-entrypoints-layer.md); creation of arguments and results is governed by the [DTO and factory rules](01-dto-factory-layer.md). Requirements for accessing and persisting data are expressed as contracts implemented under the [Storage rules](04-storage-layer.md).

| Field | Value |
|---|---|
| ID | **architecture-usecase-000** |
| Applies to | Identifying the project's business operations |
| Rule | When designing project behavior, identify business operations that express the caller's goals and the expected results. Organize the implementation of these operations in the UseCase layer. |
| Problem solved | Shapes business behavior around the operations performed, independently of how they are invoked and of technical mechanisms. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-001** |
| Applies to | Responsibility of an individual UseCase |
| Rule | Organize the execution of a business operation: its sequence, the application of business rules and the use of required capabilities through contracts. Do not interpret HTTP, CLI or a broker protocol, and do not access specific storage mechanisms. |
| Problem solved | One scenario can be invoked from different input adapters and executed with different infrastructure implementations. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-002** |
| Applies to | Responsibility of an individual UseCase |
| Rule | When designing a UseCase, define its own responsibility and extract the parts delegated to injected components. Delegated actions, inputs, results, errors and guarantees are described by the contracts of those components. The UseCase organizes their use to perform its business operation. |
| Problem solved | Preserves requirements when a business operation is decomposed and fixes delegated responsibility in component contracts. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-003** |
| Applies to | Nested use of a UseCase |
| Rule | A UseCase may delegate part of its responsibility to another UseCase as an injected sub-operation, provided the sub-operation's preconditions, results, errors, guarantees and side effects are compatible with the requirements of the calling operation. The calling UseCase provides the inputs and maps results and errors under the common boundary rules. When composing, define acceptable partial effects and how a sub-operation failure is handled in line with the calling UseCase's public guarantees per architecture-usecase-008; do not treat the successful effects of a completed sub-operation as automatically undone by a later error. |
| Problem solved | Lets business operations be reused without duplicating implementation and without carrying the sub-operation's contract into the calling UseCase's public contract. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-004** |
| Applies to | Belonging to the clean code layer rules |
| Rule | If the project uses the base split per architecture-clean-code-layer-000, the UseCase layer is located inside the clean layer and is subject to its constraints. |
| Problem solved | Keeps business operations technology-independent when the project uses the base split into clean and infrastructure layers. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-005** |
| Applies to | Business preconditions of an operation |
| Rule | A UseCase organizes the checking of business preconditions before the actions whose admissibility depends on them. Checks may be performed directly or delegated to components through contracts. |
| Problem solved | Prevents dependent actions from running when business conditions are not met. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-006** |
| Applies to | Execution variants of a business operation |
| Rule | If the choice of action depends on business state or business conditions, the UseCase organizes that choice. The chosen action is performed within its own responsibility or delegated to a component. Inadmissible variants are expressed by an outcome defined in the contract. |
| Problem solved | Keeps the business order of execution from being scattered across input adapters and infrastructure components. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-007** |
| Applies to | Delegating business-significant consequences |
| Rule | A UseCase ensures the mandatory consequences of its business operation directly or through the guarantees of delegated components' contracts. The necessity and order of actions that belong to the UseCase's own responsibility are defined by its scenario. |
| Problem solved | Makes the consequences of an operation visible during design and keeps them from being hidden in the technical implementation of an unrelated component. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-008** |
| Applies to | Operations with several changes or external effects |
| Rule | The UseCase contract defines which effects are required for successful completion and what outcome the caller receives on partial execution. Error handling for an individual action must match this definition. |
| Problem solved | Prevents ambiguous success and undefined behavior after a partially executed operation. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-009** |
| Applies to | Configurable business-policy parameters |
| Rule | A UseCase receives the policy parameters it needs as values or through the contracts of the corresponding components. The configuration source and the way it is loaded stay outside the UseCase. |
| Problem solved | Lets the configuration mechanism change without changing the business scenario. |


| Field | Value |
|---|---|
| ID | **architecture-usecase-logging-001** |
| Applies to | Diagnostic logging of business operations |
| Rule | A UseCase defines the diagnostic events needed to analyze the execution of its business operation: significant stages, results and errors. To record them it uses an injected component with a common logging contract that is independent of a specific library and of how logs are stored. A failure to record a diagnostic event must not change the business result of the operation. |
| Problem solved | Lets problems be analyzed in the context of a specific business operation while keeping the UseCase independent of log writing and delivery mechanisms. |
| Comment | Technical details of how dependencies work are logged inside the corresponding components. The UseCase adds the operation context without reproducing the internal diagnostics of its dependencies. Logging does not require wrapping every call in the UseCase with try/catch: the guarantee that logging cannot affect the result can be provided by the contract and implementation of the injected component. |

## Related principles

[Design by Contract](06-principles-and-sources.md#contracts). How the ideas relate and where they stop applying is described separately; requirements are set by the cards of this set.
