// Base for business exceptions (ts-usecase-004).
// Every subclass declares a literal discriminant so errors can be recognised
// across process boundaries (RabbitMQ, logs) without relying on instanceof.

export abstract class BusinessException extends Error {
    abstract readonly exception: string;

    protected constructor(message: string) {
        super(message);
        this.name = new.target.name;
        Object.setPrototypeOf(this, new.target.prototype);
    }
}

export function isBusinessException(error: unknown): error is BusinessException {
    return error instanceof Error && typeof (error as { exception?: unknown }).exception === 'string';
}
