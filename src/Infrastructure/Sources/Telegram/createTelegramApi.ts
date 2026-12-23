import { Api, Bot, GrammyError, HttpError, type ApiClientOptions } from "grammy";

// Telegram Bot API client (D12). Sending goes through `Api`; only the bot process receives, through `Bot`.

export interface TelegramSettings {
    readonly token: string;
    /** Other than api.telegram.org only for tests or a self-hosted Bot API server. */
    readonly apiUrl: string;
}

function clientOptions(settings: TelegramSettings): ApiClientOptions {
    // Longer than the 30 s that a long poll stays open.
    return { apiRoot: settings.apiUrl, timeoutSeconds: 60 };
}

export function createTelegramApi(settings: TelegramSettings): Api {
    return new Api(settings.token, clientOptions(settings));
}

export function createBot(settings: TelegramSettings): Bot {
    return new Bot(settings.token, { client: clientOptions(settings) });
}

/**
 * A copy that is safe to log. grammY's own errors carry the request address, which contains the bot token,
 * and the message text, which is personal data.
 */
export function toLoggableError(error: unknown): unknown {
    if (error instanceof GrammyError || error instanceof HttpError) {
        const safe = new Error(error.message);
        safe.name = error.name;

        return safe;
    }

    return error;
}

/** Runs one Telegram request; its errors are safe to log. */
export async function callTelegram<T>(request: () => Promise<T>): Promise<T> {
    try {
        return await request();
    } catch (error) {
        throw toLoggableError(error);
    }
}
