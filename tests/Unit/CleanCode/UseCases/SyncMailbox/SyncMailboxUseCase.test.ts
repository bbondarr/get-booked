import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { AdminAlert } from "../../../../../src/CleanCode/Shared/Contract/adminAlerts.contracts.js";
import { MailboxPosition } from "../../../../../src/CleanCode/Shared/Domain/mailboxPosition.js";
import { IncomingCastingEmail } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { InboxInterface } from "../../../../../src/CleanCode/UseCases/SyncMailbox/syncMailbox.contracts.js";
import { GmailAccessLostException } from "../../../../../src/CleanCode/UseCases/SyncMailbox/syncMailbox.exceptions.js";
import {
    FAILURES_BEFORE_ALERT,
    MAX_PDF_BYTES,
    SyncMailboxUseCase,
} from "../../../../../src/CleanCode/UseCases/SyncMailbox/SyncMailboxUseCase.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";

interface Message {
    from: string;
    spam?: boolean;
    pdfSizes: number[];
}

const AGENCY = "Tina <tina@fashionmodel.it>";
const LAST_SYNC = new Date("2026-12-20T10:00:00Z");

/** One message per history number, starting at 1; the model starts at 0. */
let messages: Message[];
let positions: Map<string, MailboxPosition>;
let connected: Set<string>;
let chatId: number | null;
let historyForgotten: boolean;
let published: IncomingCastingEmail[];
let alerts: AdminAlert[];
let reconnectRequests: [number, string][];
let searchedSince: Date | undefined;
let openInbox: jest.Mock<(token: string) => Promise<InboxInterface>>;
let publish: jest.Mock<(email: IncomingCastingEmail) => Promise<void>>;
let sendReconnectRequest: jest.Mock<(chatId: number, url: string) => Promise<void>>;
let readEmails: string[];
let useCase: SyncMailboxUseCase;

const inbox: InboxInterface = {
    currentHistoryId: () => Promise.resolve(String(messages.length)),
    changesSince: (historyId) =>
        Promise.resolve(
            historyForgotten
                ? null
                : {
                      changes: messages
                          .map((_, index) => ({ historyId: String(index + 1), messageIds: [`e${index + 1}`] }))
                          .slice(Number(historyId)),
                      historyId: String(messages.length),
                  }
        ),
    findWithPdf: (_domains, since) => {
        searchedSince = since;

        return Promise.resolve(messages.map((_, index) => `e${index + 1}`));
    },
    readSummary: (id) => {
        const message = messages[Number(id.slice(1)) - 1];

        return Promise.resolve(message ? { fromAddress: message.from, isSpamOrTrash: message.spam ?? false } : null);
    },
    readEmail: (id) => {
        readEmails.push(id);

        return Promise.resolve({
            subject: "Casting",
            body: "Ciao",
            receivedAt: LAST_SYNC,
            pdfs: (messages[Number(id.slice(1)) - 1]?.pdfSizes ?? []).map((sizeBytes, index) => ({
                filename: `${index}.pdf`,
                sizeBytes,
                download: () => Promise.resolve(new Uint8Array([index])),
            })),
        });
    },
};

beforeEach(() => {
    messages = [];
    positions = new Map([["m1", { historyId: "0", syncedAt: LAST_SYNC }]]);
    connected = new Set(["m1"]);
    chatId = 42;
    historyForgotten = false;
    published = [];
    alerts = [];
    reconnectRequests = [];
    searchedSince = undefined;
    readEmails = [];
    openInbox = jest.fn(() => Promise.resolve(inbox));
    publish = jest.fn((email) => {
        published.push(email);

        return Promise.resolve();
    });
    sendReconnectRequest = jest.fn((chat, url) => {
        reconnectRequests.push([chat, url]);

        return Promise.resolve();
    });
    useCase = new SyncMailboxUseCase(
        { openInbox: (token) => openInbox(token) },
        {
            listAgencyDomains: () => Promise.resolve(["fashionmodel.it"]),
            listConnected: () => Promise.resolve([...connected]),
            findMailbox: (modelId) => {
                const position = positions.get(modelId);

                return Promise.resolve(
                    position
                        ? { refreshToken: `token-${modelId}`, position, gmailAddress: `${modelId}@gmail.com`, chatId }
                        : null
                );
            },
            savePosition: (modelId, position) => {
                positions.set(modelId, position);

                return Promise.resolve();
            },
            disconnect: (modelId) => {
                connected.delete(modelId);

                return Promise.resolve();
            },
        },
        { emailReceived: (email) => publish(email) },
        { connectLink: ({ modelId, gmailAddress }) => `link:${modelId}:${gmailAddress}` },
        { sendReconnectRequest: (chat, url) => sendReconnectRequest(chat, url) },
        {
            send: (alert) => {
                alerts.push(alert);

                return Promise.resolve();
            },
        },
        new SilentLogger()
    );
});

const sync = (signal = new AbortController().signal) => useCase.execute(signal);
const publishedIds = () => published.map(({ messageId }) => messageId);
const casting = (): Message => ({ from: AGENCY, pdfSizes: [10] });

