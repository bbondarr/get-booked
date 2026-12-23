import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { NotifyModelUseCase } from "../../../../../src/CleanCode/UseCases/NotifyModel/NotifyModelUseCase.js";
import type {
    CastingMessengerInterface,
    NotificationStoreInterface,
} from "../../../../../src/CleanCode/UseCases/NotifyModel/notifyModel.contracts.js";
import { CastingNotFoundException } from "../../../../../src/CleanCode/UseCases/NotifyModel/notifyModel.exceptions.js";
import { castingCard } from "../../../../support/castingCard.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";

const unsent = { modelId: "model-1", chatId: 42, messageId: null, card: castingCard() };

describe("NotifyModelUseCase", () => {
    const findNotification = jest.fn<NotificationStoreInterface["findNotification"]>();
    const saveMessageId = jest.fn<NotificationStoreInterface["saveMessageId"]>();
    const sendCard = jest.fn<CastingMessengerInterface["sendCard"]>();
    const useCase = new NotifyModelUseCase({ findNotification, saveMessageId }, { sendCard }, new SilentLogger());

    beforeEach(() => {
        findNotification.mockReset().mockResolvedValue(unsent);
        saveMessageId.mockReset().mockResolvedValue();
        sendCard.mockReset().mockResolvedValue(101);
    });

    test("sends the card to the model's chat and remembers the message", async () => {
        await expect(useCase.execute({ castingId: "casting-1" })).resolves.toBe("sent");
        expect(sendCard).toHaveBeenCalledWith(42, unsent.card);
        expect(saveMessageId).toHaveBeenCalledWith("casting-1", 101);
    });

    test.each([
        ["already_sent", { ...unsent, messageId: 5 }],
        ["not_linked", { ...unsent, chatId: null }],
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
