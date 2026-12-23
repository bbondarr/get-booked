import { once } from "node:events";
import { waitFor } from "../waitFor.js";
import { BinName, spawnBin } from "./spawnBin.js";

export interface RunningWorker {
    /** Everything it logged so far. */
    log(): string;
    /** Asks it to stop (SIGTERM) and returns its exit code. */
    stop(): Promise<number | null>;
    /** Ends it without warning (SIGKILL), like a crash. */
    kill(): Promise<void>;
}

/** Runs the worker and waits until it consumes. */
export async function startWorker(env: Record<string, string>): Promise<RunningWorker> {
    const child = spawnBin(BinName.Worker, [], env);
    const closed = once(child, "close") as Promise<[number | null]>;
    let output = "";
    child.stdout?.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));

    const worker: RunningWorker = {
        log: () => output,
        async stop() {
            child.kill("SIGTERM");

            return (await closed)[0];
        },
        async kill() {
            child.kill("SIGKILL");
            await closed;
        },
    };

    try {
        await waitFor(() => output.includes('"Started"'));
    } catch {
        await worker.kill();

        throw new Error(`The worker did not start:\n${output}`);
    }

    return worker;
}
