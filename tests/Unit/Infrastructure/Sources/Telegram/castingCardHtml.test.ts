import { describe, expect, test } from "@jest/globals";
import { castingCard } from "../../../../support/castingCard.js";
import { castingCardHtml } from "../../../../../src/Infrastructure/Sources/Telegram/Html/castingCardHtml.js";

const slot = (start: string, end: string) => ({
    startsAt: new Date(`2026-12-21T${start}:00Z`),
    endsAt: new Date(`2026-12-21T${end}:00Z`),
});

describe("castingCardHtml", () => {
    test("shows the whole casting, in the model's timezone", () => {
        expect(castingCardHtml(castingCard())).toBe(
            [
                "📍 <b>Rosso Prezioso</b>",
                "🗓 Mon 21 Dec · 14:00–14:30",
                '📌 <a href="https://www.google.com/maps/search/?api=1&amp;query=Piazza%20Prova%201">Piazza Prova 1</a>',
                "👤 Ask for Giulia · Client: MDP SRL",
                "📝 request rossoprezioso",
                "via tina",
            ].join("\n")
        );
    });

    test("shows alternative slots", () => {
        const card = castingCard({ slots: [slot("13:00", "13:30"), slot("15:00", "15:30")] });
        expect(castingCardHtml(card)).toContain("14:00–14:30 or 16:00–16:30");
    });

    test("shows a slot without length as an arrival time", () => {
        expect(castingCardHtml(castingCard({ slots: [slot("15:00", "15:00")] }))).toContain("Dec · 16:00\n");
    });

    test("shows a date range and a missing time", () => {
        const card = castingCard({ dateTo: "2027-01-02", slots: [] });
        expect(castingCardHtml(card)).toContain("🗓 Mon 21 Dec – Sat 2 Jan · no time given");
    });

    test("leaves out what the PDF does not say", () => {
        const html = castingCardHtml(castingCard({ askFor: null, note: null, bookerName: null }));
        expect(html).toContain("👤 Client: MDP SRL\nno booker");
        expect(html).not.toContain("📝");
    });

    test("shows the contact only when it adds something", () => {
        expect(castingCardHtml(castingCard({ contact: "Stella" }))).toContain("Client: MDP SRL · Contact: Stella");
        expect(castingCardHtml(castingCard({ contact: "GIULIA" }))).not.toContain("Contact");
        expect(castingCardHtml(castingCard({ contact: "mdp srl" }))).not.toContain("Contact");
    });

    test("escapes text from the PDF", () => {
        const html = castingCardHtml(castingCard({ brandName: "A&B <i>", note: 'say "hi" <b>' }));
        expect(html).toContain("<b>A&amp;B &lt;i&gt;</b>");
        expect(html).toContain("say &quot;hi&quot; &lt;b&gt;");
    });

    test("shortens a note that would exceed Telegram's message limit", () => {
        const html = castingCardHtml(castingCard({ note: "x".repeat(5000) }));
        expect(html.length).toBeLessThan(4096);
        expect(html).toContain("x…\nvia tina");
    });
});
