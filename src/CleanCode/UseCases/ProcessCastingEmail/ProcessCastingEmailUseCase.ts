import { LoggerInterface } from "../../Shared/Contract/logger.contracts.js";
import { normalizeBrandName } from "../../Shared/Domain/brandName.js";
import { localToInstant } from "../../Shared/Domain/localTime.js";
import {
    BookingDocumentParserInterface,
    BrandResolverInterface,
    CastingEventsPublisherInterface,
    CastingStoreInterface,
} from "./processCastingEmail.contracts.js";
import {
    ModelNotFoundException,
    UnknownAgencyException,
    UnrecognisedBookingDocumentException,
} from "./processCastingEmail.exceptions.js";
import {
    CastingDraft,
    CastingEffect,
    CastingOutcome,
    CastingSlot,
    FashionModel,
    IncomingCastingEmail,
    NewCasting,
} from "./processCastingEmail.types.js";

/**
 * One casting email → the castings its PDF lists (D7, D11, D29, M1).
 * A booking PDF holds one casting, a day plan several. Per casting: match an existing one
 * (→ duplicate, casting untouched) or resolve its brand and create it (D30).
 * Returns one outcome per casting in the PDF; empty when the email was already processed (D33).
 * Everything is written in one transaction, so a failure leaves the email unprocessed and retryable.
 * New castings are announced after that. If announcing fails, the retry finds the stored email and announces them again.
 */
export class ProcessCastingEmailUseCase {
    constructor(
        private readonly parser: BookingDocumentParserInterface,
        private readonly brandResolver: BrandResolverInterface,
        private readonly store: CastingStoreInterface,
        private readonly publisher: CastingEventsPublisherInterface,
        private readonly logger: LoggerInterface
    ) {}

    async execute(email: IncomingCastingEmail): Promise<readonly CastingOutcome[]> {
        const logger = this.logger.withContext({ modelId: email.modelId, messageId: email.messageId });

        const model = await this.store.findModel(email.modelId);

        if (!model) {
            throw new ModelNotFoundException(email.modelId);
        }

        const domain = emailDomain(email.fromAddress);
        const agency = await this.store.findAgencyByEmailDomain(domain);

        if (!agency) {
            throw new UnknownAgencyException(domain);
        }

        const storedIds = await this.store.findCastingsOfEmail(model.id, email.messageId);

        if (storedIds) {
            logger.info("Email already processed");
            await this.announce(storedIds);

            return [];
        }

        const document = await this.parser.parse(email.pdf.bytes);

        if (document.template !== agency.template) {
            throw new UnrecognisedBookingDocumentException(
                `parsed as "${document.template}" but agency ${agency.name} uses "${agency.template}"`,
                document.template
            );
        }

        logger.debug("PDF parsed", { castings: document.castings.length, format: document.castings[0]?.format });

        const newCastings: NewCasting[] = [];
        /** One per casting in the PDF; ids of new castings are known only after storing them. */
        const outcomes: ((newIds: readonly string[]) => CastingOutcome)[] = [];
        /** Match key → index in `newCastings`, so a casting listed twice in this PDF is stored once (D29). */
        const newByKey = new Map<string, number>();

        for (const draft of document.castings) {
            const slots = this.toSlots(draft, model.timezone);
            const firstSlot = slots[0];
            const keyInPdf = matchKeyInPdf(draft, firstSlot);
            const repeated = newByKey.get(keyInPdf);

            if (repeated !== undefined) {
                outcomes.push((newIds) => ({ effect: CastingEffect.Duplicate, castingId: newIds[repeated] ?? "" }));
                continue;
            }

            const existingId = firstSlot
                ? await this.store.findMatchingCasting({
                      modelId: model.id,
                      agencyId: agency.id,
                      client: draft.client,
                      dateFrom: draft.dateFrom,
                      firstSlotStartsAt: firstSlot.startsAt,
                  })
                : null;

            if (existingId) {
                outcomes.push(() => ({ effect: CastingEffect.Duplicate, castingId: existingId }));
                continue;
            }

            const casting = await this.newCasting(model, agency.id, draft, slots);
            const index = newCastings.length;
            newCastings.push(casting);
            newByKey.set(keyInPdf, index);
            outcomes.push((newIds) => ({
                effect: CastingEffect.Created,
                castingId: newIds[index] ?? "",
                brand: casting.brand.name,
            }));
        }

        // Also without new castings: the stored email is what stops it from being processed again.
        const newIds = await this.store.recordEmail(email, newCastings);
        const castings = outcomes.map((outcome) => outcome(newIds));

        logger.info("Email processed", {
            created: castings.filter((c) => c.effect === CastingEffect.Created).length,
            duplicates: castings.filter((c) => c.effect === CastingEffect.Duplicate).length,
        });

        await this.announce(newIds);

        return castings;
    }

    private async announce(castingIds: readonly string[]): Promise<void> {
        for (const castingId of castingIds) {
            await this.publisher.castingCreated({ castingId });
        }
    }

    private async newCasting(
        model: FashionModel,
        agencyId: string,
        draft: CastingDraft,
        slots: readonly CastingSlot[]
    ): Promise<NewCasting> {
        const { brandName } = await this.brandResolver.resolve({ client: draft.client, note: draft.note });
        // A resolver answer with no letters or digits falls back to the CLIENT, which always has some.
        const name = normalizeBrandName(brandName) ? brandName.trim() : draft.client.trim();

        return {
            modelId: model.id,
            agencyId,
            bookerName: draft.bookerName,
            brand: { name, normalizedName: normalizeBrandName(name) },
            dateFrom: draft.dateFrom,
            dateTo: draft.dateTo,
            address: draft.address,
            client: draft.client,
            contact: draft.contact,
            askFor: draft.askFor,
            note: draft.note,
            pdfBuiltAt: draft.builtAt ? localToInstant(...splitLocal(draft.builtAt), model.timezone) : null,
            slots,
        };
    }

    private toSlots(draft: CastingDraft, timezone: string): CastingSlot[] {
        return draft.slots.map((slot, index) => ({
            slotNo: index + 1,
            startsAt: localToInstant(draft.dateFrom, slot.start, timezone),
            endsAt: localToInstant(draft.dateFrom, slot.end, timezone),
        }));
    }
}

/** CastingMatchKey within one PDF; model and agency are the same for all its castings. */
function matchKeyInPdf(draft: CastingDraft, firstSlot: CastingSlot | undefined): string {
    return JSON.stringify([draft.client.trim().toLowerCase(), draft.dateFrom, firstSlot?.startsAt.toISOString()]);
}

function emailDomain(address: string): string {
    const match = /@([^@>\s]+)>?\s*$/.exec(address.trim());

    return (match?.[1] ?? "").toLowerCase();
}

function splitLocal(local: string): [string, string] {
    const [date = "", time = ""] = local.split("T");

    return [date, time];
}
