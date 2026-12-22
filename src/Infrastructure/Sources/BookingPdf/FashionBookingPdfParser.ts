import { PDFParse } from "pdf-parse";
import type { BookingDocumentParserInterface } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.contracts.js";
import { UnrecognisedBookingDocumentException } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.exceptions.js";
import type { ParsedBookingDocument } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { FASHION_TEMPLATE, toLines } from "./fashionText.js";
import { isFashionBooking, parseFashionBookingText } from "./parseFashionBookingText.js";
import { isFashionDayPlan, parseFashionDayPlanText } from "./parseFashionDayPlanText.js";

/**
 * Deterministic parser for fashionmodel.it PDFs (D7, D20, D29): pdf-parse text layer + field rules.
 * Two formats: the booking PDF (one casting, one page) and the day plan (all castings of a day).
 */
export class FashionBookingPdfParser implements BookingDocumentParserInterface {
    async parse(pdf: Uint8Array): Promise<ParsedBookingDocument> {
        const { text, pages } = await extractText(pdf);
        const lines = toLines(text);

        if (isFashionDayPlan(lines)) {
            return { template: FASHION_TEMPLATE, castings: parseFashionDayPlanText(text) };
        }

        if (isFashionBooking(lines)) {
            if (pages !== 1) {
                throw unrecognised(`booking PDF: expected 1 page, got ${pages}`);
            }

            return { template: FASHION_TEMPLATE, castings: [parseFashionBookingText(text)] };
        }

        throw unrecognised(`neither a booking PDF nor a day plan (first line "${lines[0] ?? ""}")`);
    }
}

export async function extractText(pdf: Uint8Array): Promise<{ text: string; pages: number }> {
    // pdf.js takes ownership of the buffer it is given, so pass a copy.
    const parser = new PDFParse({ data: new Uint8Array(pdf) });

    try {
        const result = await parser.getText();

        return { text: result.text, pages: result.total };
    } catch (error) {
        throw unrecognised(`unreadable PDF: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
        await parser.destroy();
    }
}

function unrecognised(reason: string): UnrecognisedBookingDocumentException {
    return new UnrecognisedBookingDocumentException(reason, FASHION_TEMPLATE);
}
