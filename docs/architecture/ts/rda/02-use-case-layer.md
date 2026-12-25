# RDA TypeScript — UseCase

Refines the [UseCase rules](../../02-use-case-layer.md) for TypeScript. The general rules still apply in full.

## UseCase classes

| Field | Value |
|---|---|
| ID | **ts-usecase-001** |
| Refines | `architecture-usecase-000`, `architecture-usecase-001` |
| Applies to | Declaring a UseCase |
| Rule | A UseCase is a class `<Operation>UseCase` implementing `<Operation>UseCaseInterface`. The interface is declared in a contracts file owned by the UseCase and has one public method named after the business operation, which accepts the argument DTO and returns `Promise<ResultDto>` or `Promise<void>`. The class keeps no per-call state in its fields. |
| Problem solved | Gives every business operation one discoverable entry point and makes it safe to share one instance between calls and concurrent requests. |
| Comment | A UseCase that only returns its argument has no business logic of its own; reconsider whether it is a UseCase. |


| Field | Value |
|---|---|
| ID | **ts-usecase-002** |
| Refines | `architecture-clean-code-layer-005`, `architecture-usecase-002`, `architecture-layer-007` |
| Applies to | Injecting dependencies into a UseCase |
| Rule | A UseCase receives dependencies through its constructor, typed by contract interfaces. When a DI container is used, dependencies are resolved by tokens declared next to their contracts in CleanCode, for example `export const OrderStorageToken = Symbol('OrderStorage')`. CleanCode never uses a class from another boundary as an injection token and never imports infrastructure classes. |
| Problem solved | TypeScript interfaces do not exist at runtime, so containers need a token. Using the concrete class as the token imports the implementation into the clean layer and makes replacing it impossible without editing the UseCase. |
| Comment | Without a container, the composition root calls `new` and passes implementations in; the UseCase code is the same. **Reference codebase:** UseCases wrote `@inject(OrderRepository) private repository: OrderRepositoryInterface`, importing the implementation into the clean layer. |

```ts
// CleanCode/UseCases/CancelOrder/Contract/cancel.order.contracts.ts
export interface OrderStorageInterface {
    getOrder(orderId: string): Promise<OrderRecord>;
    updateOrder(record: OrderRecord): Promise<void>;
}
export const OrderStorageToken = Symbol('OrderStorage');

// CleanCode/UseCases/CancelOrder/CancelOrderByCustomerUseCase.ts
export class CancelOrderByCustomerUseCase implements CancelOrderByCustomerUseCaseInterface {
    constructor(
        private readonly storage: OrderStorageInterface,
        private readonly cancelOrder: CancelOrderUseCaseInterface,
    ) {}

    async cancelOrderByCustomer(argument: CancelOrderByCustomerArgument): Promise<void> {
        const order = await this.storage.getOrder(argument.orderId);
        if (order.customer.customerId !== argument.customerId) {
            throw new ForbiddenOrderForCustomerException(order.id);
        }
        await this.cancelOrder.cancel(order);
    }
}
```


| Field | Value |
|---|---|
| ID | **ts-usecase-003** |
| Refines | `architecture-clean-code-layer-001` |
| Applies to | Framework code allowed in CleanCode |
| Rule | CleanCode depends on no runtime, web framework, broker client, database driver or cloud SDK. The only framework code a project may allow in CleanCode is its DI container's class and parameter decorators and the constraint declarations of [ts-dto-002](01-dto-factory-layer.md). CleanCode never calls the container (`container.resolve`, `moduleRef.get`) or keeps a reference to it. |
| Problem solved | Keeps clean code testable with plain `new`, portable between runtimes, and free of a service locator. |
| Comment | A project that wants zero framework code in CleanCode can register classes through factory functions in the composition root and drop the decorators. Lifetime choices (singleton or per request) are made in the composition root and only for classes without per-call state. |

## Errors and control flow

| Field | Value |
|---|---|
| ID | **ts-usecase-004** |
| Refines | `architecture-layer-006`, `architecture-usecase-006` |
| Applies to | Exceptions in UseCase contracts |
| Rule | Business errors are classes extending a shared base exception. Each declares a literal discriminant, for example `readonly exception = '<ClassName>' as const`, and sets its prototype correctly (`Object.setPrototypeOf(this, new.target.prototype)` when compiling to targets where subclassing `Error` breaks `instanceof`). Exceptions are declared in the contracts file of the boundary that reports them. Code that recognizes an error across package or process boundaries uses the discriminant or an exported type guard, never only `instanceof`. |
| Problem solved | `instanceof` fails when a package is installed twice or an error is serialized, and TypeScript cannot tell structurally identical error classes apart. The discriminant fixes both. |
| Comment | A project may use typed result values (`Result<T, E>`) instead of exceptions for expected outcomes, provided the choice is consistent per contract. |


