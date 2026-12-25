// Google's own rules: 6 to 30 letters, digits and dots, no dot at either end or two in a row.
// Shorter names exist on old accounts, so the length is not checked. "+tag" is an alias, not an account.
const GMAIL = /^[a-z0-9]+(\.[a-z0-9]+)*@(gmail|googlemail)\.com$/;

/** The address in lower case, or null when it is not a Gmail address. */
export function parseGmailAddress(text: string): string | null {
    const address = text.trim().toLowerCase();

    return GMAIL.test(address) ? address : null;
}

/** Google ignores dots and treats both domains as one, so `anna.b@gmail.com` and `annab@googlemail.com` are one account. */
export function isSameGmailAccount(first: string, second: string): boolean {
    return accountName(first) === accountName(second);
}

function accountName(address: string): string {
    const [name = "", domain = ""] = address.trim().toLowerCase().split("@");

    return domain === "gmail.com" || domain === "googlemail.com" ? name.replaceAll(".", "") : `${name}@${domain}`;
}
