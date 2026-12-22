import type { LoggerInterface } from "../../../src/CleanCode/Shared/Contract/logger.contracts.js";

export class SilentLogger implements LoggerInterface {
    debug(): void {}
    info(): void {}
    warning(): void {}
    error(): void {}
    critical(): void {}
    withContext(): LoggerInterface {
        return this;
    }
}
