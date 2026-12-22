import { UnrecognisedBookingDocumentException } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.exceptions.js";

// Shared pieces of the fashionmodel.it PDF formats (booking PDF and day plan, D20).

/** Parser family stored in `agencies.template`; covers every fashionmodel.it PDF format. */
export const FASHION_TEMPLATE = "fashionmodel-v1";

/** Title words that start a casting. REQUEST and CASTING are the same thing (D30); only used to recognise the PDF. */
export const TITLE_WORD = /^(REQUEST|CASTING)\b/;

const DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const TIME = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/;

/** Text layer → trimmed, whitespace-collapsed lines without blank lines or page markers. */
export function toLines(text: string): string[] {
    return text
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter((line) => line !== "" && !/^--\s*\d+\s+of\s+\d+\s*--$/.test(line));
}

/** `21/12/2026` → `2026-12-21`; null when unreadable or not a real date (`31/02/2026`). */
export function toIsoDate(value: string | undefined): string | null {
    const match = DATE.exec(value ?? "");

    if (!match) {
        return null;
    }

    const [, day, month, year] = match;
    const iso = `${year}-${month}-${day}`;

    try {
        Temporal.PlainDate.from(iso);

        return iso;
    } catch {
        return null;
    }
}

/** `9:05` / `09.05` → `09:05` */
export function toIsoTime(value: string | undefined): string | null {
    const match = TIME.exec(value ?? "");

    if (!match) {
        return null;
    }

    const [, hours = "", minutes = ""] = match;

    return `${hours.padStart(2, "0")}:${minutes}`;
}

export function failer(format: string): (reason: string) => never {
    return (reason) => {
        throw new UnrecognisedBookingDocumentException(`${format}: ${reason}`, FASHION_TEMPLATE);
    };
}

/** Drops the agency letterhead block (FASHION + address, phone, fax, `dd/mm/yyyy Pag. N`) wherever it appears. */
export function withoutLetterhead(lines: readonly string[]): string[] {
    const out: string[] = [];

    for (let i = 0; i < lines.length; i++) {
        if (lines[i] === "FASHION") {
            const pageLine = lines.slice(i + 1, i + 5).findIndex((line) => /Pag\.\s*\d+$/.test(line));
            i += pageLine < 0 ? 0 : pageLine + 1;
            continue;
        }

        out.push(lines[i] ?? "");
    }

    return out;
}
