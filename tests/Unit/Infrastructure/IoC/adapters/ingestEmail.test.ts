import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import type { AdminAlertsInterface } from "../../../../../src/CleanCode/Shared/Contract/adminAlerts.contracts.js";
import { UnknownAgencyException } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.exceptions.js";
import {
    ingestEmail,
    type IngestEmailDependencies,
} from "../../../../../src/Infrastructure/IoC/adapters/ingestEmail.js";
import { incomingEmail } from "../../../../support/castingData.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";

const created = (castingId: string) => ({ effect: "created" as const, castingId, brand: "B" });

describe("ingestEmail", () => {
    const processEmail = jest.fn<IngestEmailDependencies["processEmail"]>();
    const notify = jest.fn<IngestEmailDependencies["notify"]>();
    const send = jest.fn<AdminAlertsInterface["send"]>();
    const ingest = () =>
        ingestEmail(incomingEmail(), { processEmail, notify, alerts: { send }, logger: new SilentLogger() });

    beforeEach(() => {
        processEmail.mockReset();
        notify.mockReset().mockResolvedValue("sent");
        send.mockReset().mockResolvedValue();
    });

    test("notifies about new castings only", async () => {
        const outcomes = [created("c1"), { effect: "duplicate" as const, castingId: "c2" }];
        processEmail.mockResolvedValue(outcomes);
        await expect(ingest()).resolves.toEqual(outcomes);
        expect(notify.mock.calls).toEqual([["c1"]]);
        expect(send).not.toHaveBeenCalled();
    });

    test("alerts about a card that fails and still sends the others", async () => {
        processEmail.mockResolvedValue([created("c1"), created("c2")]);
        const error = new Error("blocked");
        notify.mockRejectedValueOnce(error);
        await expect(ingest()).resolves.toHaveLength(2);
        expect(notify).toHaveBeenCalledTimes(2);
        expect(send.mock.calls).toEqual([[{ step: "Casting card not sent", reference: "Casting c1", error }]]);
    });

    test.each([
        ["PDF rejected", new UnknownAgencyException("example.com")],
        ["Casting failed", new Error("database down")],
    ])("alerts with '%s' and fails", async (step, error) => {
        processEmail.mockRejectedValue(error);
        await expect(ingest()).rejects.toBe(error);
        expect(send.mock.calls).toEqual([[{ step, reference: "Email message-1", error }]]);
    });
});
