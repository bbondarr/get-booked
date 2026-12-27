import "dotenv/config";
import { z } from "zod";
import { KEY_BYTES } from "../Sources/Crypto/SecretBox.js";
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

/** Set together or not at all: a half-configured Google client would fail only when a model connects. */
const GOOGLE_VARIABLES = [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REDIRECT_URI",
    "TOKEN_ENCRYPTION_KEY",
] as const;

const BaseSchema = z.object({
    NODE_ENV: z.enum(NodeEnv).default(NodeEnv.Development),
    LOG_LEVEL: z.enum(LogLevel).default(LogLevel.Info),
    /** 0 takes any free port. */
    API_PORT: z.coerce.number().int().nonnegative().default(3000),

    /** What this process runs, next to its health checks (D47). RUN_GMAIL: connecting mailboxes and polling them. */
    RUN_GMAIL: z.stringbool().default(true),
    RUN_BOT: z.stringbool().default(true),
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
    /** Must end in /oauth/google/callback and be registered at the Google client. */
    GOOGLE_REDIRECT_URI: optional,
    GOOGLE_TOKEN_URL: z.url().default("https://oauth2.googleapis.com/token"),
    GMAIL_API_URL: z.url().default("https://gmail.googleapis.com"),
    TELEGRAM_BOT_TOKEN: optional,
    BOT_PASSWORD: optional,
    TELEGRAM_API_URL: z.url().default("https://api.telegram.org"),
    ADMIN_TELEGRAM_CHAT_ID: optional,
    TOKEN_ENCRYPTION_KEY: optional.refine(
        (value) => value === undefined || Buffer.from(value, "base64").length === KEY_BYTES,
        `Must be ${KEY_BYTES} bytes in base64: openssl rand -base64 ${KEY_BYTES}`
    ),
});

const ConfigSchema = BaseSchema.superRefine((config, context) => {
    if (!config.GOOGLE_CLIENT_ID && !config.GOOGLE_CLIENT_SECRET) {
        return;
    }

    for (const variable of GOOGLE_VARIABLES.filter((name) => !config[name])) {
        context.addIssue({ code: "custom", path: [variable], message: "Needed to connect Gmail" });
    }
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
    const result = ConfigSchema.safeParse(env);

    if (!result.success) {
        throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
    }

    return result.data;
}
