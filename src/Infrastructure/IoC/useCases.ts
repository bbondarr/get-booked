import { AdminAlertsInterface } from "../../CleanCode/Shared/Contract/adminAlerts.contracts.js";
import { ConnectMailboxUseCase } from "../../CleanCode/UseCases/ConnectMailbox/ConnectMailboxUseCase.js";
import { NotifyModelUseCase } from "../../CleanCode/UseCases/NotifyModel/NotifyModelUseCase.js";
import { NotifyResearchUseCase } from "../../CleanCode/UseCases/NotifyResearch/NotifyResearchUseCase.js";
import { ProcessCastingEmailUseCase } from "../../CleanCode/UseCases/ProcessCastingEmail/ProcessCastingEmailUseCase.js";
import { RegisterModelUseCase } from "../../CleanCode/UseCases/RegisterModel/RegisterModelUseCase.js";
import { ResearchBrandUseCase } from "../../CleanCode/UseCases/ResearchBrand/ResearchBrandUseCase.js";
import { ResearchCastingUseCase } from "../../CleanCode/UseCases/ResearchCasting/ResearchCastingUseCase.js";
import { SyncMailboxUseCase } from "../../CleanCode/UseCases/SyncMailbox/SyncMailboxUseCase.js";
import { AnthropicBrandPhotoLabeller } from "../Sources/Anthropic/AnthropicBrandPhotoLabeller.js";
import { AnthropicBrandResearcher } from "../Sources/Anthropic/AnthropicBrandResearcher.js";
import { AnthropicBrandResolver } from "../Sources/Anthropic/AnthropicBrandResolver.js";
import { FashionBookingPdfParser } from "../Sources/BookingPdf/FashionBookingPdfParser.js";
import { PublicWebClient } from "../Sources/BrandSite/PublicWebClient.js";
import { WebBrandSite } from "../Sources/BrandSite/WebBrandSite.js";
import { SecretBox } from "../Sources/Crypto/SecretBox.js";
import { GoogleOAuth } from "../Sources/Gmail/GoogleOAuth.js";
import { ApifyInstagramProfiles, NoInstagramProfiles } from "../Sources/Instagram/ApifyInstagramProfiles.js";
import { PrismaBrandStore } from "../Sources/Storage/PrismaBrandStore.js";
import { PrismaCastingResearchStore } from "../Sources/Storage/PrismaCastingResearchStore.js";
import { PrismaCastingStore } from "../Sources/Storage/PrismaCastingStore.js";
import { PrismaMailboxStore } from "../Sources/Storage/PrismaMailboxStore.js";
import { PrismaModelRegistrationStore } from "../Sources/Storage/PrismaModelRegistrationStore.js";
import { PrismaNotificationStore } from "../Sources/Storage/PrismaNotificationStore.js";
import { createTelegramApi } from "../Sources/Telegram/createTelegramApi.js";
import { TelegramMessenger } from "../Sources/Telegram/TelegramMessenger.js";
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

export function createResearchBrand(container: Container): ResearchBrandUseCase {
    const logger = container.logger.withContext({ useCase: "ResearchBrand" });

    return new ResearchBrandUseCase(
        new AnthropicBrandResearcher(container.anthropic(), logger),
        new WebBrandSite(new PublicWebClient(), logger),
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

function createMessenger({ config, logger }: Container): TelegramMessenger {
    return new TelegramMessenger(createTelegramApi(config.telegram), config.telegram.adminChatId, logger);
}

function createGoogle({ config }: Container): { readonly google: GoogleOAuth; readonly box: SecretBox } {
    const box = new SecretBox(config.google.encryptionKey);

    return { google: new GoogleOAuth(config.google, box), box };
}

export function createConnectMailbox(container: Container): ConnectMailboxUseCase {
    const { google, box } = createGoogle(container);

    return new ConnectMailboxUseCase(
        google,
        new PrismaMailboxStore(container.database(), box),
        container.logger.withContext({ useCase: "ConnectMailbox" })
    );
}

/** Keep one instance per process: it counts failures. */
export function createSyncMailbox(container: Container): SyncMailboxUseCase {
    const { google, box } = createGoogle(container);

    return new SyncMailboxUseCase(
        google,
        new PrismaMailboxStore(container.database(), box),
        container.publisher(),
        createMessenger(container),
        container.logger.withContext({ useCase: "SyncMailbox" })
    );
}

/** Keep one instance per process: it counts wrong passwords. */
export function createRegisterModel(container: Container): RegisterModelUseCase {
    return new RegisterModelUseCase(
        container.config.BOT_PASSWORD,
        new PrismaModelRegistrationStore(container.database()),
        createGoogle(container).google,
        container.logger.withContext({ useCase: "RegisterModel" })
    );
}

export function createNotifyModel(container: Container): NotifyModelUseCase {
    return new NotifyModelUseCase(
        new PrismaNotificationStore(container.database()),
        createMessenger(container),
        container.publisher(),
        container.logger.withContext({ useCase: "NotifyModel" })
    );
}

export function createNotifyResearch(container: Container): NotifyResearchUseCase {
    return new NotifyResearchUseCase(
        new PrismaCastingResearchStore(container.database()),
        createMessenger(container),
        container.logger.withContext({ useCase: "NotifyResearch" })
    );
}

export function createAdminAlerts(container: Container): AdminAlertsInterface {
    return createMessenger(container);
}
