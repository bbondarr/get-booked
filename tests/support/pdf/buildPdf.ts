// Minimal PDF writer, so tests need no real casting PDF (those hold personal data and are git-ignored).
// One text object per line, top to bottom: pdf-parse returns the lines in the same order.

const LINE_HEIGHT = 14;
const TOP = 800;

/** One array of lines per page. */
export function buildPdf(pages: readonly (readonly string[])[]): Uint8Array {
    const pageIds = pages.map((_, index) => 4 + index * 2);
    const objects: string[] = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    ];
    pages.forEach((lines, index) => {
        const content = lines
            .map((line, row) => `BT /F1 10 Tf 40 ${TOP - row * LINE_HEIGHT} Td (${escapeText(line)}) Tj ET`)
            .join("\n");
        objects.push(
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
            `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
        );
    });

    let body = "%PDF-1.4\n";
    const offsets = objects.map((object, index) => {
        const offset = body.length;
        body += `${index + 1} 0 obj\n${object}\nendobj\n`;

        return offset;
    });
    const xref = body.length;
    body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    body += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
    body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

    return new Uint8Array(Buffer.from(body, "latin1"));
}

function escapeText(text: string): string {
    return text.replace(/[\\()]/g, (character) => `\\${character}`);
}
