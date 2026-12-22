import { ProcessCastingEmailUseCase } from "../../CleanCode/UseCases/ProcessCastingEmail/ProcessCastingEmailUseCase.js";
import { ResearchBrandUseCase } from "../../CleanCode/UseCases/ResearchBrand/ResearchBrandUseCase.js";
import { AnthropicBrandPhotoLabeller } from "../Sources/Anthropic/AnthropicBrandPhotoLabeller.js";
import { AnthropicBrandResearcher } from "../Sources/Anthropic/AnthropicBrandResearcher.js";
import { AnthropicBrandResolver, ClientAsBrandResolver } from "../Sources/Anthropic/AnthropicBrandResolver.js";
import { FashionBookingPdfParser } from "../Sources/BookingPdf/FashionBookingPdfParser.js";
import { PublicWebClient } from "../Sources/BrandSite/PublicWebClient.js";
import { WebBrandSite } from "../Sources/BrandSite/WebBrandSite.js";
import { ApifyInstagramProfiles, NoInstagramProfiles } from "../Sources/Instagram/ApifyInstagramProfiles.js";
import { PrismaBrandStore } from "../Sources/Storage/PrismaBrandStore.js";
import { PrismaCastingStore } from "../Sources/Storage/PrismaCastingStore.js";
import { researchPdf, type PdfResearch } from "./adapters/researchPdf.js";
import type { Container } from "./container.js";

// Use-case factories (ts-structure-001): the only place that picks implementations for contracts.

export function createProcessCastingEmail(
    container: Container,
    options: { readonly skipLlm?: boolean } = {}
): ProcessCastingEmailUseCase {
    return new ProcessCastingEmailUseCase(
        new FashionBookingPdfParser(),
        options.skipLlm ? new ClientAsBrandResolver() : new AnthropicBrandResolver(container.anthropic()),
        new PrismaCastingStore(container.database()),
        container.logger.withContext({ useCase: "ProcessCastingEmail" })
    );
}

export function createResearchBrand(
    container: Container,
    options: { readonly web?: PublicWebClient } = {}
): ResearchBrandUseCase {
    const logger = container.logger.withContext({ useCase: "ResearchBrand" });

    return new ResearchBrandUseCase(
        new AnthropicBrandResearcher(container.anthropic(), logger),
        new WebBrandSite(options.web ?? new PublicWebClient(), logger),
        container.config.APIFY_TOKEN
            ? new ApifyInstagramProfiles(container.config.APIFY_TOKEN)
            : new NoInstagramProfiles(),
        new AnthropicBrandPhotoLabeller(container.anthropic(), logger),
        new PrismaBrandStore(container.database()),
        logger
    );
}

/** For the manual test endpoint (D37). */
export function createResearchPdf(container: Container): (pdf: Uint8Array, fresh: boolean) => Promise<PdfResearch> {
    const brands = new PrismaBrandStore(container.database());
    const useCase = createResearchBrand(container);

    return (pdf, fresh) =>
        researchPdf(pdf, fresh, {
            parser: new FashionBookingPdfParser(),
            brandResolver: new AnthropicBrandResolver(container.anthropic()),
            ensureBrand: (name) => brands.ensureBrand(name),
            research: (brandId, ignoreStored) => useCase.execute({ brandId, fresh: ignoreStored }),
            logger: container.logger.withContext({ endpoint: "test/research" }),
        });
}
