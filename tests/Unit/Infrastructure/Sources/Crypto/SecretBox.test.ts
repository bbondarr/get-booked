import { expect, test } from "@jest/globals";
import { SecretBox } from "../../../../../src/Infrastructure/Sources/Crypto/SecretBox.js";

const box = new SecretBox(Buffer.alloc(32, 1));

test("opens what it sealed, and seals the same text differently each time", () => {
    const sealed = box.seal("sécret", "a");
    expect(box.open(sealed, "a")).toBe("sécret");
    expect(sealed).not.toContain("sécret");
    expect(box.seal("sécret", "a")).not.toBe(sealed);
});

test("refuses another context, another key and any change", () => {
    const sealed = box.seal("secret", "a");
    const data = Buffer.from(sealed.slice(3), "base64url");
    data[data.length - 1] = (data.at(-1) ?? 0) ^ 1;

    expect(box.open(sealed, "b")).toBeNull();
    expect(new SecretBox(Buffer.alloc(32, 2)).open(sealed, "a")).toBeNull();
    expect(box.open(`v1.${data.toString("base64url")}`, "a")).toBeNull();
});

test.each(["", "v1", "v1.", "v1.AAAA", "v2.AAAA", "nonsense"])("refuses %j", (text) => {
    expect(box.open(text, "a")).toBeNull();
});
