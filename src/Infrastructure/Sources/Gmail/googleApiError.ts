import { z } from "zod";

/** OAuth answers `{ error: "invalid_grant" }`, the Gmail API `{ error: { message, status } }`. */
const FailureSchema = z.object({
    status: z.number(),
    response: z.object({ data: z.object({ error: z.string() }).optional().catch(undefined) }),
});

/** Safe to log: holds no tokens and no email contents. The client's own errors hold the whole request, with refresh token. */
export class GoogleApiError extends Error {
    constructor(
        message: string,
        /** Missing when no answer came. */
        readonly status?: number,
        /** Only from OAuth. */
        readonly code?: string,
        options?: ErrorOptions
    ) {
        super(message, options);
        this.name = "GoogleApiError";
    }
}

/** Every request to Google goes through here, so that none of the client's own errors get out. */
export async function askGoogle<T>(request: Promise<T>): Promise<T> {
    try {
        return await request;
    } catch (error) {
        const { message, cause } = error instanceof Error ? error : new Error(String(error));
        const { data: failure } = FailureSchema.safeParse(error);

        throw failure
            ? new GoogleApiError(
                  `Google answered ${failure.status}: ${message}`,
                  failure.status,
                  failure.response.data?.error
              )
            : new GoogleApiError(`No answer from Google: ${message}`, undefined, undefined, { cause });
    }
}
