import {
    BrandFacts,
    BrandResearch,
    CompanyKind,
    FollowersSource,
    PhotoKind,
} from "../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";

// Valid defaults for an invented brand; each test overrides only what it is about.

export function brandFacts(overrides: Partial<BrandFacts> = {}): BrandFacts {
    return {
        companyKind: CompanyKind.Brand,
        castsFor: [],
        ownBrands: [],
        pronunciation: "VEH-lah",
        foundedYear: 1998,
        audience: "Women who sail",
        specialisation: "Linen knitwear",
        website: "https://vela.example/",
        instagramHandle: "vela",
        instagramFollowers: { count: 12_300, source: FollowersSource.Search, asOf: new Date("2026-12-01T10:00:00Z") },
        ...overrides,
    };
}

export function brandResearch(overrides: Partial<BrandResearch> = {}): BrandResearch {
    return {
        facts: brandFacts(),
        photos: [
            { url: "https://vela.example/shop.jpg", kind: PhotoKind.Ecomm },
            { url: "https://vela.example/summer.jpg", kind: PhotoKind.Campaign },
        ],
        ...overrides,
    };
}

/** Claude's JSON answer for the same brand. */
export const extractedFacts = {
    identified: true,
    company_kind: "brand",
    casts_for: [] as string[],
    own_brands: [] as { name: string; website: string | null }[],
    pronunciation: "VEH-lah",
    founded_year: 1998,
    audience: "Women who sail",
    specialisation: "Linen knitwear",
    website: "https://vela.example",
    instagram_handle: "@Vela",
    instagram_followers: 12_300,
};
