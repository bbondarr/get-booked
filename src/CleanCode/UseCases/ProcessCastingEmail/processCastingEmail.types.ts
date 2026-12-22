// Records for ProcessCastingEmail (D26 relaxed: plain types where no runtime identity is needed).

/** One alternative time window, wall-clock in the model's timezone (D19). `HH:MM`. */
export interface DraftSlot {
    readonly start: string;
    readonly end: string;
}

/** One casting as a PDF states it, before any interpretation or storage (D7, D20, D29). */
export interface CastingDraft {
    /** Which PDF layout it came from: a booking PDF (one casting) or a day plan (several). Same data either way. */
    readonly format: "booking" | "day_plan";
    /** Name printed on the PDF. Kept for logging only, never matched on. */
    readonly modelNameOnPdf: string;
    /** null for day plans, which name no booker; shown as such. */
    readonly bookerName: string | null;
    /** `YYYY-MM-DD` */
    readonly dateFrom: string;
    readonly dateTo: string;
    readonly slots: readonly DraftSlot[];
    readonly address: string;
    readonly client: string;
    readonly contact: string | null;
    readonly askFor: string | null;
    /** Free text exactly as written on the PDF. */
    readonly note: string | null;
    /** BUILD INFORMATION date, local `YYYY-MM-DDTHH:MM`; null for day plans. */
    readonly builtAt: string | null;
}

/** Everything one PDF contains. */
export interface ParsedBookingDocument {
    /** Parser family that read it; must match `agencies.template`. */
    readonly template: string;
    readonly castings: readonly CastingDraft[];
}

export interface FashionModel {
    readonly id: string;
    readonly name: string;
    readonly timezone: string;
    readonly language: string;
}

export interface Agency {
    readonly id: string;
    readonly name: string;
    readonly emailDomain: string;
    readonly template: string;
}

export interface IncomingCastingEmail {
    readonly modelId: string;
    /** Unique per mailbox (N1). The CLI uses `file:<sha256>`. */
    readonly messageId: string;
    readonly fromAddress: string;
    readonly subject: string;
    readonly body: string;
    readonly receivedAt: Date;
    readonly pdf: { readonly filename: string; readonly bytes: Uint8Array };
}

export interface CastingSlot {
    readonly slotNo: number;
    readonly startsAt: Date;
    readonly endsAt: Date;
}

export interface NewCasting {
    readonly modelId: string;
    readonly agencyId: string;
    readonly bookerName: string | null;
    /** Brand or casting agency (one entity, D30), upserted by normalized name. */
    readonly brand: { readonly name: string; readonly normalizedName: string };
    readonly dateFrom: string;
    readonly dateTo: string;
    readonly address: string;
    readonly client: string;
    readonly contact: string | null;
    readonly askFor: string | null;
    readonly note: string | null;
    readonly pdfBuiltAt: Date | null;
    readonly slots: readonly CastingSlot[];
}

/** What happened to one casting in the PDF (D11, D29). Changes never arrive by PDF, so a match is a duplicate. */
export type CastingOutcome =
    | { readonly effect: "created"; readonly castingId: string; readonly brand: string }
    | { readonly effect: "duplicate"; readonly castingId: string };
