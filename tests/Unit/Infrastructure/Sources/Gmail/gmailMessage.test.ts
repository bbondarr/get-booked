import { expect, test } from "@jest/globals";
import { pdfParts, textBody } from "../../../../../src/Infrastructure/Sources/Gmail/gmailMessage.js";

const data = (text: string) => ({ size: text.length, data: Buffer.from(text).toString("base64url") });

test("finds PDFs at any depth, by type or by name", () => {
    const parts = pdfParts({
        mimeType: "multipart/mixed",
        parts: [
            { mimeType: "multipart/related", parts: [{ mimeType: "application/pdf", filename: "a" }] },
            { mimeType: "application/octet-stream", filename: "B.PDF" },
            { mimeType: "image/png", filename: "logo.png" },
        ],
    });
    expect(parts.map(({ filename }) => filename)).toEqual(["a", "B.PDF"]);
});

test("finds a PDF that is the whole message", () => {
    expect(pdfParts({ mimeType: "application/pdf", filename: "a.pdf" })).toHaveLength(1);
});

test("prefers the plain text and never takes an attached text file", () => {
    const file = { mimeType: "text/plain", filename: "notes.txt", body: data("a file") };
    const html = { mimeType: "text/html", body: data("<p>Caffè &amp; casting</p>") };
    const plain = { mimeType: "text/plain", body: data("Caffè\n") };

    expect(textBody({ parts: [file, html, plain] })).toBe("Caffè");
    expect(textBody({ parts: [file, html] })).toBe("Caffè & casting");
    expect(textBody({ parts: [file] })).toBe("");
});
