import { LoggerInterface } from "../../Shared/Contract/logger.contracts.js";
import {
    BrandPhotoLabellerInterface,
    BrandResearcherInterface,
    BrandImagesInterface,
    BrandStoreInterface,
    InstagramProfilesInterface,
} from "./researchBrand.contracts.js";
import {
    BrandNotFoundException,
    BrandNotIdentifiedException,
    InstagramUnavailableError,
} from "./researchBrand.exceptions.js";
import {
    BrandFacts,
    BrandPhoto,
    BrandPhotoKind,
    BrandResearch,
    BrandResearchResult,
    FollowersSource,
    InstagramProfile,
    OwnBrand,
    PhotoCandidate,
    PhotoKind,
    PhotoLabel,
    PhotoSource,
    ResearchedBrand,
} from "./researchBrand.types.js";

export const RESEARCH_MAX_AGE_DAYS = 90;
const PHOTOS_PER_KIND = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Facts and reference photos for one brand (D3, D18, M5), reused for 90 days (D21).
 * Followers come from the Instagram account when it can be read, else from the research (D14).
 * Photos come from the brand's site; then, for a parent company, from its own brands' sites (D38);
 * then from its Instagram posts, e.g. when the site refuses us (D35).
 * Reused photos are checked first; if any is gone, only the photo step runs again.
 * A failing photo step never loses the facts; failing research marks the brand failed and is thrown.
 */
export class ResearchBrandUseCase {
    constructor(
        private readonly researcher: BrandResearcherInterface,
        private readonly images: BrandImagesInterface,
        private readonly instagram: InstagramProfilesInterface,
        private readonly labeller: BrandPhotoLabellerInterface,
        private readonly store: BrandStoreInterface,
        private readonly logger: LoggerInterface
    ) {}

    /** `fresh` ignores stored research. */
    async execute(input: { readonly brandId: string; readonly fresh?: boolean }): Promise<BrandResearchResult> {
        const brand = await this.store.findBrand(input.brandId);

        if (!brand) {
            throw new BrandNotFoundException(input.brandId);
        }

        const { research, researchedAt } = brand;

        if (!input.fresh && research && researchedAt && this.isFresh(researchedAt)) {
            this.logger.info("Reusing brand research", { brand: brand.name, researchedAt });
            const photos = await this.refreshPhotos(brand, research, researchedAt);

            return result(brand, true, { ...research, photos });
        }

        await this.store.markResearchRunning(brand.id);

        return result(brand, false, await this.researchFromScratch(brand));
    }

    private isFresh(researchedAt: Date): boolean {
        return new Date().getTime() - researchedAt.getTime() < RESEARCH_MAX_AGE_DAYS * DAY_MS;
    }

    private async researchFromScratch(brand: ResearchedBrand): Promise<BrandResearch> {
        try {
            const found = await this.researcher.research(brand.name);

            if (!found) {
                throw new BrandNotIdentifiedException(brand.name);
            }

            // Read once, used for both followers and photos.
            const profile = this.readInstagram(found);
            const facts = await this.withExactFollowers(found, profile);
            const photos = await this.findPhotos(brand.name, facts, profile);
            const research = { facts, photos };

            await this.store.saveResearch(brand.id, research, new Date());
            this.logger.info("Brand researched", { brand: brand.name, photos: photos?.length ?? null });

            return research;
        } catch (error) {
            await this.store.markResearchFailed(brand.id);

            throw error;
        }
    }

    private async refreshPhotos(
        brand: ResearchedBrand,
        research: BrandResearch,
        researchedAt: Date
    ): Promise<readonly BrandPhoto[] | null> {
        const old = research.photos;
        const reachable: BrandPhoto[] = [];

        if (old) {
            const checks = await Promise.all(old.map((photo) => this.images.isImageReachable(photo.url)));
            reachable.push(...old.filter((_photo, index) => checks[index]));

            if (reachable.length === old.length) {
                return old;
            }
        }

        this.logger.info("Looking for photos again", {
            brand: brand.name,
            stored: old?.length ?? null,
            reachable: reachable.length,
        });
        const photos = await this.findPhotos(brand.name, research.facts);

        if (!photos) {
            // Not saved: the site may only be down for a moment.
            return old && reachable;
        }

        // Same researchedAt: the facts are as old as before.
        await this.store.saveResearch(brand.id, { ...research, photos }, researchedAt);

        return photos;
    }

    /**
     * null when nothing was found and a source failed, so it is worth trying again.
     * Without `profile`, Instagram is read only when the sites have too few photos.
     */
    private async findPhotos(
        brandName: string,
        facts: BrandFacts,
        profile?: Promise<InstagramProfile | null>
    ): Promise<readonly BrandPhoto[] | null> {
        const siteLabels = await this.labelSite(brandName, facts.website);
        const fromSite = pickPhotos(siteLabels ?? []);

        if (isComplete(fromSite)) {
            return fromSite;
        }

        const ownBrandPhotos = await this.findOwnBrandPhotos(facts.ownBrands);
        const fromSites = fillUp(fromSite, ownBrandPhotos.photos);

        if (isComplete(fromSites)) {
            return fromSites;
        }

        const postLabels = await this.labelPosts(brandName, profile ?? this.readInstagram(facts));
        const photos = fillUp(fromSites, pickPhotos(postLabels ?? []));
        const sourceFailed = !siteLabels || !postLabels || ownBrandPhotos.failed;

        return photos.length === 0 && sourceFailed ? null : photos;
    }

