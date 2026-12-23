import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, test } from "@jest/globals";
import { normalizeBrandName } from "../../src/CleanCode/Shared/Domain/brandName.js";
import { createContainer, ProcessName } from "../../src/Infrastructure/IoC/container.js";
import { AnthropicBrandResolver } from "../../src/Infrastructure/Sources/Anthropic/AnthropicBrandResolver.js";
import { FashionBookingPdfParser } from "../../src/Infrastructure/Sources/BookingPdf/FashionBookingPdfParser.js";

// TEMPORARY live check: every PDF in samples/ → real parser → real Claude, results printed. No database.
// Drop any PDF into samples/ to try it. samples/expected.json (git-ignored) optionally lists the brands
// to expect, in PDF order: { "file.pdf": ["Brand"] }. Files not listed only have to give some brand.

const samplesFolder = fileURLToPath(new URL("../../samples/", import.meta.url));
const expectedFile = `${samplesFolder}expected.json`;
const expected = existsSync(expectedFile)
    ? (JSON.parse(readFileSync(expectedFile, "utf8")) as Record<string, string[] | undefined>)
    : {};
const files = readdirSync(samplesFolder).filter((name) => name.toLowerCase().endsWith(".pdf"));

const container = createContainer(ProcessName.Cli);
const parser = new FashionBookingPdfParser();
const report: string[] = [];

afterAll(async () => {
    process.stdout.write(`${report.join("\n")}\n`);
    await container.close();
});

describe("sample PDFs with real Claude", () => {
    test("there are PDFs in samples/", () => {
        expect(files).not.toHaveLength(0);
    });

    test.each(files)("%s", async (file) => {
        const { castings } = await parser.parse(new Uint8Array(readFileSync(samplesFolder + file)));
        const resolver = new AnthropicBrandResolver(container.anthropic());
        const brands: string[] = [];

        for (const [index, casting] of castings.entries()) {
            const parsed = { ...casting, modelNameOnPdf: "(read, hidden)" };
            const title = `\n=== ${file} (casting ${index + 1} of ${castings.length})`;
            report.push(title, `parsed: ${JSON.stringify(parsed, null, 2)}`);

            try {
                const { brandName } = await resolver.resolve({ client: casting.client, note: casting.note });
                brands.push(brandName);
                report.push(`Claude's brand: ${brandName}   (expected: ${expected[file]?.[index] ?? "not listed"})`);
            } catch (error) {
                report.push(`Claude failed: ${error instanceof Error ? error.message : String(error)}`);

                throw error;
            }
        }

        // Same comparison the app uses to tell brands apart.
        const normalized = brands.map(normalizeBrandName);
        expect(normalized).not.toContain("");

        if (expected[file]) {
            expect(normalized).toEqual(expected[file].map(normalizeBrandName));
        }
    });
});
