import {
    CastingDraft,
    CastingFormat,
    IncomingCastingEmail,
    NewCasting,
} from "../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";

// Valid defaults; each test overrides only what it is about.

export function castingDraft(overrides: Partial<CastingDraft> = {}): CastingDraft {
    return {
        format: CastingFormat.Booking,
        modelNameOnPdf: "Test M.",
        bookerName: "tina",
        dateFrom: "2026-12-21",
        dateTo: "2026-12-21",
        slots: [{ start: "14:00", end: "14:30" }],
        address: "Piazza Prova 1",
        client: "MDP SRL",
        contact: null,
        askFor: null,
        note: "request rossoprezioso",
        builtAt: "2026-12-17T14:27",
        ...overrides,
    };
}

export function incomingEmail(overrides: Partial<IncomingCastingEmail> = {}): IncomingCastingEmail {
    return {
        modelId: "00000000-0000-4000-8000-000000000001",
        messageId: "message-1",
        fromAddress: "booking@fashionmodel.it",
        subject: "Casting",
        body: "see attachment",
        receivedAt: new Date("2026-12-17T13:30:00Z"),
        pdf: { filename: "casting.pdf", bytes: new Uint8Array([1, 2, 3]) },
        ...overrides,
    };
}

export function newCasting(
    owner: { modelId: string; agencyId: string },
    overrides: Partial<NewCasting> = {}
): NewCasting {
    return {
        ...owner,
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
        slots: [{ slotNo: 1, startsAt: new Date("2026-12-21T13:00:00Z"), endsAt: new Date("2026-12-21T13:30:00Z") }],
        ...overrides,
    };
}
