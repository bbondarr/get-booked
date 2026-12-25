import { expect, test } from "@jest/globals";
import { loadConfig } from "../../../../src/Infrastructure/IoC/config.js";
import { LogLevel } from "../../../../src/Infrastructure/Sources/Logging/PinoLogger.js";

const required = { DATABASE_URL: "postgresql://u:p@localhost:5432/db", RABBITMQ_URL: "amqp://localhost" };

test("applies defaults and treats empty integration settings as not set", () => {
    const config = loadConfig({ ...required, ANTHROPIC_API_KEY: "  " });
    expect(config).toMatchObject({ LOG_LEVEL: LogLevel.Info, API_PORT: 3000, GMAIL_POLL_INTERVAL_SECONDS: 180 });
    expect(config).toMatchObject({ RETRY_DELAYS_SECONDS: [60, 300, 1800] });
    expect(config.ANTHROPIC_API_KEY).toBeUndefined();
});

test("runs every part unless it is switched off", () => {
    expect(loadConfig({ ...required, RUN_BOT: "false" })).toMatchObject({
        RUN_API: true,
        RUN_BOT: false,
        RUN_POLLER: true,
        RUN_WORKER: true,
    });
});

const google = {
    GOOGLE_CLIENT_ID: "id",
    GOOGLE_CLIENT_SECRET: "secret",
    GOOGLE_REDIRECT_URI: "http://localhost:3000/oauth/google/callback",
    TOKEN_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
};

test("takes a complete Google client, and needs none", () => {
    expect(loadConfig({ ...required, ...google })).toMatchObject(google);
    // As in .env.example: the redirect address is filled in before the client exists.
    expect(() => loadConfig({ ...required, GOOGLE_REDIRECT_URI: google.GOOGLE_REDIRECT_URI })).not.toThrow();
});

test.each([
    ["a Google client without an encryption key", { ...required, ...google, TOKEN_ENCRYPTION_KEY: "" }, "TOKEN_ENC"],
    [
        "a Google client without its secret",
        { ...required, ...google, GOOGLE_CLIENT_SECRET: "" },
        "GOOGLE_CLIENT_SECRET",
    ],
    ["an encryption key of the wrong length", { ...required, TOKEN_ENCRYPTION_KEY: "abc" }, "TOKEN_ENCRYPTION_KEY"],
    ["a missing DATABASE_URL", { RABBITMQ_URL: required.RABBITMQ_URL }, "DATABASE_URL"],
    ["a non-numeric port", { ...required, API_PORT: "http" }, "API_PORT"],
    ["a RUN flag that is not a boolean", { ...required, RUN_API: "maybe" }, "RUN_API"],
    ["polling more often than every 30 s", { ...required, GMAIL_POLL_INTERVAL_SECONDS: "5" }, "GMAIL_POLL_INTERVAL"],
    ["a retry delay that is not a number", { ...required, RETRY_DELAYS_SECONDS: "60,soon" }, "RETRY_DELAYS_SECONDS"],
])("rejects %s and names the variable", (_name, env, variable) => {
    expect(() => loadConfig(env)).toThrow(variable);
});
