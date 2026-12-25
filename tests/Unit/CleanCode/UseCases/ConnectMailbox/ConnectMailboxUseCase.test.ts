import { beforeEach, expect, test } from "@jest/globals";
import { MailboxPosition } from "../../../../../src/CleanCode/Shared/Domain/mailboxPosition.js";
import {
    Consent,
    ConsentOutcome,
} from "../../../../../src/CleanCode/UseCases/ConnectMailbox/connectMailbox.contracts.js";
import {
    ConnectMailboxResult,
    ConnectMailboxUseCase,
} from "../../../../../src/CleanCode/UseCases/ConnectMailbox/ConnectMailboxUseCase.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";

let consent: Consent;
let position: MailboxPosition | null;
let connected: unknown[];

const granted = (gmailAddress: string): Consent => ({
    outcome: ConsentOutcome.Granted,
    gmailAddress,
    refreshToken: "token",
    historyId: "500",
});

beforeEach(() => {
    consent = granted("anna.b@gmail.com");
    position = null;
    connected = [];
});

const connect = (state = "link-m1", code: string | null = "code") =>
    new ConnectMailboxUseCase(
        {
            readLink: (text) => (text.startsWith("link-") ? text.slice("link-".length) : null),
            redeem: () => Promise.resolve(consent),
        },
        {
            findOwner: (id) => Promise.resolve(id === "m1" ? { gmailAddress: "annab@gmail.com", position } : null),
            connect: (modelId, access) => {
                connected.push({ modelId, ...access });

                return Promise.resolve();
            },
        },
        new SilentLogger()
    ).execute({ state, code });

test("connects the mailbox from now on; dots in the address do not matter", async () => {
    await expect(connect()).resolves.toBe(ConnectMailboxResult.Connected);
    expect(connected).toEqual([
        { modelId: "m1", refreshToken: "token", position: { historyId: "500", syncedAt: expect.any(Date) } },
    ]);
});

test("continues where reading stopped when it is connected again", async () => {
    position = { historyId: "300", syncedAt: new Date("2026-12-01T00:00:00Z") };
    await expect(connect()).resolves.toBe(ConnectMailboxResult.Connected);
    expect(connected).toEqual([{ modelId: "m1", refreshToken: "token", position }]);
});

test("refuses another account", async () => {
    consent = granted("someone@gmail.com");
    await expect(connect()).resolves.toBe(ConnectMailboxResult.WrongAccount);
    expect(connected).toEqual([]);
});

test.each([
    [ConnectMailboxResult.LinkExpired, "forged", "code"],
    [ConnectMailboxResult.LinkExpired, "link-deleted-model", "code"],
    [ConnectMailboxResult.Declined, "link-m1", null],
])("answers %s for state %j and code %j", async (result, state, code) => {
    await expect(connect(state, code)).resolves.toBe(result);
    expect(connected).toEqual([]);
});

test.each([
    [ConnectMailboxResult.LinkExpired, ConsentOutcome.Expired as const],
    [ConnectMailboxResult.PermissionMissing, ConsentOutcome.PermissionMissing as const],
])("answers %s when the consent is %s", async (result, outcome) => {
    consent = { outcome };
    await expect(connect()).resolves.toBe(result);
    expect(connected).toEqual([]);
});
