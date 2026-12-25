# Infrastructure Layer Rules — Application Infrastructure

This file refines the decomposition of the infrastructure layer defined by the [base code split](01-clean-code-layers.md). The [common rules for architectural layers](00-common-layers.md) apply.

Infrastructure combines two lines of responsibility: [Entrypoints](03-entrypoints-layer.md) provides entry into the application's internal scenarios, and [Sources](03-sources-layer.md) implements delegated technology capabilities. The rules below fix this split and the location of the corresponding directories.

| Field | Value |
|---|---|
| ID | **architecture-infrastructure-000** |
| Applies to | Decomposition of the infrastructure layer |
| Rule | The infrastructure layer is split into the Entrypoints and Sources sublayers. Entrypoints provides entry into application scenarios from external protocols and runtimes. Sources implements technology capabilities delegated by the clean layer through contracts. |
| Problem solved | Separates the infrastructure that invokes business operations from the infrastructure that executes the technology actions they need. |


| Field | Value |
|---|---|
| ID | **architecture-infrastructure-001** |
| Applies to | Infrastructure directory structure |
| Rule | Place input adapters in `Infrastructure/Entrypoints/` and implementations of delegated technology capabilities in `Infrastructure/Sources/`. Inside these directories, extract sublayers by responsibility. Create only the sublayers that are used. |
| Problem solved | Lets the purpose of an infrastructure component be identified by its location. |
