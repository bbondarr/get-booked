import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { NotifyModelUseCase } from "../../../../../src/CleanCode/UseCases/NotifyModel/NotifyModelUseCase.js";
import {
    CardEventsPublisherInterface,
    CastingMessengerInterface,
    NotificationStoreInterface,
} from "../../../../../src/CleanCode/UseCases/NotifyModel/notifyModel.contracts.js";
import { CastingNotFoundException } from "../../../../../src/CleanCode/UseCases/NotifyModel/notifyModel.exceptions.js";
import { castingCard } from "../../../../support/castingCard.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { NotifyModelResult } from "../../../../../src/CleanCode/UseCases/NotifyModel/notifyModel.types.js";

const unsent = { modelId: "model-1", chatId: 42, messageId: null, card: castingCard() };

describe("NotifyModelUseCase", () => {
    const findNotification = jest.fn<NotificationStoreInterface["findNotification"]>();
    const saveMessageId = jest.fn<NotificationStoreInterface["saveMessageId"]>();
    const sendCard = jest.fn<CastingMessengerInterface["sendCard"]>();
    const cardSent = jest.fn<CardEventsPublisherInterface["cardSent"]>();
    const useCase = new NotifyModelUseCase(
        { findNotification, saveMessageId },
        { sendCard },
        { cardSent },
        new SilentLogger()
    );

    beforeEach(() => {
        findNotification.mockReset().mockResolvedValue(unsent);
        saveMessageId.mockReset().mockResolvedValue();
        cardSent.mockReset().mockResolvedValue();
        sendCard.mockReset().mockResolvedValue(101);
    });

    test("sends the card to the model's chat and remembers the message", async () => {
        await expect(useCase.execute({ castingId: "casting-1" })).resolves.toBe(NotifyModelResult.Sent);
        expect(sendCard).toHaveBeenCalledWith(42, unsent.card);
        expect(saveMessageId).toHaveBeenCalledWith("casting-1", 101);
        expect(cardSent.mock.calls).toEqual([[{ castingId: "casting-1" }]]);
    });

    test("announces a card again that was sent before, in case that failed the first time", async () => {
        findNotification.mockResolvedValue({ ...unsent, messageId: 5 });
        await useCase.execute({ castingId: "casting-1" });
        expect(cardSent).toHaveBeenCalledTimes(1);
    });

    test.each([
        [NotifyModelResult.AlreadySent, { ...unsent, messageId: 5 }],
        [NotifyModelResult.NotLinked, { ...unsent, chatId: null }],
    ])("sends nothing when %s", async (result, notification) => {
        findNotification.mockResolvedValue(notification);
        await expect(useCase.execute({ castingId: "casting-1" })).resolves.toBe(result);
        expect(sendCard).not.toHaveBeenCalled();
    });

    test("leaves the casting unsent when sending fails", async () => {
        sendCard.mockRejectedValue(new Error("offline"));
        await expect(useCase.execute({ castingId: "casting-1" })).rejects.toThrow("offline");
        expect(saveMessageId).not.toHaveBeenCalled();
    });

    test("rejects an unknown casting", async () => {
        findNotification.mockResolvedValue(null);
        await expect(useCase.execute({ castingId: "nope" })).rejects.toThrow(CastingNotFoundException);
    });
});
