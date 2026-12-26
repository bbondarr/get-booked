import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, jest, test } from "@jest/globals";
import { ConsentOutcome } from "../../../../../src/CleanCode/UseCases/ConnectMailbox/connectMailbox.contracts.js";
import { GmailAccessLostException } from "../../../../../src/CleanCode/UseCases/SyncMailbox/syncMailbox.exceptions.js";
import { SecretBox } from "../../../../../src/Infrastructure/Sources/Crypto/SecretBox.js";
import { GoogleOAuth, LINK_VALID_HOURS } from "../../../../../src/Infrastructure/Sources/Gmail/GoogleOAuth.js";
import { GoogleStub, startGoogleStub } from "../../../../support/google/startGoogleStub.js";

let google: GoogleStub;

beforeEach(async () => {
    google = await startGoogleStub();
});
afterEach(() => google.close());

function oauth(clientSecret = "test-secret"): GoogleOAuth {
    return new GoogleOAuth(
        {
            clientId: "test-client",
            clientSecret,
            redirectUri: "http://localhost:3000/oauth/google/callback",
            tokenUrl: google.env["GOOGLE_TOKEN_URL"] ?? "",
            gmailApiUrl: google.env["GMAIL_API_URL"] ?? "",
        },
        new SecretBox(Buffer.alloc(32, 7))
    );
}

const link = () => new URL(oauth().connectLink({ modelId: "m1", gmailAddress: "anna@gmail.com" }));
const openInbox = () => oauth().openInbox("test-refresh-token");

describe("connect link", () => {
    test("asks Google for lasting, read-only access to the model's mailbox", () => {
        const { origin, pathname, searchParams } = link();
        expect(origin + pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
        expect(Object.fromEntries(searchParams)).toEqual({
            client_id: "test-client",
            redirect_uri: "http://localhost:3000/oauth/google/callback",
            response_type: "code",
            scope: "https://www.googleapis.com/auth/gmail.readonly",
            access_type: "offline",
            prompt: "consent",
            login_hint: "anna@gmail.com",
            state: expect.any(String),
        });
    });

    test("tells the model until it expires, and cannot be made up", () => {
        const state = link().searchParams.get("state") ?? "";
        expect(oauth().readLink(state)).toBe("m1");
        expect(oauth().readLink("m1")).toBeNull();

        jest.useFakeTimers({ now: Date.now() + LINK_VALID_HOURS * 60 * 60_000 + 1000 });

        try {
            expect(oauth().readLink(state)).toBeNull();
        } finally {
            jest.useRealTimers();
        }
    });
});

describe("redeem", () => {
    test("returns the access, the account and where its mailbox is now", async () => {
        await expect(oauth().redeem("good-code")).resolves.toEqual({
            outcome: ConsentOutcome.Granted,
            gmailAddress: "anna@gmail.com",
            refreshToken: "test-refresh-token",
            historyId: "1000",
        });
    });

    test("recognises a used code and a permission that was not ticked", async () => {
        await expect(oauth().redeem("used-code")).resolves.toEqual({ outcome: ConsentOutcome.Expired });
        google.scope = "openid";
        await expect(oauth().redeem("good-code")).resolves.toEqual({ outcome: ConsentOutcome.PermissionMissing });
    });
});

describe("inbox", () => {
    test("cannot be opened after access was withdrawn", async () => {
        google.revoked = true;
        await expect(openInbox()).rejects.toThrow(GmailAccessLostException);
    });

    test("lists new messages over several pages, oldest first", async () => {
        const inbox = await openInbox();
        const start = await inbox.currentHistoryId();
        await expect(inbox.changesSince(start)).resolves.toEqual({ changes: [], historyId: start });

        const ids = [1, 2, 3].map(() => google.deliver({ from: "a@example.com" }));
        await expect(inbox.changesSince(start)).resolves.toEqual({
            changes: ids.map((id, index) => ({ historyId: String(1010 + index * 10), messageIds: [id] })),
            historyId: "1030",
        });
    });

    test("says when a position is too old", async () => {
        google.forgetHistory();
        await expect((await openInbox()).changesSince("1000")).resolves.toBeNull();
    });

    test("searches agency emails with a PDF over several pages, oldest first", async () => {
        const ids = [1, 2, 3].map(() => google.deliver({ from: "a@example.com" }));
        const since = new Date("2026-12-24T10:00:00Z");
        await expect((await openInbox()).findWithPdf(["a.example", "b.example"], since)).resolves.toEqual(ids);
        expect(google.requests[0]?.searchParams.get("q")).toBe(
            `from:(@a.example OR @b.example) has:attachment filename:pdf after:${since.getTime() / 1000}`
        );
    });

    test("reads the sender without the contents, then the whole email", async () => {
        const bytes = new Uint8Array([0, 250, 255, 62, 63]);
        const receivedAt = new Date("2026-12-24T10:00:00Z");
        const from = "Tina <tina@fashionmodel.it>";
        const id = google.deliver({
            from,
            subject: "Caffè",
            text: "Ciao",
            pdfs: [{ filename: "a.pdf", bytes }],
            receivedAt,
        });
        const spam = google.deliver({ from, labels: ["SPAM"] });
        const inbox = await openInbox();

        await expect(inbox.readSummary(id)).resolves.toEqual({ fromAddress: from, isSpamOrTrash: false });
        expect(google.requests[0]?.searchParams.get("format")).toBe("metadata");
        await expect(inbox.readSummary(spam)).resolves.toMatchObject({ isSpamOrTrash: true });

        const email = await inbox.readEmail(id);
        expect(email).toMatchObject({ subject: "Caffè", body: "Ciao", receivedAt });
        expect(email?.pdfs).toMatchObject([{ filename: "a.pdf", sizeBytes: 5 }]);
        await expect(email?.pdfs[0]?.download()).resolves.toEqual(bytes);
    });

    test("reads an empty PDF as no bytes", async () => {
        const id = google.deliver({ from: "a@example.com", pdfs: [{ filename: "a.pdf", bytes: new Uint8Array() }] });
        const email = await (await openInbox()).readEmail(id);
        await expect(email?.pdfs[0]?.download()).resolves.toEqual(new Uint8Array());
    });

    test("finds nothing for a deleted message", async () => {
        const inbox = await openInbox();
        await expect(inbox.readSummary("gone")).resolves.toBeNull();
        await expect(inbox.readEmail("gone")).resolves.toBeNull();
    });

    test("other failures are errors that show no token", async () => {
        const inbox = await openInbox();
        google.failure = 503;
        const error: unknown = await inbox.currentHistoryId().catch((e: unknown) => e);
        expect(error).toMatchObject({ message: "Google answered 503: Backend Error" });
        expect(inspect(error, { depth: 9 })).not.toContain("test-access-token");
    });

    test("no answer while signing in is an error that shows no secret", async () => {
        const client = oauth();
        await google.close();
        const unreachable: unknown = await client.openInbox("private-refresh-token").catch((e: unknown) => e);
        expect(unreachable).toMatchObject({ message: expect.stringContaining("No answer from Google") });
        expect(inspect(unreachable, { depth: 9 })).not.toMatch(/test-secret|private-refresh-token/);
    });
});
