import { calendarDate } from "../../../CleanCode/Shared/Domain/localTime.js";
import type { CastingCard, CastingCardSlot } from "../../../CleanCode/UseCases/NotifyModel/notifyModel.types.js";

// The casting card (D17, D19) in Telegram's HTML. English only (D25).

/** Telegram allows 4096 characters per message; the other lines are short. */
const MAX_NOTE_LENGTH = 2500;

export function castingCardHtml(card: CastingCard): string {
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(card.address)}`;
    const lines = [
        `📍 <b>${escapeHtml(card.brandName)}</b>`,
        `🗓 ${formatDates(card)} · ${formatSlots(card.slots, card.timezone)}`,
        `📌 <a href="${escapeHtml(mapUrl)}">${escapeHtml(card.address)}</a>`,
        `👤 ${escapeHtml(formatPeople(card))}`,
    ];

    if (card.note) {
        lines.push(`📝 ${escapeHtml(shorten(card.note, MAX_NOTE_LENGTH))}`);
    }

    lines.push(card.bookerName ? `via ${escapeHtml(card.bookerName)}` : "no booker");

    return lines.join("\n");
}

function formatDates({ dateFrom, dateTo }: CastingCard): string {
    return dateFrom === dateTo ? formatDate(dateFrom) : `${formatDate(dateFrom)} – ${formatDate(dateTo)}`;
}

/** `2026-12-21` → `Mon 21 Dec` */
function formatDate(date: string): string {
    const part = (options: Intl.DateTimeFormatOptions): string =>
        new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(calendarDate(date));

    return `${part({ weekday: "short" })} ${part({ day: "numeric" })} ${part({ month: "short" })}`;
}

function formatSlots(slots: readonly CastingCardSlot[], timezone: string): string {
    if (slots.length === 0) {
        return "no time given";
    }

    const format = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: timezone });

    return slots
        .map(({ startsAt, endsAt }) => {
            const start = format.format(startsAt);
            const end = format.format(endsAt);

            // The same start and end means an arrival time.
            return start === end ? start : `${start}–${end}`;
        })
        .join(" or ");
}

/** The PDFs often repeat one name in several of these fields. */
function formatPeople({ askFor, client, contact }: CastingCard): string {
    const isNew = contact && ![askFor, client].some((name) => name?.toLowerCase() === contact.toLowerCase());

    return [askFor && `Ask for ${askFor}`, `Client: ${client}`, isNew && `Contact: ${contact}`]
        .filter(Boolean)
        .join(" · ");
}

function shorten(text: string, maxLength: number): string {
    return text.length <= maxLength ? text : `${text.slice(0, maxLength).trimEnd()}…`;
}

function escapeHtml(text: string): string {
    return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
