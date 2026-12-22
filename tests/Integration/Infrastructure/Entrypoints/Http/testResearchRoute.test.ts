import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import express from "express";
import type { BrandResearchResult } from "../../../../../src/CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { testResearchRoute } from "../../../../../src/Infrastructure/Entrypoints/Http/testResearchRoute.js";
import {
    researchPdf,
    type PdfResearchDependencies,
} from "../../../../../src/Infrastructure/IoC/adapters/researchPdf.js";
import { FashionBookingPdfParser } from "../../../../../src/Infrastructure/Sources/BookingPdf/FashionBookingPdfParser.js";
import { brandResearch } from "../../../../support/brandData.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";
import { buildPdf } from "../../../../support/pdf/buildPdf.js";
import { bookingLines, dayPlanLines } from "../../../../support/pdf/fashionLines.js";

// A real PDF over HTTP; Claude and the database are replaced, so nothing is paid for.

const research = jest.fn<PdfResearchDependencies["research"]>();
const resolve = jest.fn<PdfResearchDependencies["brandResolver"]["resolve"]>();
let server: Server;

const researched = (brandId: string): BrandResearchResult => ({
    brandId,
    brandName: brandId,
    fromCache: false,
    links: { instagram: null, officialSite: null },
    research: brandResearch(),
});

beforeEach(async () => {
    research.mockReset().mockImplementation((brandId) => Promise.resolve(researched(brandId)));
    resolve.mockReset().mockImplementation(({ client }) => Promise.resolve({ brandName: client }));
    const dependencies: PdfResearchDependencies = {
        parser: new FashionBookingPdfParser(),
        brandResolver: { resolve },
        ensureBrand: (name) => Promise.resolve(name.toLowerCase()),
        research,
        logger: new SilentLogger(),
    };
    const app = express().use(testResearchRoute((pdf, fresh) => researchPdf(pdf, fresh, dependencies)));
    server = await new Promise<Server>((done) => {
        const listening = app.listen(0, "127.0.0.1", () => done(listening));
    });
});
afterEach(() => new Promise((done) => server.close(done)));

async function send(
    body: Uint8Array | string,
    type = "application/pdf",
    query = ""
): Promise<{ status: number; body: unknown }> {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/test/research${query}`;
    const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": type },
        body: typeof body === "string" ? body : new Blob([Buffer.from(body)]),
    });

    return { status: response.status, body: await response.json() };
}

test("returns the casting and the research of its brand", async () => {
    resolve.mockResolvedValue({ brandName: "Rosso Prezioso" });
    const answer = await send(buildPdf([bookingLines()]));
    expect(answer).toMatchObject({
        status: 200,
        body: {
            castings: [{ client: "MDP SRL", brand: "Rosso Prezioso" }],
            brands: [{ brandId: "rosso prezioso", research: { facts: { foundedYear: 1998 } } }],
        },
    });
});

test("researches a brand once, however many castings it has", async () => {
    resolve.mockResolvedValue({ brandName: "Vela" });
    const answer = await send(buildPdf([dayPlanLines()]));
    expect(answer.body).toMatchObject({ castings: [{ brand: "Vela" }, { brand: "Vela" }] });
    expect(research).toHaveBeenCalledTimes(1);
});

test.each([
    ["", false],
    ["?fresh=true", true],
])("with query %j, fresh is %s", async (query, fresh) => {
    await send(buildPdf([bookingLines()]), "application/pdf", query);
    expect(research).toHaveBeenCalledWith(expect.any(String), fresh);
});

test("one failing brand does not hide the others", async () => {
    research.mockRejectedValueOnce(new Error("Claude is down"));
    const answer = await send(buildPdf([dayPlanLines()]));
    expect(answer).toMatchObject({
        status: 200,
        body: { brands: [{ error: "Claude is down" }, { fromCache: false }] },
    });
});

test("explains a PDF that is not a casting", async () => {
    await expect(send(buildPdf([["Invoice 42"]]))).resolves.toMatchObject({ status: 422 });
    expect(research).not.toHaveBeenCalled();
});

test("asks for a PDF when it gets something else", async () => {
    await expect(send("{}", "application/json")).resolves.toMatchObject({ status: 400 });
});
