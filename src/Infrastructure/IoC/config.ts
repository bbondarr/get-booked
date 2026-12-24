import "dotenv/config";
import { z } from "zod";
import { LogLevel } from "../Sources/Logging/PinoLogger.js";

// The only place that reads the environment (ts-usecase-009, D15).
// Integration settings are optional until each integration is connected.

export enum NodeEnv {
    Development = "development",
    Production = "production",
    Test = "test",
}

const optional = z
    .string()
    .trim()
    .transform((value) => (value === "" ? undefined : value))
    .optional();

const ConfigSchema = z.object({
    NODE_ENV: z.enum(NodeEnv).default(NodeEnv.Development),
    LOG_LEVEL: z.enum(LogLevel).default(LogLevel.Info),
    API_PORT: z.coerce.number().int().positive().default(3000),

    /** What this process runs (D47). */
    RUN_API: z.stringbool().default(true),
    RUN_BOT: z.stringbool().default(true),
    RUN_POLLER: z.stringbool().default(true),
    RUN_WORKER: z.stringbool().default(true),

    DATABASE_URL: z.url(),
    RABBITMQ_URL: z.url(),

    /** Waiting time before each retry of a failed message (D24). As many retries as there are values. */
    RETRY_DELAYS_SECONDS: z
        .string()
        .default("60,300,1800")
        .transform((value) => value.split(","))
        .pipe(z.array(z.string().transform(Number).pipe(z.number().int().positive()))),

    GMAIL_POLL_INTERVAL_SECONDS: z.coerce.number().int().min(30).default(180),

    ANTHROPIC_API_KEY: optional,
    APIFY_TOKEN: optional,
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    GOOGLE_REDIRECT_URI: optional,
    TELEGRAM_BOT_TOKEN: optional,
    BOT_PASSWORD: optional,
    TELEGRAM_API_URL: z.url().default("https://api.telegram.org"),
    ADMIN_TELEGRAM_CHAT_ID: optional,
    TOKEN_ENCRYPTION_KEY: optional,
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
    const result = ConfigSchema.safeParse(env);

    if (!result.success) {
        throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
    }

    return result.data;
}
