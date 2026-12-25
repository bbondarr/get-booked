# Base Split: Clean and Infrastructure Layers

This file defines how project code is split by technology dependencies and by distribution of responsibility. The [common rules for architectural layers](00-common-layers.md) apply to both base layers and to the layers nested in them.

The clean layer contains independent scenarios, policies and coordination. The structure of infrastructure is refined in the [Infrastructure rules](01-infrastructure-layer.md): entry points and implementations of delegated technology capabilities are described separately.

| Field | Value |
|---|---|
| ID | **architecture-clean-code-layer-000** |
| Applies to | Base architectural split of project code |
| Rule | Project code is split into two base layers: clean and infrastructure. Each has a broad area of responsibility that is decomposed into nested architectural layers according to the common rules for defining, encapsulating and delegating responsibility. A nested layer refines part of the base layer's responsibility and keeps the constraints set for it. |
| Problem solved | Gives the project a single basis for its architectural split and lets responsibility be detailed step by step without mixing base and nested layers. |
| Comment | Clean and infrastructure are base layers, and neither is a single final implementation component. Their internal structure follows from decomposing the project's responsibility. |


| Field | Value |
|---|---|
| ID | **architecture-clean-code-layer-001** |
| Applies to | Layers implementing technology-independent scenarios and policies |
| Rule | The clean layer implements the scenarios and rules of its area of responsibility without depending on specific frameworks and infrastructure mechanisms. It delegates the technology capabilities it needs through contracts that express its requirements. |
| Problem solved | Keeps scenarios and rules intact when technologies, frameworks and infrastructure implementations are replaced. |


| Field | Value |
|---|---|
| ID | **architecture-clean-code-layer-002** |
| Applies to | Infrastructure layers |
| Rule | The infrastructure layer implements the contracts delegated to it using specific technologies, frameworks and libraries. It contains the necessary conversions and technical coordination, hiding them behind a contract boundary. Decisions that belong to the clean layer are not moved into infrastructure. |
| Problem solved | Localizes technology dependencies and reduces the amount of change when they are replaced or upgraded. |


| Field | Value |
|---|---|
| ID | **architecture-clean-code-layer-003** |
| Applies to | Design, decomposition and refactoring of code |
| Rule | Aim to place technology-independent scenarios, policies and coordination in clean layers. Delegate technology operations to infrastructure implementations through clean-layer contracts. When an independent policy is found inside an adapter, move it, together with control over the related behavior, into the clean layer; leave the adapter as the executor of technology operations. |
| Problem solved | Concentrates project behavior in clean layers and limits infrastructure to implementing technology capabilities. |
| Comment | Minimal infrastructure is measured by distribution of responsibility; lines of code are irrelevant to it. |


| Field | Value |
|---|---|
| ID | **architecture-clean-code-layer-004** |
| Applies to | Distribution of responsibility between clean and infrastructure layers |
| Rule | Entrypoints interprets external calls and organizes the call to clean scenarios. The clean layer controls technology-independent behavior and delegates technology operations through its contracts. Sources implements those contracts and does not define the execution order of clean scenarios or policies. |
| Problem solved | Separates entering a business operation from executing the capabilities it delegates, removing ambiguity about the role of an infrastructure adapter. |
| Comment | Infrastructure depends on the clean layer so that it can implement its contracts and use the types they provide. This dependency does not hand the adapter responsibility for controlling clean scenarios. |


| Field | Value |
|---|---|
| ID | **architecture-clean-code-layer-005** |
| Applies to | Source-code dependencies |
| Rule | The clean layer does not import types or use code declared in the infrastructure layer, including interfaces. Contracts for capabilities delegated to infrastructure are defined in the clean layer or taken from acceptable independent contracts. Infrastructure implementations depend on these contracts. |
| Problem solved | Prevents a hidden dependency of clean code on infrastructure through formally abstract interfaces. |


| Field | Value |
|---|---|
| ID | **architecture-clean-code-layer-006** |
| Applies to | Designing and checking the decomposition of the clean layer |
| Rule | The list of described clean-layer sublayers is open. A person or an agent may extract an additional sublayer on their own, with its own area of responsibility and contract boundary per Common. Extraction keeps the responsibility of the parent layer and the obligations of existing public contracts. |
| Problem solved | Allows responsibility to be decomposed without artificially assigning every component to UseCase or Storage and without approving each internal sublayer. |
| Comment | For example, price calculation, deciding whether a state transition is allowed, or business-policy selection may have a responsibility of their own. Extracting a sublayer does not require it to be shared and does not introduce a mandatory Domain directory. |

## Related principles

[Ports and Adapters](06-principles-and-sources.md#ports-adapters) and [Dependency Inversion](06-principles-and-sources.md#dependency-inversion). How the ideas relate and where they stop applying is described separately; requirements are set by the cards of this set.
