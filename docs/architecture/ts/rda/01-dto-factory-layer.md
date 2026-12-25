# RDA TypeScript — DTOs and Factories

Refines the [DTO and factory rules](../../01-dto-factory-layer.md) for TypeScript. The general rules still apply in full.

## DTOs

| Field | Value |
|---|---|
| ID | **ts-dto-001** |
| Refines | `architecture-dto-001` |
| Applies to | Declaring a DTO |
| Rule | Declare a DTO as a class with `readonly` properties. Collections are typed `readonly T[]` or `ReadonlyArray<T>`, and nested objects are DTOs with the same rules. A DTO has no methods that change state, call dependencies or make business decisions. |
| Problem solved | Makes immutability visible to the compiler and gives the DTO a runtime identity that constraint metadata and `instanceof` checks can attach to. |
| Comment | A `type` or `interface` is acceptable for a contract that never needs runtime identity, for example a record returned by storage. **Reference codebase:** top-level argument fields were `readonly`, nested argument classes were mutable. |

```ts
export class CreateOrderProductArgument {
    constructor(
        readonly productId: string,
        readonly amount: number,
    ) {}
}
```


| Field | Value |
|---|---|
| ID | **ts-dto-002** |
| Refines | `architecture-dto-001`, `architecture-dto-factory-001` |
| Applies to | Declarative constraints |
| Rule | Constraints may be declared next to the DTO, as decorators (class-validator) or as a schema owned by the same contract (zod, valibot, JSON Schema). Declared constraints are part of the DTO contract, and only a factory evaluates them. A DTO constructor or accessor never validates, throws on invalid values or transforms its input. |
| Problem solved | Keeps constraints next to the data they describe while leaving the responsibility for checking them with the factory. |
| Comment | A schema library that infers the type from the schema (`z.infer<typeof Schema>`) is fine: the schema and the inferred type together form the contract, and the factory runs `parse`. |


| Field | Value |
|---|---|
| ID | **ts-dto-003** |
| Refines | `architecture-dto-001` |
| Applies to | DTO constructors |
| Rule | A DTO constructor takes either explicit parameter properties or a single object typed with the DTO's own shape, for example `init: Shape<Dto>` where `Shape<T>` keeps the non-function properties of `T`. The parameter type always refers to the DTO being constructed. |
| Problem solved | Lets factories build DTOs uniformly while the compiler checks that every property is supplied. |
| Comment | **Reference codebase:** a constructor typed with another DTO's `Shape` compiled without error because `Object.assign` accepts any object. Review constructor types when copying DTOs. |

```ts
export type Shape<T> = {
    [K in keyof T as T[K] extends (...args: never[]) => unknown ? never : K]: T[K];
};
```


| Field | Value |
|---|---|
| ID | **ts-dto-004** |
| Refines | `architecture-dto-factory-005` |
| Applies to | Nested DTOs |
| Rule | Each nested structure is its own DTO type with its own constraints. Declarative setups mark nesting explicitly (for example `@ValidateNested()` with `@Type(() => Nested)`, or a nested schema), so the factory checks nested data recursively. |
| Problem solved | Avoids duplicating nested constraints in the parent and keeps nested data checked. |

## Criteria

| Field | Value |
|---|---|
| ID | **ts-dto-005** |
| Refines | `architecture-storage-003`, `architecture-layer-006` |
| Applies to | Criteria DTOs for storage search |
| Rule | Each criteria type carries a literal discriminant, for example `readonly kind = 'unpaidOrders' as const`. Implementations choose the query by that discriminant through a union type and an exhaustive `switch` ending in a `never` check. |
| Problem solved | TypeScript compares types structurally, so two criteria classes with the same fields, or with none, are interchangeable to the compiler. A discriminant makes the choice explicit and checked. |
| Comment | **Reference codebase:** two empty criteria classes were told apart only by runtime `instanceof`, so passing one where the other was expected compiled without error. |

```ts
export class UnpaidOrdersCriteria {
    readonly kind = 'unpaidOrders' as const;
}

export class OrdersByCustomerCriteria {
    readonly kind = 'ordersByCustomer' as const;
    constructor(readonly customerId: string, readonly status?: OrderStatus) {}
}

export type OrdersCriteria = UnpaidOrdersCriteria | OrdersByCustomerCriteria;
```

## Factories

| Field | Value |
|---|---|
| ID | **ts-dto-factory-001** |
| Refines | `architecture-dto-factory-001`, `architecture-dto-factory-003` |
| Applies to | Factory contracts |
| Rule | Declare each factory contract as an interface named `<Dto>FactoryInterface` with one or more creation methods that all return the same DTO type. A method returns `Promise<Dto>` only when constraint evaluation is asynchronous. |
| Problem solved | Gives every DTO one explicit owner of its guarantees and keeps the output contract visible in the signature. |


| Field | Value |
|---|---|
| ID | **ts-dto-factory-002** |
| Refines | `architecture-dto-factory-001`, `architecture-dto-factory-002` |
| Applies to | Generic validating factories |
| Rule | A generic factory that builds an instance from plain values and evaluates its declared constraints (for example `createArgument(DtoClass, shape)` over class-transformer and class-validator, or `parse(Schema, input)`) may serve as the shared implementation of argument factories. Constraints stay with the DTO contract owned by the UseCase; the generic factory adds none of its own. |
| Problem solved | Removes boilerplate without moving responsibility for the argument contract away from the UseCase. |
| Comment | An argument that needs checks a declaration cannot express (cross-field rules, conversions) gets a dedicated factory, which may delegate to the generic one and then apply the extra checks. |


| Field | Value |
|---|---|
| ID | **ts-dto-factory-003** |
| Refines | `architecture-dto-factory-003`, `architecture-layer-005` |
| Applies to | Errors reported by factories |
| Rule | A factory reports invalid input with an exception from its own contract, carrying the argument path (`customer.contact.email`, `products.0.amount`), the rejected value and a stable error code such as `<Context>.<Operation>.<Field path>.<Constraint>`. Library error types (class-validator `ValidationError`, `ZodError`) never leave the factory. |
| Problem solved | Gives callers stable, machine-readable errors that survive a change of validation library. |


| Field | Value |
|---|---|
| ID | **ts-dto-factory-004** |
| Refines | `architecture-dto-factory-002` |
| Applies to | Parsing protocol data |
| Rule | Parsing a protocol or technology representation (an HTTP request, a broker message, CLI arguments, a database row) happens in a factory of the infrastructure sublayer that knows it. That factory extracts plain values and delegates DTO creation to the UseCase factory. A clean-layer factory never receives framework request objects, runtime event types or driver records. |
| Problem solved | Keeps protocol, runtime and driver types out of CleanCode. |

## Naming

| Field | Value |
|---|---|
| ID | **ts-dto-factory-005** |
| Refines | `architecture-dto-factory-007` |
| Applies to | Names of DTOs, factories and their methods |
| Rule | Use role suffixes: `<Operation>Argument`, `<Operation>Result`, `<Entity>Record`, `<Name>Criteria`, `<Dto>Factory`, `<Name>Presenter`. Contract interfaces end in `Interface`. Factory methods are named after the source: `fromHttpRequest`, `fromMessage`, `fromRecord`, `fromSimpleTypes`. One exported class per file, file name equal to the class name; contracts live in `<area>.contracts.ts` files. |
| Problem solved | Lets the role and the conversion be read from the name without opening the implementation. |
| Comment | A project may choose another consistent convention, such as an `I` prefix or no suffix, if it applies it everywhere. |

[TypeScript refinements](00-typescript-refinements.md) · [General DTO and factory rules](../../01-dto-factory-layer.md)
