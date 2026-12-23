import {
    CastingDraft,
    CastingFormat,
    DraftSlot,
} from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { failer, TITLE_WORD, toIsoDate, toIsoTime, toLines, withoutLetterhead } from "./fashionText.js";

// Day plan PDF: every casting of one model on one day (D20, D29). No booker, contact or build date.
// Text layer as pdf-parse returns it; the FASHION letterhead comes last:
//
//   <MODEL NAME> DAY PLAN 13/11/2026
//   REQUEST from 13/11/2026 to 13/11/2026 - 09:00 -> 09:00 - for <client> - ask <name>
//   Place: <address>
//   <more address lines, e.g. "buzzer 8">
//   Note: <free text, may span lines>
//   REQUEST from ... - 10:30 -> 12:45 - - 14:30 -> 16:45 - for <client> - ask <name>   ← two slots (D19)
//   ...
//   FASHION / address / dd/mm/yyyy Pag. 1

const HEADER = /^(.+?)\s+DAY PLAN\s+(\d{2}\/\d{2}\/\d{4})$/;
const ENTRY = /^(REQUEST|CASTING)\s+from\s+(\d{2}\/\d{2}\/\d{4})\s+to\s+(\d{2}\/\d{2}\/\d{4})\s+-\s+(.*)$/;
const SLOT = /(\d{1,2}[:.]\d{2})\s*->\s*(\d{1,2}[:.]\d{2})/g;

export function isFashionDayPlan(lines: readonly string[]): boolean {
    return HEADER.test(lines[0] ?? "");
}

export function parseFashionDayPlanText(text: string): CastingDraft[] {
    const fail = failer("day plan");
    const lines = withoutLetterhead(toLines(text));

    const header = HEADER.exec(lines[0] ?? "") ?? fail('first line is not "<name> DAY PLAN dd/mm/yyyy"');
    const modelNameOnPdf = (header[1] ?? "").trim();

    // Split into entries: each starts at a REQUEST/CASTING line.
    const entries: string[][] = [];

    for (const line of lines.slice(1)) {
        if (ENTRY.test(line)) {
            entries.push([line]);
        } else if (entries.length > 0) {
            entries[entries.length - 1]?.push(line);
        } else {
            fail(`unexpected line before the first casting: "${line}"`);
        }
    }

    if (entries.length === 0) {
        fail("no castings listed");
    }

    return entries.map((entry, index) =>
        parseEntry(entry, modelNameOnPdf, (reason) => fail(`casting ${index + 1}: ${reason}`))
    );
}

function parseEntry(entry: readonly string[], modelNameOnPdf: string, fail: (reason: string) => never): CastingDraft {
    const [title = "", ...rest] = entry;
    const match = ENTRY.exec(title) ?? fail("unreadable title line");
    const [, titleWord = "", fromRaw, toRaw, tail = ""] = match;

    if (!TITLE_WORD.test(titleWord)) {
        fail(`unknown title "${titleWord}"`);
    }

    // tail: "<slots> - for <client> - ask <name>"; "ask" may be empty or missing.
    const forAt = tail.search(/(?:^|\s)-?\s*for\s/);

    if (forAt < 0) {
        fail('no "for <client>"');
    }

    const slotsPart = tail.slice(0, forAt);
    const afterFor = tail.slice(forAt).replace(/^\s*-?\s*for\s+/, "");
    const [clientRaw = "", askRaw] = afterFor.split(/\s+-\s+ask(?:\s+|$)/);
    const client = clientRaw.replace(/\s+-\s*$/, "").trim() || fail("empty client");

    const slots: DraftSlot[] = [...slotsPart.matchAll(SLOT)].flatMap(([, start, end]) => {
        const s = toIsoTime(start);

        return s ? [{ start: s, end: toIsoTime(end) ?? s }] : [];
    });

    if (slots.length === 0) {
        fail("no time slot");
    }

    const dateFrom = toIsoDate(fromRaw) ?? fail(`bad from date "${fromRaw ?? ""}"`);
    const dateTo = toIsoDate(toRaw) ?? fail(`bad to date "${toRaw ?? ""}"`);
    const { address, note } = readPlaceAndNote(rest);

    return {
        format: CastingFormat.DayPlan,
        modelNameOnPdf,
        bookerName: null,
        dateFrom,
        dateTo,
        slots,
        address: address || fail("empty Place"),
        client,
        contact: null,
        askFor: askRaw?.trim() || null,
        note,
        builtAt: null,
    };
}

enum Section {
    Place = "place",
    Note = "note",
}

/** `Place: X` + following lines until `Note:`; `Note: Y` + following lines. */
function readPlaceAndNote(lines: readonly string[]): { address: string; note: string | null } {
    const place: string[] = [];
    const note: string[] = [];
    let current: Section | null = null;

    for (const line of lines) {
        if (line.startsWith("Place:")) {
            current = Section.Place;
            const value = line.slice("Place:".length).trim();

            if (value) {
                place.push(value);
            }
        } else if (line.startsWith("Note:")) {
            current = Section.Note;
            const value = line.slice("Note:".length).trim();

            if (value) {
                note.push(value);
            }
        } else if (current === Section.Place) {
            place.push(line);
        } else if (current === Section.Note) {
            note.push(line);
        }
    }

    return { address: place.join(", "), note: note.length > 0 ? note.join("\n") : null };
}
