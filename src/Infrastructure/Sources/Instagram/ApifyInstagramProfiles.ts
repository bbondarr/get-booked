import { z } from "zod";
import type { InstagramProfilesInterface } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.contracts.js";
import { InstagramUnavailableError } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.exceptions.js";
import type { InstagramProfile } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.types.js";

// Exact followers and latest posts of a public account, through Apify's own Instagram Profile Scraper (D14, D35).
// About $0.0026 per profile on the free plan (checked 2026-12-22).

const RUN_URL = "https://api.apify.com/v2/acts/apify~instagram-profile-scraper/run-sync-get-dataset-items";
const TIMEOUT_SECONDS = 120;
const MAX_CHARGE_USD = 0.02;

const ProfilesSchema = z.array(
    z.object({
        username: z.string().optional(),
        followersCount: z.number().optional(),
        latestPosts: z.array(z.object({ type: z.string().optional(), displayUrl: z.string().optional() })).default([]),
    })
);

export class ApifyInstagramProfiles implements InstagramProfilesInterface {
    constructor(
        private readonly token: string,
        private readonly fetchImpl: typeof fetch = fetch
    ) { }

    async read(handle: string): Promise<InstagramProfile | null> {
        let profiles: z.infer<typeof ProfilesSchema>;

        try {
            profiles = await this.scrape(handle)
        }
        catch (error) {
            throw new InstagramUnavailableError(handle, error);
        };

        const profile = profiles.find((item) => item.username?.toLowerCase() === handle.toLowerCase());

        if (!profile) {
            return null;
        }

        // Photos before video covers, which often carry text. Sorting keeps newest first within each group.
        const posts = profile.latestPosts.toSorted((a, b) => Number(a.type === "Video") - Number(b.type === "Video"));

        return {
            followers: profile.followersCount ?? null,
            photoUrls: posts.flatMap((post) => post.displayUrl ?? []),
        };
    }

    private async scrape(handle: string): Promise<z.infer<typeof ProfilesSchema>> {
        const url = `${RUN_URL}?timeout=${TIMEOUT_SECONDS}&maxTotalChargeUsd=${MAX_CHARGE_USD}`;
        const response = await this.fetchImpl(url, {
            method: "POST",
            headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
            body: JSON.stringify({ usernames: [handle] }),
            signal: AbortSignal.timeout((TIMEOUT_SECONDS + 10) * 1000),
        });

        if (!response.ok) {
            throw new Error(`Apify answered ${response.status}`);
        }

        return ProfilesSchema.parse(await response.json());
    }
}

/** Without APIFY_TOKEN: followers come from web search only, photos from the brand's site only. */
export class NoInstagramProfiles implements InstagramProfilesInterface {
    read(): Promise<null> {
        return Promise.resolve(null);
    }
}
