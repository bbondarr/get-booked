// Records for ResearchBrand (D3, D14, D18, D21, D34).

export enum FollowersSource {
    /** Approximate, read from search results (D14). */
    Search = "search",
    Apify = "apify",
}

export interface InstagramFollowers {
    readonly count: number;
    readonly source: FollowersSource;
    readonly asOf: Date;
}

export enum CompanyKind {
    Brand = "brand",
    /** Includes production companies: whoever books models for other companies (D30). */
    CastingAgency = "casting_agency",
}

/** A consumer brand that a parent company owns and sells under. */
export interface OwnBrand {
    readonly name: string;
    /** Official site, http(s). */
    readonly website: string | null;
}

/** What the research agent found out. null = not found; never guessed. */
export interface BrandFacts {
    readonly companyKind: CompanyKind;
    /** For a casting agency: the biggest brands it has cast for, at most MAX_CAST_FOR. Empty for a brand. */
    readonly castsFor: readonly string[];
    /** For a parent company that sells under other names: those brands, at most MAX_OWN_BRANDS. Else empty. */
    readonly ownBrands: readonly OwnBrand[];
    /** How to say the name, for an English speaker, e.g. "ROHS-soh preh-TSYOH-zoh". */
    readonly pronunciation: string | null;
    readonly foundedYear: number | null;
    /** Who it caters to: the customer (who, style, price level); for an agency, the kind of clients. */
    readonly audience: string | null;
    readonly specialisation: string | null;
    /** Official site, http(s). */
    readonly website: string | null;
    /** Without the "@". */
    readonly instagramHandle: string | null;
    readonly instagramFollowers: InstagramFollowers | null;
}

export const MAX_CAST_FOR = 6;
export const MAX_OWN_BRANDS = 6;

export enum PhotoKind {
    Ecomm = "ecomm",
    Campaign = "campaign",
    /** Neither; never shown to the model. */
    Other = "other",
}

export type BrandPhotoKind = Exclude<PhotoKind, PhotoKind.Other>;

export interface BrandPhoto {
    readonly url: string;
    readonly kind: BrandPhotoKind;
    /** Set when the photo comes from one of the company's own brands (D38). */
    readonly ownBrand?: string;
}

export interface BrandResearch {
    readonly facts: BrandFacts;
    /** Empty = the site has no usable photos; null = the photo step failed and is tried again next time. */
    readonly photos: readonly BrandPhoto[] | null;
}

export interface ResearchedBrand {
    readonly id: string;
    readonly name: string;
    readonly research: BrandResearch | null;
    readonly researchedAt: Date | null;
}

/** A brand's own public Instagram account. */
export interface InstagramProfile {
    readonly followers: number | null;
    /** Images of the latest posts, best candidates first. The addresses expire after some days. */
    readonly photoUrls: readonly string[];
}

export enum PhotoSource {
    ProductPage = "product_page",
    CampaignPage = "campaign_page",
    Instagram = "instagram",
}

/** An image published by the brand that is large enough to send. */
export interface PhotoCandidate {
    readonly url: string;
    /** Where it was found; a hint only. */
    readonly foundOn: PhotoSource;
    /** Small JPEG for the vision check. */
    readonly preview: Uint8Array;
}

export interface PhotoLabel {
    readonly url: string;
    readonly kind: PhotoKind;
    readonly personVisible: boolean;
}

/** Links to show the model. null = not found. */
export interface BrandLinks {
    readonly instagram: string | null;
    readonly officialSite: string | null;
}

export interface BrandResearchResult {
    readonly brandId: string;
    readonly brandName: string;
    /** true when the research was reused (D21). */
    readonly fromCache: boolean;
    readonly links: BrandLinks;
    readonly research: BrandResearch;
}
