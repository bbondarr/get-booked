import { registerBotHandlers } from "../Infrastructure/Entrypoints/Bot/registerBotHandlers.js";
import { runProcess } from "../Infrastructure/IoC/adapters/runProcess.js";
import { createRegisterModel, telegramSettings } from "../Infrastructure/IoC/useCases.js";
import { createBot, toLoggableError } from "../Infrastructure/Sources/Telegram/createTelegramApi.js";
import { ProcessName } from "../Infrastructure/IoC/container.js";

// Process `bot` (D12, D16): Telegram long polling for sign-up (D40, D41).
// Singleton: exactly one replica, two getUpdates consumers conflict (D15).

runProcess(ProcessName.Bot, (container) => {
    const { logger } = container;
    const settings = telegramSettings(container);

    if (!settings) {
        logger.warning("TELEGRAM_BOT_TOKEN is not set; bot is idle");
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

    // Not awaited: offline, grammY keeps retrying, and the process must still stop on SIGTERM.
    const polling = poll().catch((error: unknown) => {
        if (!stopping.signal.aborted) {
            // A wrong token, or a second bot process with the same one.
            logger.critical("Telegram polling failed", { error: toLoggableError(error) });
            process.exit(1);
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
});
