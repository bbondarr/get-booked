import { FASHION_TEMPLATE } from "../BookingPdf/fashionText.js";
import type { Database } from "./createPrismaClient.js";

// The agencies a model can choose from at sign-up (D41). To add one, add it here with the parser template
// its PDFs use (D20) and run `npm run seed` again.

export const AGENCIES = [
    {
        name: "Fashion", // PDF header
        emailDomain: "fashionmodel.it",
        template: FASHION_TEMPLATE,
    },
] as const;

/** Creates missing agencies and updates existing ones, matched by email domain. */
export async function seedAgencies(db: Database): Promise<void> {
    for (const agency of AGENCIES) {
        await db.agency.upsert({
            where: { emailDomain: agency.emailDomain },
            create: agency,
            update: { name: agency.name, template: agency.template },
        });
    }
}
