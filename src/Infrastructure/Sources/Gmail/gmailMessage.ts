import { load } from "cheerio";
import { z } from "zod";

// A message as the Gmail API returns it with `format=full`: a tree of MIME parts.

const HeadersSchema = z.array(z.object({ name: z.string(), value: z.string() })).default([]);

const PartSchema = z.object({
    mimeType: z.string().default(""),
    filename: z.string().default(""),
    headers: HeadersSchema,
    body: z
        .object({ size: z.number().default(0), attachmentId: z.string().optional(), data: z.string().optional() })
        .default({ size: 0 }),
    get parts() {
        return z.array(PartSchema).default([]);
    },
});

export const FullMessageSchema = z.object({
    /** Milliseconds since 1970. */
    internalDate: z.string().regex(/^\d+$/),
    payload: PartSchema,
});

export type MessagePart = z.infer<typeof PartSchema>;

export function header(headers: z.infer<typeof HeadersSchema>, name: string): string {
    return headers.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export function decode(base64url: string): Uint8Array {
    return new Uint8Array(Buffer.from(base64url, "base64url"));
}

/** The part itself and everything below it, in order. */
function allParts(part: MessagePart): MessagePart[] {
    return [part, ...part.parts.flatMap(allParts)];
}

/** By name too: some mail programs send PDFs as `application/octet-stream`. */
export function pdfParts(payload: MessagePart): MessagePart[] {
    return allParts(payload).filter(
        ({ filename, mimeType }) =>
            filename !== "" && (mimeType === "application/pdf" || filename.toLowerCase().endsWith(".pdf"))
    );
}

/** The plain text version, else the text of the HTML version. */
export function textBody(payload: MessagePart): string {
    const read = (mimeType: string): string | undefined => {
        const part = allParts(payload).find((item) => item.mimeType === mimeType && item.filename === "");

        return part?.body.data && Buffer.from(part.body.data, "base64url").toString("utf8");
    };

    return (read("text/plain") ?? load(read("text/html") ?? "").text()).trim();
}
