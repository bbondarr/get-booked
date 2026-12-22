import { describe, expect, jest, test } from "@jest/globals";
import { InstagramUnavailableError } from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.exceptions.js";
import { ApifyInstagramProfiles } from "../../../../../src/Infrastructure/Sources/Instagram/ApifyInstagramProfiles.js";

function setUp(body: unknown, status = 201) {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status }));

    return { profiles: new ApifyInstagramProfiles("secret", fetchMock), fetchMock };
}

describe("ApifyInstagramProfiles", () => {
    test("asks for one profile and returns followers and post images, videos last", async () => {
        const { profiles, fetchMock } = setUp([
            {
                username: "Vela",
                followersCount: 12_345,
                latestPosts: [
                    { type: "Video", displayUrl: "v" },
                    { type: "Image", displayUrl: "i" },
                    { type: "Sidecar", displayUrl: "s" },
                    { type: "Image" },
                ],
            },
        ]);

        await expect(profiles.read("vela")).resolves.toEqual({ followers: 12_345, photoUrls: ["i", "s", "v"] });

        const [url, init] = fetchMock.mock.calls[0] ?? [];
        expect(url).toContain("/apify~instagram-profile-scraper/run-sync-get-dataset-items?");
        expect(url).toContain("maxTotalChargeUsd=");
        expect(url).not.toContain("secret");
        expect(init).toMatchObject({ method: "POST", headers: { authorization: "Bearer secret" } });
        expect(init?.body).toBe('{"usernames":["vela"]}');
    });

    test.each([
        ["no result", []],
        ["an error entry", [{ error: "not_found", errorDescription: "Post does not exist" }]],
        ["another account", [{ username: "vela.fan", followersCount: 3 }]],
    ])("finds nothing for %s", async (_name, body) => {
        await expect(setUp(body).profiles.read("vela")).resolves.toBeNull();
    });

    test.each([
        ["an error status", {}, 402],
        ["an answer in another shape", { error: "x" }, 200],
    ])("throws its own error for %s", async (_name, body, status) => {
        await expect(setUp(body, status).profiles.read("vela")).rejects.toThrow(InstagramUnavailableError);
    });

    test("throws its own error when Apify cannot be reached", async () => {
        const { profiles, fetchMock } = setUp([]);
        fetchMock.mockRejectedValue(new TypeError("fetch failed"));
        await expect(profiles.read("vela")).rejects.toMatchObject({
            name: "InstagramUnavailableError",
            handle: "vela",
            cause: { message: "fetch failed" },
        });
    });
});
