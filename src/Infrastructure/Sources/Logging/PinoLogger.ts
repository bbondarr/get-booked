import { pino, Logger } from "pino";
import { LogContext, LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";

/** Pino's level names. */
export enum LogLevel {
    Trace = "trace",
    Debug = "debug",
    Info = "info",
    Warn = "warn",
    Error = "error",
    Fatal = "fatal",
}

/** LoggerInterface backed by pino. Logging failures are swallowed so they never change a business result. */
export class PinoLogger implements LoggerInterface {
    private constructor(private readonly logger: Logger) {}

    static create(options: { level: LogLevel; pretty: boolean; process: string }): PinoLogger {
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
        this.write(LogLevel.Debug, message, context);
    }

    info(message: string, context?: LogContext): void {
        this.write(LogLevel.Info, message, context);
    }

    warning(message: string, context?: LogContext): void {
        this.write(LogLevel.Warn, message, context);
    }

    error(message: string, context?: LogContext): void {
        this.write(LogLevel.Error, message, context);
    }

    critical(message: string, context?: LogContext): void {
        this.write(LogLevel.Fatal, message, context);
    }

    withContext(context: LogContext): LoggerInterface {
        return new PinoLogger(this.logger.child(context));
    }

    private write(level: LogLevel, message: string, context?: LogContext): void {
        try {
            this.logger[level](context ?? {}, message);
        } catch {
            // ts-usecase-008: a logging failure must not affect the caller.
        }
    }
}
