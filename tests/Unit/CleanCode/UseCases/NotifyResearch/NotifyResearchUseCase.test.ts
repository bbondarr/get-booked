import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { CastingNotFoundException } from "../../../../../src/CleanCode/UseCases/NotifyModel/notifyModel.exceptions.js";
import { NotifyResearchUseCase } from "../../../../../src/CleanCode/UseCases/NotifyResearch/NotifyResearchUseCase.js";
import {
    NotifyResearchResult,
    ResearchMessengerInterface,
    ResearchNotification,
    ResearchNotificationStoreInterface,
} from "../../../../../src/CleanCode/UseCases/NotifyResearch/notifyResearch.contracts.js";
import { brandResearch } from "../../../../support/brandData.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { ResearchOutcome } from "../../../../../src/CleanCode/UseCases/ResearchCasting/researchCasting.contracts.js";

const ready: ResearchNotification = {
    chatId: 42,
    cardMessageId: 101,
    replyMessageId: null,
    outcome: ResearchOutcome.Done,
    brandName: "Vela",
    research: brandResearch(),
};

describe("NotifyResearchUseCase", () => {
    const findResearchNotification = jest.fn<ResearchNotificationStoreInterface["findResearchNotification"]>();
    const saveReplyMessageId = jest.fn<ResearchNotificationStoreInterface["saveReplyMessageId"]>();
    const sendResearch = jest.fn<ResearchMessengerInterface["sendResearch"]>();
    const useCase = new NotifyResearchUseCase(
        { findResearchNotification, saveReplyMessageId },
        { sendResearch },
        new SilentLogger()
    );
    const run = () => useCase.execute({ castingId: "casting-1" });

    beforeEach(() => {
        findResearchNotification.mockReset().mockResolvedValue(ready);
        saveReplyMessageId.mockReset().mockResolvedValue();
        sendResearch.mockReset().mockResolvedValue(102);
    });

    test("replies to the card and remembers the reply", async () => {
        await expect(run()).resolves.toBe(NotifyResearchResult.Sent);
        const { research } = ready;
        expect(sendResearch).toHaveBeenCalledWith({ chatId: 42, cardMessageId: 101, brandName: "Vela", research });
        expect(saveReplyMessageId).toHaveBeenCalledWith("casting-1", 102);
    });

    test("says that the research failed, without showing older research", async () => {
        findResearchNotification.mockResolvedValue({ ...ready, outcome: ResearchOutcome.Failed });
        await expect(run()).resolves.toBe(NotifyResearchResult.Sent);
        expect(sendResearch).toHaveBeenCalledWith(expect.objectContaining({ research: null }));
    });

    test.each<[NotifyResearchResult, string, Partial<ResearchNotification>]>([
        [NotifyResearchResult.NotReady, "the card was not sent", { cardMessageId: null }],
        [NotifyResearchResult.NotReady, "the research has no result", { outcome: null }],
        [NotifyResearchResult.NotReady, "the model has no chat", { chatId: null }],
        [NotifyResearchResult.AlreadySent, "it was sent before", { replyMessageId: 102 }],
    ])("answers %s when %s", async (result, _reason, change) => {
        findResearchNotification.mockResolvedValue({ ...ready, ...change });
        await expect(run()).resolves.toBe(result);
        expect(sendResearch).not.toHaveBeenCalled();
    });

    test("leaves the reply unsent when sending fails", async () => {
        sendResearch.mockRejectedValue(new Error("offline"));
        await expect(run()).rejects.toThrow("offline");
        expect(saveReplyMessageId).not.toHaveBeenCalled();
    });

    test("rejects an unknown casting", async () => {
        findResearchNotification.mockResolvedValue(null);
        await expect(run()).rejects.toThrow(CastingNotFoundException);
    });
});
