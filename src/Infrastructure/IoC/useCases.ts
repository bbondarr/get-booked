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
import { GoogleOAuth, GoogleSettings } from "../Sources/Gmail/GoogleOAuth.js";
import { ApifyInstagramProfiles, NoInstagramProfiles } from "../Sources/Instagram/ApifyInstagramProfiles.js";
import { PrismaBrandStore } from "../Sources/Storage/PrismaBrandStore.js";
import { PrismaCastingResearchStore } from "../Sources/Storage/PrismaCastingResearchStore.js";
import { PrismaCastingStore } from "../Sources/Storage/PrismaCastingStore.js";
import { PrismaMailboxStore } from "../Sources/Storage/PrismaMailboxStore.js";
import { PrismaModelRegistrationStore } from "../Sources/Storage/PrismaModelRegistrationStore.js";
import { PrismaNotificationStore } from "../Sources/Storage/PrismaNotificationStore.js";
import { createTelegramApi, TelegramSettings } from "../Sources/Telegram/createTelegramApi.js";
import { NoAdminAlerts, TelegramAdminAlerts } from "../Sources/Telegram/TelegramAdminAlerts.js";
import { TelegramCastingMessenger } from "../Sources/Telegram/TelegramCastingMessenger.js";
import { TelegramMailboxMessenger } from "../Sources/Telegram/TelegramMailboxMessenger.js";
import { TelegramResearchMessenger } from "../Sources/Telegram/TelegramResearchMessenger.js";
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

/** null until the Google client is set up; config.ts makes sure that the four variables come together. */
export function googleSettings({ config }: Container): (GoogleSettings & { readonly encryptionKey: string }) | null {
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, TOKEN_ENCRYPTION_KEY } = config;

    return GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REDIRECT_URI && TOKEN_ENCRYPTION_KEY
        ? {
              clientId: GOOGLE_CLIENT_ID,
              clientSecret: GOOGLE_CLIENT_SECRET,
              redirectUri: GOOGLE_REDIRECT_URI,
              tokenUrl: config.GOOGLE_TOKEN_URL,
              gmailApiUrl: config.GMAIL_API_URL,
              encryptionKey: TOKEN_ENCRYPTION_KEY,
          }
        : null;
}

function requireGoogle(container: Container): { readonly google: GoogleOAuth; readonly box: SecretBox } {
    const settings = googleSettings(container);

    if (!settings) {
        throw new Error("GOOGLE_CLIENT_ID is not set");
    }

    const box = new SecretBox(Buffer.from(settings.encryptionKey, "base64"));

    return { google: new GoogleOAuth(settings, box), box };
}

export function createConnectMailbox(container: Container): ConnectMailboxUseCase {
    const { google, box } = requireGoogle(container);

    return new ConnectMailboxUseCase(
        google,
        new PrismaMailboxStore(container.database(), box),
        container.logger.withContext({ useCase: "ConnectMailbox" })
    );
}

/** Keep one instance per process: it counts failures. */
export function createSyncMailbox(container: Container): SyncMailboxUseCase {
    const { google, box } = requireGoogle(container);

    return new SyncMailboxUseCase(
        google,
        new PrismaMailboxStore(container.database(), box),
        container.publisher(),
        google,
        new TelegramMailboxMessenger(requireTelegramApi(container)),
        createAdminAlerts(container),
        container.logger.withContext({ useCase: "SyncMailbox" })
    );
}

/** Keep one instance per process: it counts wrong passwords. */
export function createRegisterModel(container: Container): RegisterModelUseCase {
    return new RegisterModelUseCase(
        container.config.BOT_PASSWORD ?? null,
        new PrismaModelRegistrationStore(container.database()),
        googleSettings(container) ? requireGoogle(container).google : null,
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
