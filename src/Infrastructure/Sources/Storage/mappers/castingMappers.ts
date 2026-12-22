import type {
    Agency,
    FashionModel,
} from "../../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import type { Agency as AgencyRow, FashionModel as FashionModelRow } from "../generated/prisma/client.js";

// Prisma rows stay in Sources/Storage (D26); CleanCode sees only its own records.

export function toFashionModel(row: FashionModelRow): FashionModel {
    return { id: row.id, name: row.name, timezone: row.timezone, language: row.language };
}

export function toAgency(row: AgencyRow): Agency {
    return { id: row.id, name: row.name, emailDomain: row.emailDomain, template: row.template };
}