| Field | Value |
|---|---|
| ID | **ts-usecase-005** |
| Refines | `architecture-usecase-006` |
| Applies to | Choosing an action by business state |
| Rule | When a UseCase selects an action by a state union or enum, use a `switch` whose `default` branch either throws the contract's "not allowed" exception or, if every value is handled, assigns the value to `never` so a new state breaks the build. |
| Problem solved | Makes inadmissible variants an explicit outcome and keeps new states from being silently ignored. |

```ts
switch (order.status) {
    case OrderStatus.created:
        return this.markAbortionInitiated.mark(order, reason);
    case OrderStatus.placed:
        return this.markCancellationInitiated.mark(order, reason);
    case OrderStatus.new:
    case OrderStatus.paid:
        return this.markDeclined.mark(order, reason);
    default:
        throw new OrderStatusCanNotBeChangedException(order.status);
}
```


| Field | Value |
|---|---|
| ID | **ts-usecase-006** |
| Refines | `architecture-usecase-003`, `architecture-usecase-008` |
| Applies to | Asynchronous calls |
| Rule | Every promise is awaited or returned. Independent calls may run with `Promise.all`; use `Promise.allSettled` when the contract defines an outcome for partial failure. Fire-and-forget calls are not allowed in a UseCase; work that must outlive the call is delegated through a contract (a queue publisher, a job scheduler). |
| Problem solved | A floating promise lets an operation report success before its effects happen, lets errors escape the contract, and may be cut off when a runtime freezes or exits after the response. |


| Field | Value |
|---|---|
| ID | **ts-usecase-007** |
| Refines | `architecture-usecase-008`, `architecture-usecase-logging-001` |
| Applies to | Catching errors inside a UseCase |
| Rule | A UseCase catches an error only to turn it into an outcome its contract defines: a contract exception, a fallback result or a documented partial result. A catch-all that logs and returns a default is allowed only when the contract states that degraded result. |
| Problem solved | Prevents errors from being swallowed in a way the caller cannot see or rely on. |
| Comment | **Reference codebase:** a UseCase caught every error, logged it and returned its input unchanged, without that outcome appearing in its contract, and logged one known error twice. |

## Logging, configuration and shared contracts

| Field | Value |
|---|---|
| ID | **ts-usecase-008** |
| Refines | `architecture-usecase-logging-001` |
| Applies to | Diagnostic logging |
| Rule | A UseCase logs through a logger contract declared in CleanCode or a shared contract package (for example `debug`, `info`, `warning`, `error`, `critical`, plus a way to add context). The implementation, whatever library it wraps, never throws. A UseCase never uses `console`. |
| Problem solved | Keeps diagnostics independent of the logging library and the log destination, and guarantees that a logging failure cannot change the business result. |


| Field | Value |
|---|---|
| ID | **ts-usecase-009** |
| Refines | `architecture-usecase-009` |
| Applies to | Configuration values |
| Rule | Configuration is read and parsed in the composition root, from environment variables, files, a secrets manager or a parameter store, and passed to the UseCase as typed values or through a contract. A UseCase never reads `process.env` or any configuration source directly. |
| Problem solved | Lets configuration sources change with the deployment without touching business code, and makes values easy to set in tests. |


| Field | Value |
|---|---|
| ID | **ts-usecase-010** |
| Refines | `architecture-clean-code-layer-005` |
| Applies to | Shared contract packages |
| Rule | CleanCode may import independent contract packages: data models, the logger contract, publisher contracts, search result types, base exceptions. Such a package holds only types, interfaces, exceptions and pure helpers and depends on no runtime, framework, driver or Node-specific module. Using a shared contract does not allow passing protocol objects into a UseCase or resolving dependencies inside it. |
| Problem solved | Lets services share stable contracts without coupling clean code to infrastructure. |
| Comment | **Reference codebase:** the shared contract package also contained a payload compressor built on Node's `zlib`; that belongs in an infrastructure package. |

[TypeScript refinements](00-typescript-refinements.md) · [General UseCase rules](../../02-use-case-layer.md)
