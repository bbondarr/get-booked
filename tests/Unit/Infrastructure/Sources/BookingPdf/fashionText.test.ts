import { describe, expect, test } from "@jest/globals";
import {
    toIsoDate,
    toIsoTime,
    toLines,
    withoutLetterhead,
} from "../../../../../src/Infrastructure/Sources/BookingPdf/fashionText.js";

test("toLines trims, collapses whitespace and drops blank lines and page markers", () => {
    expect(toLines("  Ask\t For \r\n\n-- 1 of 2 --\nPlace")).toEqual(["Ask For", "Place"]);
});

test.each([
    ["21/12/2026", "2026-12-21"],
    ["29/02/2028", "2028-02-29"],
    ["31/02/2026", null],
    ["01/13/2026", null],
    ["21-12-2026", null],
    ["1/2/2026", null],
    [undefined, null],
])("toIsoDate(%j) is %j", (value, expected) => {
    expect(toIsoDate(value)).toBe(expected);
});

test.each([
    ["14:00", "14:00"],
    ["9:05", "09:05"],
    ["09.05", "09:05"],
    ["23:59", "23:59"],
    ["24:00", null],
    ["12:60", null],
    [undefined, null],
])("toIsoTime(%j) is %j", (value, expected) => {
    expect(toIsoTime(value)).toBe(expected);
});

describe("withoutLetterhead", () => {
    test("drops the block from FASHION to the page number", () => {
        const lines = ["before", "FASHION", "address", "Fax", "17/12/2026 Pag. 1", "after"];
        expect(withoutLetterhead(lines)).toEqual(["before", "after"]);
    });

    test("drops only the FASHION line when no page number follows", () => {
        expect(withoutLetterhead(["FASHION", "a", "b"])).toEqual(["a", "b"]);
    });
});
