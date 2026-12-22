import { expect, test } from "@jest/globals";
import { loadConfig } from "../../../../src/Infrastructure/IoC/config.js";

const required = { DATABASE_URL: "postgresql://u:p@localhost:5432/db", RABBITMQ_URL: "amqp://localhost" };

test("applies defaults and treats empty integration settings as not set", () => {
    const config = loadConfig({ ...required, ANTHROPIC_API_KEY: "  " });
    expect(config).toMatchObject({ LOG_LEVEL: "info", API_PORT: 3000, GMAIL_POLL_INTERVAL_SECONDS: 180 });
    expect(config.ANTHROPIC_API_KEY).toBeUndefined();
});

test.each([
    ["a missing DATABASE_URL", { RABBITMQ_URL: required.RABBITMQ_URL }, "DATABASE_URL"],
    ["a non-numeric port", { ...required, API_PORT: "http" }, "API_PORT"],
    ["polling more often than every 30 s", { ...required, GMAIL_POLL_INTERVAL_SECONDS: "5" }, "GMAIL_POLL_INTERVAL"],
])("rejects %s and names the variable", (_name, env, variable) => {
    expect(() => loadConfig(env)).toThrow(variable);
});
