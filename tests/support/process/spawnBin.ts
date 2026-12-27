import { spawn, ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { requiredEnv } from "../requiredEnv.js";

const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;

export enum BinName {
    Ingest = "ingest",
    Main = "main",
    Notify = "notify",
    Research = "research",
    Seed = "seed",
}

/** The parts of the app, by the variable that switches each one on (D47). */
export enum AppPart {
    Gmail = "RUN_GMAIL",
    Bot = "RUN_BOT",
    Worker = "RUN_WORKER",
}

/**
 * Starts src/bin/<name>.ts as its own process, like `npm run <name>`.
 * It gets only requiredEnv and the given environment, and runs outside the project, so it can never read .env
 * (real API key, dev database).
 */
export function spawnBin(name: BinName, args: readonly string[], env: Record<string, string>): ChildProcess {
    const script = fileURLToPath(new URL(`../../../src/bin/${name}.ts`, import.meta.url));

    return spawn(process.execPath, ["--import", tsx, script, ...args], {
        cwd: tmpdir(),
        env: { PATH: process.env["PATH"], NODE_ENV: "test", ...requiredEnv, ...env },
        stdio: ["ignore", "pipe", "pipe"],
    });
}

/** Starts the app with only the given parts, on any free port unless `env` has one. */
export function spawnApp(parts: readonly AppPart[], env: Record<string, string>): ChildProcess {
    const flags = Object.fromEntries(Object.values(AppPart).map((part) => [part, String(parts.includes(part))]));

    return spawnBin(BinName.Main, [], { API_PORT: "0", ...flags, ...env });
}

export interface BinResult {
    readonly exitCode: number | null;
    /** Lines the command prints as its result. */
    readonly output: string[];
    /** Structured log entries. */
    readonly logs: Record<string, unknown>[];
}

/** Runs a one-shot command to its end. Logs and result share stdout; log lines are the JSON ones with a `level`. */
export async function runBin(name: BinName, args: readonly string[], env: Record<string, string>): Promise<BinResult> {
    const child = spawnBin(name, args, env);
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    const exitCode = await new Promise<number | null>((resolve, reject) => {
        child.once("error", reject);
        child.once("close", resolve);
    });

    if (stderr) {
        throw new Error(`${name} wrote to stderr:\n${stderr}`);
    }

    const output: string[] = [];
    const logs: Record<string, unknown>[] = [];

    for (const line of stdout.split("\n").filter((l) => l !== "")) {
        const entry = line.startsWith("{") ? (JSON.parse(line) as Record<string, unknown>) : {};

        if ("level" in entry) {
            logs.push(entry);
        } else {
            output.push(line);
        }
    }

    return { exitCode, output, logs };
}
