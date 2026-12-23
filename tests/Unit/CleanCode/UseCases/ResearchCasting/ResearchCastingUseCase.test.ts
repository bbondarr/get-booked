import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { CastingNotFoundException } from "../../../../../src/CleanCode/UseCases/NotifyModel/notifyModel.exceptions.js";
import { ResearchBrandUseCase } from "../../../../../src/CleanCode/UseCases/ResearchBrand/ResearchBrandUseCase.js";
import { BrandNotIdentifiedException } from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.exceptions.js";
import { ResearchCastingUseCase } from "../../../../../src/CleanCode/UseCases/ResearchCasting/ResearchCastingUseCase.js";
import {
    CastingResearchStoreInterface,
    ResearchEventsPublisherInterface,
    ResearchOutcome,
} from "../../../../../src/CleanCode/UseCases/ResearchCasting/researchCasting.contracts.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";

const casting = { castingId: "casting-1" };

describe("ResearchCastingUseCase", () => {
    const research = jest.fn<(input: { readonly brandId: string }) => Promise<unknown>>();
    const findCastingToResearch = jest.fn<CastingResearchStoreInterface["findCastingToResearch"]>();
    const saveOutcome = jest.fn<CastingResearchStoreInterface["saveOutcome"]>();
    const brandResearched = jest.fn<ResearchEventsPublisherInterface["brandResearched"]>();
    const create = () =>
        new ResearchCastingUseCase(
            { execute: research } as unknown as ResearchBrandUseCase,
            { findCastingToResearch, saveOutcome },
            { brandResearched },
            new SilentLogger()
        );

    beforeEach(() => {
        research.mockReset().mockResolvedValue({});
        findCastingToResearch.mockReset().mockResolvedValue({ brandId: "brand-1", outcome: null });
        saveOutcome.mockReset().mockResolvedValue();
        brandResearched.mockReset().mockResolvedValue();
    });

    const expectFinished = (outcome: ResearchOutcome): void => {
        expect(saveOutcome.mock.calls).toEqual([["casting-1", outcome]]);
        expect(brandResearched.mock.calls).toEqual([[casting]]);
    };

    test("researches the casting's brand and announces it", async () => {
        await expect(create().execute(casting)).resolves.toBe(ResearchOutcome.Done);
        expect(research.mock.calls).toEqual([[{ brandId: "brand-1" }]]);
        expectFinished(ResearchOutcome.Done);
    });

    test("an unknown brand is a result, not an error", async () => {
        research.mockRejectedValue(new BrandNotIdentifiedException("Nobody"));
        await expect(create().execute(casting)).resolves.toBe(ResearchOutcome.Failed);
        expectFinished(ResearchOutcome.Failed);
    });

    test("announces nothing on another error, so that it can be retried", async () => {
        research.mockRejectedValue(new Error("Claude is down"));
        await expect(create().execute(casting)).rejects.toThrow("Claude is down");
        expect(saveOutcome).not.toHaveBeenCalled();
        expect(brandResearched).not.toHaveBeenCalled();
    });

    test("only announces a casting again that was researched before", async () => {
        findCastingToResearch.mockResolvedValue({ brandId: "brand-1", outcome: ResearchOutcome.Done });
        await create().execute(casting);
        expect(research).not.toHaveBeenCalled();
        expect(brandResearched).toHaveBeenCalledTimes(1);
    });

    test("tries again after a failure", async () => {
        findCastingToResearch.mockResolvedValue({ brandId: "brand-1", outcome: ResearchOutcome.Failed });
        await create().execute(casting);
        expectFinished(ResearchOutcome.Done);
    });

    test("giving up counts as failed", async () => {
        await create().giveUp(casting);
        expectFinished(ResearchOutcome.Failed);
    });

    test("an unknown casting is rejected, and giving up on it does nothing", async () => {
        findCastingToResearch.mockResolvedValue(null);
        await expect(create().execute(casting)).rejects.toThrow(CastingNotFoundException);
        await create().giveUp(casting);
        expect(brandResearched).not.toHaveBeenCalled();
    });
});
