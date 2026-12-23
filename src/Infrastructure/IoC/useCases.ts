import { AdminAlertsInterface } from "../../CleanCode/Shared/Contract/adminAlerts.contracts.js";
import { NotifyModelUseCase } from "../../CleanCode/UseCases/NotifyModel/NotifyModelUseCase.js";
import { NotifyResearchUseCase } from "../../CleanCode/UseCases/NotifyResearch/NotifyResearchUseCase.js";
import { ProcessCastingEmailUseCase } from "../../CleanCode/UseCases/ProcessCastingEmail/ProcessCastingEmailUseCase.js";
import { RegisterModelUseCase } from "../../CleanCode/UseCases/RegisterModel/RegisterModelUseCase.js";
import { ResearchBrandUseCase } from "../../CleanCode/UseCases/ResearchBrand/ResearchBrandUseCase.js";
import { ResearchCastingUseCase } from "../../CleanCode/UseCases/ResearchCasting/ResearchCastingUseCase.js";
import { AnthropicBrandPhotoLabeller } from "../Sources/Anthropic/AnthropicBrandPhotoLabeller.js";
import { AnthropicBrandResearcher } from "../Sources/Anthropic/AnthropicBrandResearcher.js";
import { AnthropicBrandResolver } from "../Sources/Anthropic/AnthropicBrandResolver.js";
import { FashionBookingPdfParser } from "../Sources/BookingPdf/FashionBookingPdfParser.js";
import { PublicWebClient } from "../Sources/BrandSite/PublicWebClient.js";
import { WebBrandSite } from "../Sources/BrandSite/WebBrandSite.js";
import { ApifyInstagramProfiles, NoInstagramProfiles } from "../Sources/Instagram/ApifyInstagramProfiles.js";
import { PrismaBrandStore } from "../Sources/Storage/PrismaBrandStore.js";
import { PrismaCastingResearchStore } from "../Sources/Storage/PrismaCastingResearchStore.js";
import { PrismaCastingStore } from "../Sources/Storage/PrismaCastingStore.js";
import { PrismaModelRegistrationStore } from "../Sources/Storage/PrismaModelRegistrationStore.js";
import { PrismaNotificationStore } from "../Sources/Storage/PrismaNotificationStore.js";
import { createTelegramApi, TelegramSettings } from "../Sources/Telegram/createTelegramApi.js";
import { NoAdminAlerts, TelegramAdminAlerts } from "../Sources/Telegram/TelegramAdminAlerts.js";
import { TelegramCastingMessenger } from "../Sources/Telegram/TelegramCastingMessenger.js";
import { TelegramResearchMessenger } from "../Sources/Telegram/TelegramResearchMessenger.js";
import { researchPdf, PdfResearch } from "./adapters/researchPdf.js";
import { Container } from "./container.js";

// Use-case factories (ts-structure-001): the only place that picks implementations for contracts.

export function createProcessCastingEmail(container: Container): ProcessCastingEmailUseCase {
    return new ProcessCastingEmailUseCase(
        new FashionBookingPdfParser(),
        new AnthropicBrandResolver(container.anthropic()),
        new PrismaCastingStore(container.database()),
        container.publisher(),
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

export function createResearchCasting(container: Container): ResearchCastingUseCase {
    return new ResearchCastingUseCase(
        createResearchBrand(container),
        new PrismaCastingResearchStore(container.database()),
        container.publisher(),
        container.logger.withContext({ useCase: "ResearchCasting" })
    );
}

/** null until TELEGRAM_BOT_TOKEN is set. */
export function telegramSettings({ config }: Container): TelegramSettings | null {
    return config.TELEGRAM_BOT_TOKEN ? { token: config.TELEGRAM_BOT_TOKEN, apiUrl: config.TELEGRAM_API_URL } : null;
}

function requireTelegramApi(container: Container) {
    const settings = telegramSettings(container);

    if (!settings) {
        throw new Error("TELEGRAM_BOT_TOKEN is not set");
    }

    return createTelegramApi(settings);
}

/** Keep one instance per process: it counts wrong passwords. */
export function createRegisterModel(container: Container): RegisterModelUseCase {
    return new RegisterModelUseCase(
        container.config.BOT_PASSWORD ?? null,
        new PrismaModelRegistrationStore(container.database()),
        container.logger.withContext({ useCase: "RegisterModel" })
    );
}

export function createNotifyModel(container: Container): NotifyModelUseCase {
    return new NotifyModelUseCase(
        new PrismaNotificationStore(container.database()),
        new TelegramCastingMessenger(requireTelegramApi(container)),
        container.publisher(),
        container.logger.withContext({ useCase: "NotifyModel" })
    );
}

export function createNotifyResearch(container: Container): NotifyResearchUseCase {
    const logger = container.logger.withContext({ useCase: "NotifyResearch" });

    return new NotifyResearchUseCase(
        new PrismaCastingResearchStore(container.database()),
        new TelegramResearchMessenger(requireTelegramApi(container), logger),
        logger
    );
}

export function createAdminAlerts(container: Container): AdminAlertsInterface {
    const settings = telegramSettings(container);
    const chatId = container.config.ADMIN_TELEGRAM_CHAT_ID;

    return settings && chatId
        ? new TelegramAdminAlerts(createTelegramApi(settings), chatId, container.logger)
        : new NoAdminAlerts(container.logger);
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
