// Diagnostic logging contract for CleanCode (architecture-usecase-logging-001, ts-usecase-008).
// Implementations wrap a logging library and never throw.

export type LogContext = Readonly<Record<string, unknown>>;

export interface LoggerInterface {
    debug(message: string, context?: LogContext): void;
    info(message: string, context?: LogContext): void;
    warning(message: string, context?: LogContext): void;
    error(message: string, context?: LogContext): void;
    critical(message: string, context?: LogContext): void;
    /** Returns a logger that adds `context` to every entry. */
    withContext(context: LogContext): LoggerInterface;
}
