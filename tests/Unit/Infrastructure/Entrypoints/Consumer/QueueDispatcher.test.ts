import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { AdminAlertsInterface } from "../../../../../src/CleanCode/Shared/Contract/adminAlerts.contracts.js";
import { CastingNotFoundException } from "../../../../../src/CleanCode/UseCases/NotifyModel/notifyModel.exceptions.js";
import { UnknownAgencyException } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.exceptions.js";
import {
    castingCardConsumer,
    castingEmailConsumer,
} from "../../../../../src/Infrastructure/Entrypoints/Consumer/consumers.js";
import {
    QueueDispatcher,
    FailedMessagesInterface,
} from "../../../../../src/Infrastructure/Entrypoints/Consumer/QueueDispatcher.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { NotifyModelResult } from "../../../../../src/CleanCode/UseCases/NotifyModel/notifyModel.types.js";
import { QueueName } from "../../../../../src/Infrastructure/Messaging/topology.js";

const message = { castingId: "00000000-0000-4000-8000-000000000001" };
const failure = { step: "Casting card not sent", reference: `Casting ${message.castingId}` };

describe("QueueDispatcher", () => {
    const handle = jest.fn<(input: { readonly castingId: string }) => Promise<unknown>>();
    const retry = jest.fn<FailedMessagesInterface["retry"]>();
    const deadLetter = jest.fn<FailedMessagesInterface["deadLetter"]>();
    const sendAlert = jest.fn<AdminAlertsInterface["sendAlert"]>();
    const dispatcher = new QueueDispatcher(
        castingCardConsumer(handle),
        { retry, deadLetter },
        [60, 300, 1800],
        { sendAlert },
        new SilentLogger()
    );

    beforeEach(() => {
        handle.mockReset().mockResolvedValue(NotifyModelResult.Sent);
        retry.mockReset().mockResolvedValue();
        deadLetter.mockReset().mockResolvedValue();
        sendAlert.mockReset().mockResolvedValue();
    });

    test("passes a valid message on and does nothing else", async () => {
        await dispatcher.dispatch(message, 0);
        expect(handle.mock.calls).toEqual([[message]]);
        expect(retry).not.toHaveBeenCalled();
        expect(deadLetter).not.toHaveBeenCalled();
    });

    test.each([
        [0, 60],
        [1, 300],
        [2, 1800],
    ])("after %i earlier failures, waits %i s and alerts nobody", async (earlier, delay) => {
        handle.mockRejectedValue(new Error("offline"));
        await dispatcher.dispatch(message, earlier);
        expect(retry.mock.calls).toEqual([[QueueName.NotifyModel, message, earlier + 1, delay]]);
        expect(deadLetter).not.toHaveBeenCalled();
        expect(sendAlert).not.toHaveBeenCalled();
    });

    test("gives up after the third retry and alerts the admin", async () => {
        const error = new Error("offline");
        handle.mockRejectedValue(error);
        await dispatcher.dispatch(message, 3);
        expect(retry).not.toHaveBeenCalled();
        expect(deadLetter.mock.calls).toEqual([[QueueName.NotifyModel, message, 4, error]]);
        expect(sendAlert.mock.calls).toEqual([[{ ...failure, error }]]);
    });

    test("gives up at once on a business exception", async () => {
        const error = new CastingNotFoundException(message.castingId);
        handle.mockRejectedValue(error);
        await dispatcher.dispatch(message, 0);
        expect(retry).not.toHaveBeenCalled();
        expect(deadLetter).toHaveBeenCalledTimes(1);
        expect(sendAlert.mock.calls).toEqual([[{ ...failure, error }]]);
    });

    test("runs the consumer's last step only when giving up, before the message is moved", async () => {
        const onGivenUp = jest.fn(() => {
            expect(deadLetter).not.toHaveBeenCalled();

            return Promise.resolve();
        });
        handle.mockRejectedValue(new Error("offline"));
        const last = new QueueDispatcher(
            { ...castingCardConsumer(handle), onGivenUp },
            { retry, deadLetter },
            [60],
            { sendAlert },
            new SilentLogger()
        );
        await last.dispatch(message, 0);
        expect(onGivenUp).not.toHaveBeenCalled();
        await last.dispatch(message, 1);
        expect(onGivenUp.mock.calls).toEqual([[message]]);
        expect(deadLetter).toHaveBeenCalledTimes(1);
    });

    test("gives up on a message it cannot read", async () => {
        await dispatcher.dispatch({ castingId: 5 }, 0);
        expect(handle).not.toHaveBeenCalled();
        expect(deadLetter).toHaveBeenCalledTimes(1);
        expect(sendAlert).toHaveBeenCalledWith(expect.objectContaining({ step: "Invalid queue message" }));
    });

    test("fails when the message cannot be moved, so that it goes back to its queue", async () => {
        handle.mockRejectedValue(new Error("offline"));
        retry.mockRejectedValue(new Error("RabbitMQ is down"));
        await expect(dispatcher.dispatch(message, 0)).rejects.toThrow("RabbitMQ is down");
    });
});

test.each([
    ["PDF rejected", new UnknownAgencyException("example.com")],
    ["Casting failed", new Error("database down")],
])("reports a failed email as '%s'", (step, error) => {
    const consumer = castingEmailConsumer(() => Promise.resolve());
    const email = {
        modelId: "m",
        messageId: "message-1",
        fromAddress: "",
        subject: "",
        body: "",
        receivedAt: "2026-12-17T13:30:00Z",
        pdf: { filename: "", base64: "" },
    };
    expect(consumer.describeFailure(email, error)).toEqual({ step, reference: "Email message-1" });
});
