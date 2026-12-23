import { describe, expect, test } from "@jest/globals";
import { UnrecognisedBookingDocumentException } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.exceptions.js";
import { FashionBookingPdfParser } from "../../../../../src/Infrastructure/Sources/BookingPdf/FashionBookingPdfParser.js";
import { buildPdf } from "../../../../support/pdf/buildPdf.js";
import { bookingLines, dayPlanLines } from "../../../../support/pdf/fashionLines.js";
import { CastingFormat } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";

// Real PDF bytes through pdf-parse; field rules are covered by the unit tests.

describe("FashionBookingPdfParser", () => {
    const parser = new FashionBookingPdfParser();

    test("reads a booking PDF", async () => {
        const pdf = buildPdf([bookingLines({ client: "LIU JO (EXELITE S.p.A.)", address: ["Città Prova 1"] })]);
        await expect(parser.parse(pdf)).resolves.toMatchObject({
            template: "fashionmodel-v1",
            castings: [{ format: CastingFormat.Booking, client: "LIU JO (EXELITE S.p.A.)", address: "Città Prova 1" }],
        });
    });

    test("reads a day plan", async () => {
        await expect(parser.parse(buildPdf([dayPlanLines()]))).resolves.toMatchObject({
            template: "fashionmodel-v1",
            castings: [{ client: "ACME CASTING" }, { client: "VELA", note: "clean face\nblack clothes" }],
        });
    });

    test("reads a day plan that continues on a second page", async () => {
        const lines = dayPlanLines();
        const secondEntry = lines.findIndex((line) => line.includes("VELA"));
        const letterhead = lines.slice(lines.indexOf("FASHION"));
        const pdf = buildPdf([[...lines.slice(0, secondEntry), ...letterhead], lines.slice(secondEntry)]);

        const { castings } = await parser.parse(pdf);

        expect(castings).toMatchObject([{ client: "ACME CASTING", note: "book and heels" }, { client: "VELA" }]);
    });

    test("leaves the caller's bytes usable, because they are stored afterwards", async () => {
        const pdf = buildPdf([bookingLines()]);
        const before = pdf.slice();
        await parser.parse(pdf);
        expect(pdf).toEqual(before);
    });

    test.each([
        ["a file that is not a PDF", new Uint8Array(Buffer.from("hello")), "unreadable PDF"],
        ["another document", buildPdf([["Invoice 42", "Total 10"]]), "neither a booking PDF nor a day plan"],
        ["a two-page booking PDF", buildPdf([bookingLines(), ["extra"]]), "expected 1 page, got 2"],
    ])("rejects %s", async (_name, pdf, reason) => {
        const parsing = parser.parse(pdf);
        await expect(parsing).rejects.toThrow(UnrecognisedBookingDocumentException);
        await expect(parsing).rejects.toThrow(reason);
    });
});