    /** One brand after the other, so that the photos show as many of them as possible. */
    private async findOwnBrandPhotos(
        ownBrands: readonly OwnBrand[]
    ): Promise<{ readonly photos: readonly BrandPhoto[]; readonly failed: boolean }> {
        const perBrand = await Promise.all(
            ownBrands.map(async ({ name, website }) => {
                const labels = await this.labelSite(name, website);

                return labels && pickPhotos(labels).map((photo) => ({ ...photo, ownBrand: name }));
            })
        );

        return { photos: takeTurns(perBrand.map((photos) => photos ?? [])), failed: perBrand.includes(null) };
    }

    /** null when the site cannot be read or labelling fails. */
    private async labelSite(brandName: string, website: string | null): Promise<readonly PhotoLabel[] | null> {
        if (!website) {
            return [];
        }

        try {
            return await this.label(brandName, await this.images.collectPhotoCandidates(website));
        } catch (error) {
            this.logger.warning("Could not get photos from the site", { brand: brandName, website, error });

            return null;
        }
    }

    /** null when Instagram cannot be read or labelling fails. */
    private async labelPosts(
        brandName: string,
        profile: Promise<InstagramProfile | null>
    ): Promise<readonly PhotoLabel[] | null> {
        try {
            const urls = (await profile)?.photoUrls ?? [];

            return await this.label(brandName, await this.images.loadPhotoCandidates(urls, PhotoSource.Instagram));
        } catch (error) {
            this.logger.warning("Could not get photos from Instagram", { brand: brandName, error });

            return null;
        }
    }

    private async label(brandName: string, candidates: readonly PhotoCandidate[]): Promise<readonly PhotoLabel[]> {
        return candidates.length === 0 ? [] : this.labeller.label(brandName, candidates);
    }

    private async readInstagram(facts: BrandFacts): Promise<InstagramProfile | null> {
        return facts.instagramHandle ? this.instagram.read(facts.instagramHandle) : null;
    }

    /** Keeps the approximate count when the profile cannot be read. */
    private async withExactFollowers(
        facts: BrandFacts,
        profile: Promise<InstagramProfile | null>
    ): Promise<BrandFacts> {
        try {
            const count = (await profile)?.followers ?? null;

            return count === null
                ? facts
                : { ...facts, instagramFollowers: { count, source: FollowersSource.Apify, asOf: new Date() } };
        } catch (error) {
            if (!(error instanceof InstagramUnavailableError)) {
                throw error;
            }

            this.logger.warning("Using the approximate follower count", { error });

            return facts;
        }
    }
}

function pickPhotos(labels: readonly PhotoLabel[]): BrandPhoto[] {
    return [...pick(labels, PhotoKind.Ecomm), ...pick(labels, PhotoKind.Campaign)];
}

function isComplete(photos: readonly BrandPhoto[]): boolean {
    return photos.length === 2 * PHOTOS_PER_KIND;
}

/** Adds photos of each kind until there are enough, ecomm first. */
function fillUp(photos: readonly BrandPhoto[], more: readonly BrandPhoto[]): BrandPhoto[] {
    const all = [...photos, ...more];

    return ([PhotoKind.Ecomm, PhotoKind.Campaign] as const).flatMap((kind) =>
        all.filter((photo) => photo.kind === kind).slice(0, PHOTOS_PER_KIND)
    );
}

/** The first photo of each kind of every brand, then the second ones. Campaign photos start at another brand. */
function takeTurns(perBrand: readonly (readonly BrandPhoto[])[]): BrandPhoto[] {
    const turns = (kind: BrandPhotoKind, brands: readonly (readonly BrandPhoto[])[]): BrandPhoto[] => {
        const photos = brands.map((brand) => brand.filter((photo) => photo.kind === kind));

        return Array.from({ length: PHOTOS_PER_KIND }, (_, turn) => photos.flatMap((list) => list[turn] ?? [])).flat();
    };
    const shifted = [...perBrand.slice(PHOTOS_PER_KIND), ...perBrand.slice(0, PHOTOS_PER_KIND)];

    return [...turns(PhotoKind.Ecomm, perBrand), ...turns(PhotoKind.Campaign, shifted)];
}

/** Only photos with a person in them: the model wants to see how the brand shoots people (D18). */
function pick(labels: readonly PhotoLabel[], kind: BrandPhotoKind): BrandPhoto[] {
    return labels
        .filter((label) => label.kind === kind && label.personVisible)
        .slice(0, PHOTOS_PER_KIND)
        .map(({ url }) => ({ url, kind }));
}

function result(brand: ResearchedBrand, fromCache: boolean, research: BrandResearch): BrandResearchResult {
    const { instagramHandle, website } = research.facts;
    const links = {
        instagram: instagramHandle && `https://www.instagram.com/${instagramHandle}/`,
        officialSite: website,
    };

    return { brandId: brand.id, brandName: brand.name, fromCache, links, research };
}
