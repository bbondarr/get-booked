import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

// Reads pages whose address came from the web (brand sites), so it must never reach this machine or its network:
// http(s) on default ports only, every host (also after a redirect) must resolve to public addresses, sizes capped.
// The address is checked just before the request, not pinned to it.

const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; BrandPhotoFetcher/1.0)" };

export interface WebResponse {
    /** Final address after redirects. */
    readonly url: string;
    readonly contentType: string;
    readonly bytes: Uint8Array;
}

export interface PublicWebClientOptions {
    readonly fetch?: typeof fetch;
    /** All addresses of a host name. */
    readonly resolve?: (host: string) => Promise<readonly string[]>;
}

enum HttpMethod {
    Get = "GET",
    Head = "HEAD",
}

export class PublicWebClient {
    private readonly fetch: typeof fetch;
    private readonly resolve: (host: string) => Promise<readonly string[]>;

    constructor(options: PublicWebClientOptions = {}) {
        this.fetch = options.fetch ?? fetch;
        this.resolve =
            options.resolve ?? (async (host) => (await lookup(host, { all: true })).map((entry) => entry.address));
    }

    /** @throws on a non-2xx answer, a private address, too many bytes or a timeout. */
    async get(url: string, options: { readonly maxBytes: number }): Promise<WebResponse> {
        const { response, url: finalUrl } = await this.request(url, HttpMethod.Get);

        return {
            url: finalUrl,
            contentType: response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "",
            bytes: await readUpTo(response, options.maxBytes),
        };
    }

    /** @throws like `get`. */
    async head(url: string): Promise<void> {
        await this.request(url, HttpMethod.Head);
    }

    private async request(start: string, method: HttpMethod): Promise<{ response: Response; url: string }> {
        const signal = AbortSignal.timeout(TIMEOUT_MS);
        let url = new URL(start);

        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
            await this.assertPublic(url);
            const response = await this.fetch(url.href, { method, headers: HEADERS, redirect: "manual", signal });
            const location = response.headers.get("location");

            if (response.status >= 300 && response.status < 400 && location) {
                await response.body?.cancel();
                url = new URL(location, url);
                continue;
            }

            if (!response.ok) {
                await response.body?.cancel();

                throw new Error(`${method} ${url.href} answered ${response.status}`);
            }

            return { response, url: url.href };
        }

        throw new Error(`Too many redirects from ${start}`);
    }

    private async assertPublic(url: URL): Promise<void> {
        if (!["http:", "https:"].includes(url.protocol) || url.port !== "" || url.username || url.password) {
            throw new Error(`Refusing to request ${url.protocol}//${url.host}`);
        }

        const host = url.hostname.replace(/^\[|\]$/g, "");
        const addresses = isIP(host) ? [host] : await this.resolve(host);

        if (addresses.length === 0 || addresses.some((address) => !isPublicAddress(address))) {
            throw new Error(`Refusing to request ${host}: not a public address`);
        }
    }
}

async function readUpTo(response: Response, maxBytes: number): Promise<Uint8Array> {
    const chunks: Uint8Array[] = [];
    let size = 0;

    // Counted while reading: content-length can be missing or wrong. Leaving the loop cancels the download.
    for await (const chunk of response.body ?? []) {
        const bytes = chunk as Uint8Array;
        size += bytes.byteLength;

        if (size > maxBytes) {
            throw new Error(`${response.url || "Response"} is larger than ${maxBytes} bytes`);
        }

        chunks.push(bytes);
    }

    return new Uint8Array(Buffer.concat(chunks));
}

const notPublic = new BlockList();

for (const [network, prefix] of [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["127.0.0.0", 8],
    ["169.254.0.0", 16],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["224.0.0.0", 3],
] as const) {
    notPublic.addSubnet(network, prefix, "ipv4");
}

const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");

export function isPublicAddress(address: string): boolean {
    switch (isIP(address)) {
        case 4:
            return !notPublic.check(address, "ipv4");
        case 6:
            // Also excludes IPv4-mapped (::ffff:127.0.0.1), loopback, link-local and unique-local addresses.
            return globalIpv6.check(address, "ipv6");
        default:
            return false;
    }
}
