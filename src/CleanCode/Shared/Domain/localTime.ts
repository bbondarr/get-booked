// Wall-clock values from booking PDFs are local to the model's timezone (D9).
// Temporal is a language global, not a Node import, so CleanCode may use it.

/** `2026-12-21` + `14:00` in `Europe/Rome` → the instant it denotes. */
export function localToInstant(date: string, time: string, timezone: string): Date {
    const zoned = Temporal.PlainDateTime.from(`${date}T${time}`).toZonedDateTime(timezone, {
        disambiguation: "compatible",
    });

    return new Date(zoned.epochMilliseconds);
}

/** A calendar date (`YYYY-MM-DD`) as a UTC-midnight Date, for date-only columns. */
export function calendarDate(date: string): Date {
    return new Date(`${Temporal.PlainDate.from(date).toString()}T00:00:00Z`);
}

export function isValidTimezone(timezone: string): boolean {
    try {
        Temporal.Now.zonedDateTimeISO(timezone);

        return true;
    } catch {
        return false;
    }
}
