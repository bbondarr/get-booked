import { gmail_v1 } from "@googleapis/gmail";
import { load } from "cheerio";

// A message as the Gmail API returns it with `format=full`: a tree of MIME parts.

export type MessagePart = gmail_v1.Schema$MessagePart;

export function header(part: MessagePart | undefined, name: string): string {
    return part?.headers?.find((item) => item.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export function decode(base64url: string): Uint8Array {
    return new Uint8Array(Buffer.from(base64url, "base64url"));
}

/** The part itself and everything below it, in order. */
function allParts(part: MessagePart): MessagePart[] {
    return [part, ...(part.parts ?? []).flatMap(allParts)];
}

/** By name too: some mail programs send PDFs as `application/octet-stream`. */
export function pdfParts(payload: MessagePart): MessagePart[] {
    return allParts(payload).filter(
        ({ filename, mimeType }) =>
            filename && (mimeType === "application/pdf" || filename.toLowerCase().endsWith(".pdf"))
    );
}

/** The plain text version, else the text of the HTML version. */
export function textBody(payload: MessagePart): string {
    const read = (mimeType: string): string | undefined => {
        const data = allParts(payload).find((part) => part.mimeType === mimeType && !part.filename)?.body?.data;

        return data ? Buffer.from(data, "base64url").toString("utf8") : undefined;
    };

    return (read("text/plain") ?? load(read("text/html") ?? "").text()).trim();
}
