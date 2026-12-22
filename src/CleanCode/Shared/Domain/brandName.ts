// Brands are upserted on a normalized name (D10): "rossoprezioso", "Rosso Prezioso"
// and "ROSSO-PREZIOSO" are the same brand.

export function normalizeBrandName(name: string): string {
    return name
        .normalize("NFKD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .replace(/[^\p{Letter}\p{Number}]+/gu, "");
}
