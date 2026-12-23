import { describe, expect, test } from "@jest/globals";
import { UnrecognisedBookingDocumentException } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.exceptions.js";
import { parseFashionBookingText } from "../../../../../src/Infrastructure/Sources/BookingPdf/parseFashionBookingText.js";
import { asTextLayer, bookingLines, BookingLinesInput, PdfTitle } from "../../../../support/pdf/fashionLines.js";
import { CastingFormat } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";

const parse = (input: BookingLinesInput = {}) => parseFashionBookingText(asTextLayer(bookingLines(input)));

describe("parseFashionBookingText", () => {
    test("reads every field", () => {
        expect(parse({ contact: "Giulia", askFor: "Anna" })).toEqual({
            format: CastingFormat.Booking,
            modelNameOnPdf: "Test M.",
            bookerName: "tina",
            dateFrom: "2026-12-21",
            dateTo: "2026-12-21",
            slots: [{ start: "14:00", end: "14:30" }],
            address: "Piazza Prova 1",
            client: "MDP SRL",
            contact: "Giulia",
            askFor: "Anna",
            note: "request rossoprezioso",
            builtAt: "2026-12-17T14:27",
        });
    });

    test("reads a CASTING title exactly like a REQUEST title", () => {
        expect(parse({ title: PdfTitle.Casting })).toEqual(parse({ title: PdfTitle.Request }));
    });

    test("reads both alternative times", () => {
        const times = [
            ["14:00", "14:30"],
            ["16:00", "16:30"],
        ] as const;
        expect(parse({ times }).slots).toEqual([
            { start: "14:00", end: "14:30" },
            { start: "16:00", end: "16:30" },
        ]);
    });

    test("keeps an arrival-only time as a zero-length slot", () => {
        expect(parse({ times: [["16:00", "16:00"]] }).slots).toEqual([{ start: "16:00", end: "16:00" }]);
    });

    test("reads a casting that spans several days", () => {
        expect(parse({ from: "21/12/2026", to: "23/12/2026" })).toMatchObject({
            dateFrom: "2026-12-21",
            dateTo: "2026-12-23",
        });
    });

    test("joins address lines and keeps note line breaks", () => {
        const draft = parse({ address: ["OP99, scala B", "via Prova, 32"], note: ["bring:", "- heels", "- book"] });
        expect(draft.address).toBe("OP99, scala B, via Prova, 32");
        expect(draft.note).toBe("bring:\n- heels\n- book");
    });

    test("empty Contact, Ask For, Note and Booker are null", () => {
        expect(parse({ contact: "", askFor: "", note: [], booker: "" })).toMatchObject({
            contact: null,
            askFor: null,
            note: null,
            bookerName: null,
        });
    });

    test.each<[string, (line: string) => boolean]>([
        ["FASHION header", (line) => line === "FASHION"],
        ["title", (line) => line.startsWith("REQUEST")],
        ["model name", (line) => line.startsWith("For ")],
        ["From line", (line) => line.startsWith("From:")],
        ["To line", (line) => line.startsWith("To:")],
        ["Place", (line) => line === "Place"],
        ["address", (line) => line === "Piazza Prova 1"],
        ["CLIENT", (line) => line.startsWith("CLIENT")],
        ["footer", (line) => line.startsWith("BUILD INFORMATION")],
    ])("rejects a PDF without its %s", (_name, matches) => {
        const lines = bookingLines();
        const remaining = lines.filter((line) => !matches(line));
        expect(remaining).toHaveLength(lines.length - 1);
        expect(() => parseFashionBookingText(asTextLayer(remaining))).toThrow(UnrecognisedBookingDocumentException);
    });

    test("rejects a PDF without a readable time or date", () => {
        expect(() => parse({ times: [] })).toThrow("no time slot");
        expect(() => parse({ from: "tomorrow" })).toThrow('bad From date "tomorrow"');
    });

    test("rejects dates that do not exist", () => {
        expect(() => parse({ from: "31/02/2026" })).toThrow('bad From date "31/02/2026"');
        expect(() => parse({ to: "31/02/2026" })).toThrow('bad To date "31/02/2026"');
    });
});
