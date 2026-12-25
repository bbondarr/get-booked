# Sources Sublayer Rules — Technology Capabilities

Sources is a sublayer of [infrastructure](01-infrastructure-layer.md) that implements the capabilities delegated by clean code through contracts. The [common rules for architectural layers](00-common-layers.md) and the [base code split](01-clean-code-layers.md) apply.

The notion of a source covers performing technology actions as well as obtaining data. Storage implementations are additionally described in the [Storage rules](04-storage-layer.md); incoming application calls belong to [Entrypoints](03-entrypoints-layer.md).

| Field | Value |
|---|---|
| ID | **architecture-sources-000** |
| Applies to | Definition of the Sources sublayer |
| Rule | Sources is an infrastructure sublayer containing implementations of technology capabilities required by the clean layer. Its components implement the contracts of delegated operations, convert the data and errors of specific technologies and provide the guarantees defined by the contracts. |
| Problem solved | Isolates clean code from storage methods, interaction with external systems and other technology mechanisms. |
| Comment | Here a source means a source of a capability, data being only one case. Examples of sublayers are given in the [project structure](05-directory-structure.md#structure). |
