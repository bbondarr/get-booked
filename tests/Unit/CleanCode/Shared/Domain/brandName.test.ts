import { describe, expect, test } from "@jest/globals";
import { normalizeBrandName } from "../../../../../src/CleanCode/Shared/Domain/brandName.js";

describe("normalizeBrandName", () => {
    test.each(["Rosso Prezioso", "rossoprezioso", "ROSSO-PREZIOSO", "  Rosso  Prezioso! "])(
        "%j is the same brand as Rosso Prezioso",
        (name) => {
            expect(normalizeBrandName(name)).toBe("rossoprezioso");
        }
    );

    test("ignores accents but keeps letters of every script and digits", () => {
        expect(normalizeBrandName("Città 1970")).toBe("citta1970");
        expect(normalizeBrandName("Бренд")).toBe("бренд");
    });

    test("is empty when the name has no letter or digit", () => {
        expect(normalizeBrandName(" - & ! ")).toBe("");
    });
});
