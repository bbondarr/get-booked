import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import type { BrandPhotoLabellerInterface } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.contracts.js";
import type { PhotoCandidate, PhotoLabel } from "../../../CleanCode/UseCases/ResearchBrand/researchBrand.types.js";
import { summariseUsage } from "./claudeUsage.js";

// Vision check on a brand's photos (D18): Haiku labels each candidate, the use case picks.

export const PHOTO_LABELLER_MODEL = "claude-haiku-5-5";

const LabelsSchema = z.object({
    images: z.array(
        z.object({
            number: z.int(),
            kind: z.enum(["ecomm", "campaign", "other"]),
            person_visible: z.boolean(),
        })
    ),
});

const SYSTEM_PROMPT = `You sort images from a brand's website so a model can see how the brand shoots people. Label every image:
- kind "ecomm": a plain product shot for a shop page, usually on a neutral background
- kind "campaign": a styled campaign, lookbook or editorial photo the brand staged with models
- kind "other": logos, images with text over them, drawings, shops, portraits of founders or staff, press photos of guests on a red carpet or at an event, collages, anything else
- person_visible: true when a person wearing or using the product is clearly visible, also when cropped (hands, neck, ears)
Where an image was found is only a hint. Judge by the image.`;

export class AnthropicBrandPhotoLabeller implements BrandPhotoLabellerInterface {
    constructor(
        private readonly client: Anthropic,
        private readonly logger: LoggerInterface
    ) {}

    async label(brandName: string, candidates: readonly PhotoCandidate[]): Promise<readonly PhotoLabel[]> {
        const content = candidates.flatMap((candidate, index): Anthropic.ContentBlockParam[] => [
            { type: "text", text: `Image ${index + 1} (${candidate.foundOn.replace("_", " ")}):` },
            {
                type: "image",
                source: {
                    type: "base64",
                    media_type: "image/jpeg",
                    data: Buffer.from(candidate.preview).toString("base64"),
                },
            },
        ]);
        const response = await this.client.messages.create({
            model: PHOTO_LABELLER_MODEL,
            max_tokens: 4_096,
            output_config: { effort: "low", format: zodOutputFormat(LabelsSchema) },
            system: SYSTEM_PROMPT,
            messages: [
                { role: "user", content: [...content, { type: "text", text: `Label the images from ${brandName}.` }] },
            ],
        });
        this.logger.info("Photo labelling usage", { images: candidates.length, ...summariseUsage([response]) });

        if (response.stop_reason !== "end_turn") {
            throw new Error(`Photo labelling stopped early (stop_reason ${response.stop_reason ?? "null"})`);
        }

        const text = response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
        const { images } = LabelsSchema.parse(JSON.parse(text));

        const byNumber = new Map(images.map((image) => [image.number, image]));

        return candidates.flatMap(({ url }, index) => {
            const image = byNumber.get(index + 1);

            return image ? [{ url, kind: image.kind, personVisible: image.person_visible }] : [];
        });
    }
}
