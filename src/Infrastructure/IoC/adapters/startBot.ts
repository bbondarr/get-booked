import { registerBotHandlers } from "../../Entrypoints/Bot/registerBotHandlers.js";
import { createBot, toLoggableError } from "../../Sources/Telegram/createTelegramApi.js";
import { Container } from "../container.js";
import { createRegisterModel, googleSettings, telegramSettings } from "../useCases.js";

/**
 * Telegram long polling for sign-up (D12, D40, D41). Returns how to stop it.
 * Run it in one replica only: two getUpdates consumers conflict (D15).
 * `onFailure` is called when polling ends by itself.
 */
export function startBot(container: Container, onFailure: () => void): () => void | Promise<void> {
    const { logger } = container;
    const settings = telegramSettings(container);

    // Without Google, people could sign up but would never get a casting.
    if (!settings || !googleSettings(container)) {
        logger.warning("GOOGLE_CLIENT_ID or TELEGRAM_BOT_TOKEN is not set; bot is idle");
        const keepAlive = setInterval(() => undefined, 60_000);

        return () => clearInterval(keepAlive);
    }

    const bot = createBot(settings);
    const register = createRegisterModel(container);
    registerBotHandlers(bot, {
        register: (input) => register.execute(input),
        logger,
    });

    if (!container.config.BOT_PASSWORD) {
        logger.warning("BOT_PASSWORD is not set; nobody can sign up");
    }

    const stopping = new AbortController();

    const poll = async (): Promise<void> => {
        // Separate from start(), whose own first request cannot be cancelled and is retried forever while offline.
        // The cast: grammY types signals with a polyfill, but takes the built-in one.
        await bot.init(stopping.signal as Parameters<typeof bot.init>[0]);

        if (!stopping.signal.aborted) {
            await bot.start({
                allowed_updates: ["message", "callback_query"],
                onStart: ({ username }) => logger.info("Listening for Telegram messages", { bot: username }),
            });
        }
    };

    // Not awaited: offline, grammY keeps retrying, and the app must still stop on SIGTERM.
    const polling = poll().catch((error: unknown) => {
        if (!stopping.signal.aborted) {
            // A wrong token, or a second bot with the same one.
            logger.critical("Telegram polling failed", { error: toLoggableError(error) });
            onFailure();
        }
    });

    return async () => {
        stopping.abort();

        try {
            await bot.stop();
        } catch (error) {
            // Only the confirmation of the last update failed; Telegram delivers it again, which is harmless.
            logger.warning("Could not confirm the last Telegram update", { error: toLoggableError(error) });
        }

        await polling; // Lets a running handler finish before the database closes.
    };
}
