// Contracts owned by the use case (ts-usecase-002, D26); implemented in Infrastructure/Sources.

import type {
    BrandFacts,
    BrandResearch,
    InstagramProfile,
    PhotoCandidate,
    PhotoLabel,
    ResearchedBrand,
} from "./researchBrand.types.js";

export interface BrandResearcherInterface {
    /** Returns null when no such brand or company could be identified. */
    research(brandName: string): Promise<BrandFacts | null>;
}

/** Images the brand itself publishes: its website, and its own Instagram posts (D18, D35). */
export interface BrandImagesInterface {
    /** @throws when the site cannot be read. Empty when it has no usable images. */
    collectPhotoCandidates(website: string): Promise<readonly PhotoCandidate[]>;
    /** The images that load and are large enough. Never throws. */
    loadPhotoCandidates(
        urls: readonly string[],
        foundOn: PhotoCandidate["foundOn"]
    ): Promise<readonly PhotoCandidate[]>;
    /** Never throws. */
    isImageReachable(url: string): Promise<boolean>;
}

export interface InstagramProfilesInterface {
    /**
     * null when the account does not exist or profiles cannot be read in this setup.
     * @throws InstagramUnavailableError when reading fails.
     */
    read(handle: string): Promise<InstagramProfile | null>;
}

export interface BrandPhotoLabellerInterface {
    /** One label per candidate it could judge, in the candidates' order. */
    label(brandName: string, candidates: readonly PhotoCandidate[]): Promise<readonly PhotoLabel[]>;
}

export interface BrandStoreInterface {
    findBrand(brandId: string): Promise<ResearchedBrand | null>;
    markResearchRunning(brandId: string): Promise<void>;
    /** Keeps any earlier research. */
    markResearchFailed(brandId: string): Promise<void>;
    /** Replaces the research and marks it done. */
    saveResearch(brandId: string, research: BrandResearch, researchedAt: Date): Promise<void>;
}
