import {
    CastingDraft,
    CastingFormat,
    DraftSlot,
} from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { failer, TITLE_WORD, toIsoDate, toIsoTime, toLines } from "./fashionText.js";

// Booking PDF: one casting (D7, D13, D19, D20). Text layer as pdf-parse returns it:
//
//   FASHION
//   ...address... / dd/mm/yyyy Pag. 1
//   REQUEST|CASTING Agenzie e Modelle/i tina  ← same casting data either way; only used to recognise the PDF
//   For <MODEL NAME>
//   Date Time 1 Time 2
//   From: 21/12/2026 From: 14:00 [From: 16:00] UNCHECKED
//   To: 21/12/2026 To: 14:30 [To: 16:30] UNLOCKED
//   Place
//   <address, one or more lines>                ← stored as `address`
//   CLIENT <client>
//   Contact <free text?>
//   Ask For <name?>
//   Note for Model <free text, may span lines>
//   BUILD INFORMATION Date: 17/12/2026 14:27 Booker: tina Group: Agenzie e Modelle/i

const FOR_LINE = /^For\s+(.+)$/;
const FROM_LINE = /^From:/;
const TO_LINE = /^To:/;
const BUILD_LINE =
    /^BUILD INFORMATION\s+Date:\s*(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{1,2}[:.]\d{2}))?\s+Booker:\s*(.*?)\s+Group:\s*(.*)$/;

/** The labels as printed on the PDF. */
enum Label {
    Client = "CLIENT",
    Contact = "Contact",
    AskFor = "Ask For",
    Note = "Note for Model",
}

export function isFashionBooking(lines: readonly string[]): boolean {
    return lines[0] === "FASHION" && lines.some((line) => line.startsWith("BUILD INFORMATION"));
}

export function parseFashionBookingText(text: string): CastingDraft {
    const lines = toLines(text);
    const fail = failer("booking PDF");

    if (lines[0] !== "FASHION") {
        fail("first line is not the FASHION header");
    }

    const titleIndex = lines.findIndex((line) => TITLE_WORD.test(line));

    if (titleIndex < 0) {
        fail(`no REQUEST / CASTING title line (line 5 is "${lines[4] ?? ""}")`);
    }

    const modelNameOnPdf =
        FOR_LINE.exec(lines[titleIndex + 1] ?? "")?.[1] ?? fail('no "For <model>" line under the title');

    const fromLine = lines.find((line) => FROM_LINE.test(line)) ?? fail('no "From:" line');
    const toLine = lines.find((line) => TO_LINE.test(line)) ?? fail('no "To:" line');
    const [dateFromRaw, ...startTimes] = valuesAfter(fromLine, "From:");
    const [dateToRaw, ...endTimes] = valuesAfter(toLine, "To:");
    const dateFrom = toIsoDate(dateFromRaw) ?? fail(`bad From date "${dateFromRaw ?? ""}"`);
    // A missing To date means one day; an unreadable one is an error.
    const dateTo =
        toIsoDate(dateToRaw) ?? (/^\d/.test(dateToRaw ?? "") ? fail(`bad To date "${dateToRaw ?? ""}"`) : dateFrom);
    const slots = toSlots(startTimes, endTimes);

    if (slots.length === 0) {
        fail("no time slot");
    }

    const buildIndex = lines.findIndex((line) => line.startsWith("BUILD INFORMATION"));

    if (buildIndex < 0) {
        fail("no BUILD INFORMATION footer");
    }

    const build = BUILD_LINE.exec(lines[buildIndex] ?? "") ?? fail("unreadable BUILD INFORMATION footer");
    const [, buildDate, buildTime, booker = ""] = build;

    const placeIndex = lines.indexOf("Place");
    const clientIndex = lines.findIndex((line) => labelOf(line) === Label.Client);

    if (placeIndex < 0 || clientIndex < placeIndex) {
        fail("no Place block before CLIENT");
    }

    const address = lines.slice(placeIndex + 1, clientIndex).join(", ") || fail("empty Place");

    const fields = readLabelled(lines.slice(clientIndex, buildIndex));
    const client = fields.get(Label.Client) ?? fail("empty CLIENT");

    const builtAtDate = toIsoDate(buildDate);

    return {
        format: CastingFormat.Booking,
        modelNameOnPdf: modelNameOnPdf.trim(),
        bookerName: booker.trim() || null,
        dateFrom,
        dateTo,
        slots,
        address,
        client,
        contact: fields.get(Label.Contact) ?? null,
        askFor: fields.get(Label.AskFor) ?? null,
        note: fields.get(Label.Note) ?? null,
        builtAt: builtAtDate ? `${builtAtDate}T${toIsoTime(buildTime) ?? "00:00"}` : null,
    };
}

/** `From: 21/12/2026 From: 14:00 UNCHECKED` → `['21/12/2026', '14:00']` */
function valuesAfter(line: string, marker: string): string[] {
    return line
        .split(marker)
        .slice(1)
        .map((chunk) => chunk.trim().split(" ")[0] ?? "")
        .filter((value) => value !== "");
}

function toSlots(starts: readonly string[], ends: readonly string[]): DraftSlot[] {
    const slots: DraftSlot[] = [];
    starts.forEach((startRaw, index) => {
        const start = toIsoTime(startRaw);

        if (!start) {
            return;
        }

        const end = toIsoTime(ends[index]) ?? start;
        slots.push({ start, end });
    });

    return slots;
}

function labelOf(line: string): Label | null {
    // Longest first so "Note for Model" is not read as something shorter.
    for (const label of Object.values(Label).sort((a, b) => b.length - a.length)) {
        if (`${line} `.startsWith(`${label} `)) {
            return label;
        }
    }

    return null;
}

/** Labelled values; a line without a label continues the previous value (multi-line notes). */
function readLabelled(lines: readonly string[]): Map<Label, string> {
    const values = new Map<Label, string>();
    let current: Label | null = null;

    for (const line of lines) {
        const label = labelOf(line);

        if (label) {
            current = label;
            const value = line.slice(label.length).trim();

            if (value) {
                values.set(label, value);
            }
        } else if (current) {
            const previous = values.get(current);
            values.set(current, previous ? `${previous}\n${line}` : line);
        }
    }

    return values;
}
