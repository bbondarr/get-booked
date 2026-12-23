import sharp from "sharp";
import { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import { BrandImagesInterface } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.contracts.js";
import { PhotoCandidate, PhotoSource } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { extractImages, extractLinks, extractShopifyImages } from "./pageContent.js";
import { PublicWebClient } from "./PublicWebClient.js";

// Photo candidates from a brand's own site (D18, D34): product pages for ecomm, campaign pages and the
// homepage for campaign. Plain HTTP, so images that a page adds with JavaScript are not seen.

const MAX_PAGE_BYTES = 5_000_000;
/** Telegram loads photos by URL up to 5 MB. */
const MAX_IMAGE_BYTES = 5_000_000;
const MIN_WIDTH = 800;
const PREVIEW_SIZE = 512;
const PAGES_PER_KIND = 2;
const CANDIDATES_PER_KIND = 8;
/** Many images turn out too small; this caps the time spent on them. */
const DOWNLOADS_PER_KIND = 20;
const PHOTO_FORMATS = new Set(["jpeg", "png", "webp"]);

export class WebBrandSite implements BrandImagesInterface {
    constructor(
        private readonly web: PublicWebClient,
        private readonly logger: LoggerInterface
    ) {}

    async collectPhotoCandidates(website: string): Promise<readonly PhotoCandidate[]> {
        const home = await this.web.get(website, { maxBytes: MAX_PAGE_BYTES });
        const homeHtml = decode(home.bytes);
        const links = extractLinks(homeHtml, home.url);

        let productImages = await this.shopifyImages(home.url);

        if (productImages.length === 0) {
            productImages = await this.imagesOnPages(links.productPages);
        }

        const campaignImages = [
            ...(await this.imagesOnPages(links.campaignPages)),
            ...extractImages(homeHtml, home.url),
            ...(await this.imagesOnPages(links.collectionPages)),
        ];

        const seen = new Set<string>();
        const candidates = [
            ...(await this.loadCandidates(productImages, PhotoSource.ProductPage, seen)),
            ...(await this.loadCandidates(campaignImages, PhotoSource.CampaignPage, seen)),
        ];
        this.logger.info("Photo candidates collected", {
            website: home.url,
            productImages: productImages.length,
            campaignImages: campaignImages.length,
            candidates: candidates.length,
        });

        return candidates;
    }

    loadPhotoCandidates(
        urls: readonly string[],
        foundOn: PhotoCandidate["foundOn"]
    ): Promise<readonly PhotoCandidate[]> {
        return this.loadCandidates(urls, foundOn, new Set());
    }

    async isImageReachable(url: string): Promise<boolean> {
        try {
            await this.web.head(url);

            return true;
        } catch {
            // Some servers refuse HEAD, so only a failing GET counts as gone.
            return this.web.get(url, { maxBytes: MAX_IMAGE_BYTES }).then(
                () => true,
                () => false
            );
        }
    }

    private async shopifyImages(homeUrl: string): Promise<string[]> {
        try {
            const url = new URL("/products.json?limit=10", homeUrl).href;
            const { bytes } = await this.web.get(url, { maxBytes: MAX_PAGE_BYTES });

            return extractShopifyImages(decode(bytes));
        } catch {
            return []; // Not a Shopify shop.
        }
    }

    private async imagesOnPages(pages: readonly string[]): Promise<string[]> {
        const images: string[] = [];

        for (const page of pages.slice(0, PAGES_PER_KIND)) {
            try {
                const { url, bytes } = await this.web.get(page, { maxBytes: MAX_PAGE_BYTES });
                images.push(...extractImages(decode(bytes), url));
            } catch (error) {
                this.logger.debug("Skipping a page", { page, error });
            }
        }

        return images;
    }

    private async loadCandidates(
        urls: readonly string[],
        foundOn: PhotoCandidate["foundOn"],
        seen: Set<string>
    ): Promise<PhotoCandidate[]> {
        const candidates: PhotoCandidate[] = [];
        let downloads = 0;

        for (const url of urls) {
            if (candidates.length === CANDIDATES_PER_KIND || downloads === DOWNLOADS_PER_KIND) {
                break;
            }

            if (seen.has(url)) {
                continue;
            }

            seen.add(url);
            downloads += 1;
            const preview = await this.loadPreview(url);

            if (preview) {
                candidates.push({ url, foundOn, preview });
            }
        }

        return candidates;
    }

    /** null when the image is too small, not a photo format, or cannot be loaded. */
    private async loadPreview(url: string): Promise<Uint8Array | null> {
        try {
            const { bytes } = await this.web.get(url, { maxBytes: MAX_IMAGE_BYTES });
            const image = sharp(bytes);
            const { width, format } = await image.metadata();

            if (width < MIN_WIDTH || !PHOTO_FORMATS.has(format)) {
                return null;
            }

            const preview = await image
                .rotate()
                .resize({ width: PREVIEW_SIZE, height: PREVIEW_SIZE, fit: "inside" })
                .flatten({ background: "#ffffff" })
                .jpeg({ quality: 80 })
                .toBuffer();

            return new Uint8Array(preview);
        } catch (error) {
            this.logger.debug("Skipping an image", { url, error });

            return null;
        }
    }
}

function decode(bytes: Uint8Array): string {
    return new TextDecoder().decode(bytes);
}
