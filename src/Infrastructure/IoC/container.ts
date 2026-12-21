import type { LoggerInterface } from '../../CleanCode/Shared/Contract/logger.contracts.js';
import { PinoLogger } from '../Sources/Logging/PinoLogger.js';
import { createMessageBus, type MessageBus } from '../Sources/Messaging/createMessageBus.js';
import { createPrismaClient, type Database } from '../Sources/Storage/createPrismaClient.js';
import { loadConfig, type Config } from './config.js';

// Composition root (ts-structure-001, D26): manual wiring, no DI container.
// Technology clients are created lazily so each process only opens what it uses.

export type ProcessName = 'api' | 'poller' | 'worker' | 'bot';

export interface Container {
    readonly config: Config;
    readonly logger: LoggerInterface;
    database(): Database;
    messageBus(): MessageBus;
    /** Closes every client that was opened. Safe to call more than once. */
    close(): Promise<void>;
}

export function createContainer(processName: ProcessName): Container {
    const config = loadConfig();
    const logger = PinoLogger.create({
        level: config.LOG_LEVEL,
        pretty: config.NODE_ENV === 'development',
        process: processName,
    });

    let database: Database | undefined;
    let messageBus: MessageBus | undefined;
    let closed = false;

    return {
        config,
        logger,
        database() {
            database ??= createPrismaClient(config.DATABASE_URL);
            return database;
        },
        messageBus() {
            messageBus ??= createMessageBus(config.RABBITMQ_URL);
            return messageBus;
        },
        async close() {
            if (closed) return;
            closed = true;
            // arnavmq.close() drains in-flight handlers before closing (graceful shutdown, D15).
            await messageBus?.close();
            await database?.$disconnect();
        },
    };
}
