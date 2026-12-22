import { runProcess } from "../Infrastructure/IoC/adapters/runProcess.js";

// Process `bot` (D12, D16): Telegram long polling for `/start <code>` and replies.
// Singleton: exactly one replica, two getUpdates consumers conflict (D15).
// TODO(LinkTelegramChat): start grammy long polling once TELEGRAM_BOT_TOKEN is set.

runProcess("bot", (container) => {
    if (!container.config.TELEGRAM_BOT_TOKEN) {
        container.logger.warning("TELEGRAM_BOT_TOKEN is not set; bot is idle");
    }

    const keepAlive = setInterval(() => undefined, 60_000);

    return () => clearInterval(keepAlive);
});
