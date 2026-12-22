import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { ProcessCastingEmailUseCase } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/ProcessCastingEmailUseCase.js";
import type {
    BookingDocumentParserInterface,
    BrandResolverInterface,
} from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.contracts.js";
import {
    ModelNotFoundException,
    UnknownAgencyException,
    UnrecognisedBookingDocumentException,
} from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.exceptions.js";
import type {
    Agency,
    CastingDraft,
    FashionModel,
} from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { castingDraft, incomingEmail } from "../../../../support/castingData.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { InMemoryCastingStore } from "../../../../support/storage/InMemoryCastingStore.js";

const model: FashionModel = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Test Model",
    timezone: "Europe/Rome",
    language: "en",
};
const agency: Agency = { id: "agency-1", name: "Fashion", emailDomain: "fashionmodel.it", template: "fashion" };

describe("ProcessCastingEmailUseCase", () => {
    const parse = jest.fn<BookingDocumentParserInterface["parse"]>();
    const resolve = jest.fn<BrandResolverInterface["resolve"]>();
    let store: InMemoryCastingStore;
    let useCase: ProcessCastingEmailUseCase;

    const pdfContains = (...castings: CastingDraft[]): void => {
        parse.mockResolvedValue({ template: "fashion", castings });
    };
    const storedCastings = () => [...store.castings.values()];

    beforeEach(() => {
        parse.mockReset();
        resolve.mockReset().mockResolvedValue({ brandName: "Rosso Prezioso" });
        pdfContains(castingDraft());
        store = new InMemoryCastingStore([model], [agency]);
        useCase = new ProcessCastingEmailUseCase({ parse }, { resolve }, store, new SilentLogger());
    });

    test("stores a new casting with its brand and times in the model's timezone", async () => {
        const result = await useCase.execute(incomingEmail());

        const [castingId] = store.castings.keys();
        expect(result).toEqual([{ effect: "created", castingId, brand: "Rosso Prezioso" }]);
        expect(storedCastings()).toEqual([
            {
                modelId: model.id,
                agencyId: agency.id,
                bookerName: "tina",
                brand: { name: "Rosso Prezioso", normalizedName: "rossoprezioso" },
                dateFrom: "2026-12-21",
                dateTo: "2026-12-21",
                address: "Piazza Prova 1",
                client: "MDP SRL",
                contact: null,
                askFor: null,
                note: "request rossoprezioso",
                pdfBuiltAt: new Date("2026-12-17T13:27:00Z"),
                slots: [
                    { slotNo: 1, startsAt: new Date("2026-12-21T13:00:00Z"), endsAt: new Date("2026-12-21T13:30:00Z") },
                ],
            },
        ]);
    });

    test("resolves the brand from the client and the note", async () => {
        await useCase.execute(incomingEmail());
        expect(resolve.mock.calls).toEqual([[{ client: "MDP SRL", note: "request rossoprezioso" }]]);
    });

    test("falls back to the client when the resolved brand has no letters or digits", async () => {
        resolve.mockResolvedValue({ brandName: " - " });
        await useCase.execute(incomingEmail());
        expect(storedCastings()[0]?.brand).toEqual({ name: "MDP SRL", normalizedName: "mdpsrl" });
    });

    test("stores every casting of a day plan, numbering its slots and leaving the booker empty", async () => {
        const row = { format: "day_plan", bookerName: null, builtAt: null } as const;
        pdfContains(
            castingDraft({ ...row, client: "ACME", slots: [{ start: "09:00", end: "09:00" }] }),
            castingDraft({
                ...row,
                client: "VELA",
                slots: [
                    { start: "10:30", end: "12:45" },
                    { start: "14:30", end: "16:45" },
                ],
            })
        );

        await useCase.execute(incomingEmail());

        expect(storedCastings()).toMatchObject([
            { client: "ACME", bookerName: null, pdfBuiltAt: null, slots: [{ slotNo: 1 }] },
            { client: "VELA", bookerName: null, pdfBuiltAt: null, slots: [{ slotNo: 1 }, { slotNo: 2 }] },
        ]);
    });

    test("does nothing for an email that was already processed", async () => {
        await useCase.execute(incomingEmail());
        parse.mockClear();

        await expect(useCase.execute(incomingEmail())).resolves.toEqual([]);
        expect(parse).not.toHaveBeenCalled();
        expect(store.castings.size).toBe(1);
    });

    test("recognises a second email about the same casting without asking for the brand again", async () => {
        await useCase.execute(incomingEmail());
        resolve.mockClear();
        const [castingId] = store.castings.keys();

        const result = await useCase.execute(incomingEmail({ messageId: "message-2" }));

        expect(result).toEqual([{ effect: "duplicate", castingId }]);
        expect(resolve).not.toHaveBeenCalled();
        expect(store.castings.size).toBe(1);
        expect(store.emails).toHaveLength(2);
    });

    test("reports known and new castings of one PDF in the PDF's order", async () => {
        await useCase.execute(incomingEmail());
        pdfContains(castingDraft({ client: "VELA" }), castingDraft());

        const result = await useCase.execute(incomingEmail({ messageId: "message-2" }));

        expect(result).toMatchObject([{ effect: "created" }, { effect: "duplicate" }]);
    });

    test("stores a casting listed twice in one PDF once", async () => {
        pdfContains(castingDraft(), castingDraft({ client: "VELA" }), castingDraft({ client: " mdp srl" }));

        const result = await useCase.execute(incomingEmail());

        const [first, vela] = store.castings.keys();
        expect(store.castings.size).toBe(2);
        expect(result).toMatchObject([
            { effect: "created", castingId: first },
            { effect: "created", castingId: vela },
            { effect: "duplicate", castingId: first },
        ]);
        expect(resolve).toHaveBeenCalledTimes(2);
    });

    test("keeps castings of one PDF apart when only the time differs", async () => {
        pdfContains(castingDraft(), castingDraft({ slots: [{ start: "16:00", end: "16:30" }] }));
        await useCase.execute(incomingEmail());
        expect(store.castings.size).toBe(2);
    });

    test("stores nothing when the brand cannot be resolved, so the email can be retried", async () => {
        resolve.mockResolvedValueOnce({ brandName: "Acme" }).mockRejectedValueOnce(new Error("Claude is down"));
        pdfContains(castingDraft({ client: "ACME" }), castingDraft({ client: "VELA" }));

        await expect(useCase.execute(incomingEmail())).rejects.toThrow("Claude is down");
        expect(store.castings.size).toBe(0);
        expect(store.emails).toHaveLength(0);

        await expect(useCase.execute(incomingEmail())).resolves.toMatchObject([
            { effect: "created" },
            { effect: "created" },
        ]);
        expect(store.castings.size).toBe(2);
    });

    test.each(["Tina <booking@fashionmodel.it>", "BOOKING@FashionModel.IT", " booking@fashionmodel.it "])(
        "recognises the agency from the sender %j",
        async (fromAddress) => {
            await expect(useCase.execute(incomingEmail({ fromAddress }))).resolves.toMatchObject([
                { effect: "created" },
            ]);
        }
    );

    test.each(["someone@example.com", "booking@fashionmodel.it.example.com", "no address"])(
        "rejects the unknown sender %j",
        async (fromAddress) => {
            await expect(useCase.execute(incomingEmail({ fromAddress }))).rejects.toThrow(UnknownAgencyException);
            expect(parse).not.toHaveBeenCalled();
        }
    );

    test("rejects an unknown model", async () => {
        await expect(useCase.execute(incomingEmail({ modelId: "nobody" }))).rejects.toThrow(ModelNotFoundException);
    });

    test("rejects a PDF that belongs to another agency's template", async () => {
        parse.mockResolvedValue({ template: "other", castings: [castingDraft()] });
        await expect(useCase.execute(incomingEmail())).rejects.toThrow(UnrecognisedBookingDocumentException);
        expect(store.emails).toHaveLength(0);
    });
});
