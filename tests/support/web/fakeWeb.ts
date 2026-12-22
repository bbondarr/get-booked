import sharp from "sharp";
import { PublicWebClient } from "../../../src/Infrastructure/Sources/BrandSite/PublicWebClient.js";

export type FakePage = string | Uint8Array | { readonly status: number; readonly headers?: Record<string, string> };

/** A PublicWebClient whose internet is `pages` (address → body); anything else is a 404. */
export function fakeWeb(pages: Record<string, FakePage>): { web: PublicWebClient; requests: string[] } {
    const requests: string[] = [];
    const web = new PublicWebClient({
        resolve: () => Promise.resolve(["93.184.216.34"]),
        fetch: (input, init) => {
            const url = input as string;
            requests.push(`${init?.method} ${url}`);
            const page = pages[url] ?? { status: 404 };

            if (typeof page === "object" && "status" in page) {
                return Promise.resolve(new Response(null, page));
            }

            return Promise.resolve(new Response(init?.method === "HEAD" ? null : new Uint8Array(Buffer.from(page))));
        },
    });

    return { web, requests };
}

export async function jpeg(width: number, height = 1000): Promise<Uint8Array> {
    return new Uint8Array(
        await sharp({ create: { width, height, channels: 3, background: "teal" } })
            .jpeg()
            .toBuffer()
    );
}
