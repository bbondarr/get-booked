import { describe, expect, test } from "@jest/globals";
import { parseFashionDayPlanText } from "../../../../../src/Infrastructure/Sources/BookingPdf/parseFashionDayPlanText.js";
import { asTextLayer, dayPlanLines } from "../../../../support/pdf/fashionLines.js";
import { CastingFormat } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";

const HEADER = "Test M. DAY PLAN 13/11/2026";
const parseEntry = (title: string, ...rest: string[]) =>
    parseFashionDayPlanText(asTextLayer([HEADER, title, ...(rest.length > 0 ? rest : ["Place: via Prova 4"])]));

describe("parseFashionDayPlanText", () => {
    test("reads every casting of the day", () => {
        const common = {
            format: CastingFormat.DayPlan,
            modelNameOnPdf: "Test M.",
            bookerName: null,
            dateFrom: "2026-11-13",
            dateTo: "2026-11-13",
            contact: null,
            builtAt: null,
        };
        expect(parseFashionDayPlanText(asTextLayer(dayPlanLines()))).toEqual([
            {
                ...common,
                slots: [{ start: "09:00", end: "09:00" }],
                address: "via Prova 4, buzzer 8",
                client: "ACME CASTING",
                askFor: "Giulia",
                note: "book and heels",
            },
            {
                ...common,
                slots: [
                    { start: "10:30", end: "12:45" },
                    { start: "14:30", end: "16:45" },
                ],
                address: "c.so Prova 35, second floor",
                client: "VELA",
                askFor: "Anna",
                note: "clean face\nblack clothes",
            },
        ]);
    });

    test.each([
        ["an empty ask", "for VELA - ask"],
        ["no ask", "for VELA"],
    ])("askFor is null with %s", (_name, tail) => {
        const [draft] = parseEntry(`CASTING from 13/11/2026 to 13/11/2026 - 09:00 -> 09:30 - ${tail}`);
        expect(draft).toMatchObject({ client: "VELA", askFor: null, note: null });
    });

    test("keeps a client name that contains a dash", () => {
        const [draft] = parseEntry(
            "REQUEST from 13/11/2026 to 13/11/2026 - 09:00 -> 09:30 - for A - B Studio - ask Anna"
        );
        expect(draft).toMatchObject({ client: "A - B Studio", askFor: "Anna" });
    });

    test.each([
        ["no casting", [HEADER], "no castings listed"],
        ["text before the first casting", [HEADER, "Place: x"], "unexpected line"],
        ["another header", ["Something else"], "first line is not"],
        ["no client", [HEADER, "REQUEST from 13/11/2026 to 13/11/2026 - 09:00 -> 09:30", "Place: x"], 'no "for'],
        ["no time", [HEADER, "REQUEST from 13/11/2026 to 13/11/2026 - for VELA", "Place: x"], "no time slot"],
        [
            "an impossible from date",
            [HEADER, "REQUEST from 31/02/2026 to 13/11/2026 - 09:00 -> 09:30 - for VELA", "Place: x"],
            "bad from date",
        ],
        [
            "an impossible to date",
            [HEADER, "REQUEST from 13/11/2026 to 31/11/2026 - 09:00 -> 09:30 - for VELA", "Place: x"],
            "bad to date",
        ],
        ["no address", [HEADER, "REQUEST from 13/11/2026 to 13/11/2026 - 09:00 -> 09:30 - for VELA"], "empty Place"],
    ])("rejects a plan with %s", (_name, lines, reason) => {
        expect(() => parseFashionDayPlanText(asTextLayer(lines))).toThrow(reason);
    });
});
