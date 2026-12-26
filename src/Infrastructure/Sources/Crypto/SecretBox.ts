import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM: hides a text and detects any change to it. Used for Google's refresh tokens at rest (D15)
// and for the `state` of connect links (D48).

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export const KEY_BYTES = 32;

export class SecretBox {
    /** `key`: 32 bytes. */
    constructor(private readonly key: Buffer) {}

    /** `context` says what the text is for; opening it with another context fails. */
    seal(text: string, context: string): string {
        const iv = randomBytes(IV_BYTES);
        const cipher = createCipheriv(ALGORITHM, this.key, iv, { authTagLength: TAG_BYTES }).setAAD(
            Buffer.from(context)
        );
        const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);

        return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url")}`;
    }

    /** null when the text was changed, or sealed with another key or context. */
    open(sealed: string, context: string): string | null {
        const [version, data = ""] = sealed.split(".");
        const bytes = Buffer.from(data, "base64url");

        if (version !== VERSION || bytes.length < IV_BYTES + TAG_BYTES) {
            return null;
        }

        try {
            const decipher = createDecipheriv(ALGORITHM, this.key, bytes.subarray(0, IV_BYTES), {
                authTagLength: TAG_BYTES,
            })
                .setAAD(Buffer.from(context))
                .setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));

            return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString(
                "utf8"
            );
        } catch {
            return null;
        }
    }
}
