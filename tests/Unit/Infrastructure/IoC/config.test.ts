import { expect, test } from "@jest/globals";
import { loadConfig } from "../../../../src/Infrastructure/IoC/config.js";
import { LogLevel } from "../../../../src/Infrastructure/Sources/Logging/PinoLogger.js";
import { requiredEnv } from "../../../support/requiredEnv.js";

const {
    TELEGRAM_API_URL: _telegramUrl,
    GOOGLE_TOKEN_URL: _tokenUrl,
    GMAIL_API_URL: _gmailUrl,
    ...settings
} = requiredEnv;
const required = { ...settings, DATABASE_URL: "postgresql://u:p@localhost:5432/db" };

test("needs only the required settings and applies defaults to the rest", () => {
    expect(loadConfig({ ...required, APIFY_TOKEN: "  ", ADMIN_TELEGRAM_CHAT_ID: "" })).toMatchObject({
        LOG_LEVEL: LogLevel.Info,
        API_PORT: 3000,
        GMAIL_POLL_INTERVAL_SECONDS: 180,
        RETRY_DELAYS_SECONDS: [60, 300, 1800],
        APIFY_TOKEN: undefined,
        telegram: { token: "123:test-token", apiUrl: "https://api.telegram.org", adminChatId: null },
        google: {
            clientId: "test-client",
            clientSecret: "test-secret",
            redirectUri: "http://localhost:3000/oauth/google/callback",
            tokenUrl: "https://oauth2.googleapis.com/token",
            gmailApiUrl: "https://gmail.googleapis.com",
            encryptionKey: Buffer.alloc(32, 7),
        },
    });
});

test("runs every part unless it is switched off", () => {
    expect(loadConfig({ ...required, RUN_BOT: "false" })).toMatchObject({
        RUN_GMAIL: true,
        RUN_BOT: false,
        RUN_WORKER: true,
    });
});

test.each([
    "DATABASE_URL",
    "RABBITMQ_URL",
    "ANTHROPIC_API_KEY",
    "BOT_PASSWORD",
    "TELEGRAM_BOT_TOKEN",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REDIRECT_URI",
    "TOKEN_ENCRYPTION_KEY",
])("needs %s", (variable) => {
    expect(() => loadConfig({ ...required, [variable]: undefined })).toThrow(variable);
    expect(() => loadConfig({ ...required, [variable]: " " })).toThrow(variable);
});

test.each([
    ["an encryption key of the wrong length", "TOKEN_ENCRYPTION_KEY", "abc"],
    ["a non-numeric port", "API_PORT", "http"],
    ["a RUN flag that is not a boolean", "RUN_BOT", "maybe"],
    ["polling more often than every 30 s", "GMAIL_POLL_INTERVAL_SECONDS", "5"],
    ["a retry delay that is not a number", "RETRY_DELAYS_SECONDS", "60,soon"],
])("rejects %s and names the variable", (_name, variable, value) => {
    expect(() => loadConfig({ ...required, [variable]: value })).toThrow(variable);
});
