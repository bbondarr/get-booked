import type { CastingCard } from "../../src/CleanCode/UseCases/NotifyModel/notifyModel.types.js";

export function castingCard(overrides: Partial<CastingCard> = {}): CastingCard {
    return {
        brandName: "Rosso Prezioso",
        dateFrom: "2026-12-21",
        dateTo: "2026-12-21",
        slots: [{ startsAt: new Date("2026-12-21T13:00:00Z"), endsAt: new Date("2026-12-21T13:30:00Z") }],
        timezone: "Europe/Rome",
        address: "Piazza Prova 1",
        client: "MDP SRL",
        contact: null,
        askFor: "Giulia",
        note: "request rossoprezioso",
        bookerName: "tina",
        ...overrides,
    };
}
