import { FASHION_TEMPLATE } from "../BookingPdf/fashionText.js";
import type { Database } from "./createPrismaClient.js";

// M1 seed: the one agency (D20) and one model (D5). The model's name is passed in,
// never hard-coded, because it is personal data.

export const FASHION_AGENCY = {
    name: "Fashion", // PDF header
    emailDomain: "fashionmodel.it",
    template: FASHION_TEMPLATE,
} as const;

export interface SeedInput {
    readonly modelName: string;
    readonly timezone: string;
    readonly language: string;
}

export interface SeedResult {
    readonly agencyId: string;
    readonly modelId: string;
    readonly modelCreated: boolean;
}

export async function seedReferenceData(db: Database, input: SeedInput): Promise<SeedResult> {
    const agency = await db.agency.upsert({
        where: { emailDomain: FASHION_AGENCY.emailDomain },
        create: FASHION_AGENCY,
        update: { name: FASHION_AGENCY.name, template: FASHION_AGENCY.template },
        select: { id: true },
    });

    // models.name is not unique (two models may share a name); re-running the seed reuses the first match.
    const existing = await db.fashionModel.findFirst({
        where: { name: input.modelName },
        orderBy: { createdAt: "asc" },
        select: { id: true },
    });

    if (existing) {
        await db.fashionModel.update({
            where: { id: existing.id },
            data: { timezone: input.timezone, language: input.language },
        });

        return { agencyId: agency.id, modelId: existing.id, modelCreated: false };
    }

    const model = await db.fashionModel.create({
        data: { name: input.modelName, timezone: input.timezone, language: input.language },
        select: { id: true },
    });

    return { agencyId: agency.id, modelId: model.id, modelCreated: true };
}
