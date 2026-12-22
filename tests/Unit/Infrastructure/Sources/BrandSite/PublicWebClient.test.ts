import { describe, expect, jest, test } from "@jest/globals";
import {
    isPublicAddress,
    PublicWebClient,
} from "../../../../../src/Infrastructure/Sources/BrandSite/PublicWebClient.js";
import { fakeWeb } from "../../../../support/web/fakeWeb.js";

const LIMIT = { maxBytes: 100 };

describe("PublicWebClient", () => {
    test("follows redirects and returns the final address", async () => {
        const { web } = fakeWeb({
            "https://vela.example/": { status: 301, headers: { location: "/en" } },
            "https://vela.example/en": "hello",
        });
        const page = await web.get("https://vela.example", LIMIT);
        expect(page.url).toBe("https://vela.example/en");
        expect(new TextDecoder().decode(page.bytes)).toBe("hello");
    });

    test.each([
        "http://127.0.0.1/",
        "http://[::1]/",
        "http://2130706433/",
        "http://169.254.169.254/latest/meta-data",
        "http://192.168.1.1/",
        "http://vela.example:5432/",
        "http://user:pass@vela.example/",
        "file:///etc/passwd",
    ])("refuses %s, also as a redirect target", async (url) => {
        const { web, requests } = fakeWeb({ "https://vela.example/": { status: 302, headers: { location: url } } });
        await expect(web.get(url, LIMIT)).rejects.toThrow("Refusing");
        expect(requests).toEqual([]);
        await expect(web.get("https://vela.example/", LIMIT)).rejects.toThrow("Refusing");
        expect(requests).toEqual(["GET https://vela.example/"]);
    });

    test("refuses a host name when any of its addresses is private", async () => {
        const fetch = jest.fn<typeof globalThis.fetch>();
        const web = new PublicWebClient({ fetch, resolve: () => Promise.resolve(["93.184.216.34", "10.0.0.5"]) });
        await expect(web.get("https://vela.example/", LIMIT)).rejects.toThrow("not a public address");
        expect(fetch).not.toHaveBeenCalled();
    });

    test("fails on an error status, too many bytes and endless redirects", async () => {
        const { web } = fakeWeb({
            "https://vela.example/big": "x".repeat(101),
            "https://vela.example/loop": { status: 302, headers: { location: "/loop" } },
        });
        await expect(web.get("https://vela.example/none", LIMIT)).rejects.toThrow("404");
        await expect(web.get("https://vela.example/big", LIMIT)).rejects.toThrow("larger than 100 bytes");
        await expect(web.get("https://vela.example/loop", LIMIT)).rejects.toThrow("Too many redirects");
    });
});

test.each([
    ["93.184.216.34", true],
    ["2606:2800:220:1::1", true],
    ["172.31.0.1", false],
    ["100.64.0.1", false],
    ["0.0.0.0", false],
    ["::ffff:127.0.0.1", false],
    ["fe80::1", false],
    ["fd00::1", false],
    ["nonsense", false],
])("isPublicAddress(%s) is %s", (address, expected) => {
    expect(isPublicAddress(address)).toBe(expected);
});
