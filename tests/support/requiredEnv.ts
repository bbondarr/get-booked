/** Every setting the app insists on, except DATABASE_URL; the addresses lead nowhere, so that no test reaches a real service. */
export const requiredEnv = {
    RABBITMQ_URL: "amqp://unused.invalid",
    ANTHROPIC_API_KEY: "test-key",
    ANTHROPIC_BASE_URL: "http://127.0.0.1:1",
    TELEGRAM_BOT_TOKEN: "123:test-token",
    TELEGRAM_API_URL: "http://127.0.0.1:1",
    BOT_PASSWORD: "test-password",
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_REDIRECT_URI: "http://localhost:3000/oauth/google/callback",
    GOOGLE_TOKEN_URL: "http://127.0.0.1:1",
    GMAIL_API_URL: "http://127.0.0.1:1",
    TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
};
