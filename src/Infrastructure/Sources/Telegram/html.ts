// Helpers for messages in Telegram's HTML.

export function shorten(text: string, maxLength: number): string {
    return text.length <= maxLength ? text : `${text.slice(0, maxLength).trimEnd()}…`;
}

export function escapeHtml(text: string): string {
    return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
