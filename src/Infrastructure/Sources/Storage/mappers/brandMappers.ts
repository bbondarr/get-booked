import { z } from "zod";
import {
    CompanyKind,
    FollowersSource,
    PhotoKind,
    BrandResearch,
    ResearchedBrand,
} from "../../../../CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { Brand as BrandRow } from "../generated/prisma/client.js";

// `brands.research` JSON ↔ clean records (D21, D26). Dates are ISO strings in the JSON.

const text = z.string().nullable();

const BrandResearchSchema = z.object({
    facts: z.object({
        companyKind: z.enum(CompanyKind),
        castsFor: z.array(z.string()),
        // Added in D38; older research is still good without it.
        ownBrands: z.array(z.object({ name: z.string(), website: text })).default([]),
        pronunciation: text,
        foundedYear: z.number().nullable(),
        audience: text,
        specialisation: text,
        website: text,
        instagramHandle: text,
        instagramFollowers: z
            .object({
                count: z.number(),
                source: z.enum(FollowersSource),
                asOf: z.iso.datetime().transform((value) => new Date(value)),
            })
            .nullable(),
    }),
    photos: z
        .array(
            z.object({
                url: z.string(),
                kind: z.enum([PhotoKind.Ecomm, PhotoKind.Campaign]),
                ownBrand: z.string().exactOptional(),
            })
        )
        .nullable(),
});

/** Research in an unknown shape (e.g. from an older version) reads as none, so the brand is researched again. */
export function toResearchedBrand(row: BrandRow): ResearchedBrand {
    const research = BrandResearchSchema.safeParse(row.research);

    return {
        id: row.id,
        name: row.name,
        research: research.success ? research.data : null,
        researchedAt: row.researchedAt,
    };
}

export function toResearchJson({ facts, photos }: BrandResearch) {
    const followers = facts.instagramFollowers;

    return {
        facts: {
            ...facts,
            ownBrands: facts.ownBrands.map((brand) => ({ ...brand })),
            instagramFollowers: followers && { ...followers, asOf: followers.asOf.toISOString() },
        },
        photos: photos && photos.map((photo) => ({ ...photo })),
    };
}
