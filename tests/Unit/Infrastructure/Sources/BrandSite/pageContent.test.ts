import { describe, expect, test } from "@jest/globals";
import {
    extractImages,
    extractLinks,
    extractShopifyImages,
} from "../../../../../src/Infrastructure/Sources/BrandSite/pageContent.js";

const PAGE = "https://www.vela.example/en/";

describe("extractImages", () => {
    test("returns og:image first, then page images as absolute addresses", () => {
        const html = `<meta property="og:image" content="//cdn.example/hero.jpg"><img src="a.jpg"><img src="/b.webp">`;
        expect(extractImages(html, PAGE)).toEqual([
            "https://cdn.example/hero.jpg",
            "https://www.vela.example/en/a.jpg",
            "https://www.vela.example/b.webp",
        ]);
    });

    test("prefers the largest srcset entry, then the lazy-loading attribute", () => {
        const html = `
            <img src="small.jpg" srcset="/w_400,c_fill/a.jpg 400w, /w_1600,c_fill/a.jpg 1600w, /w_800,c_fill/a.jpg 800w">
            <img src="data:image/gif;base64,R0" data-src="/lazy.jpg">`;
        expect(extractImages(html, PAGE)).toEqual([
            "https://www.vela.example/w_1600,c_fill/a.jpg",
            "https://www.vela.example/lazy.jpg",
        ]);
    });

    test("leaves out logos, vector files, inline data and the same file in another size", () => {
        const html = `
            <img src="/logo-vela.png"><img src="/x.svg"><img src="data:image/png;base64,AA"><img>
            <img src="/a.jpg?width=1200"><img src="/a.jpg?width=300">`;
        expect(extractImages(html, PAGE)).toEqual(["https://www.vela.example/a.jpg?width=1200"]);
    });
});

describe("extractLinks", () => {
    test("sorts same-site links into product and campaign pages, best campaign pages first", () => {
        const html = `
            <a href="/collections/knit">Knitwear</a>
            <a href="/collections/knit/products/polo#reviews">Polo</a>
            <a href="/pages/ss27">SS27 Campaign</a>
            <a href="https://shop.vela.example/lookbook">Look</a>
            <a href="https://other.example/campaign">Other</a>
            <a href="https://notvela.example/campaign">Lookalike</a>
            <a href="mailto:hi@vela.example">Campaign mail</a>
            <a href="/cart">Cart</a>`;
        expect(extractLinks(html, PAGE)).toEqual({
            productPages: ["https://www.vela.example/collections/knit/products/polo"],
            campaignPages: ["https://www.vela.example/pages/ss27", "https://shop.vela.example/lookbook"],
            collectionPages: ["https://www.vela.example/collections/knit"],
        });
    });
});

describe("extractShopifyImages", () => {
    test("takes the first, middle and last image of each product", () => {
        const images = (...names: string[]) => ({ images: names.map((src) => ({ src })) });
        const json = JSON.stringify({ products: [images("a1", "a2", "a3", "a4", "a5"), images(), images("c1")] });
        expect(extractShopifyImages(json)).toEqual(["a1", "a3", "a5", "c1"]);
    });

    test.each(["<html>", "[]", '{"products":1}'])("returns nothing for %s", (json) => {
        expect(extractShopifyImages(json)).toEqual([]);
    });
});
