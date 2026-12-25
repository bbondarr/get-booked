# Clean Architecture — Specialization of the Common Layer Model

Clean Architecture is a set of rules that specializes the [general model of an architectural layer](../00-common-layers.md) along the lines described by Robert C. Martin. It is an alternative to [RDA](../00-recursive-delegation-architecture.md): a project chooses one set, and definitions from this file do not become requirements of Common or RDA.

The set arranges code in concentric circles of responsibility. Inner circles hold the most stable, most general policies; outer circles hold mechanisms and details. Every circle is a layer in the sense of `architecture-layer-001`, so the Common rules on responsibility, contract boundaries, mapping and replaceability apply to each of them.

```text
┌───────────────────────────────────────────────┐
│ Frameworks & Drivers                          │
│  ┌─────────────────────────────────────────┐  │
│  │ Interface Adapters                      │  │
│  │  ┌───────────────────────────────────┐  │  │
│  │  │ Use Cases                         │  │  │
│  │  │  ┌─────────────────────────────┐  │  │  │
│  │  │  │ Entities                    │  │  │  │
│  │  │  └─────────────────────────────┘  │  │  │
│  │  └───────────────────────────────────┘  │  │
│  └─────────────────────────────────────────┘  │
└───────────────────────────────────────────────┘
        source-code dependencies point inward
```

## Circles and dependencies

| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-000** |
| Applies to | Base organization of project code |
| Rule | Project code is organized into concentric circles: Entities, Use Cases, Interface Adapters, and Frameworks & Drivers. Each circle is an area of responsibility with its own public contract boundary per Common. A circle closer to the center holds more general and more stable policy; a circle closer to the edge holds mechanisms that change more often. |
| Problem solved | Gives the project a single basis for its split by stability of policy and makes it clear where each kind of decision belongs. |
| Comment | The circles describe responsibility and dependency direction. They do not prescribe one directory per circle or one class per operation. |


| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-001** |
| Applies to | Source-code dependencies between circles |
| Rule | Source-code dependencies point only inward. Code in an inner circle does not name, import or otherwise reference types, functions, data formats or frameworks declared in an outer circle. |
| Problem solved | Keeps business policy unaffected by changes in delivery mechanisms, storage, frameworks and external services. |
| Comment | This is the Dependency Rule. It applies to interfaces and data structures as well as to concrete classes. |


| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-002** |
| Applies to | Number and naming of circles |
| Rule | The four circles are a reference arrangement. A project may add, merge or rename circles when its responsibilities require it, provided the Dependency Rule holds and every circle keeps a defined responsibility and contract boundary per Common. |
| Problem solved | Lets the set fit projects of different size without breaking its core constraint or creating circles with no responsibility of their own. |

## Entities

| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-010** |
| Applies to | Enterprise business rules |
| Rule | Entities encapsulate the critical business rules and the data they operate on, valid independently of any single application. An entity may be an object with methods or a set of data structures and functions. Entities do not depend on use cases, persistence, presentation, frameworks or transport. |
| Problem solved | Keeps the most fundamental business rules reusable across applications and unaffected by changes in how any one application works. |


| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-011** |
| Applies to | Invariants of business data |
| Rule | An entity protects its own invariants: it does not allow itself to be put into a state that violates its critical business rules. Application-specific checks and the orchestration of several entities belong to Use Cases. |
| Problem solved | Prevents critical business rules from being scattered across use cases and adapters and from being bypassed by one of them. |

## Use Cases

| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-020** |
| Applies to | Application business rules |
| Rule | A use case implements one application-specific business operation: it accepts input data, applies application rules, directs entities to apply their critical rules, and produces output data. A use case does not interpret HTTP, CLI, message formats or user-interface concerns and does not access specific storage mechanisms. |
| Problem solved | Lets the behavior of the application be read from its use cases and invoked or tested without any delivery or storage mechanism. |


| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-021** |
| Applies to | Boundaries of a use case |
| Rule | A use case exposes an input port: the contract through which outer circles invoke it. It declares output ports for everything it needs from outer circles, such as data gateways, external services and presentation of the result. Input and output ports are declared in the Use Cases circle and implemented in outer circles. |
| Problem solved | Lets control flow go outward at runtime while source-code dependencies still point inward. |
| Comment | Presentation may be an output port the use case calls, or a result the use case returns to the controller. The project chooses one style per boundary and keeps it consistent. |


| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-022** |
| Applies to | Contracts of output ports |
| Rule | An output port is expressed in the terms the use case needs. It does not expose query languages, table names, HTTP status codes, SDK types or other details of the implementing technology. Its contract states the results, errors and guarantees the use case relies on. |
| Problem solved | Keeps technology details out of the Use Cases circle and lets an implementation be replaced per `architecture-layer-007`. |

## Interface Adapters

| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-030** |
| Applies to | Controllers, presenters and gateways |
| Rule | Interface Adapters convert data between the form most convenient for use cases and entities and the form required by external agencies: the web, the console, a message broker, a database or an external API. Controllers convert incoming requests into input-port calls; presenters convert output data into view models; gateways implement output ports for storage and external systems. Adapters contain no business rules. |
| Problem solved | Localizes format conversion at the boundary and keeps the business circles free of external formats. |


| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-031** |
| Applies to | Knowledge of storage technology |
| Rule | Knowledge of a specific storage technology, such as SQL queries, ORM mappings or document schemas, is confined to gateways and the circles outside them. No code in the Use Cases or Entities circles knows how or where data is stored. |
| Problem solved | Lets the storage technology be changed or combined without touching business policy. |


| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-032** |
| Applies to | Logic that is hard to test at the boundary |
| Rule | Split boundary components into a testable part and a humble part. The presenter prepares a view model with all decisions already made; the view only displays it. A gateway implementation keeps mapping logic separate from the thin code that calls the database or SDK. |
| Problem solved | Keeps meaningful logic testable while the part that touches the outside world stays too simple to need tests of its own. |
| Comment | This is the Humble Object pattern applied to circle boundaries. |

## Frameworks & Drivers

| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-040** |
| Applies to | Frameworks, databases, UI and devices |
| Rule | Frameworks, the database engine, the web server, UI toolkits and device drivers sit in the outermost circle. Code here is mostly glue that connects these tools to the adapters. Framework types and annotations do not spread into inner circles. |
| Problem solved | Keeps frameworks as replaceable details and prevents the architecture from being shaped by a framework's conventions. |


| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-041** |
| Applies to | Composition and configuration |
| Rule | Objects are created and wired in the outermost circle, in a Main component or composition root. Main reads configuration, chooses implementations of output ports and injects them. Inner circles do not use a service locator or read configuration sources themselves; they receive the values and dependencies they need. |
| Problem solved | Keeps the choice of implementations and environment-specific setup in one replaceable place. |
| Comment | Main is treated as a plugin to the application: one Main per environment or deployment is acceptable. |

## Crossing boundaries

| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-050** |
| Applies to | Data passed across circle boundaries |
| Rule | Data crossing a boundary is passed in a simple form defined by the inner circle's contract: DTOs, plain structures or function arguments. Entities, database rows, ORM objects and framework request or response objects are not passed across a boundary in either direction. |
| Problem solved | Prevents an outer circle's format from leaking inward and an inner circle's internals from leaking outward. |
| Comment | Per `architecture-layer-006`, a shared type is acceptable while it fits the guarantees of every circle that uses it; a separate DTO for every call is not required. |


| Field | Value |
|---|---|
| ID | **architecture-clean-architecture-051** |
| Applies to | Errors crossing circle boundaries |
| Rule | Each circle reports errors in the terms of its own contract. An adapter converts technology errors from drivers and frameworks into errors defined by the output port; a controller or presenter converts use-case errors into the representation of its protocol. |
| Problem solved | Keeps technology exceptions out of business code and business error types out of external protocols, per `architecture-layer-005`. |

## Mapping to RDA

Both sets follow the same Common rules and differ in how they organize responsibility. The table is for orientation only; neither set's cards apply in a project that chose the other.

| Clean Architecture | Closest RDA concept | Main difference |
|---|---|---|
| Entities | No mandatory counterpart; an extra clean sublayer per `architecture-clean-code-layer-006` | Clean Architecture keeps a dedicated circle for enterprise rules; RDA leaves it optional |
| Use Cases | CleanCode / UseCase | Similar role; RDA expresses delegated capabilities as contracts owned by the UseCase |
| Input port | Public contract of a UseCase | Same idea |
| Output port (gateway) | Delegated capability contract, Storage contract | RDA also allows clean composite stores between the UseCase and Sources |
| Output port (presenter) | Result DTO returned to Entrypoints | RDA returns a result by default; Clean Architecture often calls a presenter |
| Controllers, presenters | Infrastructure / Entrypoints | Same role |
| Gateways | Infrastructure / Sources | Same role |
| Frameworks & Drivers | Libraries used inside Infrastructure | RDA does not give them a separate layer |
| Main | Not described by RDA | Composition root is explicit here |

## Example structure

```text
src/
├── Entities/
├── UseCases/
│   └── GetObject/
│       ├── GetObjectInputPort
│       ├── GetObjectInteractor
│       ├── GetObjectRequest
│       ├── GetObjectResponse
│       └── ObjectGateway            # output port
├── Adapters/
│   ├── Controllers/
│   ├── Presenters/
│   └── Gateways/
├── Frameworks/
└── Main/
```

This illustrates the rules and is not a required layout. File names and extensions follow the project's language. Create a directory only when it holds a responsibility of its own.

## Related principles and sources

- Robert C. Martin, [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html), 2012: the circles, the Dependency Rule and crossing boundaries.
- Robert C. Martin, *Clean Architecture: A Craftsman's Guide to Software Structure and Design*, 2017: boundaries, the Humble Object pattern and Main as a plugin.
- [Ports and Adapters](../06-principles-and-sources.md#ports-adapters), [Dependency Inversion](../06-principles-and-sources.md#dependency-inversion) and [Design by Contract](../06-principles-and-sources.md#contracts), as described for RDA, apply here in the same way.

The cards above are the normative part of this set. The references explain where the ideas come from; they do not make every statement in those works a requirement.

[Common](../00-common-layers.md)
