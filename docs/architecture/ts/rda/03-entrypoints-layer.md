# RDA TypeScript — Entrypoints

Refines the [Entrypoints rules](../../03-entrypoints-layer.md) for TypeScript. The rules apply to any HTTP framework (Express, Fastify, Koa, NestJS, Hono, tsoa), any broker (Kafka, RabbitMQ, SQS, NATS, Redis streams) and any runtime (long-running server, container, worker, serverless function). The general rules still apply in full.

## HTTP

| Field | Value |
|---|---|
| ID | **ts-entrypoints-001** |
| Refines | `architecture-http-001`, `architecture-entrypoints-003` |
| Applies to | HTTP handlers (controllers, route handlers, resolvers) |
| Rule | One handler per endpoint. It does only this, in order: resolve the caller's identity, extract values from the request, create the UseCase argument through its factory, call the UseCase, return the presenter's output with the status code. Framework objects (request, response, context, reply) stay inside the handler. |
| Problem solved | Keeps handlers predictable and free of business order, so the same UseCase can be called from a consumer, a scheduled job or a command. |

```ts
export class CancelOrderByCustomerHandler {
    constructor(
        private readonly identity: RequestIdentityResolverInterface,
        private readonly factory: CancelOrderByCustomerArgumentFactoryInterface,
        private readonly useCase: CancelOrderByCustomerUseCaseInterface,
    ) {}

    async handle(request: HttpRequest): Promise<HttpResponse> {
        const { customerId } = await this.identity.resolve(request);
        const argument = await this.factory.fromSimpleTypes({ orderId: request.params.orderId, customerId });
        await this.useCase.cancelOrderByCustomer(argument);
        return { status: 204 };
    }
}
```

`HttpRequest` and `HttpResponse` stand for whatever the framework provides; a thin binding registers `handle` as a route.


| Field | Value |
|---|---|
| ID | **ts-entrypoints-002** |
| Refines | `architecture-http-002` |
| Applies to | Authentication and business permissions |
| Rule | The HTTP sublayer resolves the caller's identity from tokens, headers or cookies and passes it to the UseCase as plain argument fields such as `customerId` or roles. Checks such as "this order belongs to this customer" happen in the UseCase. Route-level guards, middleware and security decorators express protocol-level access only. |
| Problem solved | Keeps business permissions enforced when the same operation runs from a consumer or a command, where HTTP guards do not run. |


| Field | Value |
|---|---|
| ID | **ts-entrypoints-003** |
| Refines | `architecture-entrypoints-005` |
| Applies to | Presenters |
| Rule | A presenter converts a UseCase result into the response representation and implements `<Name>PresenterInterface` with a `transform(result)` method. The interface, the class and the response types live in the HTTP sublayer or in an HTTP contract package, never in CleanCode. |
| Problem solved | Keeps the presentation format owned by the protocol that needs it. |
| Comment | **Reference codebase:** presenter interfaces and HTTP response types were declared in the clean layer's contract files. |


| Field | Value |
|---|---|
| ID | **ts-entrypoints-004** |
| Refines | `architecture-entrypoints-005`, `architecture-layer-005` |
| Applies to | Mapping errors to HTTP responses |
| Rule | One error-mapping component per application (framework error middleware, exception filter or error hook) converts contract exceptions to status codes and a uniform body such as `{ message, argumentName?, errorCode? }`: invalid argument → 400, not authenticated → 401, forbidden → 403, not found → 404, conflict → 409, anything unrecognized → 500 with a generic message and an error log entry. Handlers do not build error responses themselves. |
| Problem solved | Gives every endpoint the same error format and keeps HTTP status codes out of UseCases. |
| Comment | Match on exception discriminants or shared base classes, per [ts-usecase-004](02-use-case-layer.md). |

## Message consumers

| Field | Value |
|---|---|
| ID | **ts-entrypoints-005** |
| Refines | `architecture-consumer-001`, `architecture-entrypoints-004` |
| Applies to | Message consumers |
| Rule | A consumer handles one message type and implements a contract such as `canConsume(message)` and `consume(message)`. It identifies the message by type and version through a type guard, checks the payload shape, throws an "unexpected message format" exception if the shape is wrong, builds the UseCase argument through a factory and calls the UseCase. Consumers live in `Infrastructure/Entrypoints/Consumer/`. |
| Problem solved | Keeps broker formats, event names and versions out of CleanCode. |
| Comment | **Reference codebase:** consumers lived in the clean layer and passed raw payload fragments straight to UseCases. |


| Field | Value |
|---|---|
| ID | **ts-entrypoints-006** |
| Refines | `architecture-consumer-001` |
| Applies to | Dispatching messages |
| Rule | One dispatcher per subscription receives messages from the broker client, hands each to the consumer that accepts it and raises a "no consumer" exception if none does. Acknowledging, retrying, dead-lettering and reporting partial batch failures follow the delivery policy and are done by the dispatcher through the broker's own mechanism. Consumers do not acknowledge or retry by themselves. |
| Problem solved | Keeps delivery mechanics in one place, lets consumers focus on mapping one message type, and makes switching brokers a change to the dispatcher and its client only. |


| Field | Value |
|---|---|
| ID | **ts-entrypoints-007** |
| Refines | `architecture-consumer-001`, `architecture-usecase-008` |
| Applies to | Redelivery |
| Rule | Assume at-least-once delivery. The consumer or the UseCase contract states how a repeated message is handled: idempotent by design, deduplicated by a processed-message log keyed by message or entity id, or rejected as a duplicate. |
| Problem solved | Prevents duplicated effects when a broker delivers the same message twice. |

## Runtime adapters and CLI

| Field | Value |
|---|---|
| ID | **ts-entrypoints-008** |
| Refines | `architecture-entrypoints-000` |
| Applies to | Runtime adapters |
| Rule | The code that connects an entry point to its runtime (starting an HTTP server, exporting a serverless function handler, running a worker loop, registering a cron job) is a thin adapter created in the composition root. It passes the incoming event to the HTTP application, the message dispatcher or a command, and contains no mapping or business logic. One application may have several adapters for different runtimes. |
| Problem solved | Keeps the deployment model a replaceable detail: moving between a server, a container and a serverless platform changes only the adapters. |


| Field | Value |
|---|---|
| ID | **ts-entrypoints-009** |
| Refines | `architecture-cli-001` |
| Applies to | Console commands |
| Rule | A command implements `execute(argument, output)`. It prints usage on `--help`, checks required options, builds the UseCase argument through a factory, calls the UseCase and writes through an output abstraction instead of `console`. A failure results in a non-zero exit code. |
| Problem solved | Lets the same UseCase run from a console with consistent help, errors and output, regardless of the argument-parsing library. |


| Field | Value |
|---|---|
| ID | **ts-entrypoints-010** |
| Refines | `architecture-cli-002` |
| Applies to | Progress reporting |
| Rule | A UseCase that reports progress declares a `ProgressObserverInterface` in CleanCode. The CLI sublayer provides the console implementation; other entry points inject a no-op or their own implementation. |
| Problem solved | Shows progress in the console without coupling the UseCase to console output. |

[TypeScript refinements](00-typescript-refinements.md) · [General Entrypoints rules](../../03-entrypoints-layer.md)
