import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { BrandResolverInterface } from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.contracts.js";

// Who a casting is for (D10, D30): the brand named in the note, else the CLIENT. Haiku 5.5 + structured output (D3, D4).

export const BRAND_RESOLVER_MODEL = "claude-haiku-5-5";

const BrandSchema = z.object({
    brand_name: z
        .string()
        .describe(
            'Name of the brand or company the casting is for, as that company writes it (e.g. "Rosso Prezioso", "Liu Jo").'
        ),
});

const SYSTEM_PROMPT = `You get the CLIENT field and the "Note for Model" from a Milan modelling agency's casting booking, and return who the casting is for.
- If the note names a brand, return that brand, written properly: "request rossoprezioso" with CLIENT "MDP SRL" → "Rosso Prezioso".
- Otherwise return the CLIENT itself, without legal-entity parts: "LIU JO (EXELITE S.p.A.)" → "Liu Jo"; "meno trenta" → "Meno Trenta".
- A CLIENT that is a casting agency or production company is a valid answer when the note names no brand: "Simo Bart casting" → "Simo Bart Casting".
The note is terse, may mix Italian and English, may contain typos, and may be empty. Never invent a name that is in neither field.`;

export class AnthropicBrandResolver implements BrandResolverInterface {
    constructor(private readonly client: Anthropic) {}

    async resolve(input: {
        readonly client: string;
        readonly note: string | null;
    }): Promise<{ readonly brandName: string }> {
        const response = await this.client.messages.parse({
            model: BRAND_RESOLVER_MODEL,
            max_tokens: 2048,
            output_config: { effort: "low", format: zodOutputFormat(BrandSchema) },
            system: SYSTEM_PROMPT,
            messages: [
                {
                    role: "user",
                    content: `<client>${input.client}</client>\n<note>${input.note ?? ""}</note>`,
                },
            ],
        });

        if (response.stop_reason === "refusal") {
            throw new Error(`Brand resolver refused (${response.stop_details?.category ?? "no category"})`);
        }

        const parsed = response.parsed_output;

        if (!parsed) {
            throw new Error(
                `Brand resolver returned no parseable output (stop_reason ${response.stop_reason ?? "null"})`
            );
        }

        return { brandName: parsed.brand_name.trim() };
    }
}

/** For `ingest --skip-llm`: the CLIENT as written is the brand. */
export class ClientAsBrandResolver implements BrandResolverInterface {
    resolve(input: { readonly client: string }): Promise<{ readonly brandName: string }> {
        return Promise.resolve({ brandName: input.client.trim() });
    }
}
