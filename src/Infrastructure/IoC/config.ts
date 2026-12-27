import "dotenv/config";
import { z } from "zod";
import { KEY_BYTES } from "../Sources/Crypto/SecretBox.js";
import { LogLevel } from "../Sources/Logging/PinoLogger.js";

// The only place that reads the environment (ts-usecase-009, D15).
// A missing setting stops the app at startup, so that it never runs without doing its work.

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

/** Names the variable, because the error would otherwise show only the path in the config. */
const needed = (variable: string) => z.string(`${variable} is not set`).trim().min(1, `${variable} is not set`);

const TelegramSchema = z.object({
    token: needed("TELEGRAM_BOT_TOKEN"),
    apiUrl: z.url().default("https://api.telegram.org"),
    /** Optional, because the running bot tells it (/chatid). null: failure alerts are only logged. */
    adminChatId: optional.transform((value) => value ?? null),
});

const GoogleSchema = z.object({
    clientId: needed("GOOGLE_CLIENT_ID"),
    clientSecret: needed("GOOGLE_CLIENT_SECRET"),
    /** Must end in /oauth/google/callback and be registered at the Google client. */
    redirectUri: needed("GOOGLE_REDIRECT_URI"),
    tokenUrl: z.url().default("https://oauth2.googleapis.com/token"),
    gmailApiUrl: z.url().default("https://gmail.googleapis.com"),
    encryptionKey: needed("TOKEN_ENCRYPTION_KEY")
        .transform((value) => Buffer.from(value, "base64"))
        .refine(
            (key) => key.length === KEY_BYTES,
            `TOKEN_ENCRYPTION_KEY must be ${KEY_BYTES} bytes in base64: openssl rand -base64 ${KEY_BYTES}`
        ),
});

const ConfigSchema = z.object({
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

    ANTHROPIC_API_KEY: needed("ANTHROPIC_API_KEY"),
    /** Without it, followers and Instagram photos are best effort (D35). */
    APIFY_TOKEN: optional,
    /** Whoever sends it to the bot is signed up (D40). */
    BOT_PASSWORD: needed("BOT_PASSWORD"),

    telegram: TelegramSchema,
    google: GoogleSchema,
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
    const result = ConfigSchema.safeParse({
        ...env,
        telegram: {
            token: env["TELEGRAM_BOT_TOKEN"],
            apiUrl: env["TELEGRAM_API_URL"],
            adminChatId: env["ADMIN_TELEGRAM_CHAT_ID"],
        },
        google: {
            clientId: env["GOOGLE_CLIENT_ID"],
            clientSecret: env["GOOGLE_CLIENT_SECRET"],
            redirectUri: env["GOOGLE_REDIRECT_URI"],
            tokenUrl: env["GOOGLE_TOKEN_URL"],
            gmailApiUrl: env["GMAIL_API_URL"],
            encryptionKey: env["TOKEN_ENCRYPTION_KEY"],
        },
    });

    if (!result.success) {
        throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
    }

    return result.data;
}
