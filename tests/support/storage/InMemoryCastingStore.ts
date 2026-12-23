import { randomUUID } from "node:crypto";
import type {
    CastingMatchKey,
    CastingStoreInterface,
} from "../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.contracts.js";
import type {
    Agency,
    FashionModel,
    IncomingCastingEmail,
    NewCasting,
} from "../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";

/** Same guarantees as PrismaCastingStore (ts-storage-008); both run castingStoreContract. */
export class InMemoryCastingStore implements CastingStoreInterface {
    readonly castings = new Map<string, NewCasting>();
    readonly emails: IncomingCastingEmail[] = [];
    private readonly castingsOfEmail = new Map<IncomingCastingEmail, readonly string[]>();

    constructor(
        private readonly models: readonly FashionModel[],
        private readonly agencies: readonly Agency[]
    ) {}

    findModel(modelId: string): Promise<FashionModel | null> {
        return Promise.resolve(this.models.find((model) => model.id === modelId) ?? null);
    }

    findAgencyByEmailDomain(domain: string): Promise<Agency | null> {
        return Promise.resolve(this.agencies.find((agency) => agency.emailDomain === domain) ?? null);
    }

    findCastingsOfEmail(modelId: string, messageId: string): Promise<readonly string[] | null> {
        const email = this.emails.find((e) => e.modelId === modelId && e.messageId === messageId);

        return Promise.resolve(email ? (this.castingsOfEmail.get(email) ?? []) : null);
    }

    findMatchingCasting(key: CastingMatchKey): Promise<string | null> {
        for (const [id, casting] of this.castings) {
            if (
                casting.modelId === key.modelId &&
                casting.agencyId === key.agencyId &&
                casting.client.toLowerCase() === key.client.trim().toLowerCase() &&
                casting.dateFrom === key.dateFrom &&
                casting.slots.some((s) => s.slotNo === 1 && s.startsAt.getTime() === key.firstSlotStartsAt.getTime())
            ) {
                return Promise.resolve(id);
            }
        }

        return Promise.resolve(null);
    }

    async recordEmail(email: IncomingCastingEmail, castings: readonly NewCasting[]): Promise<readonly string[]> {
        if (await this.findCastingsOfEmail(email.modelId, email.messageId)) {
            throw new Error(`Email ${email.messageId} is already stored`);
        }

        // Validate before changing anything: all or nothing, like the real transaction.
        for (const { agencyId } of castings) {
            if (!this.agencies.some((agency) => agency.id === agencyId)) {
                throw new Error(`Agency ${agencyId} does not exist`);
            }
        }

        this.emails.push(email);

        const ids = castings.map((casting) => {
            const id = randomUUID();
            this.castings.set(id, casting);

            return id;
        });
        this.castingsOfEmail.set(email, ids);

        return ids;
    }
}
