# Entrypoints Sublayer Rules — Application Entry Points

Entrypoints is a sublayer of [infrastructure](01-infrastructure-layer.md) responsible for interpreting external calls, calling a [UseCase](02-use-case-layer.md) and presenting results with the means of the corresponding protocol or runtime.

The [common rules for architectural layers](00-common-layers.md) and the [base code split](01-clean-code-layers.md) apply to it. Data is created and converted under the [DTO and factory rules](01-dto-factory-layer.md). Below, the general duties of entry points are refined for HTTP, CLI and Consumer.

## General Entrypoints rules

| Field | Value |
|---|---|
| ID | **architecture-entrypoints-000** |
| Applies to | Definition of the Entrypoints sublayer |
| Rule | Entrypoints is an infrastructure sublayer that contains the application's entry points. It interprets external calls, converts them into UseCase contracts, calls the corresponding operations and presents results and errors with the means of its protocol or runtime. |
| Problem solved | Hides the specifics of the external call from the business scenario and fixes responsibility for data conversion at the input boundary. |


| Field | Value |
|---|---|
| ID | **architecture-entrypoints-001** |
| Applies to | Placement of entry points when the project uses the base split into clean and infrastructure layers |
| Rule | Place the Entrypoints layer in `Infrastructure/Entrypoints/` relative to the source root of the corresponding application or service. Place HTTP components in `Http/`, console components in `Cli/`, queue message handlers in `Consumer/`. Create only the sublayers that are used. |
| Problem solved | Lets entry points be found through a single directory structure and the invocation method be understood from a component's location. |

[Example placement of input sublayers](05-directory-structure.md#structure).

| Field | Value |
|---|---|
| ID | **architecture-entrypoints-002** |
| Applies to | Dependencies between Entrypoints and UseCase |
| Rule | Entry points use the public contracts of UseCases. A UseCase does not depend on classes, request and response types or other details of HTTP, CLI or Consumer. The common rules of contract boundaries and mapping apply to converting data and errors. |
| Problem solved | Lets one business operation be called from different input sublayers without changing its implementation. |


| Field | Value |
|---|---|
| ID | **architecture-entrypoints-003** |
| Applies to | Separating protocol coordination from business coordination |
| Rule | An entry point organizes the actions needed to interpret and serve its own protocol or runtime. The sequence of actions that the business operation requires regardless of how it is invoked belongs to the UseCase. |
| Problem solved | Prevents moving the business scenario into the input adapter and protocol duties into the UseCase. |
| Comment | Calling the UseCase is the input adapter's responsibility. This does not mean the adapter defines the internal execution order of the business operation. |


| Field | Value |
|---|---|
| ID | **architecture-entrypoints-004** |
| Applies to | Preparing UseCase arguments in input sublayers |
| Rule | Converting an input call into a UseCase argument is done by the factory of the corresponding input sublayer. It knows the input protocol, extracts the necessary data and delegates creation of the argument DTO to the injected UseCase factory through its public contract. An intermediate DTO of the input sublayer is not required if it has no purpose of its own. |
| Problem solved | Separates protocol interpretation from ensuring the business argument contract, avoiding duplicated DTO assembly and unnecessary intermediate representations. |


| Field | Value |
|---|---|
| ID | **architecture-entrypoints-005** |
| Applies to | Presenting UseCase results |
| Rule | The input sublayer converts the UseCase result and its defined errors into the representation of its protocol. Creating the output data may be delegated to a presentation factory. Building the HTTP response, console output or message-processing result stays the responsibility of the corresponding sublayer. |
| Problem solved | Keeps the business result independent of how it is presented to the caller. |

## HTTP

| Field | Value |
|---|---|
| ID | **architecture-http-001** |
| Applies to | HTTP controllers |
| Rule | Interpret the HTTP request, convert it into UseCase arguments, and convert the result and defined errors into an HTTP response. Do not define the business order of executing the operation. |
| Problem solved | HTTP specifics stay at the input boundary and do not leak into the business scenario. |


| Field | Value |
|---|---|
| ID | **architecture-http-002** |
| Applies to | Separating protocol access checks from business permissions |
| Rule | Interpreting headers, signatures, cookies and other HTTP access mechanisms belongs to the HTTP sublayer and may be delegated to its components. Permission checks that the business operation requires regardless of how it is invoked are organized by the UseCase based on the data of its contract. |
| Problem solved | Removes the dependency of business access checks on HTTP and prevents them from being bypassed by accident when the operation is called through CLI or Consumer. |

## CLI

| Field | Value |
|---|---|
| ID | **architecture-cli-001** |
| Applies to | Console commands |
| Rule | Interpret command arguments and options, call the UseCase, present the result through stdout, stderr and the exit code. |
| Problem solved | The business operation does not depend on console presentation. |


| Field | Value |
|---|---|
| ID | **architecture-cli-002** |
| Applies to | Displaying progress of business operations in the console |
| Rule | If progress display is needed, the CLI sublayer provides an implementation of a progress-observer component under a clean-layer contract. The UseCase reports the progress of the operation through this contract without knowing how it is displayed. |
| Problem solved | Lets progress be shown in the console without the business operation depending on console libraries and output format. |

## Consumer

| Field | Value |
|---|---|
| ID | **architecture-consumer-001** |
| Applies to | Queue message handlers |
| Rule | Convert the message into UseCase arguments and map its result or error to acknowledging, retrying or rejecting the message according to the established delivery policy. |
| Problem solved | Broker and redelivery mechanics do not become part of the business scenario. |
