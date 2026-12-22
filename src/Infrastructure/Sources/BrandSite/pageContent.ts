import { load, type CheerioAPI } from "cheerio";
import { z } from "zod";

// What a brand's pages offer (D18): images in page order, and links to product and campaign pages.

const NOT_A_PHOTO = /logo|icon|sprite|placeholder|payment|badge|flag|avatar|pixel/i;
const NOT_A_PHOTO_FILE = /\.(svg|gif|ico)$/i;

const PRODUCT_PATH = /\/(products?|prodott[oi]|p|item)\/[^/]+/i;
/** Best first. No "about" pages: their photos show the founders or the office. */
const CAMPAIGN_WORDS = [/campaign|campagn[ae]|look-?book|editorial/i, /journal|magazine|stories/i];
const COLLECTION_WORDS = /collections?|collezion[ei]/i;

export interface PageLinks {
    readonly productPages: readonly string[];
    readonly campaignPages: readonly string[];
    /** Often plain product grids, so weaker than campaign pages. */
    readonly collectionPages: readonly string[];
}

export function extractImages(html: string, pageUrl: string): string[] {
    const $ = load(html);
    const found: (string | undefined)[] = [
        $('meta[property="og:image"]').attr("content"),
        $('meta[name="twitter:image"]').attr("content"),
    ];
    $("img").each((_index, element) => {
        const img = $(element);
        found.push(
            largestInSrcset(img.attr("srcset") ?? img.attr("data-srcset")) ?? img.attr("data-src") ?? img.attr("src")
        );
    });

    const urls = new Map<string, string>();

    for (const value of found) {
        const url = value ? webUrl(value, baseOf($, pageUrl)) : null;

        if (!url || NOT_A_PHOTO_FILE.test(url.pathname) || NOT_A_PHOTO.test(url.pathname.split("/").at(-1) ?? "")) {
            continue;
        }

        // The same file with another size in the query is the same photo.
        const key = url.origin + url.pathname;

        if (!urls.has(key)) {
            urls.set(key, url.href);
        }
    }

    return [...urls.values()];
}

export function extractLinks(html: string, pageUrl: string): PageLinks {
    const $ = load(html);
    const products = new Set<string>();
    const ranks = [...CAMPAIGN_WORDS, COLLECTION_WORDS];
    const byRank = ranks.map(() => new Set<string>());
    $("a[href]").each((_index, element) => {
        const link = $(element);
        const url = webUrl(link.attr("href") ?? "", baseOf($, pageUrl));

        if (!url || !isSameSite(url, new URL(pageUrl))) {
            return;
        }

        url.hash = "";

        if (PRODUCT_PATH.test(url.pathname)) {
            products.add(url.href);

            return;
        }

        const rank = ranks.findIndex((words) => words.test(url.pathname) || words.test(link.text()));
        byRank[rank]?.add(url.href);
    });
    const collections = byRank.pop() ?? new Set();
    const campaigns = new Set(byRank.flatMap((set) => [...set]));

    return {
        productPages: [...products],
        campaignPages: [...campaigns],
        collectionPages: [...collections].filter((url) => !campaigns.has(url)),
    };
}

const ShopifyProductsSchema = z.object({
    products: z.array(z.object({ images: z.array(z.object({ src: z.string() })) })),
});

/**
 * Shopify's public `/products.json`: first, middle and last image of each product, because shots on a person
 * can be anywhere in the gallery. Empty when it is something else.
 */
export function extractShopifyImages(json: string): string[] {
    let value: unknown;

    try {
        value = JSON.parse(json);
    } catch {
        return [];
    }

    const parsed = ShopifyProductsSchema.safeParse(value);

    if (!parsed.success) {
        return [];
    }

    return parsed.data.products.flatMap(({ images }) => {
        const last = images.length - 1;
        const picks = new Set([0, Math.floor(last / 2), last]);

        return [...picks].flatMap((index) => images[index]?.src ?? []);
    });
}

/** Same host, ignoring "www."; subdomains count as the same site. */
export function isSameSite(url: URL, site: URL): boolean {
    const host = site.hostname.replace(/^www\./, "");

    return url.hostname === host || url.hostname.endsWith(`.${host}`);
}

function largestInSrcset(srcset: string | undefined): string | undefined {
    let best: { url: string; size: number } | undefined;

    // Entries are split on ", " because image addresses may contain commas themselves.
    for (const entry of srcset?.trim().split(/,\s+/) ?? []) {
        const [url, descriptor = "1x"] = entry.trim().split(/\s+/);
        const size = Number.parseFloat(descriptor) || 0;

        if (url && (!best || size > best.size)) {
            best = { url, size };
        }
    }

    return best?.url;
}

function baseOf($: CheerioAPI, pageUrl: string): string {
    return URL.parse($("base[href]").attr("href") ?? "", pageUrl)?.href ?? pageUrl;
}

function webUrl(value: string, base: string): URL | null {
    const url = URL.parse(value.trim(), base);

    return url && ["http:", "https:"].includes(url.protocol) ? url : null;
}
