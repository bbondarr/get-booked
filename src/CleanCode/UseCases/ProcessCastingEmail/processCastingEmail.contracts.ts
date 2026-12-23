// Contracts owned by the use case (ts-usecase-002, D26); implemented in Infrastructure/Sources.

import type {
    Agency,
    FashionModel,
    IncomingCastingEmail,
    NewCasting,
    ParsedBookingDocument,
} from "./processCastingEmail.types.js";

export interface BookingDocumentParserInterface {
    /** @throws UnrecognisedBookingDocumentException when the PDF is none of the agency's formats. */
    parse(pdf: Uint8Array): Promise<ParsedBookingDocument>;
}

/**
 * Who the casting is for (D30): the brand named in the note, else the CLIENT itself.
 * Brand and casting agency are one entity for now, so there is always an answer.
 */
export interface BrandResolverInterface {
    resolve(input: { readonly client: string; readonly note: string | null }): Promise<{ readonly brandName: string }>;
}

/**
 * Same casting = same model, agency, client (case-insensitive), start date and first slot start (D11, D29).
 * No booker: day plans don't name one.
 */
export interface CastingMatchKey {
    readonly modelId: string;
    readonly agencyId: string;
    readonly client: string;
    readonly dateFrom: string;
    readonly firstSlotStartsAt: Date;
}

export interface CastingStoreInterface {
    findModel(modelId: string): Promise<FashionModel | null>;
    findAgencyByEmailDomain(domain: string): Promise<Agency | null>;
    /** Ids of the castings that this email created; null when the email was never stored. */
    findCastingsOfEmail(modelId: string, messageId: string): Promise<readonly string[] | null>;
    /** Active casting with the same match key, or null. Returns its id. */
    findMatchingCasting(key: CastingMatchKey): Promise<string | null>;
    /**
     * In one transaction: store the email, upsert booker and brand, insert the new castings with their slots.
     * Returns the casting ids in order.
     */
    recordEmail(email: IncomingCastingEmail, castings: readonly NewCasting[]): Promise<readonly string[]>;
}

/** Tells the next steps about new castings. The same casting can be announced more than once. */
export interface CastingEventsPublisherInterface {
    /** Resolves only once the event cannot get lost any more. */
    castingCreated(casting: { readonly castingId: string }): Promise<void>;
}
