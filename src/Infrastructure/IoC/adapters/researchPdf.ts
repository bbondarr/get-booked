import type { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import type {
    BookingDocumentParserInterface,
    BrandResolverInterface,
} from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.contracts.js";
import type { CastingDraft } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import type { BrandResearchResult } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.types.js";

// Manual test only (D37): what M1 and M5 make of a PDF, before the worker connects them (M3).
// Stores the brands and their research, but no casting or email, so the same PDF can be sent again.

export interface PdfResearch {
    readonly castings: readonly (CastingDraft & { readonly brand: string })[];
    /** One entry per different brand in the PDF. */
    readonly brands: readonly (BrandResearchResult | { readonly brandName: string; readonly error: string })[];
}

export interface PdfResearchDependencies {
    readonly parser: BookingDocumentParserInterface;
    readonly brandResolver: BrandResolverInterface;
    ensureBrand(name: string): Promise<string>;
    /** `fresh` ignores stored research. */
    research(brandId: string, fresh: boolean): Promise<BrandResearchResult>;
    readonly logger: LoggerInterface;
}

export async function researchPdf(
    pdf: Uint8Array,
    fresh: boolean,
    dependencies: PdfResearchDependencies
): Promise<PdfResearch> {
    const document = await dependencies.parser.parse(pdf);
    const castings = await Promise.all(
        document.castings.map(async (draft) => {
            const { brandName } = await dependencies.brandResolver.resolve({ client: draft.client, note: draft.note });

            return { ...draft, brand: brandName };
        })
    );

    const nameById = new Map<string, string>();

    for (const { brand } of castings) {
        nameById.set(await dependencies.ensureBrand(brand), brand);
    }

    const brands = await Promise.all(
        [...nameById].map(async ([brandId, brandName]) => {
            try {
                return await dependencies.research(brandId, fresh);
            } catch (error) {
                // One failing brand must not hide the others, which are already paid for.
                dependencies.logger.error("Brand research failed", { brandName, error });

                return { brandName, error: error instanceof Error ? error.message : String(error) };
            }
        })
    );

    return { castings, brands };
}
