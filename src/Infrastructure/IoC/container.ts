import Anthropic from "@anthropic-ai/sdk";
import { LoggerInterface } from "../../CleanCode/Shared/Contract/logger.contracts.js";
import { PinoLogger } from "../Sources/Logging/PinoLogger.js";
import { createMessageBus, MessageBus } from "../Sources/Messaging/createMessageBus.js";
import { RabbitMqPublisher } from "../Sources/Messaging/RabbitMqPublisher.js";
import { createPrismaClient, Database } from "../Sources/Storage/createPrismaClient.js";
import { Config, loadConfig, NodeEnv } from "./config.js";

// Composition root (ts-structure-001, D26): manual wiring, no DI container.
// Technology clients are created lazily so each process only opens what it uses.

export enum ProcessName {
    Api = "api",
    Poller = "poller",
    Worker = "worker",
    Bot = "bot",
    /** One-shot commands. */
    Cli = "cli",
}

export interface Container {
    readonly config: Config;
    readonly logger: LoggerInterface;
    database(): Database;
    messageBus(): MessageBus;
    publisher(): RabbitMqPublisher;
    /** Uses ANTHROPIC_API_KEY when set, otherwise the SDK's own credential lookup. */
    anthropic(): Anthropic;
    /** Closes every client that was opened. Safe to call more than once. */
    close(): Promise<void>;
}

export function createContainer(processName: ProcessName): Container {
    const config = loadConfig();
    const logger = PinoLogger.create({
        level: config.LOG_LEVEL,
        pretty: config.NODE_ENV === NodeEnv.Development,
        process: processName,
    });

    let database: Database | undefined;
    let messageBus: MessageBus | undefined;
    let publisher: RabbitMqPublisher | undefined;
    let anthropic: Anthropic | undefined;
    let closed = false;

    const openMessageBus = (): MessageBus => (messageBus ??= createMessageBus(config.RABBITMQ_URL, logger));

    return {
        config,
        logger,
        database() {
            database ??= createPrismaClient(config.DATABASE_URL);

            return database;
        },
        messageBus: openMessageBus,
        publisher() {
            publisher ??= new RabbitMqPublisher(openMessageBus(), config.RETRY_DELAYS_SECONDS, logger);

            return publisher;
        },
        anthropic() {
            anthropic ??= config.ANTHROPIC_API_KEY
                ? new Anthropic({ apiKey: config.ANTHROPIC_API_KEY })
                : new Anthropic();

            return anthropic;
        },
        async close() {
            if (closed) {
                return;
            }

            closed = true;
            // arnavmq.close() drains in-flight handlers before closing (graceful shutdown, D15).
            await messageBus?.close();
            await database?.$disconnect();
        },
    };
}
