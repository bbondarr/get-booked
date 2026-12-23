// Invented fashionmodel.it PDFs with the line layout of the real ones (booking PDF and day plan, D20, D29).

const LETTERHEAD = [
    "FASHION",
    "via Prova, 1 - 20100 - Milano - MI - Italy Phone 0039-02-000000",
    "Fax 0039-02-0000000",
    "17/12/2026 Pag. 1",
];

export enum PdfTitle {
    Request = "REQUEST",
    Casting = "CASTING",
}

export interface BookingLinesInput {
    readonly title?: PdfTitle;
    readonly model?: string;
    readonly from?: string;
    readonly to?: string;
    /** `[start, end]` pairs: Time 1, Time 2. */
    readonly times?: readonly (readonly [string, string])[];
    readonly address?: readonly string[];
    readonly client?: string;
    readonly contact?: string;
    readonly askFor?: string;
    readonly note?: readonly string[];
    readonly builtAt?: string;
    readonly booker?: string;
}

export function bookingLines(input: BookingLinesInput = {}): string[] {
    const times = input.times ?? [["14:00", "14:30"]];
    const from = input.from ?? "21/12/2026";
    const [firstNote = "", ...moreNote] = input.note ?? ["request rossoprezioso"];

    return [
        ...LETTERHEAD,
        `${input.title ?? PdfTitle.Request} Agenzie e Modelle/i ${input.booker ?? "tina"}`,
        `For ${input.model ?? "Test M."}`,
        "Date Time 1 Time 2",
        [`From: ${from}`, ...times.map(([start]) => `From: ${start}`), "UNCHECKED"].join(" "),
        [`To: ${input.to ?? from}`, ...times.map(([, end]) => `To: ${end}`), "UNLOCKED"].join(" "),
        "Place",
        ...(input.address ?? ["Piazza Prova 1"]),
        `CLIENT ${input.client ?? "MDP SRL"}`.trim(),
        `Contact ${input.contact ?? ""}`.trim(),
        `Ask For ${input.askFor ?? ""}`.trim(),
        `Note for Model ${firstNote}`.trim(),
        ...moreNote,
        `BUILD INFORMATION Date: ${input.builtAt ?? "17/12/2026 14:27"} Booker: ${input.booker ?? "tina"} Group: Agenzie e Modelle/i`,
    ];
}

/** Two castings: one with an arrival time only, one with two slots. */
export function dayPlanLines(): string[] {
    return [
        "Test M. DAY PLAN 13/11/2026",
        "REQUEST from 13/11/2026 to 13/11/2026 - 09:00 -> 09:00 - for ACME CASTING - ask Giulia",
        "Place: via Prova 4",
        "buzzer 8",
        "Note: book and heels",
        "REQUEST from 13/11/2026 to 13/11/2026 - 10:30 -> 12:45 - - 14:30 -> 16:45 - for VELA - ask Anna",
        "Place: c.so Prova 35",
        "second floor",
        "Note: clean face",
        "black clothes",
        ...LETTERHEAD,
    ];
}

/** Lines → the text layer pdf-parse returns for a one-page PDF. */
export function asTextLayer(lines: readonly string[]): string {
    return `${lines.join("\n")}\n\n-- 1 of 1 --\n\n`;
}
