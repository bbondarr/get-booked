import { z } from "zod";

// One request to Google. Plain fetch instead of the `googleapis` package: six addresses do not need it (D48).

const TIMEOUT_MS = 30_000;

/** OAuth answers `{ error: "invalid_grant" }`, the Gmail API `{ error: { message, status } }`. */
const ErrorSchema = z.object({
    error: z.union([
        z.string().transform((code) => ({ code, message: code })),
        z
            .object({ message: z.string(), status: z.string().optional() })
            .transform(({ message, status }) => ({ code: status ?? "", message })),
    ]),
});

/** Safe to log: holds no tokens and no email contents. */
export class GoogleApiError extends Error {
    constructor(
        readonly status: number,
        readonly code: string,
        message: string
    ) {
        super(`Google answered ${status}: ${message}`);
        this.name = "GoogleApiError";
    }
}

export async function googleRequest<T>(url: string | URL, init: RequestInit, schema: z.ZodType<T>): Promise<T> {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });

    if (!response.ok) {
        const { data } = ErrorSchema.safeParse(await response.json().catch(() => null));

        throw new GoogleApiError(response.status, data?.error.code ?? "", data?.error.message ?? "no explanation");
    }

    return schema.parse(await response.json());
}
