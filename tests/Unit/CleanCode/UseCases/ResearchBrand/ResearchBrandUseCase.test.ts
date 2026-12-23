import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { ResearchBrandUseCase } from "../../../../../src/CleanCode/UseCases/ResearchBrand/ResearchBrandUseCase.js";
import {
    BrandPhotoLabellerInterface,
    BrandResearcherInterface,
    BrandImagesInterface,
    InstagramProfilesInterface,
} from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.contracts.js";
import {
    BrandNotFoundException,
    BrandNotIdentifiedException,
    InstagramUnavailableError,
} from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.exceptions.js";
import {
    FollowersSource,
    PhotoKind,
    PhotoLabel,
    PhotoSource,
    ResearchedBrand,
} from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { brandFacts, brandResearch } from "../../../../support/brandData.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { InMemoryBrandStore } from "../../../../support/storage/InMemoryBrandStore.js";

const NOW = new Date("2026-12-22T12:00:00Z");
const daysAgo = (days: number): Date => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
const candidate = {
    url: "https://vela.example/new.jpg",
    foundOn: PhotoSource.ProductPage,
    preview: new Uint8Array(),
} as const;
const label = (url: string, kind: PhotoLabel["kind"], personVisible = true): PhotoLabel => ({
    url,
    kind,
    personVisible,
});

