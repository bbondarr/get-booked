import { beforeAll, describe, expect, test } from "@jest/globals";
import sharp from "sharp";
import { WebBrandSite } from "../../../../../src/Infrastructure/Sources/BrandSite/WebBrandSite.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { fakeWeb, jpeg, FakePage } from "../../../../support/web/fakeWeb.js";
import { PhotoSource } from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";

// Real HTML parsing and image decoding; only the internet is replaced.

const SITE = "https://vela.example";
let large: Uint8Array;
let small: Uint8Array;

beforeAll(async () => {
    large = await jpeg(1200);
    small = await jpeg(799);
});

const site = (pages: Record<string, FakePage>) => {
    const { web, requests } = fakeWeb(pages);

    return { site: new WebBrandSite(web, new SilentLogger()), requests };
};

describe("collectPhotoCandidates", () => {
    test("takes product images from Shopify and campaign images from campaign pages and the homepage", async () => {
        const products = { products: [{ images: [{ src: `${SITE}/polo.jpg` }, { src: `${SITE}/tiny.jpg` }] }] };
        const { site: brand } = site({
            [`${SITE}/`]: `<img src="/hero.jpg"><img src="/polo.jpg"><a href="/campaign">Campaign</a>`,
            [`${SITE}/products.json?limit=10`]: JSON.stringify(products),
            [`${SITE}/campaign`]: `<img src="/summer.jpg"><img src="/broken.jpg">`,
            [`${SITE}/polo.jpg`]: large,
            [`${SITE}/tiny.jpg`]: small,
            [`${SITE}/hero.jpg`]: large,
            [`${SITE}/summer.jpg`]: large,
            [`${SITE}/broken.jpg`]: "not an image",
        });

        const candidates = await brand.collectPhotoCandidates(SITE);

        expect(candidates.map(({ url, foundOn }) => [url, foundOn])).toEqual([
            [`${SITE}/polo.jpg`, PhotoSource.ProductPage],
            [`${SITE}/summer.jpg`, PhotoSource.CampaignPage],
            [`${SITE}/hero.jpg`, PhotoSource.CampaignPage],
        ]);
        await expect(sharp(candidates[0]?.preview).metadata()).resolves.toMatchObject({ format: "jpeg", width: 512 });
    });

    test("reads product pages when the shop is not on Shopify", async () => {
        const { site: brand } = site({
            [`${SITE}/`]: `<a href="/product/polo">Polo</a>`,
            [`${SITE}/product/polo`]: `<meta property="og:image" content="/polo.jpg">`,
            [`${SITE}/polo.jpg`]: large,
        });
        await expect(brand.collectPhotoCandidates(SITE)).resolves.toMatchObject([
            { url: `${SITE}/polo.jpg`, foundOn: PhotoSource.ProductPage },
        ]);
    });

    test("stops after eight candidates of a kind", async () => {
        const names = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
        const { site: brand, requests } = site({
            [`${SITE}/`]: names.map((name) => `<img src="/${name}.jpg">`).join(""),
            ...Object.fromEntries(names.map((name) => [`${SITE}/${name}.jpg`, large])),
        });
        await expect(brand.collectPhotoCandidates(SITE)).resolves.toHaveLength(8);
        expect(requests).not.toContain(`GET ${SITE}/9.jpg`);
    });

    test("fails when the homepage cannot be read", async () => {
        await expect(site({}).site.collectPhotoCandidates(SITE)).rejects.toThrow("404");
    });
});

describe("isImageReachable", () => {
    test("is false for a missing image and true for an existing one", async () => {
        const { site: brand } = site({ [`${SITE}/a.jpg`]: large });
        await expect(brand.isImageReachable(`${SITE}/a.jpg`)).resolves.toBe(true);
        await expect(brand.isImageReachable(`${SITE}/gone.jpg`)).resolves.toBe(false);
        await expect(brand.isImageReachable("http://127.0.0.1/a.jpg")).resolves.toBe(false);
    });
});
