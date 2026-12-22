import { ProcessCastingEmailUseCase } from "../../CleanCode/UseCases/ProcessCastingEmail/ProcessCastingEmailUseCase.js";
import { AnthropicBrandResolver, ClientAsBrandResolver } from "../Sources/Anthropic/AnthropicBrandResolver.js";
import { FashionBookingPdfParser } from "../Sources/BookingPdf/FashionBookingPdfParser.js";
import { PrismaCastingStore } from "../Sources/Storage/PrismaCastingStore.js";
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