describe("new emails", () => {
    test("announces a casting email once", async () => {
        messages = [casting()];
        await sync();
        await sync();
        expect(published).toEqual([
            {
                modelId: "m1",
                messageId: "e1",
                fromAddress: AGENCY,
                subject: "Casting",
                body: "Ciao",
                receivedAt: LAST_SYNC,
                pdf: { filename: "0.pdf", bytes: new Uint8Array([0]) },
            },
        ]);
        expect(positions.get("m1")?.historyId).toBe("1");
        expect(positions.get("m1")?.syncedAt.getTime()).toBeGreaterThan(LAST_SYNC.getTime());
    });

    test("never reads the contents of other people's emails or spam", async () => {
        messages = [
            { from: "friend@example.com", pdfSizes: [10] },
            { from: "Fake fashionmodel.it <x@evil.example>", pdfSizes: [10] },
            { from: AGENCY, spam: true, pdfSizes: [10] },
        ];
        await sync();
        expect(readEmails).toEqual([]);
        expect(published).toEqual([]);
        expect(positions.get("m1")?.historyId).toBe("3");
    });

    test("skips an agency email without a PDF", async () => {
        messages = [{ from: AGENCY, pdfSizes: [] }];
        await sync();
        expect(published).toEqual([]);
        expect(alerts).toEqual([]);
    });

    test("announces every PDF of an email under its own id", async () => {
        messages = [{ from: AGENCY, pdfSizes: [10, 10] }];
        await sync();
        expect(published.map(({ messageId, pdf }) => [messageId, pdf.filename])).toEqual([
            ["e1", "0.pdf"],
            ["e1#2", "1.pdf"],
        ]);
    });

    test("reports a PDF that is too large for the queue and goes on", async () => {
        messages = [{ from: AGENCY, pdfSizes: [MAX_PDF_BYTES + 1] }, casting()];
        await sync();
        expect(publishedIds()).toEqual(["e2"]);
        expect(alerts).toMatchObject([{ step: "PDF skipped", reference: "Email e1" }]);
    });

    test("continues after the last announced email when one fails", async () => {
        messages = [casting(), casting(), casting()];
        publish.mockImplementationOnce((email) => {
            published.push(email);

            return Promise.resolve();
        });
        publish.mockRejectedValueOnce(new Error("RabbitMQ is down"));
        await sync();
        expect(positions.get("m1")).toEqual({ historyId: "1", syncedAt: LAST_SYNC });

        await sync();
        expect(publishedIds()).toEqual(["e1", "e2", "e3"]);
    });

    test("stops after the email in progress when asked to", async () => {
        messages = [casting(), casting()];
        const stopping = new AbortController();
        publish.mockImplementationOnce((email) => {
            published.push(email);
            stopping.abort();

            return Promise.resolve();
        });
        await sync(stopping.signal);
        expect(publishedIds()).toEqual(["e1"]);
        expect(positions.get("m1")?.historyId).toBe("1");
    });
});

describe("after a long break", () => {
    beforeEach(() => {
        messages = [casting(), casting()];
        historyForgotten = true;
    });

    test("searches the emails since the last check", async () => {
        await sync();
        expect(publishedIds()).toEqual(["e1", "e2"]);
        expect(searchedSince).toEqual(new Date("2026-12-20T09:00:00Z"));
        expect(positions.get("m1")?.historyId).toBe("2");
    });

    test("searches again when it could not finish", async () => {
        publish.mockRejectedValueOnce(new Error("RabbitMQ is down"));
        await sync();
        expect(positions.get("m1")).toEqual({ historyId: "0", syncedAt: LAST_SYNC });
    });
});

describe("lost access", () => {
    beforeEach(() => {
        openInbox.mockRejectedValue(new GmailAccessLostException());
    });

    test("tells the model and the admin once, and keeps the position", async () => {
        await sync();
        await sync();
        expect(reconnectRequests).toEqual([[42, "link:m1:m1@gmail.com"]]);
        expect(alerts).toMatchObject([{ step: "Gmail disconnected", reference: "Model m1" }]);
        expect(connected.size).toBe(0);
        expect(positions.get("m1")?.historyId).toBe("0");
    });

    test("tries again when the model could not be told", async () => {
        sendReconnectRequest.mockRejectedValueOnce(new Error("Telegram is down"));
        await sync();
        expect(connected.size).toBe(1);
        await sync();
        expect(reconnectRequests).toHaveLength(1);
        expect(connected.size).toBe(0);
    });

    test("tells only the admin when the model has no chat", async () => {
        chatId = null;
        await sync();
        expect(reconnectRequests).toEqual([]);
        expect(alerts).toHaveLength(1);
        expect(connected.size).toBe(0);
    });
});

describe("other failures", () => {
    test("alerts the admin once when they last, and again after a recovery", async () => {
        const fail = async (times: number) => {
            openInbox.mockRejectedValue(new Error("Google answered 503"));

            for (let i = 0; i < times; i++) {
                await sync();
            }
        };
        await fail(FAILURES_BEFORE_ALERT - 1);
        expect(alerts).toEqual([]);
        await fail(3);
        expect(alerts).toMatchObject([{ step: "Mailbox not checked", reference: "Model m1" }]);

        openInbox.mockResolvedValue(inbox);
        await sync();
        await fail(FAILURES_BEFORE_ALERT);
        expect(alerts).toHaveLength(2);
        expect(connected.size).toBe(1);
    });

    test("one mailbox does not stop the others", async () => {
        positions.set("m2", { historyId: "0", syncedAt: LAST_SYNC });
        connected.add("m2");
        messages = [casting()];
        openInbox.mockRejectedValueOnce(new Error("Google answered 503"));
        await sync();
        expect(published.map(({ modelId }) => modelId)).toEqual(["m2"]);
    });
});
