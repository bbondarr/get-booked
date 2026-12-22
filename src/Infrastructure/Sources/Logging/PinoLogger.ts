import { pino, type Logger } from "pino";
import type { LogContext, LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";

/** LoggerInterface backed by pino. Logging failures are swallowed so they never change a business result. */
export class PinoLogger implements LoggerInterface {
    private constructor(private readonly logger: Logger) {}

    static create(options: { level: string; pretty: boolean; process: string }): PinoLogger {
        const logger = pino({
            level: options.level,
            base: { process: options.process },
            // Contexts carry errors under `error` (not pino's default `err`); serialize them so message and stack survive.
            serializers: { error: pino.stdSerializers.err },
            ...(options.pretty ? { transport: { target: "pino-pretty", options: { colorize: true } } } : {}),
        });

        return new PinoLogger(logger);
    }

    debug(message: string, context?: LogContext): void {
        this.write("debug", message, context);
    }

    info(message: string, context?: LogContext): void {
        this.write("info", message, context);
    }

    warning(message: string, context?: LogContext): void {
        this.write("warn", message, context);
    }

    error(message: string, context?: LogContext): void {
        this.write("error", message, context);
    }

    critical(message: string, context?: LogContext): void {
        this.write("fatal", message, context);
    }

    withContext(context: LogContext): LoggerInterface {
        return new PinoLogger(this.logger.child(context));
    }

    private write(level: "debug" | "info" | "warn" | "error" | "fatal", message: string, context?: LogContext): void {
        try {
            this.logger[level](context ?? {}, message);
        } catch {
            // ts-usecase-008: a logging failure must not affect the caller.
        }
    }
}
