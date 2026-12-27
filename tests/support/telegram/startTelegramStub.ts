import { createServer, ServerResponse } from "node:http";
import { AddressInfo } from "node:net";

export enum ChatType {
    Private = "private",
    Group = "group",
}

export interface TelegramCall {
    readonly method: string;
    readonly payload: Record<string, unknown>;
}

export interface TelegramStub {
    /** Pass as TELEGRAM_API_URL to the code under test. */
    readonly url: string;
    readonly calls: readonly TelegramCall[];
    /** Messages the bot sent. The HTML of a rich message is in `text` too. */
    readonly sent: readonly Record<string, unknown>[];
    /** A message somebody writes to the bot. */
    receive(message: { readonly chatId: number; readonly text: string; readonly chatType?: ChatType }): void;
    /** Somebody taps a button under one of the bot's messages. */
    press(button: { readonly chatId: number; readonly data: string }): void;
    /** Every following call of this method fails with this error; null lets it work again. */
    fail(method: string, error: { readonly code: number; readonly description: string } | null): void;
    close(): Promise<void>;
}

/** Local HTTP server in place of api.telegram.org. Message ids count up from 101. */
export async function startTelegramStub(): Promise<TelegramStub> {
    const calls: TelegramCall[] = [];
    const sent: Record<string, unknown>[] = [];
    const failures = new Map<string, { code: number; description: string }>();
    let updates: ({ update_id: number } & Record<string, unknown>)[] = [];
    let nextUpdateId = 1;
    let poll: ServerResponse | undefined;

    const answer = (response: ServerResponse, result: unknown): void => {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ ok: true, result }));
    };

    const deliver = (update: Record<string, unknown>): void => {
        updates.push({ update_id: nextUpdateId++, ...update });

        if (poll) {
            answer(poll, updates);
            poll = undefined;
        }
    };

    const handle = (method: string, payload: Record<string, unknown>, response: ServerResponse): void => {
        const failure = failures.get(method);

        if (failure) {
            response.writeHead(failure.code, { "content-type": "application/json" });
            response.end(JSON.stringify({ ok: false, error_code: failure.code, description: failure.description }));

            return;
        }

        if (method === "getMe") {
            answer(response, { id: 1, is_bot: true, first_name: "Test", username: "get_booked_test_bot" });
        } else if (method === "getUpdates") {
            // An offset confirms every earlier update.
            const offset = Number(payload["offset"] ?? 0);
            updates = updates.filter((update) => update.update_id >= offset);

            if (updates.length > 0 || !payload["timeout"]) {
                answer(response, updates);
            } else {
                poll = response; // Long poll: stays open until something arrives.
            }
        } else if (method === "sendMessage" || method === "sendRichMessage") {
            const richMessage = payload["rich_message"] as { html: string } | undefined;
            sent.push(richMessage ? { ...payload, text: richMessage.html } : payload);
            answer(response, { message_id: 100 + sent.length, date: 0, chat: { id: payload["chat_id"] } });
        } else {
            answer(response, true);
        }
    };

    const server = createServer((request, response) => {
        const method = request.url?.split("/").at(-1) ?? "";
        let body = "";
        request.on("data", (chunk: Buffer) => (body += chunk.toString()));
        request.on("end", () => {
            const payload = JSON.parse(body || "{}") as Record<string, unknown>;
            calls.push({ method, payload });
            handle(method, payload, response);
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

    return {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        calls,
        sent,
        receive({ chatId, text, chatType = ChatType.Private }) {
            const command = /^\/\S+/.exec(text)?.[0];
            deliver({
                message: {
                    message_id: 1,
                    date: 0,
                    chat: { id: chatId, type: chatType },
                    from: { id: chatId, is_bot: false, first_name: "Someone" },
                    text,
                    ...(command ? { entities: [{ type: "bot_command", offset: 0, length: command.length }] } : {}),
                },
            });
        },
        press({ chatId, data }) {
            deliver({
                callback_query: {
                    id: "1",
                    chat_instance: "1",
                    from: { id: chatId, is_bot: false, first_name: "Someone" },
                    message: {
                        message_id: 1,
                        date: 0,
                        chat: { id: chatId, type: ChatType.Private },
                        text: "A question",
                    },
                    data,
                },
            });
        },
        fail(method, error) {
            if (error) {
                failures.set(method, error);
            } else {
                failures.delete(method);
            }
        },
        close: () =>
            new Promise((resolve) => {
                server.close(() => resolve());
                server.closeAllConnections();
            }),
    };
}
