# Common Rules for Architectural Layers

```Architectures are relative, responsibility is absolute```

---

This file defines the general layer model: area of responsibility, public contract boundary, composition, mapping and replaceability of dependencies. The rules apply to every layer and sublayer regardless of its location and implementation technology.

One of the sets that specializes this model is [RDA, Recursive Delegation Architecture](00-recursive-delegation-architecture.md). Its split into clean code, infrastructure and specific sublayers belongs to RDA and is not a mandatory structure of the general model. Another specialization set is [Clean Architecture](clean-architecture/00-clean-architecture.md). A project chooses the applicable set; RDA definitions do not become universal requirements of Common.

The list of RDA documents is in the [RDA introduction](00-recursive-delegation-architecture.md#rda-documents).

| Field | Value |
|---|---|
| ID | **architecture-layer-001** |
| Applies to | Definition of an architectural layer |
| Rule | An architectural layer is an encapsulated area of responsibility implemented by a set of classes and interfaces. Its public boundary defines the provided actions, inputs, results, errors and execution guarantees. |
| Problem solved | Lets a layer be identified by its responsibility and contract, independently of its location in directories or on a diagram. |


| Field | Value |
|---|---|
| ID | **architecture-layer-002** |
| Applies to | Placing scenarios and components within a layer |
| Rule | A layer groups actions that implement a shared area of responsibility. For each action it must be defined which decisions the layer makes itself and which capabilities it delegates to dependencies. |
| Problem solved | Prevents grouping components merely by code similarity and the appearance of responsibility with no defined owner. |


| Field | Value |
|---|---|
| ID | **architecture-layer-003** |
| Applies to | Public boundary of a layer |
| Rule | The public contract of a layer expresses its own responsibility. It does not reveal the choice of internal components, libraries or implementation techniques. |
| Problem solved | Lets the internal composition change without changing consumers, as long as the public contract is preserved. |


| Field | Value |
|---|---|
| ID | **architecture-layer-004** |
| Applies to | Composition of layers |
| Rule | A layer may implement its responsibility through injected layers, each performing a narrower delegated task. Composition preserves the public abstraction of the consuming layer. The same rules of responsibility and contract boundary apply to injected layers. |
| Problem solved | Lets complex behavior be assembled from self-contained components without revealing the composition to consumers. |


| Field | Value |
|---|---|
| ID | **architecture-layer-005** |
| Applies to | Interaction of a layer with an injected dependency |
| Rule | The consuming layer is responsible for converting its inputs into the dependency's contract, and the dependency's results and errors into its own public contract. The conversion happens inside its boundary, directly or through internal components. |
| Problem solved | Prevents shifting responsibility for internal dependencies onto the layer's consumers. |


| Field | Value |
|---|---|
| ID | **architecture-layer-006** |
| Applies to | Choosing the representation of data and errors at a boundary |
| Rule | Separate DTOs and exceptions are introduced to express the layer contract's own meaning and guarantees. A shared type is acceptable while it matches the responsibility and guarantees of every layer using it and does not reveal internal composition. Mapping does not require mechanically copying data or creating a new type for every operation. |
| Problem solved | Prevents leaking internal contracts and creating separate types with no purpose of their own. |


| Field | Value |
|---|---|
| ID | **architecture-layer-007** |
| Applies to | Replaceability of injected dependencies |
| Rule | An injected dependency must be replaceable by an implementation that honors its behavioral contract, without changing the public contract or business behavior of the consuming layer. |
| Problem solved | Rules out hidden reliance on the specifics of a particular implementation behind a formally identical interface. |


| Field | Value |
|---|---|
| ID | **architecture-layer-008** |
| Applies to | Changing, extending and refactoring shared contracts |
| Rule | When a shared contract or the requirements of the layers using it change, re-check the conditions of architecture-layer-006. If the shared contract no longer keeps the boundaries independent, split it into contracts of the respective layers and provide the necessary mapping. Previous joint use is no reason to keep a shared contract. |
| Problem solved | Keeps a temporary coincidence of contracts from turning into permanent coupling of layers once their responsibilities and guarantees diverge. |
