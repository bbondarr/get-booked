import { createServer } from "node:http";
import { AddressInfo } from "node:net";

const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
/** Small, so that tests also cover reading several pages. */
const PAGE_SIZE = 2;

export interface StubEmail {
    readonly from: string;
    readonly subject?: string;
    readonly text?: string;
    readonly pdfs?: readonly { readonly filename: string; readonly bytes: Uint8Array }[];
    readonly labels?: readonly string[];
    readonly receivedAt?: Date;
}

export interface GoogleStub {
    /** For GOOGLE_TOKEN_URL and GMAIL_API_URL, with test values for the other Google variables. */
    readonly env: Record<string, string>;
    /** Path and query of every request, without the token requests. */
    readonly requests: readonly URL[];
    /** An email arrives. Returns its id. */
    deliver(email: StubEmail): string;
    delete(messageId: string): void;
    /** What the account owner allows at the next consent. */
    scope: string;
    /** The account that signs in. */
    address: string;
    /** The refresh token stops working, or works again. */
    revoked: boolean;
    /** Gmail no longer knows the changes so far. */
    forgetHistory(): void;
    /** Every Gmail request fails with this status; null ends it. */
    failure: number | null;
    close(): Promise<void>;
}

/** Local HTTP server in place of Google's token endpoint and the Gmail API, with one mailbox. The only valid code is "good-code". */
export async function startGoogleStub(): Promise<GoogleStub> {
    const messages = new Map<string, StubEmail>();
    const history: { id: number; messageId: string }[] = [];
    const requests: URL[] = [];
    let historyId = 1000;
    let oldestKnown = 0;

    const page = <T>(items: readonly T[], url: URL): { items: T[]; nextPageToken?: string } => {
        const start = Number(url.searchParams.get("pageToken") ?? 0);
        const next = start + PAGE_SIZE;

        return {
            items: items.slice(start, next),
            ...(next < items.length ? { nextPageToken: String(next) } : {}),
        };
    };

    const token = (body: URLSearchParams): [number, unknown] => {
        const valid =
            body.get("client_secret") === "test-secret" &&
            (body.get("grant_type") === "refresh_token"
                ? body.get("refresh_token") === "test-refresh-token" && !stub.revoked
                : body.get("code") === "good-code");

        return valid
            ? [200, { access_token: "test-access-token", refresh_token: "test-refresh-token", scope: stub.scope }]
            : [400, { error: "invalid_grant", error_description: "Token has been expired or revoked." }];
    };

    const gmail = (url: URL): [number, unknown] => {
        const [resource = "", id = "", part = "", attachment = ""] = url.pathname
            .replace("/gmail/v1/users/me/", "")
            .split("/");
        const missing: [number, unknown] = [404, { error: { code: 404, message: "Not found", status: "NOT_FOUND" } }];

        if (resource === "profile") {
            return [200, { emailAddress: stub.address, historyId: String(historyId) }];
        }

        if (resource === "history") {
            const start = Number(url.searchParams.get("startHistoryId"));

            if (start < oldestKnown) {
                return missing;
            }

            const { items, ...rest } = page(
                history.filter((record) => record.id > start),
                url
            );
            const records = items.map((record) => ({
                id: String(record.id),
                messagesAdded: [{ message: { id: record.messageId } }],
            }));

            // Like Gmail: no `history` at all when nothing happened.
            return [200, { historyId: String(historyId), ...rest, ...(records.length ? { history: records } : {}) }];
        }

        if (resource === "messages" && !id) {
            const { items, ...rest } = page([...messages.keys()].reverse(), url);

            return [200, { ...rest, messages: items.map((messageId) => ({ id: messageId })) }];
        }

        const email = messages.get(id);

        if (!email) {
            return missing;
        }

        if (part === "attachments") {
            const bytes = email.pdfs?.[Number(attachment)]?.bytes ?? new Uint8Array();

            return [200, { size: bytes.length, data: Buffer.from(bytes).toString("base64url") }];
        }

        const from = { name: "From", value: email.from };

        if (url.searchParams.get("format") === "metadata") {
            return [200, { id, labelIds: email.labels ?? ["INBOX"], payload: { headers: [from] } }];
        }

        const text = Buffer.from(email.text ?? "See attachment");

        return [
            200,
            {
                id,
                internalDate: String((email.receivedAt ?? new Date()).getTime()),
                payload: {
                    mimeType: "multipart/mixed",
                    filename: "",
                    headers: [from, { name: "Subject", value: email.subject ?? "Casting" }],
                    body: { size: 0 },
                    parts: [
                        {
                            mimeType: "text/plain",
                            filename: "",
                            body: { size: text.length, data: text.toString("base64url") },
                        },
                        ...(email.pdfs ?? []).map(({ filename, bytes }, index) => ({
                            mimeType: "application/pdf",
                            filename,
                            body: { size: bytes.length, attachmentId: String(index) },
                        })),
                    ],
                },
            },
        ];
    };

    const server = createServer((request, response) => {
        const url = new URL(request.url ?? "", "http://stub.invalid");
        let body = "";
        request.on("data", (chunk: Buffer) => (body += chunk.toString()));
        request.on("end", () => {
            let answer: [number, unknown];

            if (url.pathname === "/token") {
                answer = token(new URLSearchParams(body));
            } else {
                requests.push(url);

                if (request.headers.authorization !== "Bearer test-access-token") {
                    answer = [401, { error: { message: "Invalid Credentials", status: "UNAUTHENTICATED" } }];
                } else if (stub.failure !== null) {
                    answer = [stub.failure, { error: { message: "Backend Error", status: "UNAVAILABLE" } }];
                } else {
                    answer = gmail(url);
                }
            }

            response.writeHead(answer[0], { "content-type": "application/json" });
            response.end(JSON.stringify(answer[1]));
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const stub: GoogleStub = {
        env: {
            GOOGLE_CLIENT_ID: "test-client",
            GOOGLE_CLIENT_SECRET: "test-secret",
            GOOGLE_REDIRECT_URI: "http://localhost:3000/oauth/google/callback",
            TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
            GOOGLE_TOKEN_URL: `${url}/token`,
            GMAIL_API_URL: url,
        },
        requests,
        scope: `openid ${GMAIL_SCOPE}`,
        address: "anna@gmail.com",
        revoked: false,
        failure: null,
        deliver(email) {
            const id = `message-${messages.size + 1}`;
            historyId += 10;
            messages.set(id, email);
            history.push({ id: historyId, messageId: id });

            return id;
        },
        delete: (messageId) => void messages.delete(messageId),
        forgetHistory() {
            historyId += 10;
            oldestKnown = historyId;
        },
        close: () =>
            new Promise((resolve) => {
                server.close(() => resolve());
                server.closeAllConnections();
            }),
    };

    return stub;
}