describe("ResearchBrandUseCase", () => {
    const research = jest.fn<BrandResearcherInterface["research"]>();
    const collectPhotoCandidates = jest.fn<BrandImagesInterface["collectPhotoCandidates"]>();
    const loadPhotoCandidates = jest.fn<BrandImagesInterface["loadPhotoCandidates"]>();
    const isImageReachable = jest.fn<BrandImagesInterface["isImageReachable"]>();
    const readInstagram = jest.fn<InstagramProfilesInterface["read"]>();
    const labelPhotos = jest.fn<BrandPhotoLabellerInterface["label"]>();
    let store: InMemoryBrandStore;

    const setUp = (brand: Partial<ResearchedBrand> = {}): ResearchBrandUseCase => {
        store = new InMemoryBrandStore([{ id: "vela", name: "Vela", research: null, researchedAt: null, ...brand }]);

        return new ResearchBrandUseCase(
            { research },
            { collectPhotoCandidates, loadPhotoCandidates, isImageReachable },
            { read: readInstagram },
            { label: labelPhotos },
            store,
            new SilentLogger()
        );
    };

    beforeEach(() => {
        jest.useFakeTimers({ now: NOW });
        research.mockReset().mockResolvedValue(brandFacts());
        collectPhotoCandidates.mockReset().mockResolvedValue([candidate]);
        loadPhotoCandidates
            .mockReset()
            .mockImplementation((urls, foundOn) =>
                Promise.resolve(urls.map((url) => ({ url, foundOn, preview: new Uint8Array() })))
            );
        readInstagram.mockReset().mockResolvedValue(null);
        isImageReachable.mockReset().mockResolvedValue(true);
        labelPhotos.mockReset().mockResolvedValue([label(candidate.url, PhotoKind.Ecomm)]);
    });

    test("researches a new brand and stores facts and photos", async () => {
        const result = await setUp().execute({ brandId: "vela" });

        const expected = { facts: brandFacts(), photos: [{ url: candidate.url, kind: PhotoKind.Ecomm }] };
        expect(result).toEqual({
            brandId: "vela",
            brandName: "Vela",
            fromCache: false,
            links: { instagram: "https://www.instagram.com/vela/", officialSite: expected.facts.website },
            research: expected,
        });
        await expect(store.findBrand("vela")).resolves.toMatchObject({ research: expected, researchedAt: NOW });
        expect(store.statuses).toEqual(["running", "done"]);
    });

    test("picks the first two photos of each kind that show a person, ecomm first", async () => {
        labelPhotos.mockResolvedValue([
            label("c1", PhotoKind.Campaign),
            label("e1", PhotoKind.Ecomm, false),
            label("e2", PhotoKind.Ecomm),
            label("o1", PhotoKind.Other),
            label("c2", PhotoKind.Campaign),
            label("c3", PhotoKind.Campaign),
            label("e3", PhotoKind.Ecomm),
            label("e4", PhotoKind.Ecomm),
        ]);
        const { research: found } = await setUp().execute({ brandId: "vela" });
        expect(found.photos?.map((photo) => photo.url)).toEqual(["e2", "e3", "c1", "c2"]);
    });

    test("does not look for photos without an official website", async () => {
        research.mockResolvedValue(brandFacts({ website: null }));
        const { research: found } = await setUp().execute({ brandId: "vela" });
        expect(found.photos).toEqual([]);
        expect(collectPhotoCandidates).not.toHaveBeenCalled();
    });

    test("asks nobody about photos when the site has none", async () => {
        collectPhotoCandidates.mockResolvedValue([]);
        const { research: found } = await setUp().execute({ brandId: "vela" });
        expect(found.photos).toEqual([]);
        expect(labelPhotos).not.toHaveBeenCalled();
    });

    test("keeps the facts when the photo step fails, and tries only that step next time", async () => {
        const useCase = setUp();
        collectPhotoCandidates.mockRejectedValueOnce(new Error("site is down"));
        await expect(useCase.execute({ brandId: "vela" })).resolves.toMatchObject({ research: { photos: null } });

        await expect(useCase.execute({ brandId: "vela" })).resolves.toMatchObject({
            fromCache: true,
            research: { photos: [{ url: candidate.url }] },
        });
        expect(research).toHaveBeenCalledTimes(1);
    });

    test("reuses research younger than 90 days", async () => {
        const cached = brandResearch();
        const result = await setUp({ research: cached, researchedAt: daysAgo(89) }).execute({ brandId: "vela" });

        expect(result).toMatchObject({ fromCache: true, research: cached });
        expect(research).not.toHaveBeenCalled();
        expect(collectPhotoCandidates).not.toHaveBeenCalled();
        expect(store.statuses).toEqual([]);
    });

    test("researches again after 90 days", async () => {
        const useCase = setUp({ research: brandResearch(), researchedAt: daysAgo(90) });
        await expect(useCase.execute({ brandId: "vela" })).resolves.toMatchObject({ fromCache: false });
        expect(research).toHaveBeenCalledTimes(1);
    });

    test("replaces the photos when a stored one is gone, keeping the age of the facts", async () => {
        const researchedAt = daysAgo(10);
        const useCase = setUp({ research: brandResearch(), researchedAt });
        isImageReachable.mockResolvedValueOnce(false);

        const result = await useCase.execute({ brandId: "vela" });

        expect(result).toMatchObject({ fromCache: true, research: { photos: [{ url: candidate.url }] } });
        await expect(store.findBrand("vela")).resolves.toMatchObject({ research: result.research, researchedAt });
        expect(research).not.toHaveBeenCalled();
    });

    test("sends the photos that still work when new ones cannot be found, and changes nothing stored", async () => {
        const cached = brandResearch();
        const useCase = setUp({ research: cached, researchedAt: daysAgo(10) });
        isImageReachable.mockResolvedValueOnce(false);
        collectPhotoCandidates.mockRejectedValue(new Error("site is down"));

        await expect(useCase.execute({ brandId: "vela" })).resolves.toMatchObject({
            research: { photos: [{ url: "https://vela.example/summer.jpg" }] },
        });
        await expect(store.findBrand("vela")).resolves.toMatchObject({ research: cached });
    });

    test("researches again when asked to, however new the stored research is", async () => {
        const useCase = setUp({ research: brandResearch(), researchedAt: daysAgo(1) });
        await expect(useCase.execute({ brandId: "vela", fresh: true })).resolves.toMatchObject({ fromCache: false });
        expect(research).toHaveBeenCalledTimes(1);
    });

    describe("with a readable Instagram account", () => {
        beforeEach(() => {
            readInstagram.mockResolvedValue({ followers: 12_345, photoUrls: ["post1", "post2", "post3"] });
            labelPhotos.mockImplementation((_brand, candidates) =>
                Promise.resolve(
                    candidates.map(({ url }) =>
                        label(url, url.startsWith("post") ? PhotoKind.Campaign : PhotoKind.Ecomm)
                    )
                )
            );
        });

        test("uses the exact follower count", async () => {
            const { research: found } = await setUp().execute({ brandId: "vela" });
            expect(readInstagram).toHaveBeenCalledWith("vela");
            expect(found.facts.instagramFollowers).toEqual({ count: 12_345, source: FollowersSource.Apify, asOf: NOW });
        });

        test("fills missing photos with posts, site photos first", async () => {
            const { research: found } = await setUp().execute({ brandId: "vela" });
            expect(found.photos?.map((photo) => photo.url)).toEqual([candidate.url, "post1", "post2"]);
        });

        test("uses posts when the site refuses us", async () => {
            collectPhotoCandidates.mockRejectedValue(new Error("403"));
            const { research: found } = await setUp().execute({ brandId: "vela" });
            expect(found.photos?.map((photo) => photo.url)).toEqual(["post1", "post2"]);
        });

        test("leaves posts alone when the site has enough photos", async () => {
            labelPhotos.mockResolvedValue([
                label("e1", PhotoKind.Ecomm),
                label("e2", PhotoKind.Ecomm),
                label("c1", PhotoKind.Campaign),
                label("c2", PhotoKind.Campaign),
            ]);
            await setUp().execute({ brandId: "vela" });
            expect(loadPhotoCandidates).not.toHaveBeenCalled();
        });

        test("replaces expired post photos", async () => {
            const photos = [{ url: "old-post", kind: PhotoKind.Campaign }] as const;
            const useCase = setUp({ research: brandResearch({ photos }), researchedAt: daysAgo(10) });
            isImageReachable.mockResolvedValue(false);
            collectPhotoCandidates.mockRejectedValue(new Error("403"));
            await expect(useCase.execute({ brandId: "vela" })).resolves.toMatchObject({
                fromCache: true,
                research: { photos: [{ url: "post1" }, { url: "post2" }] },
            });
        });
    });

    test("keeps the approximate follower count when Instagram cannot be read", async () => {
        readInstagram.mockRejectedValue(new InstagramUnavailableError("vela", new Error("Apify is down")));
        const { research: found } = await setUp().execute({ brandId: "vela" });
        expect(found).toEqual({ facts: brandFacts(), photos: [{ url: candidate.url, kind: PhotoKind.Ecomm }] });
    });

    test("tries the photos again later when Instagram cannot be read and the site has none", async () => {
        readInstagram.mockRejectedValue(new InstagramUnavailableError("vela", new Error("Apify is down")));
        collectPhotoCandidates.mockResolvedValue([]);
        const { research: found } = await setUp().execute({ brandId: "vela" });
        expect(found.photos).toBeNull();
        expect(readInstagram).toHaveBeenCalledTimes(1);
    });

    describe("for a parent company", () => {
        const site = (name: string): string => `https://${name}.example/`;
        const ownBrands = ["alba", "brina", "corda", "dalia"].map((name) => ({ name, website: site(name) }));

        beforeEach(() => {
            research.mockResolvedValue(brandFacts({ ownBrands }));
            collectPhotoCandidates.mockImplementation((website) =>
                Promise.resolve(website === brandFacts().website ? [] : [{ ...candidate, url: website }])
            );
            labelPhotos.mockImplementation((_brand, [first]) => {
                const url = first?.url ?? "";

                return Promise.resolve([label(`${url}e`, PhotoKind.Ecomm), label(`${url}c`, PhotoKind.Campaign)]);
            });
        });

        test("takes photos from different own brands and names them", async () => {
            const { research: found } = await setUp().execute({ brandId: "vela" });
            expect(found.photos).toEqual([
                { url: `${site("alba")}e`, kind: PhotoKind.Ecomm, ownBrand: "alba" },
                { url: `${site("brina")}e`, kind: PhotoKind.Ecomm, ownBrand: "brina" },
                { url: `${site("corda")}c`, kind: PhotoKind.Campaign, ownBrand: "corda" },
                { url: `${site("dalia")}c`, kind: PhotoKind.Campaign, ownBrand: "dalia" },
            ]);
        });

        test("skips an own brand whose site fails", async () => {
            collectPhotoCandidates.mockImplementation((website) =>
                website === site("alba")
                    ? Promise.reject(new Error("403"))
                    : Promise.resolve([{ ...candidate, url: website }])
            );
            labelPhotos.mockImplementation((brand, [first]) =>
                Promise.resolve(brand === "Vela" ? [] : [label(first?.url ?? "", PhotoKind.Ecomm)])
            );
            const { research: found } = await setUp().execute({ brandId: "vela" });
            expect(found.photos?.map((photo) => photo.ownBrand)).toEqual(["brina", "corda"]);
        });

        test("leaves the own brands alone when its site has enough photos", async () => {
            collectPhotoCandidates.mockResolvedValue([candidate]);
            labelPhotos.mockResolvedValue([
                label("e1", PhotoKind.Ecomm),
                label("e2", PhotoKind.Ecomm),
                label("c1", PhotoKind.Campaign),
                label("c2", PhotoKind.Campaign),
            ]);
            await setUp().execute({ brandId: "vela" });
            expect(collectPhotoCandidates).toHaveBeenCalledTimes(1);
        });
    });

    test("leaves out links that were not found, also for reused research", async () => {
        const facts = brandFacts({ website: null, instagramHandle: null });
        const useCase = setUp({ research: brandResearch({ facts, photos: [] }), researchedAt: daysAgo(1) });
        await expect(useCase.execute({ brandId: "vela" })).resolves.toMatchObject({
            fromCache: true,
            links: { instagram: null, officialSite: null },
        });
    });

    test("marks the brand failed and throws when research fails", async () => {
        research.mockRejectedValue(new Error("Claude is down"));
        await expect(setUp().execute({ brandId: "vela" })).rejects.toThrow("Claude is down");
        expect(store.statuses).toEqual(["running", "failed"]);
    });

    test("fails when nobody knows the brand", async () => {
        research.mockResolvedValue(null);
        await expect(setUp().execute({ brandId: "vela" })).rejects.toThrow(BrandNotIdentifiedException);
        expect(store.statuses).toEqual(["running", "failed"]);
    });

    test("rejects an unknown brand", async () => {
        await expect(setUp().execute({ brandId: "nobody" })).rejects.toThrow(BrandNotFoundException);
    });
});
