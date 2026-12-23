import {
    BrandFacts,
    BrandPhoto,
    BrandResearch,
    CompanyKind,
    FollowersSource,
    InstagramFollowers,
    PhotoKind,
} from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { escapeHtml, shorten } from "./html.js";

// The brand research reply (D17) in Telegram's HTML. English only (D25).

/** Telegram allows 4096 characters per message; at most four texts of this length are shown. */
const MAX_TEXT_LENGTH = 600;

/** `null` = the brand could not be researched. */
export function researchReplyHtml(brandName: string, research: BrandResearch | null): string {
    const name = `<b>${text(brandName)}</b>`;

    if (!research) {
        return `🔎 Sorry, I couldn't research ${name}.`;
    }

    const { facts, photos } = research;

    return [
        `🔎 ${name}${facts.pronunciation ? ` (${text(facts.pronunciation)})` : ""}`,
        [
            facts.companyKind === CompanyKind.CastingAgency && "Casting agency",
            facts.foundedYear && `Since ${facts.foundedYear}`,
        ]
            .filter(Boolean)
            .join(" · "),
        facts.specialisation && `👗 ${text(facts.specialisation)}`,
        facts.audience && `👥 ${text(facts.audience)}`,
        facts.castsFor.length > 0 && `🎬 Has cast for: ${text(facts.castsFor.join(", "))}`,
        facts.ownBrands.length > 0 && `🏷 Its brands: ${text(facts.ownBrands.map((brand) => brand.name).join(", "))}`,
        formatInstagram(facts),
        facts.website && `🌐 <a href="${escapeHtml(facts.website)}">Official site</a>`,
        missingPhotos(photos ?? []),
    ]
        .filter(Boolean)
        .join("\n");
}

export function photoCaption({ kind, ownBrand }: BrandPhoto): string {
    return [ownBrand, kind === PhotoKind.Ecomm ? "Online shop" : "Campaign"].filter(Boolean).join(" · ");
}

function formatInstagram({ instagramHandle, instagramFollowers }: BrandFacts): string | null {
    if (!instagramHandle) {
        return null;
    }

    const url = `https://www.instagram.com/${encodeURIComponent(instagramHandle)}/`;
    const followers = instagramFollowers ? ` · ${formatFollowers(instagramFollowers)}` : "";

    return `📷 <a href="${escapeHtml(url)}">@${escapeHtml(instagramHandle)}</a>${followers}`;
}

/** Counts from search results are approximate (D14). */
function formatFollowers({ count, source }: InstagramFollowers): string {
    return source === FollowersSource.Search
        ? `≈${new Intl.NumberFormat("en", { notation: "compact" }).format(count)} followers (approx.)`
        : `${new Intl.NumberFormat("en").format(count)} followers`;
}

/** Says what is missing instead of filling in photos from elsewhere (D18). */
function missingPhotos(photos: readonly BrandPhoto[]): string | null {
    const found = (kind: BrandPhoto["kind"]): boolean => photos.some((photo) => photo.kind === kind);

    if (photos.length === 0) {
        return "No reference photos found.";
    }

    if (!found(PhotoKind.Campaign)) {
        return "No campaign photos found.";
    }

    return found(PhotoKind.Ecomm) ? null : "No online shop photos found.";
}

function text(value: string): string {
    return escapeHtml(shorten(value, MAX_TEXT_LENGTH));
}
