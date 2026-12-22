import { describe, expect, test } from "@jest/globals";
import { calendarDate, isValidTimezone, localToInstant } from "../../../../../src/CleanCode/Shared/Domain/localTime.js";

describe("localToInstant", () => {
    test.each([
        ["winter time", "2026-12-21", "14:00", "Europe/Rome", "2026-12-21T13:00:00.000Z"],
        ["summer time", "2026-07-01", "14:00", "Europe/Rome", "2026-07-01T12:00:00.000Z"],
        ["another timezone", "2026-12-21", "14:00", "America/New_York", "2026-12-21T19:00:00.000Z"],
        ["a time skipped by the clock change", "2026-03-29", "02:30", "Europe/Rome", "2026-03-29T01:30:00.000Z"],
        ["a time that happens twice (first one)", "2026-10-25", "02:30", "Europe/Rome", "2026-10-25T00:30:00.000Z"],
    ])("converts %s", (_name, date, time, timezone, expected) => {
        expect(localToInstant(date, time, timezone).toISOString()).toBe(expected);
    });

    test("rejects a date that does not exist", () => {
        expect(() => localToInstant("2026-02-31", "10:00", "Europe/Rome")).toThrow();
    });
});

test("calendarDate is midnight UTC of that date", () => {
    expect(calendarDate("2026-12-21").toISOString()).toBe("2026-12-21T00:00:00.000Z");
});

test("isValidTimezone accepts IANA names only", () => {
    expect(isValidTimezone("Europe/Rome")).toBe(true);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
});
